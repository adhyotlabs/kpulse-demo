"""My Status > Action items. Anyone can add one for anyone; the person it is for, the one who added it, or an admin can change it."""
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from kpulse.auth import User, current_user
from kpulse.db import ActionItem, get_session, now
from kpulse.sources import utc

router = APIRouter(prefix="/api")

class ActionIn(BaseModel):
    person: str = Field(max_length=80)
    text: str = Field(max_length=500)

class ActionPatch(BaseModel):
    done: bool | None = None
    text: str | None = Field(default=None, max_length=500)

def out(a: ActionItem) -> dict:
    return {"id": a.id, "person": a.person, "text": a.text, "created_by": a.created_by, "done": a.done,
            "created_at": utc(a.created_at), "done_at": utc(a.done_at) if a.done_at else None}

def mine_to_change(session: Session, aid: int, user: User) -> ActionItem:
    a = session.get(ActionItem, aid)
    if not a:
        raise HTTPException(404, "no such action item")
    if not (user.is_admin or user.username in (a.person, a.created_by)):
        raise HTTPException(403, "only the person it is for, whoever added it, or an admin can change it")
    return a

@router.get("/actions")
def list_actions(person: str = "me", persons: str = "", session: Session = Depends(get_session), user: User = Depends(current_user)):
    who = user.username if person == "me" else person
    rows = session.query(ActionItem).filter(ActionItem.person.in_(persons.split(","))).all() if persons else session.query(ActionItem).filter_by(person=who).all()
    open_ = sorted((a for a in rows if not a.done), key=lambda a: a.id)
    done = sorted((a for a in rows if a.done), key=lambda a: a.done_at or a.created_at, reverse=True)
    return [out(a) for a in open_ + done]

@router.post("/actions", status_code=201)
def add_action(body: ActionIn, session: Session = Depends(get_session), user: User = Depends(current_user)):
    text, person = body.text.strip(), body.person.strip()
    if not text or not person:
        raise HTTPException(422, "say who it is for and what to do")
    a = ActionItem(person=user.username if person == "me" else person, text=text, created_by=user.username)
    session.add(a)
    session.commit()
    return out(a)

@router.patch("/actions/{aid}")
def change_action(aid: int, body: ActionPatch, session: Session = Depends(get_session), user: User = Depends(current_user)):
    a = mine_to_change(session, aid, user)
    if body.text is not None:
        if not body.text.strip():
            raise HTTPException(422, "write what to do")
        a.text = body.text.strip()
    if body.done is not None and body.done != a.done:
        a.done, a.done_at = body.done, (now() if body.done else None)
    session.commit()
    return out(a)

@router.delete("/actions/{aid}", status_code=204)
def delete_action(aid: int, session: Session = Depends(get_session), user: User = Depends(current_user)):
    session.delete(mine_to_change(session, aid, user))
    session.commit()
    return Response(status_code=204)
