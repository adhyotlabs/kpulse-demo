"""Data sources: each one copies a tool's data into `records`, on its own interval (Settings › Data sources)."""
import re
import traceback
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.db import Run, SourceSetting, now


@dataclass
class Source:
    name: str
    label: str
    tool: str
    every_minutes: int
    fetch: Callable[[Session], int]  # upserts records, returns how many


RETRY_MINUTES = 5  # a failed source tries again soon, not after its whole interval (a daily one would stay empty a day)
SOURCES: dict[str, Source] = {}  # filled by register() in each source module


def public_url(url: str | None) -> str | None:
    """Gitea builds links from its own address, which on prod is the internal one (http://kpal-gitea:3000). People click these, so use the public one."""
    return re.sub(r"^https?://[^/]+", settings.gitea_public_url.rstrip("/"), url) if url else url


def register(src: Source) -> None:
    SOURCES[src.name] = src


def utc(t: datetime | None) -> datetime | None:
    return t if t is None or t.tzinfo else t.replace(tzinfo=timezone.utc)  # SQLite drops the zone


def interval(session: Session, name: str) -> int:
    """Minutes between runs: the admin's choice if there is one, else the source's own."""
    st = session.get(SourceSetting, name)
    return st.every_minutes if st and st.every_minutes is not None else SOURCES[name].every_minutes  # 0 = manual: only "Run now"


def run_source(session: Session, name: str) -> Run:
    """Run one source. Never raises: a failure is recorded on the run and the last good records stay."""
    run = Run(source=name, started_at=now(), ok=False)
    try:
        run.rows = SOURCES[name].fetch(session)
        run.ok = True
        note = session.info.pop("log", "")  # a source may add a line (e.g. which Plane links it could confirm)
        run.log = f"done   {run.rows} rows" + (f"\n{note}" if note else "")
    except Exception as e:  # any tool failure: keep going, keep last good data
        session.rollback()
        run.error = f"{type(e).__name__}: {e}"[:500]
        run.log = traceback.format_exc(limit=3)[-2000:]
    run.finished_at = now()
    session.add(run)
    session.commit()
    return run


def last_runs(session: Session, name: str, n: int = 12) -> list[Run]:
    return list(session.scalars(select(Run).where(Run.source == name).order_by(Run.started_at.desc()).limit(n)))


def due(session: Session, at: datetime) -> list[str]:
    out = []
    for name in SOURCES:
        last = last_runs(session, name, 1)
        every = interval(session, name)
        if every == 0:
            continue
        wait = every if not last or last[0].ok else min(every, RETRY_MINUTES)
        if not last or utc(last[0].started_at) <= at - timedelta(minutes=wait):
            out.append(name)
    return out
