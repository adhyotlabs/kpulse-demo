"""Initiatives page: each person's saved queries (filters). The default query lives in the UI, not here."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from kpulse.auth import User, current_user
from kpulse.db import SavedQuery, get_session

router = APIRouter(prefix="/api")

class Condition(BaseModel):
    field: Literal["quarter", "theme", "team", "em", "pm", "dev_lead", "qa_lead", "owner", "status", "text"]
    op: Literal["is", "is_not"]
    value: str = Field(max_length=120)

class QueryIn(BaseModel):
    name: str = Field(max_length=60)
    conditions: list[Condition] = Field(max_length=12)

def out(q: SavedQuery) -> dict:
    return {"id": q.id, "name": q.name, "conditions": q.conditions}

@router.get("/queries")
def list_queries(session: Session = Depends(get_session), user: User = Depends(current_user)):
    return [out(q) for q in session.query(SavedQuery).filter_by(person=user.username).order_by(SavedQuery.id)]

@router.post("/queries", status_code=201)
def save_query(body: QueryIn, session: Session = Depends(get_session), user: User = Depends(current_user)):
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "give the query a name")
    q = session.query(SavedQuery).filter_by(person=user.username, name=name).one_or_none() \
        or SavedQuery(person=user.username, name=name)
    q.conditions = [c.model_dump() for c in body.conditions]
    session.add(q)
    session.commit()
    return out(q)

@router.delete("/queries/{qid}", status_code=204)
def delete_query(qid: int, session: Session = Depends(get_session), user: User = Depends(current_user)):
    q = session.get(SavedQuery, qid)
    if not q or q.person != user.username:
        raise HTTPException(404, "no such query")
    session.delete(q)
    session.commit()
    return Response(status_code=204)
