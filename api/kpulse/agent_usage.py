"""The Automation page's agent-usage widget: tokens from the run-initiative job's usage lines."""
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

LIMIT = 50  # the job starts no new session once the current one reaches this percent


def _tokens(r: dict) -> int:
    t = r.get("tokens") or {}
    return sum(t.get(k) or 0 for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens"))


def _split(rows: list[dict], key: str) -> list[dict]:
    tot, n = defaultdict(int), defaultdict(int)
    for r in rows:
        k = r.get(key) or "unknown"
        tot[k] += _tokens(r)
        n[k] += 1
    return [{key: k, "tokens": tot[k], "sessions": n[k]} for k in sorted(tot, key=lambda k: -tot[k])]


def agent_usage(rows: list[dict], today: date) -> dict:
    def when(r):
        try:
            d = datetime.fromisoformat(r["at"])
        except (KeyError, TypeError, ValueError):
            return None
        return d.astimezone(timezone.utc) if d.tzinfo else d.replace(tzinfo=timezone.utc)
    rows = sorted((r for r in rows if when(r)), key=when, reverse=True)  # newest first; rows without a readable time are dropped
    day = lambda r: when(r).date()  # noqa: E731
    week = [r for r in rows if today - timedelta(days=6) <= day(r) <= today]
    pct = lambda k: next((r[k] for r in rows if r.get(k) is not None), None)  # noqa: E731  newest row that has one; None = unknown
    return {"today_tokens": sum(_tokens(r) for r in rows if day(r) == today), "week_tokens": sum(map(_tokens, week)),
            "total_tokens": sum(map(_tokens, rows)), "session_pct": pct("session_pct"), "week_pct": pct("week_pct"),
            "limit": LIMIT, "by_character": _split(rows, "character"), "by_ticket": _split(rows, "ticket"),
            "latest": [{**{k: r.get(k) for k in ("at", "character", "ticket", "pr")}, "character": r.get("character") or "unknown", "ticket": r.get("ticket") or "unknown"} for r in rows[:10]]}
