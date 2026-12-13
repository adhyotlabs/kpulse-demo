"""Pick-up order from the run-initiative job's queue.json (next to its usage file): each ticket that is in it gets
its wave and rank, and the list comes back in rank order. Everything else about a ticket stays KPulse's own."""
import json
from pathlib import Path


def with_waves(tickets: list[dict], usage_path: str) -> list[dict]:
    if not usage_path:
        return tickets
    try:
        q = json.loads((Path(usage_path).parent / "queue.json").read_text())["tickets"]
        ranked = [{**t, "wave": q[t["key"]]["wave"], "rank": q[t["key"]]["rank"]} if t["key"] in q else t for t in tickets]
        return sorted(ranked, key=lambda t: t.get("rank") or len(q) + 1)  # unranked keep their order, at the end
    except (OSError, ValueError, KeyError, TypeError, AttributeError):  # a missing or bad file: no waves
        return tickets
