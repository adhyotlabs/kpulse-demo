"""Dashboards › Notes widget: short notes everyone can read; the author (or an admin) can remove their own."""
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from kpulse.auth import User, current_user
from kpulse.db import DashboardNote, get_session
from kpulse.sources import utc

router = APIRouter(prefix="/api")

class NoteIn(BaseModel):
    dashboard: str = Field(default="main", max_length=40)
    text: str = Field(max_length=2000)

def out(n: DashboardNote) -> dict:
    return {"id": n.id, "dashboard": n.dashboard, "person": n.person, "text": n.text, "at": utc(n.created_at)}

@router.get("/notes")
def list_notes(dashboard: str = "main", session: Session = Depends(get_session), user: User = Depends(current_user)):
    return [out(n) for n in session.query(DashboardNote).filter_by(dashboard=dashboard).order_by(DashboardNote.id.desc())]

@router.post("/notes", status_code=201)
def add_note(body: NoteIn, session: Session = Depends(get_session), user: User = Depends(current_user)):
    if not body.text.strip():
        raise HTTPException(422, "write the note")
    n = DashboardNote(dashboard=body.dashboard, person=user.username, text=body.text.strip())
    session.add(n)
    session.commit()
    return out(n)

@router.delete("/notes/{nid}", status_code=204)
def delete_note(nid: int, session: Session = Depends(get_session), user: User = Depends(current_user)):
    n = session.get(DashboardNote, nid)
    if not n:
        raise HTTPException(404, "no such note")
    if n.person != user.username and not user.is_admin:
        raise HTTPException(403, "only the author or an admin can remove a note")
    session.delete(n)
    session.commit()
    return Response(status_code=204)
