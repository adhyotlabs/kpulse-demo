"""One endpoint per page; each calls one function in views.py."""
import re
from collections import Counter
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from kpulse import views
from kpulse.agent_usage import agent_usage
from kpulse.exec_extra import cloud_costs, exec_extra, person_automation, person_checks, teams_under
from kpulse.work_queue import with_waves
from kpulse.config import settings
from kpulse.auth import User, current_user
from kpulse.db import Blocker, Record, Update, get_session, records
from kpulse.sources import utc
from kpulse.sources.deploys import PROD_SERVICES
router = APIRouter(prefix="/api", dependencies=[Depends(current_user)])


def synced_at(session: Session, *sources: str):
    """The oldest sync among the sources a page uses ("synced N min ago")."""
    latest = (select(Record.source, func.max(Record.synced_at).label("t"))
              .where(Record.source.in_(sources)).group_by(Record.source).subquery())
    return utc(session.scalar(select(func.min(latest.c.t))))


def today() -> date:
    return date.fromisoformat(settings.demo_today) if settings.demo_today else date.today()


def plane_base() -> str:
    return f"{settings.plane_public_url}/{settings.plane_workspace}"

def release_links(session: Session) -> dict:
    """PLAN-n -> the links in that initiative's release doc (wiki)."""
    return {r.key: r.data["links"] for r in session.scalars(select(Record).where(Record.source == "outline", Record.kind == "release"))}

def release_flow(session: Session, item: dict) -> str | None:
    """The initiative's sequence diagram (Mermaid text), from its design doc."""
    if item.get("kind") != "initiative" or not item.get("plan_key"):
        return None
    r = session.scalar(select(Record).where(Record.source == "outline", Record.kind == "release", Record.key == item["plan_key"]))
    return r.data.get("flow") if r else None

def plan_links(session: Session) -> dict:
    return {r.key: r.data["key"] for r in session.scalars(select(Record).where(Record.source == "plane", Record.kind == "planlink"))}

@router.get("/initiatives")
def initiatives(session: Session = Depends(get_session)):
    roles = next(iter(records(session, "planning", "team_roles")), {})
    out = views.initiatives_table(records(session, "planning", "quarter"), records(session, "planning", "initiative"),
                                  records(session, "plane", "epic"), records(session, "plane", "ticket"),
                                  records(session, "people", "person"), roles, today(), plan_links(session))
    return {**out, "plane": plane_base(), "synced_at": synced_at(session, "planning", "plane")}

@router.get("/plane")
def plane():
    return {"url": plane_base()}

@router.get("/dashboard")
def dashboard(session: Session = Depends(get_session)):
    out = views.dashboard(records(session, "planning", "quarter"), records(session, "planning", "initiative"),
                          records(session, "plane", "epic"), records(session, "plane", "ticket"), today(), plan_links(session))
    return {**out, "plane": plane_base(), "synced_at": synced_at(session, "planning", "plane")}

def automation_of(session: Session, director: str = "", em: str = "", team: str = "") -> dict:
    return views.automation(records(session, "qa", "run"), records(session, "qa", "test"), records(session, "gitea", "pr"), records(session, "gitea", "commit"),
                            records(session, "people", "person"), records(session, "deploys", "deploy"), records(session, "jobs", "job"), today(), director, em, team)

@router.get("/automation")
def automation(director: str = "", em: str = "", team: str = "", session: Session = Depends(get_session)):
    people = records(session, "people", "person")
    out = automation_of(session, director, em, team)
    return {**out, "agents": agent_usage(records(session, "agentusage", "usage"), today()), "aws": cloud_costs(records(session, "cloud", "cost"), today()),
            "prod_services": list(PROD_SERVICES), "gitea": settings.gitea_public_url, "org": views.org_tree(people), "synced_at": synced_at(session, "qa", "gitea", "deploys", "jobs")}

def blockers_of(session: Session) -> dict:
    return {b.ticket: {"text": b.text, "by": b.by, "at": utc(b.at)} for b in session.query(Blocker)}

def chat_of(session: Session, who: str) -> dict:
    status = next(iter(records(session, "chat", "status")), {})
    return {"connected": bool(status.get("connected")),
            "week": next((w for w in records(session, "chat", "week") if w.get("username") == who), None)}

def blocking(blocked: list[dict], tk: dict) -> list[dict]:
    """The tickets that block these blocked tickets, named in the notes ("CORE-52: waiting on ...")."""
    return [{"key": k, "title": tk[k]["title"], "assignee": tk[k].get("assignee"), "status": tk[k]["status"], "blocks": b["key"],
             "age": (today() - date.fromisoformat(tk[k]["updated"][:10])).days if tk[k].get("updated") else 0}
            for b in blocked if b.get("blocked_by") for k in dict.fromkeys(re.findall(r"\b[A-Z]{2,8}-\d+\b", b["blocked_by"]["text"])) if k in tk and k != b["key"]]

@router.get("/people/{username}/work")
def person_work(username: str, session: Session = Depends(get_session), user: User = Depends(current_user)):
    who = user.username if username == "me" else username
    roles = next(iter(records(session, "planning", "team_roles")), {})
    out = views.person_work(who, records(session, "planning", "quarter"), records(session, "planning", "initiative"), records(session, "plane", "epic"),
                            records(session, "plane", "ticket"), records(session, "gitea", "pr"), records(session, "people", "person"), roles,
                            records(session, "plane", "sprint"), today(), plan_links(session), chat_of(session, who), blockers_of(session))
    if out is None:
        raise HTTPException(404, f"nobody called {who}")
    out["automation"] = person_automation(who, records(session, "qa", "test"), records(session, "qa", "run"))
    out["checks"] = person_checks(out["automation"], out["person"].get("team"), records(session, "jobs", "job"), today())
    out["blockers"] = blocking(out["blocked"], {x["key"]: x for x in records(session, "plane", "ticket")})
    return {**out, "plane": plane_base(), "gitea": f"{settings.gitea_public_url}/kpal", "chat_url": f"{settings.mattermost_public_url}/kpal",
            "synced_at": synced_at(session, "people", "plane", "gitea", "chat")}

@router.get("/teams")
def teams(session: Session = Depends(get_session)):
    return views.team_list(records(session, "people", "person"))

@router.get("/teams/{team}")
def team(team: str, session: Session = Depends(get_session)):
    out = views.team_status(team, records(session, "people", "person"), records(session, "plane", "ticket"),
                            records(session, "plane", "sprint"), today())
    if out is None:
        raise HTTPException(404, f"no team called {team}")
    return {**out, "synced_at": synced_at(session, "people", "plane")}

@router.get("/teams/{team}/overview")
def team_overview(team: str, session: Session = Depends(get_session)):
    """What a manager sees in My Status: the whole team's sprint, blockers, idle work, PRs and initiatives, rolled up from each member's own view."""
    people = records(session, "people", "person")
    members = sorted((p for p in people if p.get("team") == team), key=lambda p: p["name"])
    if not members:
        raise HTTPException(404, f"no team called {team}")
    roles = next(iter(records(session, "planning", "team_roles")), {})
    args = (records(session, "planning", "quarter"), records(session, "planning", "initiative"), records(session, "plane", "epic"), records(session, "plane", "ticket"),
            records(session, "gitea", "pr"), people, roles, records(session, "plane", "sprint"), today(), plan_links(session))
    tk = {x["key"]: x for x in records(session, "plane", "ticket")}
    blk = blockers_of(session)
    rows, inits, attention, blocked, prs = [], {}, [], [], []
    for m in members:
        w = views.person_work(m["username"], *args, None, blk)
        st = Counter(t["status"] for t in w["sprint_tickets"])
        rows.append({"person": m, "total": len(w["sprint_tickets"]), "done": st["done"], "blocked": st["blocked"], "ci": w["ci"]["pass_pct"],
                     "qa": sum(1 for x in tk.values() if x.get("assignee") == m["username"] and x["status"] == "in_qa"),
                     "qa_tickets": [{"key": x["key"], "title": x["title"], "status": x["status"], "assignee": x["assignee"]} for x in tk.values() if x.get("assignee") == m["username"] and x["status"] == "in_qa"],
                     "tickets": [{**t, "assignee": m["username"]} for t in w["sprint_tickets"]], "now": next((t for t in w["sprint_tickets"] if t["status"] != "done"), None)})
        for i in w["initiatives"]:
            inits.setdefault(i["key"], {**i, "why": []})
        attention += [{**a, "assignee": m["username"]} for a in w["attention"]]
        blocked += [{**b, "assignee": m["username"]} for b in w["blocked"]]
        prs += [{**r, "author": m["username"]} for r in w["prs"] if tk.get(r.get("ticket") or "", {}).get("sprint") == (w["sprint"] or {}).get("key")]  # every PR on this sprint's tickets, open, merged or closed
    sp = views.current_sprint(records(session, "plane", "sprint"), today())
    tot = {k: sum(r[k] for r in rows) for k in ("total", "done", "blocked")}
    tot["qa_ready"] = sum(r["qa"] for r in rows)
    cat, runs = records(session, "qa", "test"), records(session, "qa", "run")
    auto = {"all": person_automation({m["username"] for m in members}, cat, runs), **{m["username"]: person_automation({m["username"]}, cat, runs) for m in members}}
    ini_of = {x["key"]: x["initiative"] for x in views.dashboard(*args[:4], today(), {})["tickets"]}
    for r in prs + attention + blocked:  # what each belongs to, for the group-bys
        r["initiative"], r["team"] = ini_of.get(r.get("ticket") or r.get("key")), tk.get(r.get("ticket") or r.get("key"), {}).get("team") or team
    return {"team": team, "lead": roles.get(team, {}).get("em"), "sprint": sp, "members": rows, "totals": tot, "initiatives": list(inits.values()),
            "attention": attention, "blocked": blocked, "blocked_by": blocking(blocked, tk), "prs": sorted(prs, key=lambda r: r.get("updated") or "", reverse=True), "automation": auto,
            "initiative_names": {i["key"]: i.get("short") or i["text"] for i in args[1]},
            "plane": plane_base(), "gitea": f"{settings.gitea_public_url}/kpal", "synced_at": synced_at(session, "people", "plane", "gitea")}

@router.get("/work/{kind}/{key}")
def work(kind: str, key: str, session: Session = Depends(get_session)):
    roles = next(iter(records(session, "planning", "team_roles")), {})
    out = views.work_item(kind, key, records(session, "planning", "quarter"), records(session, "planning", "initiative"),
                          records(session, "plane", "epic"), records(session, "plane", "ticket"),
                          records(session, "people", "person"), roles, today(), plan_links(session), release_links(session))
    if out is None:
        raise HTTPException(404, "no such initiative or epic")
    code = views.code_of(out["tickets"], records(session, "gitea", "pr"), records(session, "gitea", "commit"), today(), f"{settings.gitea_public_url}")
    return {**out, "flow": release_flow(session, out), "tickets": with_waves(out["tickets"], settings.agent_usage_path), "code": code, "plane": plane_base(), "synced_at": synced_at(session, "planning", "plane")}

@router.get("/dashboards/sprint")
def sprint(team: str = "", session: Session = Depends(get_session)):
    out = views.sprint_dashboard(records(session, "plane", "ticket"), records(session, "plane", "sprint"),
                                 records(session, "plane", "epic"), today(), team)
    return {**out, "synced_at": synced_at(session, "plane")}


@router.get("/status/{username}")
def status(username: str, session: Session = Depends(get_session), user: User = Depends(current_user)):
    who = user.username if username == "me" else username
    ups = [{"done": u.done, "next": u.next, "blocked": u.blocked, "at": utc(u.posted_at), "posted_ok": u.posted_ok}
           for u in session.scalars(select(Update).where(Update.person == who).order_by(Update.posted_at.desc()).limit(5))]
    people = records(session, "people", "person")
    if who == user.username and all(p["username"] != who for p in people):
        # signed in but not in People yet (joined after the daily sync): a welcome page, not an error
        people = [*people, {"username": who, "name": user.name or who, "title": None, "team": None, "manager": None,
                            "company": None, "joined": today().isoformat()}]
    out = views.my_status(who, people, records(session, "plane", "ticket"), ups,
                          records(session, "plane", "sprint"), today())
    if out is None:
        raise HTTPException(404, f"nobody called {who}")
    return {**out, "synced_at": synced_at(session, "people", "plane")}


@router.get("/people")
def people(session: Session = Depends(get_session)):
    return records(session, "people", "person")


@router.get("/automation/initiative/{key}")
def initiative_automation(key: str, session: Session = Depends(get_session)):
    return person_automation("", records(session, "qa", "test"), records(session, "qa", "run"), initiative=key)


@router.get("/exec")
def exec_pulse(director: str = "", em: str = "", team: str = "", session: Session = Depends(get_session)):
    people = records(session, "people", "person")
    out = views.exec_pulse(records(session, "finance", "month"), records(session, "finance", "cash"),
                           records(session, "people", "person"), records(session, "customers", "customer"),
                           records(session, "planning", "initiative"), records(session, "planning", "quarter"),
                           records(session, "plane", "ticket"), records(session, "gitea", "commit"), today())
    extra = exec_extra(automation_of(session, director, em, team), records(session, "plane", "ticket"), people, records(session, "agentusage", "usage"),
                       records(session, "monitoring", "service"), views.OPEN, today(), teams_under(people, director, em, team), records(session, "gitea", "commit"),
                       next(iter(records(session, "monitoring", "summary")), None), records(session, "deploys", "deploy"))
    return {**out, **extra, "org": views.org_tree(people), "synced_at": synced_at(session, "finance", "people", "customers", "planning", "plane", "gitea")}
