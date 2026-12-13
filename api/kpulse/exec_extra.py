"""Executive Pulse: the KPI tiles and widgets beyond finance (bugs, AI usage, automation, CI, prod monitoring), and the AWS spend widget.
The test, CI and commit numbers come from views.automation (the Automation page), so the two pages never disagree."""
from collections import Counter, defaultdict
from datetime import date, timedelta

from kpulse import views
from kpulse.agent_usage import _tokens

PYRAMID = ["smoke", "ui", "api", "unit"]  # top to bottom
rate = lambda n, of: round(100 * n / of) if of else None  # noqa: E731


def teams_under(people: list[dict], director: str = "", em: str = "", team: str = "") -> set[str] | None:
    """The teams a Director > EM > Team filter leaves in; None = no filter (everything, including work with no team)."""
    if not (director or em or team):
        return None
    return {t for d in views.org_tree(people) if not director or d["director"] == director for e in d["ems"] if not em or e["em"] == em
            for t in e["teams"] if not team or t == team}


def okr_risks(inits: list[dict], quarters: list[dict], today: date) -> list[dict]:
    """This quarter's objectives that are off track or at risk, worst first."""
    q = views.current_quarter(quarters, today)
    rows = [i for i in inits if q and i["quarter"] == q["key"] and i.get("status") in ("off_track", "at_risk")]
    return [{"short": i.get("short") or i["text"], "status": i["status"]} for i in sorted(rows, key=lambda i: i["status"] != "off_track")]


def exec_extra(auto: dict, tickets: list[dict], people: list[dict], usage: list[dict], services: list[dict], base: dict, open_statuses, today: date,
               teams: set[str] | None = None, risks: list[dict] = ()) -> dict:
    okr_counts = base.get("okr_counts", {})
    release_of = min((t["release"] for t in tickets if t.get("release") and t["status"] in open_statuses), default=None, key=lambda v: [int(x) for x in v.split(".")])
    team_of = {p["username"]: p.get("team") for p in people}
    mine = lambda t: teams is None or t in teams  # noqa: E731
    tickets = [t for t in tickets if mine(t.get("team"))]
    rel = [t for t in tickets if release_of and t.get("release") == release_of]
    release = {"release": release_of, "total": len(rel), "done": sum(t["status"] == "done" for t in rel), "open": sum(t["status"] in open_statuses for t in rel),
               "blocked": sum(t["status"] == "blocked" for t in rel)}
    since = (today - timedelta(days=30)).isoformat()

    # bugs: external = a customer reported it (label customer:<name>); escape rate = share of the last 90 days' bugs that were external
    bugs = [t for t in tickets if t.get("type") == "Bug"]
    ext = lambda t: any(x.startswith("customer:") for x in t.get("labels", []))  # noqa: E731
    by_team: dict[str, Counter] = defaultdict(Counter)
    for t in bugs:
        if t["status"] in open_statuses:
            by_team[t["team"]]["external" if ext(t) else "internal"] += 1
    recent = [t for t in bugs if (t.get("created") or "")[:10] >= (today - timedelta(days=90)).isoformat()]
    open_ext = sum(c["external"] for c in by_team.values())
    bugs_out = {"open": sum(sum(c.values()) for c in by_team.values()), "external": open_ext, "escape_pct": rate(sum(ext(t) for t in recent), len(recent)),
                "by_team": sorted(({"team": k, "internal": v["internal"], "external": v["external"]} for k, v in by_team.items()), key=lambda r: -(r["internal"] + r["external"]))}

    # AI usage: tokens by team (the person who ran the session) and by ticket, last 30 days
    rows = [r for r in usage if (r.get("at") or "")[:10] >= since and mine(team_of.get(r.get("character")))]
    team_tok: Counter = Counter()
    tick_tok: Counter = Counter()
    for r in rows:
        team_tok[team_of.get(r.get("character")) or "Other"] += _tokens(r)
        tick_tok[r.get("ticket") or "unknown"] += _tokens(r)
    title = {t["key"]: t["title"] for t in tickets}
    ai = {"tokens": sum(team_tok.values()), "sessions": len(rows), "commit_pct": rate(auto["commits"]["ai"], auto["commits"]["total"]),
          "by_team": [{"team": k, "tokens": v} for k, v in team_tok.most_common()],
          "by_ticket": [{"ticket": k, "title": title.get(k, ""), "tokens": v} for k, v in tick_tok.most_common(5)]}

    # automation: the pyramid is the catalogue by test type; pass % is the latest run's
    types = auto["types"]
    last = auto["last"]
    automation = {"tests": auto["tests"], "pass_pct": auto["kpi"]["pass_pct"], "last_run": (last or {}).get("started"),
                  "pyramid": [{"type": t, "count": types.get(t, 0)} for t in PYRAMID]}

    # CI: scheduled and push jobs, 30 days
    jobs = [{"name": j["name"], "repo": j["repo"], "runs": j["runs"]} for j in auto["jobs"] if j["runs"]]
    all_runs = sorted((r for j in jobs for r in j["runs"]), key=lambda r: r["at"])
    ci = {"runs": len(all_runs), "green_pct": rate(sum(r["result"] == "success" for r in all_runs), len(all_runs)),
          "by_job": [{"name": f"{j['repo']} · {j['name']}", "runs": len(j["runs"]), "green_pct": rate(sum(r["result"] == "success" for r in j["runs"]), len(j["runs"]))} for j in jobs],
          "weakest": min(({"name": j["name"], "repo": j["repo"], "green_pct": rate(sum(r["result"] == "success" for r in j["runs"]), len(j["runs"]))} for j in jobs), key=lambda j: j["green_pct"], default=None),
          "latest": [r["result"] for r in all_runs[-24:]], "deploys": auto["kpi"]["deploys"], "deploy_green_pct": auto["kpi"]["green_pct"]}

    # prod monitoring
    up = [s["uptime_30d"] for s in services if s.get("uptime_30d") is not None]
    prod = {"uptime_pct": round(sum(up) / len(up), 2) if up else None, "incidents": sum(s.get("incidents_30d", 0) for s in services),
            "services": sorted(({k: s.get(k) for k in ("service", "status", "uptime_30d", "p95_ms", "incidents_30d")} for s in services), key=lambda s: (s["status"] == "up", s["service"]))}

    # health score: the plain average of four percentages an executive already recognises
    okr_total = sum(okr_counts.values())
    parts = [("Test pass", automation["pass_pct"]), ("CI green", ci["green_pct"]), ("Prod uptime", prod["uptime_pct"]),
             ("OKRs on track", rate(okr_counts.get("done", 0) + okr_counts.get("on_track", 0), okr_total))]
    known = [v for _, v in parts if v is not None]
    health = {"score": round(sum(known) / len(known)) if known else None, "parts": [{"label": k, "pct": v} for k, v in parts]}
    out = {"health": health, "bugs": bugs_out, "ai": ai, "automation": automation, "ci": ci, "prod": prod, "release": release, "okr_risks": list(risks)[:3]}
    return {**out, "attention": attention(out, okr_counts, base.get("mrr") or {})}


def attention(x: dict, okr_counts: dict, mrr: dict) -> list[dict]:
    """What a VP should look at first: at most four plain sentences, red before amber."""
    k = lambda n: f"${n / 1000:.1f}k"  # noqa: E731
    items = []
    if x["bugs"]["external"]:
        teams = ", ".join(t["team"] for t in x["bugs"]["by_team"] if t["external"])
        items.append(("red", "Quality", f"{x['bugs']['external']} customer-reported bug{'s' if x['bugs']['external'] > 1 else ''} still open ({teams})", "/dashboards"))
    off, total = okr_counts.get("off_track", 0), sum(okr_counts.values())
    if off:
        items.append(("red" if off >= 3 else "amber", "Plan", f"{off} of {total} OKRs are off track: " + "; ".join(r["short"] for r in x["okr_risks"] if r["status"] == "off_track")[:90], "/initiatives"))
    bad = [s for s in x["prod"]["services"] if s["status"] != "up"]
    if bad:
        items.append(("amber", "Prod", f"{bad[0]['service']} is {bad[0]['status']}: {bad[0]['uptime_30d']}% uptime, {bad[0]['incidents_30d']} incidents in 30 days", ""))
    w = x["ci"]["weakest"]
    if w and w["green_pct"] is not None and w["green_pct"] < 60:
        items.append(("amber", "CI", f"{w['repo']} {w['name']} is green in only {w['green_pct']}% of runs", "/automation"))
    if x["release"]["blocked"]:
        items.append(("amber", "Release", f"{x['release']['blocked']} tickets are blocked on {x['release']['release']}", "/initiatives"))
    pp = x["automation"]["pass_pct"]
    if pp is not None and pp < 90:
        items.append(("amber", "Quality", f"Test pass rate is {pp}%, under the 90% line", "/automation"))
    if mrr.get("goal") and mrr.get("value") and mrr["goal"] > mrr["value"]:
        items.append(("amber", "Revenue", f"MRR is {k(mrr['goal'] - mrr['value'])} short of the {k(mrr['goal'])} goal", "/dashboards"))
    return [{"level": l, "area": a, "text": t, "href": h} for l, a, t, h in sorted(items, key=lambda i: i[0] != "red")[:4]]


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
