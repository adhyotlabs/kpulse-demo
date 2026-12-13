"""My Status › Today's update: saved first, then posted to the person's team channel by the KPulse bot."""
import re

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from kpulse.auth import User, current_user
from kpulse.config import settings
from kpulse.db import Record, Update, get_session
from kpulse.sources import utc

router = APIRouter(prefix="/api")


class UpdateIn(BaseModel):
    done: str = ""
    next: str = ""
    blocked: str = ""


def channel_for(team: str) -> str:
    return "team-" + re.sub(r"[^a-z0-9]+", "-", team.lower()).strip("-")  # provision.py's channel names


def post_to_chat(channel: str, text: str) -> None:
    h = {"Authorization": f"Bearer {settings.mattermost_bot_token}"}
    with httpx.Client(base_url=f"{settings.mattermost_url}/api/v4", headers=h, timeout=10) as c:
        ch = c.get(f"/teams/name/kpal/channels/name/{channel}").raise_for_status().json()
        c.post("/posts", json={"channel_id": ch["id"], "message": text}).raise_for_status()


@router.post("/updates", status_code=201)
def post_update(body: UpdateIn, session: Session = Depends(get_session), user: User = Depends(current_user)):
    if not any(x.strip() for x in (body.done, body.next, body.blocked)):
        raise HTTPException(422, "write at least one of done, next or blocked")
    me = session.query(Record).filter_by(source="people", kind="person", key=user.username).one_or_none()
    team = (me.data.get("team") if me else None) or ""
    u = Update(person=user.username, team=team, done=body.done.strip(), next=body.next.strip(),
               blocked=body.blocked.strip())
    session.add(u)
    session.commit()  # saved before we talk to chat, so a chat outage never loses an update
    if team:
        try:
            post_to_chat(channel_for(team), f"**Done:** {u.done or '-'}\n**Next:** {u.next or '-'}\n**Blocked:** {u.blocked or '-'}")
            u.posted_ok = True
        except httpx.HTTPError:
            u.posted_ok = False
        session.commit()
    return {"id": u.id, "done": u.done, "next": u.next, "blocked": u.blocked, "team": team,
            "at": utc(u.posted_at), "posted_ok": u.posted_ok}
