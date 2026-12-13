"""Themes (a quarter's objectives) and initiatives (their key results), read live from Plane's PLAN project:
`theme:2027-Q1-4` holds initiatives `kr:2027-Q1-4-2`, which hold epics. Plane has no target/current/unit or
owner status, so progress comes from the initiative's epics and tickets."""
from collections import Counter
from datetime import date

from sqlalchemy import delete
from sqlalchemy.orm import Session

from kpulse.db import Record, records, upsert
from kpulse.sources import Source, register
from kpulse.sources import plane


def quarter_dates(key: str) -> tuple[str, str]:
    y, n = int(key[:4]), int(key[-1])
    end = date(y + (n == 4), n * 3 % 12 + 1, 1)
    return date(y, n * 3 - 2, 1).isoformat(), date.fromordinal(end.toordinal() - 1).isoformat()


def build(plan: list[dict], today: date, people: list[dict], team_epics: list[dict] | None = None) -> tuple[list[dict], list[dict], dict]:
    ext = lambda i: i.get("external_id") or ""  # noqa: E731
    by_id = {i["id"]: i for i in plan}
    themes = {ext(i)[6:]: i for i in plan if ext(i).startswith("theme:")}
    krs = [i for i in plan if ext(i).startswith("kr:")]
    epics_of: dict[str, list[str]] = {}
    for e in [*plan, *(team_epics or [])]:  # an epic sits in PLAN or in its team's project; either way its parent is an initiative
        parent = ext(by_id.get(e.get("parent"), {}))
        if ext(e).startswith("epic:") and parent.startswith("kr:"):
            epics_of.setdefault(parent[3:], []).append(ext(e)[5:])
    inits = []
    for i in krs:
        k = ext(i)[3:]
        parent = ext(by_id.get(i.get("parent"), {}))
        # a quarter's theme is its parent; under a standing theme (stheme:) the quarter and theme come from the key
        tk = parent[6:] if parent.startswith("theme:") else k.rsplit("-", 1)[0]
        theme = themes.get(tk)
        par = by_id.get(i.get("parent"), {})  # the theme item it sits under in Plane: a quarter's theme or a standing theme
        owner = plane.person((i.get("assignees") or [None])[0])
        inits.append({"key": k, "quarter": k[:7], "theme": tk, "objective": theme["name"] if theme else (par.get("name") or tk), "theme_ext": ext(par) or None, "theme_title": par.get("name") or (theme["name"] if theme else tk), "owner": owner,
                      "text": i["name"], "short": None, "status": "done" if (i.get("state") or {}).get("group") == "completed" else None,
                      "state": (i.get("state") or {}).get("name"), "note": None, "target": None, "current": None, "unit": None, "epics": sorted(epics_of.get(k, []))})
    quarters = []
    for q in sorted({t[:7] for t in themes} | {i["quarter"] for i in inits}):
        start, end = quarter_dates(q)
        objectives = []
        for tk in sorted(t for t in themes if t[:7] == q):
            owners = Counter(i["owner"] for i in inits if i["theme"] == tk and i["owner"])
            objectives.append({"title": themes[tk]["name"], "owner": owners.most_common(1)[0][0] if owners else None, "theme": tk})
        quarters.append({"key": q, "name": f"Q{q[-1]}", "start": start, "end": end, "objectives": objectives,
                         "state": "done" if end < today.isoformat() else "in_progress" if start <= today.isoformat() else "planned"})
    managers: dict[str, Counter] = {}
    for p in people:
        if p.get("team") and p.get("manager"):
            managers.setdefault(p["team"], Counter())[p["manager"]] += 1
    roles = {t: {"em": c.most_common(1)[0][0], "pm": None, "dev_lead": None, "qa_lead": None} for t, c in managers.items()}
    return quarters, inits, roles


def fetch(session: Session) -> int:
    with plane.client() as c:
        projects = plane.get_all(c, "/projects/")
        plan = plane.plan_items(c, projects)
        team_epics = plane.team_epics(c, projects)
    quarters, inits, roles = build(plan, date.today(), records(session, "people", "person"), team_epics)
    for q in quarters:
        upsert(session, "planning", "quarter", q["key"], q)
    for i in inits:
        upsert(session, "planning", "initiative", i["key"], i)
    upsert(session, "planning", "team_roles", "all", roles)
    for kind, keep in (("quarter", {q["key"] for q in quarters}), ("initiative", {i["key"] for i in inits})):
        session.execute(delete(Record).where(Record.source == "planning", Record.kind == kind, Record.key.notin_(keep)))
    session.info["log"] = f"Plane PLAN: {len(quarters)} quarters, {len(inits)} initiatives"
    return len(inits)


register(Source("planning", "Themes and initiatives", "Plane", 15, fetch))
