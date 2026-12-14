"""Executive Pulse: the KPI tiles and widgets beyond finance (bugs, AI usage, automation, CI, prod monitoring), and the AWS spend widget.
The test, CI and commit numbers come from views.automation (the Automation page), so the two pages never disagree."""
from collections import Counter, defaultdict
from datetime import date, timedelta

from kpulse import views
from kpulse.agent_usage import _tokens

PYRAMID = ["llm", "ui", "api", "db", "unit"]  # top to bottom
rate = lambda n, of: round(100 * n / of) if of else None  # noqa: E731


def group_tests(ran: list[dict], key: str) -> list[dict]:
    """Latest-run results grouped by a test field (type, category, initiative, team): total, passed, failed, skipped, biggest group first."""
    c: dict[str, Counter] = defaultdict(Counter)
    for t in ran:
        c[t.get(key) or "other"][t["outcome"]] += 1
    return sorted(({"k": k, "total": sum(v.values()), "passed": v["passed"], "failed": v["failed"] + v["error"], "skipped": v["skipped"]} for k, v in c.items()), key=lambda r: -r["total"])


# the demo's tests carry a team-area label; this says which real initiative each area belongs to (areas of the 1.4 work, the Kestrel fix, escalations)
AREA_INITIATIVE = {"core-import": "2026-Q4-1-1", "scan-reliability": "2026-Q4-1-1", "web-reports": "2026-Q4-1-1", "core-assets": "2026-Q4-1-2", "core-org": "2026-Q4-1-3", "vuln-priority": "2026-Q4-1-3"}


def person_automation(who: "str | set[str]", catalogue: list[dict], runs: list[dict], initiative: str | None = None) -> dict:
    """The latest nightly run, narrowed to the tests a person owns (My Status) or to the tests of one initiative (its pop-up)."""
    last = max((r for r in runs if r.get("tests")), key=lambda r: r.get("started") or "", default=None)
    meta = {t["name"]: t for t in catalogue if not t.get("removed")}
    mine = [{**meta[t["name"]], **t} for t in (last or {}).get("tests", []) if t["name"] in meta and (AREA_INITIATIVE.get(meta[t["name"]].get("initiative")) == initiative if initiative else (meta[t["name"]].get("owner") == who if isinstance(who, str) else meta[t["name"]].get("owner") in who or meta[t["name"]].get("automated_by") in who))]
    if not isinstance(who, str):  # a team: each test counts for the member who owns it, or else the SDET who automated it
        mine = [{**t, "owner": t["owner"] if t.get("owner") in who else t.get("automated_by")} for t in mine]
    ran = [t for t in mine if t["outcome"] != "not_run"]
    c = Counter(t["outcome"] for t in ran)
    return {"total": len(ran), "passed": c["passed"], "failed": c["failed"] + c["error"], "skipped": c["skipped"], "pass_pct": rate(c["passed"], len(ran)),
            "run": (last or {}).get("started"), "groups": {k: group_tests(ran, k) for k in ("type", "category", "initiative", "team") + (() if isinstance(who, str) else ("owner",))},
            "failing": [{"name": t["name"].split("::")[-1], "type": t.get("type")} for t in ran if t["outcome"] in ("failed", "error")][:5]}


def person_checks(auto: dict, team: str | None, jobs: list[dict], today: date) -> list[dict]:
    """My Status, needs attention: a person's smoke and regression pass rates under their floor, and failing runs on their team's services."""
    out = []
    cats = {g["k"]: g for g in auto["groups"]["category"]}
    for cat, floor in (("smoke", 95), ("regression", 90)):
        g = cats.get(cat)
        if g and g["total"] and (p := rate(g["passed"], g["total"])) < floor:
            out.append({"kind": cat, "text": f"{cat.capitalize()} tests {p}% pass, under {floor}%", "detail": f"{g['failed']} of {g['total']} failing"})
    week = (today - timedelta(days=7)).isoformat()
    for j in jobs:
        bad = [r for r in j.get("runs", []) if r["result"] != "success" and r["at"][:10] >= week] if team and j.get("team") == team else []
        if bad:
            out.append({"kind": "service", "text": f"{j['repo']} {j['name']} runs failing", "detail": f"{len(bad)} failed in the last 7 days"})
    return out


def teams_under(people: list[dict], director: str = "", em: str = "", team: str = "") -> set[str] | None:
    """The teams a Director > EM > Team filter leaves in; None = no filter (everything, including work with no team)."""
    if not (director or em or team):
        return None
    return {t for d in views.org_tree(people) if not director or d["director"] == director for e in d["ems"] if not em or e["em"] == em
            for t in e["teams"] if not team or t == team}


def exec_extra(auto: dict, tickets: list[dict], people: list[dict], usage: list[dict], services: list[dict], open_statuses, today: date, teams: set[str] | None = None, commits: list[dict] | None = None, prod_summary: dict | None = None, deploys: list[dict] | None = None) -> dict:
    team_of = {p["username"]: p.get("team") for p in people}
    name_of = {p["username"]: p.get("name") or p["username"] for p in people}
    mine = lambda t: teams is None or t in teams  # noqa: E731
    tickets = [t for t in tickets if mine(t.get("team"))]
    svc_team = {x["service"]: x.get("team") for x in services}
    services = [x for x in services if mine(x.get("team"))]  # prod, incidents and monitoring follow the team filter too
    since = (today - timedelta(days=30)).isoformat()

    # bugs: external = a customer reported it (label customer:<name>); escape rate = share of the last 90 days' bugs that were external
    bugs = [t for t in tickets if t.get("type") == "Bug"]
    ext = lambda t: any(x.startswith("customer:") for x in t.get("labels", []))  # noqa: E731
    by_team: dict[str, Counter] = defaultdict(Counter)
    for t in bugs:
        if t["status"] in open_statuses:
            by_team[t["team"]]["external" if ext(t) else "internal"] += 1
    recent = [t for t in bugs if (t.get("created") or "")[:10] >= (today - timedelta(days=60)).isoformat()]
    # customers with two or more customer-reported bugs still open, and created vs resolved per week for the last 8 weeks
    per_customer = Counter(x.split(":", 1)[1] for t in bugs if ext(t) and t["status"] in open_statuses for x in t["labels"] if x.startswith("customer:"))
    first = today - timedelta(days=55)  # 8 weeks, today included

    def weekly(subset):
        trend = [{"week": (first + timedelta(days=7 * i)).isoformat(), "created": 0, "resolved": 0} for i in range(8)]
        for t in subset:
            for field, d in (("created", t.get("created")), ("resolved", t.get("updated") if t["status"] == "done" else None)):
                n = (date.fromisoformat(d[:10]) - first).days // 7 if d else -1
                if 0 <= n < 8 and date.fromisoformat(d[:10]) <= today:
                    trend[n][field] += 1
        return trend
    open_ext = sum(c["external"] for c in by_team.values())
    bugs_out = {"open": sum(sum(c.values()) for c in by_team.values()), "external": open_ext, "escape_pct": rate(sum(ext(t) for t in recent), len(recent)),
                "by_team": sorted(({"team": k, "internal": v["internal"], "external": v["external"]} for k, v in by_team.items()), key=lambda r: -(r["internal"] + r["external"]))}
    cs = {"incidents": sum(x.get("incidents_30d", 0) for x in services), "open": bugs_out["open"], "escape_pct": bugs_out["escape_pct"],
          "escalated": sorted(c for c, n in per_customer.items() if n >= 2),
          "kinds": {k: {"open": sum(c[k] for c in by_team.values()), "trend": weekly([t for t in bugs if ext(t) == (k == "external")])} for k in ("external", "internal")},
          "customers": [{"customer": c, "open": n} for c, n in per_customer.most_common(6)]}

    # AI usage: tokens by team (the person who ran the session) and by ticket, last 30 days
    rows = [r for r in usage if (r.get("at") or "")[:10] >= since and mine(team_of.get(r.get("character")))]
    team_tok: Counter = Counter()
    tick_tok: Counter = Counter()
    person_tok: Counter = Counter()
    model_tok: Counter = Counter()
    attr: dict[str, Counter] = {k: Counter() for k in ("team", "person", "model")}  # tokens with accountability: the session is tied to a ticket
    for r in rows:
        a = _tokens(r) if r.get("ticket") else 0
        attr["team"][team_of.get(r.get("character")) or "Other"] += a
        attr["person"][name_of.get(r.get("character")) or r.get("character") or "unknown"] += a
        attr["model"][r.get("model") or "unknown"] += a
        model_tok[r.get("model") or "unknown"] += _tokens(r)
        team_tok[team_of.get(r.get("character")) or "Other"] += _tokens(r)
        if r.get("ticket"):
            tick_tok[r["ticket"]] += _tokens(r)
        person_tok[name_of.get(r.get("character")) or r.get("character") or "unknown"] += _tokens(r)
    daily, daily_attr = Counter(), Counter()
    for r in rows:
        daily[r["at"][:10]] += _tokens(r)
        if r.get("ticket"):
            daily_attr[r["at"][:10]] += _tokens(r)
    by_day = [{"day": (today - timedelta(days=i)).isoformat(), "tokens": daily[(today - timedelta(days=i)).isoformat()], "attributed": daily_attr[(today - timedelta(days=i)).isoformat()]} for i in range(13, -1, -1)]
    title = {t["key"]: t["title"] for t in tickets}
    ai = {"tokens": sum(team_tok.values()), "sessions": len(rows), "commit_pct": rate(auto["commits"]["ai"], auto["commits"]["total"]),
          "by_day": by_day, "by_team": [{"team": k, "tokens": v, "attributed": attr["team"][k]} for k, v in team_tok.most_common()],
          "by_ticket": [{"ticket": k, "title": title.get(k, ""), "tokens": v} for k, v in tick_tok.most_common(5)],
          "by_person": [{"person": k, "tokens": v, "attributed": attr["person"][k]} for k, v in person_tok.most_common()],
          "by_model": [{"model": k, "tokens": v, "attributed": attr["model"][k]} for k, v in model_tok.most_common()],
          "attributed_pct": rate(sum(attr["team"].values()), sum(team_tok.values()))}

    # automation: the latest run, broken up by type (the pyramid), category, initiative and team; pass % is the run's
    last = auto["last"]
    ran = [t for t in (last or {}).get("tests", []) if t["outcome"] != "not_run"]

    groups = {k: group_tests(ran, k) for k in ("type", "category", "initiative", "team")}
    by_type = {r["k"]: r for r in groups["type"]}
    ym = today.year * 12 + today.month - 1
    months = [f"{(ym - i) // 12}-{(ym - i) % 12 + 1:02d}" for i in range(5, -1, -1)]  # last six months, oldest first
    monthly = {"months": months, **{c: [sum(1 for t in ran if (t.get("category") or "regression") == c and (t.get("added") or "9999")[:7] <= m) for m in months] for c in ("smoke", "regression")}}
    automation = {"monthly": monthly, "tests": auto["tests"], "pass_pct": auto["kpi"]["pass_pct"], "last_run": (last or {}).get("started"), "groups": groups,
                  "pyramid": [{"type": t, "count": by_type.get(t, {}).get("total", 0), "passed": by_type.get(t, {}).get("passed", 0), "failed": by_type.get(t, {}).get("failed", 0)} for t in PYRAMID]}

    # CI: scheduled and push jobs, 30 days
    jobs = [{"name": j["name"], "repo": j["repo"], "runs": j["runs"]} for j in auto["jobs"] if j["runs"] and mine(j.get("team"))]
    all_runs = sorted((r for j in jobs for r in j["runs"]), key=lambda r: r["at"])
    ci = {"runs": len(all_runs), "green_pct": rate(sum(r["result"] == "success" for r in all_runs), len(all_runs)),
          "failed": sum(r["result"] != "success" for r in all_runs),
          "by_job": [{"name": f"{j['repo']} · {j['name']}", "runs": len(j["runs"]), "failed": sum(r["result"] != "success" for r in j["runs"]), "green_pct": rate(sum(r["result"] == "success" for r in j["runs"]), len(j["runs"]))} for j in jobs],
          "weakest": min(({"name": j["name"], "repo": j["repo"], "green_pct": rate(sum(r["result"] == "success" for r in j["runs"]), len(j["runs"]))} for j in jobs), key=lambda j: j["green_pct"], default=None),
          "latest": [r["result"] for r in all_runs[-24:]], "deploys": auto["kpi"]["deploys"], "deploy_green_pct": auto["kpi"]["green_pct"]}
    if teams is not None and deploys is not None:
        main = [d for d in deploys if d["ref"] == "main" and d["at"][:10] >= since and mine(svc_team.get(d["service"]))]
        ci["deploys"], ci["deploy_green_pct"] = sum(d["ok"] for d in main), rate(sum(d["ok"] for d in main), len(main))

    # prod monitoring
    up = [s["uptime_30d"] for s in services if s.get("uptime_30d") is not None]
    sm = [v for t, v in ((prod_summary or {}).get("by_team") or {}).items() if mine(t)]
    summary = {"sites": sum(v["sites"] for v in sm), "monitors": sum(v["monitors"] for v in sm), "issues": sum(v["issues"] for v in sm),
               "alerts_weekly": [sum(col) for col in zip(*(v["alerts_weekly"] for v in sm))]} if sm else None
    prod = {"summary": summary, "uptime_pct": round(sum(up) / len(up), 2) if up else None, "incidents": sum(s.get("incidents_30d", 0) for s in services),
            "services": sorted(({k: s.get(k) for k in ("service", "status", "uptime_30d", "p95_ms", "incidents_30d")} for s in services), key=lambda s: (s["status"] == "up", s["service"]))}

    # health score: the plain average of three percentages an executive already recognises
    parts = [("Test pass", automation["pass_pct"]), ("CI green", ci["green_pct"]), ("Prod uptime", prod["uptime_pct"])]
    known = [v for _, v in parts if v is not None]
    health = {"score": round(sum(known) / len(known)) if known else None, "parts": [{"label": k, "pct": v} for k, v in parts]}
    # the same numbers split by team, for the pop-ups
    tt: dict[str, Counter] = defaultdict(Counter)
    for t in (last or {}).get("tests", []):
        if t.get("team") and t["outcome"] != "not_run":
            tt[t["team"]][t["outcome"]] += 1
    cm: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for c in commits or []:
        tm = team_of.get(c.get("author"))
        if tm and mine(tm) and (c.get("at") or "")[:10] >= since:
            cm[tm][0] += bool(c.get("ai"))
            cm[tm][1] += 1
    fixed: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for t in recent:
        fixed[t["team"]][0] += t["status"] == "done"
        fixed[t["team"]][1] += 1
    tok = {r["team"]: r["tokens"] for r in ai["by_team"]}
    teams_out = []
    for tm in sorted({*tt, *by_team, *fixed} - {None}):  # engineering teams: those with tests or tickets
        n = sum(tt[tm].values())
        teams_out.append({"team": tm, "tests": n, "pass_pct": rate(tt[tm]["passed"], n), "failed": tt[tm]["failed"] + tt[tm]["error"],
                          "open_bugs": sum(by_team[tm].values()) if tm in by_team else 0, "external": by_team[tm]["external"] if tm in by_team else 0,
                          "fix_pct": rate(*fixed[tm]) if tm in fixed else None, "commits": cm[tm][1] if tm in cm else 0,
                          "ai_commit_pct": rate(*cm[tm]) if tm in cm else None, "tokens": tok.get(tm, 0)})
    teams_out.sort(key=lambda r: (r["pass_pct"] is None, r["pass_pct"] or 0))  # weakest tests first
    return {"teams": teams_out, "health": health, "bugs": bugs_out, "cs": cs, "ai": ai, "automation": automation, "ci": ci, "prod": prod}


def cloud_costs(rows: list[dict], today: date) -> dict:
    """AWS spend for the Automation page: the latest closed month by category, owner and service, with a six-month trend."""
    this_month = today.strftime("%Y-%m")
    months = sorted({r["month"] for r in rows if r["month"] < this_month})
    if not months:
        return {"month": None, "total": 0, "previous": None, "series": [], "by": {}}
    cur = months[-1]
    now = [r for r in rows if r["month"] == cur]
    out = {}
    for key in ("category", "owner", "service"):
        c: Counter = Counter()
        for r in now:
            c[r[key]] += r["usd"]
        out[key] = [{"k": k, "usd": v} for k, v in c.most_common()]
    total = lambda m: sum(r["usd"] for r in rows if r["month"] == m)  # noqa: E731
    return {"month": cur, "total": total(cur), "previous": total(months[-2]) if len(months) > 1 else None,
            "series": [{"month": m, "usd": total(m)} for m in months[-6:]], "by": out}
