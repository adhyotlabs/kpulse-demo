"""Settings › Connections and Settings › Data sources."""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from pydantic import BaseModel

from kpulse import connectors, sources
from kpulse.auth import User, current_user, require_admin
import json

from sqlalchemy import func, select

from kpulse.db import Record, Run, SourceSetting, get_session
from kpulse.sources import interval, last_runs, run_source, utc

router = APIRouter(prefix="/api")

# Tools the prototype doesn't read yet: shown on Connections so people know they're coming
NOT_CONNECTED = [("Grafana", "Service health, error rates"), ("GoAlert", "Who's on call, pages"),
                 ("Status page", "Uptime, incidents"), ("Wiki", "Team pages and runbooks, for Playground")]


def run_json(r: Run | None) -> dict | None:
    if r is None:
        return None
    return {"id": r.id, "source": r.source, "started_at": utc(r.started_at), "finished_at": utc(r.finished_at),
            "ok": r.ok, "rows": r.rows, "error": r.error, "log": r.log}


@router.get("/sources")
def list_sources(session: Session = Depends(get_session), _: User = Depends(current_user)):
    out = []
    for name, src in sources.SOURCES.items():
        hist = last_runs(session, name)
        last = hist[0] if hist else None
        st = session.get(SourceSetting, name)
        every = interval(session, name)
        out.append({"name": name, "label": src.label, "tool": src.tool, "every_minutes": every,
                    "default_minutes": src.every_minutes, "hidden": st.hidden if st else [],
                    "last_run": run_json(last), "history": [run_json(r) for r in hist],
                    "next_at": utc(last.started_at) + timedelta(minutes=every) if last and every else None})
    return out


ROWS_SHOWN = 100


def cell(v):
    """One table cell: scalars as they are, lists and objects as short JSON."""
    if isinstance(v, (dict, list)):
        v = json.dumps(v, default=str)
    return v if not isinstance(v, str) or len(v) <= 200 else v[:200] + "…"


@router.get("/sources/{name}/records")
def source_records(name: str, session: Session = Depends(get_session), _: User = Depends(current_user)):
    """What a source has copied in: per kind, the columns and the newest rows (Data sources › rows)."""
    if name not in sources.SOURCES:
        raise HTTPException(404, "no such data source")
    out = []
    for kind, n in session.execute(select(Record.kind, func.count()).where(Record.source == name).group_by(Record.kind).order_by(Record.kind)):
        recs = session.scalars(select(Record).where(Record.source == name, Record.kind == kind)
                               .order_by(Record.synced_at.desc(), Record.id).limit(ROWS_SHOWN)).all()
        cols = list(dict.fromkeys(k for r in recs for k in r.data))
        out.append({"kind": kind, "count": n, "columns": cols, "rows": [[cell(r.data.get(c)) for c in cols] for r in recs]})
    return out


@router.post("/sources/{name}/run")
def run_now(name: str, session: Session = Depends(get_session), _: User = Depends(require_admin)):
    if name not in sources.SOURCES:
        raise HTTPException(404, "no such data source")
    connectors.new_cycle()  # "Run now" always reads fresh
    return run_json(run_source(session, name))


class Settings(BaseModel):
    every_minutes: int | None = None  # None = back to the default, 0 = manual (only Run now)
    hidden: list[str] = []


@router.put("/sources/{name}/settings")
def save_settings(name: str, body: Settings, session: Session = Depends(get_session), _: User = Depends(require_admin)):
    if name not in sources.SOURCES:
        raise HTTPException(404, "no such data source")
    if body.every_minutes is not None and body.every_minutes != 0 and not 5 <= body.every_minutes <= 60 * 24 * 30:
        raise HTTPException(422, "every_minutes must be 0 (manual) or between 5 minutes and 30 days")
    st = session.get(SourceSetting, name) or SourceSetting(source=name)
    st.every_minutes, st.hidden = body.every_minutes, body.hidden
    session.add(st)
    session.commit()
    return {"every_minutes": interval(session, name), "hidden": st.hidden}


@router.get("/connections")
def connections(session: Session = Depends(get_session), _: User = Depends(current_user)):
    by_tool: dict[str, dict] = {}
    for name, src in sources.SOURCES.items():
        last = (last_runs(session, name, 1) or [None])[0]
        c = by_tool.setdefault(src.tool, {"tool": src.tool, "reads": [], "status": "connected", "last_synced": None})
        c["reads"].append(src.label)
        if last is None:
            c["status"] = "not_run" if c["status"] == "connected" else c["status"]
        elif not last.ok:
            c["status"] = "failing"
        elif last.ok and (c["last_synced"] is None or utc(last.finished_at) > c["last_synced"]):
            c["last_synced"] = utc(last.finished_at)
    return list(by_tool.values()) + [{"tool": t, "reads": [r], "status": "not_connected", "last_synced": None}
                                     for t, r in NOT_CONNECTED]
