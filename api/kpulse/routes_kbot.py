"""Mattermost's outgoing webhooks for @kbot and for characters' names. No Kpal sign-in here: the token is the only guard."""
import secrets
import time

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel

from kpulse import characters, db, kbot
from kpulse.config import settings

router = APIRouter()
BOTS = {"kbot", "kpulse", "kpal-notes"}
STALE_MS = 5 * 60 * 1000  # older than this is a reload of past chat, not someone asking


class Hook(BaseModel):
    token: str
    channel_id: str
    channel_name: str
    user_name: str
    post_id: str
    text: str


def mattermost(token: str | None = None) -> httpx.Client:
    """As KBot, or as the character whose token is given."""
    return httpx.Client(base_url=f"{settings.mattermost_url}/api/v4", timeout=30,
                        headers={"Authorization": f"Bearer {token or settings.kbot_token}"})


def asked(mm: httpx.Client, post_id: str) -> dict | None:
    """The post that called, unless a bot, a webhook or an AI wrote it, or it is old."""
    post = mm.get(f"/posts/{post_id}").raise_for_status().json()
    if (post.get("props") or {}).keys() & {"from_bot", "from_webhook", "kpal_ai"}:
        return None
    if post.get("create_at") and time.time() * 1000 - post["create_at"] > STALE_MS:
        return None
    return post


def say(mm: httpx.Client, channel_id: str, message: str, root_id: str, props: dict | None = None) -> None:
    body = {"channel_id": channel_id, "message": message, "root_id": root_id}
    mm.post("/posts", json=body | ({"props": props} if props else {})).raise_for_status()


def handle(channel_id: str, channel_name: str, user_name: str, post_id: str, question: str) -> None:
    """KBot. Runs after Mattermost has had its answer, so a slow reply never times out the webhook."""
    with mattermost() as mm:
        if not (post := asked(mm, post_id)):
            return
        with db.SessionLocal() as session:
            reply = kbot.reply_to(session, user_name, channel_name, question, thread_lines(mm, post_id) if post.get("root_id") else [])
        say(mm, channel_id, reply, post.get("root_id") or post_id)


def thread_lines(mm: httpx.Client, post_id: str) -> list[str]:
    thread = mm.get(f"/posts/{post_id}/thread").raise_for_status().json()
    posts = sorted(thread["posts"].values(), key=lambda p: p.get("create_at") or 0)
    users = mm.post("/users/ids", json=list({p["user_id"] for p in posts})).raise_for_status().json()
    names = {u["id"]: u["username"] for u in users}
    return [f"{names.get(p['user_id'], 'someone')}: {p['message']}" for p in posts if p.get("message")]


def public_posts(mm: httpx.Client, days: int = 30) -> list[dict]:
    """What people wrote in public channels lately. Never direct or private messages, never AI replies."""
    team = mm.get("/teams/name/kpal").raise_for_status().json()
    since = int((time.time() - days * 86400) * 1000)
    found = []
    for ch in mm.get(f"/teams/{team['id']}/channels", params={"per_page": 200}).raise_for_status().json():
        if ch["type"] != "O":
            continue
        posts = mm.get(f"/channels/{ch['id']}/posts", params={"since": since}).raise_for_status().json()["posts"].values()
        found += [(ch["name"], p) for p in posts if not p.get("type") and p.get("message") and p.get("create_at", 0) >= since
                  and not (p.get("props") or {}).get("kpal_ai")]
    users = mm.post("/users/ids", json=list({p["user_id"] for _, p in found})).raise_for_status().json() if found else []
    names = {u["id"]: u["username"] for u in users}
    return [{"channel": ch, "user": names.get(p["user_id"], "someone"), "text": p["message"][:500],
             "at": time.strftime("%Y-%m-%d %H:%M", time.gmtime(p["create_at"] / 1000))} for ch, p in found]


def handle_character(channel_id: str, user_name: str, post_id: str, username: str, question: str) -> None:
    name = characters.personas()[username]["name"]
    with mattermost() as mm:
        if not (post := asked(mm, post_id)):
            return
        root = post.get("root_id") or post_id
        with db.SessionLocal() as session:
            reply = characters.reply_as(session, user_name, username, thread_lines(mm, post_id), question, lambda: public_posts(mm))
        if reply is None:
            say(mm, channel_id, f"I couldn't get an answer for {name} just now (AI unavailable or today's limit is reached).", root)
        elif token := settings.character_tokens.get(username):
            with mattermost(token) as me:
                uid = me.get("/users/me").raise_for_status().json()["id"]
                if me.get(f"/channels/{channel_id}/members/{uid}").status_code != 200:  # not in the channel yet
                    me.post(f"/channels/{channel_id}/members", json={"user_id": uid}).raise_for_status()
                say(me, channel_id, reply, root, {"kpal_ai": True})
        else:  # chat admins have no token: KBot posts under their name and picture
            uid = mm.get(f"/users/username/{username}").raise_for_status().json()["id"]
            say(mm, channel_id, reply, root, {"kpal_ai": True, "from_webhook": "true", "override_username": name,
                                              "override_icon_url": f"{settings.mattermost_public_url}/api/v4/users/{uid}/image"})


@router.post("/api/kbot")
def webhook(hook: Hook, tasks: BackgroundTasks) -> dict:
    given = hook.token.encode()
    if not any(t and secrets.compare_digest(given, t.encode()) for t in [settings.kbot_webhook_token, *settings.character_webhook_tokens]):
        raise HTTPException(403)
    if hook.user_name not in BOTS:
        if (question := kbot.question_of(hook.text)) is not None:
            tasks.add_task(handle, hook.channel_id, hook.channel_name, hook.user_name, hook.post_id, question)
        elif who := characters.addressed(hook.text):
            tasks.add_task(handle_character, hook.channel_id, hook.user_name, hook.post_id, *who)
    return {}  # an empty answer: Mattermost posts nothing itself
