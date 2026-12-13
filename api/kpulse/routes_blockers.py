"""My Status > Blocked by: record what is stopping a ticket. Anyone can write it (everything is visible for now); one note per ticket."""
import re

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from kpulse.auth import User, current_user
from kpulse.db import Blocker, get_session, now
from kpulse.sources import utc

router = APIRouter(prefix="/api")
KEY = re.compile(r"^[A-Za-z]{2,8}-\d+$")

class BlockerIn(BaseModel):
    text: str = Field(max_length=300)

def check(ticket: str) -> str:
    if not KEY.match(ticket):
        raise HTTPException(422, "that is not a ticket key")
    return ticket.upper()

@router.put("/blockers/{ticket}")
def set_blocker(ticket: str, body: BlockerIn, session: Session = Depends(get_session), user: User = Depends(current_user)):
    ticket, text = check(ticket), body.text.strip()
    if not text:
        raise HTTPException(422, "say what is blocking it")
    b = session.get(Blocker, ticket) or Blocker(ticket=ticket)
    b.text, b.by, b.at = text, user.username, now()
    session.add(b)
    session.commit()
    return {"ticket": ticket, "text": b.text, "by": b.by, "at": utc(b.at)}

@router.delete("/blockers/{ticket}", status_code=204)
def clear_blocker(ticket: str, session: Session = Depends(get_session), user: User = Depends(current_user)):
    b = session.get(Blocker, check(ticket))
    if b:
        session.delete(b)
        session.commit()
    return Response(status_code=204)
