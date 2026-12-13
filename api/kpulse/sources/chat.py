"""Mattermost: how much each person wrote in the team channels over the last 7 days, and their latest few messages.
Public channels only (never direct or private messages). Counts and short excerpts: not an AI summary."""
from collections import Counter
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.connectors import connect
from kpulse.db import Record, now, upsert
from kpulse.sources import Source, register

DAYS = 7
EXCERPT = 140
LATEST = 3

def excerpt(text: str) -> str:
    t = " ".join(text.split())
    return t if len(t) <= EXCERPT else t[:EXCERPT] + "…"

def fetch(session: Session) -> int:
    if not settings.mattermost_bot_token:
        upsert(session, "chat", "status", "all", {"connected": False})
        session.info["log"] = "Mattermost: not connected (no KPulse chat token)"
        return 0
    at = now()
    since = at - timedelta(days=DAYS)
    h = {"Authorization": f"Bearer {settings.mattermost_bot_token}"}
    posts: list[tuple[str, datetime, dict]] = []
    with connect("mattermost", h, base_url=f"{settings.mattermost_url}/api/v4") as c:
        team = c.get("/teams/name/kpal").raise_for_status().json()
        for ch in c.get(f"/users/me/teams/{team['id']}/channels").raise_for_status().json():
            if ch["type"] != "O":  # public channels only
                continue
            r = c.get(f"/channels/{ch['id']}/posts", params={"since": int(since.timestamp() * 1000)}).raise_for_status().json()
            for pid in r.get("order", []):
                p = r["posts"][pid]
                when = datetime.fromtimestamp(p["create_at"] / 1000, tz=timezone.utc)
                if not p.get("type") and p.get("message") and since <= when <= at and not (p.get("props") or {}).get("kpal_ai"):
                    posts.append((ch["name"], when, p))
        ids = sorted({p["user_id"] for _, _, p in posts})
        names: dict[str, str] = {}
        for i in range(0, len(ids), 200):
            for u in c.post("/users/ids", json=ids[i:i + 200]).raise_for_status().json():
                names[u["id"]] = u["username"]
    by: dict[str, list[tuple[str, datetime, dict]]] = {}
    for item in posts:
        if item[2]["user_id"] in names:
            by.setdefault(names[item[2]["user_id"]], []).append(item)
    session.query(Record).filter_by(source="chat", kind="week").delete()  # people who went quiet drop out
    for user, items in by.items():
        items.sort(key=lambda x: x[1], reverse=True)
        upsert(session, "chat", "week", user, {
            "username": user, "total": len(items), "channels": dict(Counter(ch for ch, _, _ in items)),
            "latest": [{"channel": ch, "at": when.isoformat(), "text": excerpt(p["message"]), "id": p["id"]} for ch, when, p in items[:LATEST]]})
    upsert(session, "chat", "status", "all", {"connected": True, "since": since.isoformat(), "posts": len(posts), "at": at.isoformat()})
    session.info["log"] = f"Mattermost: {len(posts)} messages from {len(by)} people in the last {DAYS} days"
    return len(by)

register(Source("chat", "Team chat activity (last week)", "Mattermost", 30, fetch))
