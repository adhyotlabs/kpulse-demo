"""People: who's who. Only these fields are kept, whatever the files hold (nothing from pay or leave)."""
import json

from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.db import upsert
from kpulse.sources import Source, register
from kpulse.sources.dates import shift


def people_from(staff: dict, cast: list[dict]) -> list[dict]:
    by_id = {c["id"]: c for c in cast}
    return [{"username": u, "name": by_id.get(u, {}).get("name", u), "title": s.get("title"),
             "team": by_id.get(u, {}).get("team"), "manager": s.get("manager"), "company": s.get("company"),
             "joined": shift(s.get("joined"))} for u, s in sorted(staff.items())]


def fetch(session: Session) -> int:
    staff = json.loads(settings.staff_json.read_text())
    cast = json.loads(settings.cast_json.read_text())["characters"]
    rows = people_from(staff, cast)
    for p in rows:
        upsert(session, "people", "person", p["username"], p)
    return len(rows)


# ponytail: reads Horilla's source files (staff.json + the cast); switch to Horilla's API when HR edits people there
register(Source("people", "People, teams and managers", "Horilla", 1440, fetch))
