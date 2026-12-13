"""KPulse's own tables. Light on purpose: every data source writes generic rows to `records`;
pages shape them in views.py. Add per-entity tables only once the UI settles."""
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, Integer, String, Text, UniqueConstraint, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from kpulse.config import settings


def now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Record(Base):
    __tablename__ = "records"
    __table_args__ = (UniqueConstraint("source", "kind", "key"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    source: Mapped[str] = mapped_column(String(40))
    kind: Mapped[str] = mapped_column(String(40))
    key: Mapped[str] = mapped_column(String(200))
    data: Mapped[dict] = mapped_column(JSON)
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SourceSetting(Base):
    """What an admin changed on a data source (Data sources › Configure). No row = the defaults in the code."""
    __tablename__ = "source_settings"
    source: Mapped[str] = mapped_column(String(40), primary_key=True)
    every_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    hidden: Mapped[list] = mapped_column(JSON, default=list)  # "kind.column" the rows view leaves out


class Run(Base):
    __tablename__ = "runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    source: Mapped[str] = mapped_column(String(40), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ok: Mapped[bool] = mapped_column(Boolean, default=False)
    rows: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(Text)
    log: Mapped[str] = mapped_column(Text, default="")


class Update(Base):
    __tablename__ = "updates"
    id: Mapped[int] = mapped_column(primary_key=True)
    person: Mapped[str] = mapped_column(String(80), index=True)
    team: Mapped[str] = mapped_column(String(40))
    done: Mapped[str] = mapped_column(Text, default="")
    next: Mapped[str] = mapped_column(Text, default="")
    blocked: Mapped[str] = mapped_column(Text, default="")
    posted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    posted_ok: Mapped[bool] = mapped_column(Boolean, default=False)


class Conversation(Base):
    __tablename__ = "conversations"
    id: Mapped[int] = mapped_column(primary_key=True)
    person: Mapped[str] = mapped_column(String(80), index=True)
    title: Mapped[str] = mapped_column(String(200))
    shared: Mapped[bool] = mapped_column(Boolean, default=False)
    messages: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AiUsage(Base):
    __tablename__ = "ai_usage"
    id: Mapped[int] = mapped_column(primary_key=True)
    person: Mapped[str] = mapped_column(String(80), index=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    usd: Mapped[float] = mapped_column(Float, default=0)


class Comment(Base):
    """A note left on the running app (Comment mode). Claude reads the open ones and fixes them."""
    __tablename__ = "comments"
    id: Mapped[int] = mapped_column(primary_key=True)
    person: Mapped[str] = mapped_column(String(80))
    app: Mapped[str] = mapped_column(String(40), default="KPulse", server_default="KPulse")  # which Kpal page: KPulse, Kpal app, Launcher...
    page: Mapped[str] = mapped_column(String(200), index=True)  # the route, e.g. /initiatives
    selector: Mapped[str] = mapped_column(Text, default="")  # CSS path to the element clicked
    element_text: Mapped[str] = mapped_column(Text, default="")
    text: Mapped[str] = mapped_column(Text)
    viewport_w: Mapped[int] = mapped_column(Integer, default=0)
    viewport_h: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(10), default="open", index=True)  # open | fixed
    fix_note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    fixed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

class SavedQuery(Base):
    """A person's saved filter on the Initiatives page: AND of {field, op, value} conditions."""
    __tablename__ = "saved_queries"
    __table_args__ = (UniqueConstraint("person", "name"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    person: Mapped[str] = mapped_column(String(80), index=True)
    name: Mapped[str] = mapped_column(String(60))
    conditions: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class DashboardNote(Base):
    """The Notes widget on a dashboard: short comments anyone can add, the author (or an admin) can remove."""
    __tablename__ = "dashboard_notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    dashboard: Mapped[str] = mapped_column(String(40), index=True)
    person: Mapped[str] = mapped_column(String(80))
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class ActionItem(Base):
    """My Status > Action items: something for one person to do, added by them or by anyone else."""
    __tablename__ = "action_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    person: Mapped[str] = mapped_column(String(80), index=True)  # who it is for
    text: Mapped[str] = mapped_column(Text)
    created_by: Mapped[str] = mapped_column(String(80))
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

class Blocker(Base):
    """What a blocked ticket is blocked by. Plane has no blocker data for our tickets, so people record it here; one note per ticket."""
    __tablename__ = "blockers"
    ticket: Mapped[str] = mapped_column(String(40), primary_key=True)
    text: Mapped[str] = mapped_column(Text)
    by: Mapped[str] = mapped_column(String(80))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(engine)


def get_session():
    with SessionLocal() as s:
        yield s


def create_all() -> None:
    # ponytail: create_all, no migrations; add Alembic once the schema settles after the UI redesign
    Base.metadata.create_all(engine)
    ensure_columns(engine)


def ensure_columns(eng) -> None:
    """create_all never alters a table that exists, so a column added later is added here (once, safe to repeat)."""
    from sqlalchemy import inspect, text
    if "app" not in {c["name"] for c in inspect(eng).get_columns("comments")}:
        with eng.begin() as conn:
            conn.execute(text("ALTER TABLE comments ADD COLUMN app VARCHAR(40) NOT NULL DEFAULT 'KPulse'"))


def upsert(session: Session, source: str, kind: str, key: str, data: dict) -> None:
    row = session.scalar(select(Record).where(Record.source == source, Record.kind == kind, Record.key == key))
    if row is None:
        session.add(Record(source=source, kind=kind, key=key, data=data, synced_at=now()))
    else:
        row.data, row.synced_at = data, now()
    session.flush()  # the caller commits (run_source commits once per run)


def records(session: Session, source: str, kind: str) -> list[dict]:
    return [r.data for r in session.scalars(
        select(Record).where(Record.source == source, Record.kind == kind).order_by(Record.key))]
