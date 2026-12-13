"""Tickets, sprints and epics, read live from Plane (its API is the only input; nothing comes from files).
Sprints are Plane cycles, an epic is a PLAN item whose id starts `epic:`, a ticket's epic is its parent item."""
import html
import re
from collections import Counter

from sqlalchemy import delete
from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.connectors import connect
from kpulse.db import Record, upsert
from kpulse.sources import Source, register

NAMED = {"in review": "in_review", "in qa": "in_qa", "blocked": "blocked", "in progress": "in_progress"}
GROUPS = {"backlog": "todo", "unstarted": "todo", "started": "in_progress", "completed": "done", "cancelled": "done"}
NOT_WORK = {"PLAN", "DEMO", "NEXT", "KPAL"}  # PLAN is the roadmap (read by `planning`); DEMO and the archives hold no real work


def status_of(state: dict) -> str:
    return NAMED.get((state.get("name") or "").lower()) or GROUPS.get(state.get("group"), "todo")


def person(who) -> str | None:
    if isinstance(who, dict):
        return who.get("display_name") or (who.get("email") or "").split("@")[0].replace(".", "-")
    return who


def type_of(labels: list[str]) -> str:
    return "Bug" if "bug" in labels else "Doc" if "docs" in labels else "Story" if "feature" in labels else "Task"


def estimate_of(issue: dict) -> int | None:
    ep = issue.get("estimate_point")
    v = ep.get("value") if isinstance(ep, dict) else issue.get("point")
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def ticket_from_issue(team: str, issue: dict) -> dict:
    labels = [x.get("name") for x in issue.get("labels") or [] if isinstance(x, dict)]
    return {"key": f"{team}-{issue['sequence_id']}", "team": team, "title": issue["name"], "status": status_of(issue.get("state") or {}),
            "assignee": person((issue.get("assignees") or [None])[0]), "priority": issue.get("priority"),
            "updated": issue.get("updated_at"), "created": issue.get("created_at"), "labels": labels, "type": type_of(labels),
            "estimate": estimate_of(issue), "external_id": issue.get("external_id")}


def team_in(html_text: str | None) -> str | None:
    """A new epic has no tickets to say which team it belongs to, so its description says: "Team: SCAN"."""
    m = re.search(r"Team:\s*([A-Z]{2,8})\b", html.unescape(re.sub(r"<[^>]+>", " ", html_text or "")))
    return m[1] if m else None


def get_all(c, path: str, **params) -> list[dict]:
    """Every row of a Plane list, page after page. A project this key can't read (403/404) gives nothing."""
    base = f"{settings.plane_url}/api/v1/workspaces/{settings.plane_workspace}"
    out, cursor = [], None
    while True:
        resp = c.get(base + path, params={**params, "per_page": 100, **({"cursor": cursor} if cursor else {})})
        if resp.status_code in (403, 404):
            return out
        page = resp.raise_for_status().json()
        if isinstance(page, list):
            return out + page
        out += page.get("results", [])
        if not page.get("next_page_results"):
            return out
        cursor = page["next_cursor"]


def client():
    if not settings.plane_api_key:
        raise RuntimeError("no Plane API key (set KPULSE_PLANE_API_KEY)")
    return connect("plane", {"X-API-Key": settings.plane_api_key})


def plan_items(c, projects: list[dict]) -> list[dict]:
    """The roadmap: every item of the PLAN project (themes, initiatives, epics)."""
    plan = next((p for p in projects if p["identifier"] == "PLAN"), None)
    return get_all(c, f"/projects/{plan['id']}/issues/", expand="state,assignees") if plan else []


def sprint_key(name: str) -> str:
    m = re.search(r"\d+", name or "")
    return f"S{m[0]}" if m else re.sub(r"\W+", "-", name or "").strip("-")


def is_epic(issue: dict) -> bool:
    return (issue.get("external_id") or "").startswith("epic:")


def team_issues(c, p: dict) -> list[dict]:
    """Everything in one team's project: its tickets, and any epics the team owns (same request every time, so the call is shared within a sync cycle)."""
    return get_all(c, f"/projects/{p['id']}/issues/", expand="state,assignees,labels,estimate_point")


def team_epics(c, projects: list[dict]) -> list[dict]:
    """Epics that live in a team's project rather than in PLAN; the team is the project. Returned with the project's identifier."""
    return [{**i, "_team": p["identifier"]} for p in projects if p["identifier"] not in NOT_WORK for i in team_issues(c, p) if is_epic(i)]


def prune(session: Session, kind: str, keep: set[str]) -> None:
    session.execute(delete(Record).where(Record.source == "plane", Record.kind == kind, Record.key.notin_(keep)))


def fetch(session: Session) -> int:
    with client() as c:
        projects = get_all(c, "/projects/")
        plan = plan_items(c, projects)
        by_id = {i["id"]: i for i in plan}
        epic_key = {i["id"]: i["external_id"][5:] for i in plan if (i.get("external_id") or "").startswith("epic:")}
        tickets, sprints, epic_teams, raw, own_epics = {}, {}, {}, [], []
        for p in projects:
            if p["identifier"] in NOT_WORK:
                continue
            sprint_of = {}
            for cy in sorted(get_all(c, f"/projects/{p['id']}/cycles/"), key=lambda x: x.get("start_date") or ""):
                key = sprint_key(cy["name"])
                sprints.setdefault(key, {"key": key, "name": cy["name"], "start": (cy.get("start_date") or "")[:10],
                                         "end": (cy.get("end_date") or "")[:10],
                                         "goal": html.unescape(re.sub(r"<[^>]+>", " ", cy.get("description") or "")).strip()})
                if cy.get("total_issues"):
                    for i in get_all(c, f"/projects/{p['id']}/cycles/{cy['id']}/cycle-issues/"):
                        sprint_of[i["id"]] = key  # a ticket carried over sits in its latest sprint
            for issue in team_issues(c, p):
                if is_epic(issue):  # an epic the team owns: it is an epic, not a ticket
                    own_epics.append((p["identifier"], issue))
                    epic_key[issue["id"]] = issue["external_id"][5:]
                else:
                    raw.append((p["identifier"], issue, sprint_of.get(issue["id"])))
    for ident, issue, sprint in raw:  # tickets last, so a ticket's epic is found whichever project the epic is in
        t = ticket_from_issue(ident, issue)
        t["sprint"], t["epic"] = sprint, epic_key.get(issue.get("parent"))
        tickets[t["key"]] = t
        if t["epic"]:
            epic_teams.setdefault(t["epic"], Counter())[ident] += 1
    for k, t in tickets.items():
        upsert(session, "plane", "ticket", k, t)
    for k, s in sprints.items():
        upsert(session, "plane", "sprint", k, s)
    epics = {}
    for i in plan:
        ext = i.get("external_id") or ""
        if not ext.startswith("epic:"):
            continue
        kr = by_id.get(i.get("parent"), {}).get("external_id") or ""
        k = ext[5:]
        epics[k] = {"key": k, "team": (epic_teams.get(k) or Counter({team_in(i.get("description_html")): 0})).most_common(1)[0][0], "name": i["name"],
                    "lead": person((i.get("assignees") or [None])[0]), "start": i.get("start_date"), "end": i.get("target_date"),
                    "quarter": kr[3:10] if kr.startswith("kr:") else None, "initiative": kr[3:] if kr.startswith("kr:") else None}
        upsert(session, "plane", "epic", k, epics[k])
    for ident, i in own_epics:
        kr = by_id.get(i.get("parent"), {}).get("external_id") or ""
        k = i["external_id"][5:]
        epics[k] = {"key": k, "team": ident, "name": i["name"], "lead": person((i.get("assignees") or [None])[0]),
                    "start": i.get("start_date"), "end": i.get("target_date"),
                    "quarter": kr[3:10] if kr.startswith("kr:") else None, "initiative": kr[3:] if kr.startswith("kr:") else None}
        upsert(session, "plane", "epic", k, epics[k])
    prune(session, "ticket", set(tickets))
    prune(session, "sprint", set(sprints))
    prune(session, "epic", set(epics))
    prune(session, "linkcheck", set())  # the file-vs-Plane check is gone: Plane is the only source now
    links = {i["external_id"]: {"key": f"PLAN-{i['sequence_id']}"} for i in plan if (i.get("external_id") or "").split(":")[0] in ("theme", "stheme", "kr", "epic")}
    for ident, i in own_epics:  # the link to an epic in a team's project is that project's own key, e.g. SCAN-29
        links[i["external_id"]] = {"key": f"{ident}-{i['sequence_id']}"}
    for ext, v in links.items():
        upsert(session, "plane", "planlink", ext, v)
    prune(session, "planlink", set(links))
    session.info["log"] = f"Plane: {len(tickets)} tickets, {len(sprints)} sprints, {len(epics)} epics"
    return len(tickets)


register(Source("plane", "Tickets, sprints and epics", "Plane", 15, fetch))
