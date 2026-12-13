"""Agent usage: the run-initiative job appends one JSON line per character session to a file; each line becomes a record."""
import json
from pathlib import Path

from sqlalchemy import delete
from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.db import Record, upsert
from kpulse.sources import Source, register


def fetch(session: Session) -> int:
    p = Path(settings.agent_usage_path) if settings.agent_usage_path else None
    if not p or not p.is_file():
        return 0
    lines = p.read_text().splitlines()
    n = 0
    for i, x in enumerate(lines):  # keyed by line position; a bad or half-written line is skipped
        try:
            r = json.loads(x)
        except ValueError:
            continue
        if isinstance(r, dict):
            upsert(session, "agentusage", "usage", f"{i:08d}", r)
            n += 1
    # the file was truncated or replaced: drop what the old, longer file left behind
    session.execute(delete(Record).where(Record.source == "agentusage", Record.kind == "usage", Record.key >= f"{len(lines):08d}"))
    session.commit()
    return n


register(Source("agentusage", "Agent token usage", "Initiative job usage file", 60, fetch))
