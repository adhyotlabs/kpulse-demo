"""Playground: chat with KPulse (Claude), saved conversations, sharing with your team."""
import anthropic
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from kpulse import ai
from kpulse.auth import User, current_user
from kpulse.db import Conversation, Record, get_session
from kpulse.sources import utc

router = APIRouter(prefix="/api")


class ChatIn(BaseModel):
    message: str
    conversation_id: int | None = None


def team_of(session: Session, username: str) -> str | None:
    r = session.scalar(select(Record).where(Record.source == "people", Record.kind == "person", Record.key == username))
    return r.data.get("team") if r else None


@router.post("/chat")
def chat(body: ChatIn, session: Session = Depends(get_session), user: User = Depends(current_user)):
    problem = ai.limits_ok(session, user.username)
    if problem:
        return JSONResponse({"error": problem}, status_code=503 if problem == "ai_not_set_up" else 429)
    if not body.message.strip():
        raise HTTPException(422, "ask something")
    conv = session.get(Conversation, body.conversation_id) if body.conversation_id else None
    if conv is None or conv.person != user.username:
        conv = Conversation(person=user.username, title=body.message.strip()[:120], messages=[])
    history = [*conv.messages, {"role": "user", "content": body.message.strip()}]
    try:
        out = ai.answer(session, user.username, [{"role": m["role"], "content": m["content"]} for m in history])
    except anthropic.APIError:  # overloaded, rate-limited, bad key, timeout: say so; the other pages carry on
        return JSONResponse({"error": "ai_unavailable"}, status_code=502)
    conv.messages = [*history, {"role": "assistant", "content": out["reply"], "sources": out["sources"]}]
    session.add(conv)
    session.commit()
    return {"conversation_id": conv.id, **out}


def conv_json(c: Conversation, full: bool = False) -> dict:
    out = {"id": c.id, "person": c.person, "title": c.title, "shared": c.shared, "created_at": utc(c.created_at)}
    return {**out, "messages": c.messages} if full else out


@router.get("/conversations")
def conversations(session: Session = Depends(get_session), user: User = Depends(current_user)):
    mine = session.scalars(select(Conversation).where(Conversation.person == user.username)
                           .order_by(Conversation.created_at.desc()).limit(30)).all()
    team = team_of(session, user.username)
    shared = [c for c in session.scalars(select(Conversation).where(Conversation.shared.is_(True),
                                                                   Conversation.person != user.username)
                                         .order_by(Conversation.created_at.desc()).limit(100))
              if team and team_of(session, c.person) == team]
    return {"mine": [conv_json(c) for c in mine], "shared": [conv_json(c) for c in shared[:20]]}


@router.get("/conversations/{cid}")
def conversation(cid: int, session: Session = Depends(get_session), user: User = Depends(current_user)):
    c = session.get(Conversation, cid)
    if c is None or (c.person != user.username and not c.shared):
        raise HTTPException(404, "no such conversation")
    return conv_json(c, full=True)


@router.post("/conversations/{cid}/share")
def share(cid: int, session: Session = Depends(get_session), user: User = Depends(current_user)):
    c = session.get(Conversation, cid)
    if c is None or c.person != user.username:
        raise HTTPException(404, "no such conversation")
    c.shared = True
    session.commit()
    return conv_json(c)
