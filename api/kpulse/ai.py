"""Playground: Claude answers from KPulse's own copy of the data, through a few read-only tools.
What Claude may see is decided here, in code: every tool result passes through clean()."""
import json
from datetime import date, datetime, timezone

import anthropic
from anthropic import beta_tool
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from kpulse import views
from kpulse.config import settings
from kpulse.db import AiUsage, records

MODEL = "claude-sonnet-5-5"
USD_PER_MTOK = (2.0, 10.0)  # input, output (Claude Sonnet 5.5)

# The allow-list. Never: pay, leave, HR records beyond these, finance line items, customer scan data, secrets.
ALLOW: dict[str, set[str]] = {
    "ticket": {"key", "team", "title", "status", "assignee", "sprint", "epic", "release", "priority"},
    "pr": {"repo", "number", "title", "state", "author", "reviewers", "ticket", "ci"},
    "person": {"username", "name", "title", "team", "manager"},
    "epic": {"key", "team", "name", "lead", "quarter", "release"},
    "sprint": {"key", "name", "start", "end", "goal"},
    "initiative": {"key", "quarter", "objective", "owner", "text", "status", "note"},
    "kpi": {"mrr", "customers", "headcount", "okr_counts", "delivery", "ai_rollout", "runway_months"},
}
SOURCE_LABEL = {"find_tickets": "Plane · tickets", "release_status": "Plane · releases", "sprint_summary": "Plane · sprints",
                "who_owns": "Plane · epics", "recent_prs": "Gitea · PRs and CI", "kpi_summary": "Executive Pulse",
                "initiatives_summary": "Initiatives"}

SYSTEM = """You are KPulse, Kpal's internal assistant, run by the SRE team. Kpal makes a vulnerability \
management product; its people work in Plane (tickets, sprints, epics), Gitea (code, PRs, CI) and chat.

You answer questions about Kpal's work: releases and what's left in them, tickets and who has them, sprints, \
epics and who owns what, PRs and CI, the quarter's initiatives, and the company's headline numbers. Use the \
tools for every fact; they read KPulse's copy of the company tools. If the tools don't have the answer, say so \
plainly and suggest who might know (a team lead or the epic's lead), rather than guessing.

Many people asking are new to Kpal, so explain Kpal terms briefly the first time you use them. Keep answers \
short: lead with the answer, then the few tickets or people that matter, as a short list. Name tickets by key \
(CORE-41). Ticket statuses run To do, In progress, In review, In QA, Done, plus Blocked."""


def clean(kind: str, row: dict) -> dict:
    return {k: v for k, v in row.items() if k in ALLOW[kind]}


def client() -> anthropic.Anthropic:
    return anthropic.Anthropic(api_key=settings.anthropic_api_key)


def limits_ok(session: Session, username: str) -> str | None:
    if not settings.anthropic_api_key:
        return "ai_not_set_up"
    t = datetime.now(timezone.utc)
    month = t.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    day = t.replace(hour=0, minute=0, second=0, microsecond=0)
    spent = session.scalar(select(func.coalesce(func.sum(AiUsage.usd), 0)).where(AiUsage.at >= month))
    today = session.scalar(select(func.count()).where(AiUsage.person == username, AiUsage.at >= day))
    if spent >= settings.ai_monthly_usd or today >= settings.ai_daily_per_person:
        return "ai_limit"
    return None


# ---- what the tools return (plain functions, so the allow-list is easy to test) ----------------------------

def find_tickets(session, query="", team="", status="", release="", assignee=""):
    q = query.lower()
    rows = [t for t in records(session, "plane", "ticket")
            if (not q or q in t["title"].lower() or q == t["key"].lower())
            and (not team or t["team"] == team.upper()) and (not status or t["status"] == status)
            and (not release or t.get("release") == release) and (not assignee or t.get("assignee") == assignee)]
    return [clean("ticket", t) for t in rows[:40]]


def release_status(session, release):
    tickets = [t for t in records(session, "plane", "ticket") if t.get("release") == release]
    stage = {"todo": "engineering", "in_progress": "engineering", "blocked": "engineering", "in_review": "review",
             "in_qa": "qa", "done": "done"}
    counts: dict[str, int] = {}
    for t in tickets:
        counts[stage[t["status"]]] = counts.get(stage[t["status"]], 0) + 1
    keys = {t["key"] for t in tickets}
    prs = [clean("pr", p) for p in records(session, "gitea", "pr") if p.get("ticket") in keys]
    return {"release": release, "stages": counts, "tickets": [clean("ticket", t) for t in tickets], "prs": prs}


def sprint_summary(session, team=""):
    out = views.sprint_dashboard(records(session, "plane", "ticket"), records(session, "plane", "sprint"),
                                 records(session, "plane", "epic"), date.today(), team.upper())
    return {"sprint": clean("sprint", out["sprint"]) if out["sprint"] else None, "by_team": out["by_team"],
            "blocked": [clean("ticket", t) for t in out["blocked"]], "epics": out["epics"]}


def who_owns(session, topic):
    q = topic.lower()
    people = {p["username"]: p for p in records(session, "people", "person")}
    epics = [e for e in records(session, "plane", "epic") if q in (e.get("name") or "").lower() or q == e["key"]]
    tickets = [t for t in records(session, "plane", "ticket") if q in t["title"].lower()][:15]
    return {"epics": [{**clean("epic", e), "lead_person": clean("person", people.get(e.get("lead"), {}))} for e in epics],
            "tickets": [clean("ticket", t) for t in tickets],
            "people": [clean("person", people[u]) for u in {t.get("assignee") for t in tickets} if u in people]}


def recent_prs(session, repo="", ticket=""):
    rows = [p for p in records(session, "gitea", "pr")
            if (not repo or p["repo"] == repo) and (not ticket or p.get("ticket") == ticket.upper())]
    return [clean("pr", p) for p in sorted(rows, key=lambda p: p.get("updated") or "", reverse=True)[:25]]


def kpi_summary(session):
    from kpulse.routes_pages import exec_pulse  # same numbers as Executive Pulse
    return clean("kpi", exec_pulse(session))


def initiatives_summary(session):
    out = views.initiatives(records(session, "planning", "quarter"), records(session, "planning", "initiative"),
                            records(session, "plane", "ticket"), date.today())
    return [clean("initiative", i) | {"progress": i["progress"]}
            for q in (out["current"], out["next"]) if q for th in q["themes"] for i in th["initiatives"]]


def make_tools(session: Session):
    @beta_tool
    def find_tickets_tool(query: str = "", team: str = "", status: str = "", release: str = "", assignee: str = "") -> str:
        """Search tickets. All filters are optional and combine.

        Args:
            query: Words in the title, or a ticket key like CORE-41.
            team: Team key: CORE, SCAN, VULN, WEB, DEVOPS, SRE, NEXT, QA.
            status: todo, in_progress, in_review, in_qa, blocked or done.
            release: A version like 1.4.1.
            assignee: A username like pooja-bhattacharya.
        """
        return json.dumps(find_tickets(session, query, team, status, release, assignee))

    @beta_tool
    def release_status_tool(release: str) -> str:
        """Where a release stands end to end: tickets per stage (engineering, review, QA, done), its tickets and their PRs.

        Args:
            release: A version like 1.4.1.
        """
        return json.dumps(release_status(session, release))

    @beta_tool
    def sprint_summary_tool(team: str = "") -> str:
        """The current sprint: its goal, tickets per team and status, blocked tickets, and the epics in it.

        Args:
            team: Optional team key to narrow it, like CORE.
        """
        return json.dumps(sprint_summary(session, team), default=str)

    @beta_tool
    def who_owns_tool(topic: str) -> str:
        """Who owns or works on something: matching epics with their leads, tickets and the people on them.

        Args:
            topic: A word or two, like "import" or "rate limits".
        """
        return json.dumps(who_owns(session, topic))

    @beta_tool
    def recent_prs_tool(repo: str = "", ticket: str = "") -> str:
        """Recent pull requests with their state, reviewers and CI result.

        Args:
            repo: Optional repo name, like service-vm-api.
            ticket: Optional ticket key, like CORE-42.
        """
        return json.dumps(recent_prs(session, repo, ticket))

    @beta_tool
    def kpi_summary_tool() -> str:
        """Kpal's headline numbers: MRR against goal, customers, headcount, runway, OKR health, next release, AI rollout."""
        return json.dumps(kpi_summary(session), default=str)

    @beta_tool
    def initiatives_summary_tool() -> str:
        """This quarter's and next quarter's initiatives (company OKR key results): owner, status, note, progress."""
        return json.dumps(initiatives_summary(session))

    return [find_tickets_tool, release_status_tool, sprint_summary_tool, who_owns_tool, recent_prs_tool,
            kpi_summary_tool, initiatives_summary_tool]


def answer(session: Session, username: str, history: list[dict]) -> dict:
    """history: [{"role": "user"|"assistant", "content": str}, ...] ending with the new question."""
    used, tokens_in, tokens_out, last = [], 0, 0, None
    try:
        runner = client().beta.messages.tool_runner(
            model=MODEL, max_tokens=16000, system=SYSTEM, tools=make_tools(session), messages=history,
            output_config={"effort": "low"}, betas=["server-side-fallback-2026-07-01"], fallbacks="default",
            max_iterations=8)
        for m in runner:
            last = m
            tokens_in += m.usage.input_tokens
            tokens_out += m.usage.output_tokens
            used += [b.name.removesuffix("_tool") for b in m.content if b.type == "tool_use"]
    finally:  # a failed or partial run still cost tokens and still counts toward the caps
        usd = tokens_in / 1e6 * USD_PER_MTOK[0] + tokens_out / 1e6 * USD_PER_MTOK[1]
        session.add(AiUsage(person=username, input_tokens=tokens_in, output_tokens=tokens_out, usd=usd))
        session.commit()
    if last is None or last.stop_reason == "refusal":
        reply = "Sorry, I can't help with that one. Try asking about a release, a ticket, a team or a person."
    else:
        reply = "".join(b.text for b in last.content if b.type == "text").strip() or "I couldn't find an answer."
    return {"reply": reply, "sources": list(dict.fromkeys(SOURCE_LABEL.get(u, u) for u in used))}
