"""Content dates are written against the reference day 0 (Mon 7 Dec); a lab moves them by whole weeks.
Same rule as workshop/story/when.py (repeated here: the KPulse image doesn't carry workshop/)."""
import re
from datetime import date, datetime, timedelta

from kpulse.config import settings

REF_DAY0 = date(2026, 12, 7)
TOKEN = re.compile(r"\{d:(\d{4}-\d\d-\d\d)\}")


def offset() -> timedelta:
    want = date.fromisoformat(settings.day0 or REF_DAY0.isoformat())
    return (want - timedelta(days=want.weekday())) - REF_DAY0


def shift(s: str | None) -> str | None:
    if not s:
        return s
    return ((date if len(s) == 10 else datetime).fromisoformat(s) + offset()).isoformat()


def render(text: str | None) -> str | None:
    """{d:2026-12-04} -> 'Fri 4 Dec' (moved to this lab)."""
    if not text:
        return text
    return TOKEN.sub(lambda m: (date.fromisoformat(m[1]) + offset()).strftime("%a %-d %b"), text)
