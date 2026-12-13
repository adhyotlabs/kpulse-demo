"""Comment mode: anyone signed in leaves a note on any element; an admin (or Claude, via SRE) marks it fixed."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from kpulse.auth import User, current_user
from kpulse.db import Comment, get_session, now
from kpulse.sources import utc

router = APIRouter(prefix="/api")

class CommentIn(BaseModel):
    app: str = Field(default="KPulse", min_length=1, max_length=40)
    page: str = Field(max_length=200)
    selector: str = Field(default="", max_length=1000)
    element_text: str = Field(default="", max_length=300)
    text: str = Field(max_length=2000)
    viewport_w: int = 0
    viewport_h: int = 0

class CommentPatch(BaseModel):
    text: str | None = Field(default=None, max_length=2000)
    status: Literal["open", "fixed"] | None = None
    fix_note: str | None = Field(default=None, max_length=1000)

def out(c: Comment) -> dict:
    return {"id": c.id, "person": c.person, "app": c.app, "page": c.page, "selector": c.selector, "element_text": c.element_text,
            "text": c.text, "viewport": [c.viewport_w, c.viewport_h], "status": c.status, "fix_note": c.fix_note,
            "at": utc(c.created_at), "fixed_at": utc(c.fixed_at) if c.fixed_at else None}

@router.get("/comments")
def list_comments(status: str = "all", page: str | None = None, app: str | None = None, session: Session = Depends(get_session),
                  user: User = Depends(current_user)):
    q = session.query(Comment)
    if status in ("open", "fixed"):
        q = q.filter_by(status=status)
    if page:
        q = q.filter_by(page=page)
    if app:
        q = q.filter_by(app=app)
    return [out(c) for c in q.order_by(Comment.id)]

@router.post("/comments", status_code=201)
def add_comment(body: CommentIn, session: Session = Depends(get_session), user: User = Depends(current_user)):
    if not body.text.strip():
        raise HTTPException(422, "write the comment")
    if session.query(Comment).count() >= 500:  # demo: the page is public, so cap the table (ponytail: no per-IP rate limit)
        raise HTTPException(429, "the demo is full of comments")
    c = Comment(person=user.username, **{**body.model_dump(), "text": body.text.strip()})
    session.add(c)
    session.commit()
    return out(c)

def get_editable(session: Session, cid: int, user: User) -> Comment:
    """The author may change their own comment until it is fixed; an admin may change any."""
    c = session.get(Comment, cid)
    if not c:
        raise HTTPException(404, "no such comment")
    if not user.is_admin and (c.person != user.username or c.status != "open"):
        raise HTTPException(403, "only the author can change an open comment, or an admin")
    return c

@router.patch("/comments/{cid}")
def edit_comment(cid: int, body: CommentPatch, session: Session = Depends(get_session), user: User = Depends(current_user)):
    c = get_editable(session, cid, user)
    if (body.status is not None or body.fix_note is not None) and not user.is_admin:
        raise HTTPException(403, "only SRE can mark a comment fixed")
    if body.text is not None:
        if not body.text.strip():
            raise HTTPException(422, "write the comment")
        c.text = body.text.strip()
    if body.status is not None:
        c.status = body.status
        c.fixed_at = now() if body.status == "fixed" else None
        c.fix_note = (body.fix_note or "").strip() if body.status == "fixed" else ""
    session.commit()
    return out(c)

@router.delete("/comments/{cid}", status_code=204)
def delete_comment(cid: int, session: Session = Depends(get_session), user: User = Depends(current_user)):
    session.delete(get_editable(session, cid, user))
    session.commit()
    return Response(status_code=204)
