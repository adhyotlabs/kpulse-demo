"""Page shapes: pure functions from record lists to what each page shows. The UI redesign changes these,
not the tables."""
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta

TICKET = re.compile(r"\b[A-Z]{2,8}-\d+\b")
OPEN = {"todo", "in_progress", "in_review", "in_qa", "blocked"}


def d(s: str) -> date:
    return date.fromisoformat(s[:10])


def current_quarter(quarters: list[dict], today: date) -> dict | None:
    qs = sorted(quarters, key=lambda q: q["start"])
    return next((q for q in qs if d(q["start"]) <= today <= d(q["end"])), qs[-1] if qs else None)


def progress_of(i: dict, tickets: list[dict]) -> float | None:
    if i.get("target"):
        return round((i.get("current") or 0) / i["target"], 3)
    mine = [t for t in tickets if t.get("epic") in set(i["epics"])]
    return round(sum(t["status"] == "done" for t in mine) / len(mine), 3) if mine else None


def suggest(i: dict, progress: float | None, tickets: list[dict], q: dict, today: date) -> str | None:
    """KPulse's own view, shown only next to the owner's status when it differs."""
    if i.get("status") == "done" or i.get("status") is None:
        return None
    start, end = d(q["start"]), d(q["end"])
    elapsed = min(max((today - start) / (end - start), 0), 1)
    named = set(TICKET.findall(i.get("text") or ""))
    related = [t for t in tickets if (t.get("epic") in set(i["epics"]) or t["key"] in named) and t["status"] in OPEN]
    s = "on_track"
    if progress is not None and elapsed - progress > 0.25:
        s = "off_track"
    elif (progress is not None and elapsed - progress >= 0.10) or any(
            t.get("priority") == "urgent" and (not t.get("assignee") or t["status"] == "blocked") for t in related):
        s = "at_risk"
    worse = SEVERITY.index(s) > SEVERITY.index(i["status"]) if i["status"] in SEVERITY else False
    return s if worse else None  # a hint only warns; it never softens the owner's call


SEVERITY = ["on_track", "at_risk", "off_track"]


def quarter_view(q: dict, inits: list[dict], tickets: list[dict], today: date) -> dict:
    themes = []
    for o in q.get("objectives", []):
        rows = []
        for i in (x for x in inits if x["quarter"] == q["key"] and x["objective"] == o["title"]):
            p = progress_of(i, tickets)
            rows.append({**i, "progress": p, "suggested": suggest(i, p, tickets, q, today)})
        themes.append({**o, "initiatives": rows})
    return {**q, "themes": themes}


def initiatives(quarters: list[dict], inits: list[dict], tickets: list[dict], today: date) -> dict:
    q = current_quarter(quarters, today)
    if q is None:
        return {"current": None, "next": None, "counts": {}}
    later = sorted((x for x in quarters if x["start"] > q["start"]), key=lambda x: x["start"])
    cur = quarter_view(q, inits, tickets, today)
    counts = Counter(i["status"] for t in cur["themes"] for i in t["initiatives"] if i["status"])
    return {"current": cur, "next": quarter_view(later[0], inits, tickets, today) if later else None,
            "counts": dict(counts), "days_left": (d(q["end"]) - today).days}


NO_ROLES = {"em": None, "pm": None, "dev_lead": None, "qa_lead": None}


def under(i: dict, epic_keys: set[str], tickets: list[dict]) -> list[dict]:
    """Every ticket under an initiative: its epics' tickets plus the ones its text names."""
    named = set(TICKET.findall(i.get("text") or ""))
    return [t for t in tickets if t.get("epic") in epic_keys or t["key"] in named]


def ticket_counts(i: dict, epics: list[dict], tickets: list[dict]) -> dict:
    own = under(i, {e["key"] for e in epics}, tickets)
    return {"total": len(own), "done": sum(t["status"] == "done" for t in own), "blocked": sum(t["status"] == "blocked" for t in own)}


def initiatives_table(quarters: list[dict], inits: list[dict], epics: list[dict], tickets: list[dict],
                      people: list[dict], roles: dict, today: date, links: dict | None = None) -> dict:
    """One row per initiative, epics nested under it; the page filters and groups them in the browser.
    `links` maps a Plane external id (kr:<key>, epic:<key>) to its PLAN work item, e.g. PLAN-7."""
    links = links or {}
    cur = current_quarter(quarters, today)
    team_of = {p["username"]: p.get("team") for p in people}
    team_of_ticket = {t["key"]: t.get("team") for t in tickets}
    by_epic = {e["key"]: e for e in epics}
    qs = {q["key"]: q for q in quarters}
    rows = []
    for i in inits:
        q = qs.get(i["quarter"])
        if q is None:
            continue
        p = progress_of(i, tickets)
        mine = [by_epic[k] for k in i["epics"] if k in by_epic]
        teams = list(dict.fromkeys(e["team"] for e in mine if e["team"])) \
            or list(dict.fromkeys(filter(None, (team_of_ticket.get(k) for k in TICKET.findall(i.get("text") or "")))))\
            or [t for t in [team_of.get(i["owner"])] if t]
        eps = []
        for e in mine:
            done = [t for t in tickets if t.get("epic") == e["key"]]
            eps.append({"key": e["key"], "name": e["name"], "team": e["team"], "due": e["end"],
                        "roles": roles.get(e["team"], NO_ROLES), "done": sum(t["status"] == "done" for t in done),
                        "total": len(done), "blocked": sum(t["status"] == "blocked" for t in done),
                        "plan_key": links.get(f"epic:{e['key']}")})
        rows.append({**i, "progress": p, "suggested": suggest(i, p, tickets, q, today), "teams": teams,
                     "roles": roles.get(teams[0], NO_ROLES) if len(teams) == 1 else None, "epics": eps,
                     "theme_no": next((n for n, o in enumerate(q.get("objectives", []), 1) if o["title"] == i["objective"]), None),
                     "plan_key": links.get(f"kr:{i['key']}"), "theme_title": i.get("theme_title") or i["objective"], "theme_key": i.get("theme_ext") or (f"theme:{i['theme']}" if i.get("theme") else None),
                     "theme_plan_key": links.get(i.get("theme_ext") or f"theme:{i.get('theme')}"),
                     "tickets": ticket_counts(i, mine, tickets),
                     "due": max((e["end"] for e in mine), default=q["end"])})
    return {"quarters": [{"key": q["key"], "name": q["name"], "state": q["state"], "current": bool(cur and q["key"] == cur["key"])}
                         for q in sorted(quarters, key=lambda q: q["start"])],
            "rows": rows, "days_left": (d(cur["end"]) - today).days if cur else None}


def task(t: dict) -> dict:
    return {k: t.get(k) for k in ("key", "title", "status", "assignee", "priority", "sprint", "epic", "team", "type", "created", "estimate")}


def work_item(kind: str, key: str, quarters: list[dict], inits: list[dict], epics: list[dict], tickets: list[dict],
              people: list[dict], roles: dict, today: date, links: dict | None = None, releases: dict | None = None) -> dict | None:
    """One initiative or epic opened up: its numbers and every ticket under it (the modal groups them)."""
    links = links or {}
    rows = initiatives_table(quarters, inits, epics, tickets, people, roles, today, links)["rows"]
    if kind == "initiative":
        r = next((x for x in rows if x["key"] == key), None)
        if r is None:
            return None
        mine = under(r, {e["key"] for e in r["epics"]}, tickets)
        keep = {k: r[k] for k in ("key", "quarter", "objective", "theme_no", "owner", "status", "suggested", "note", "progress",
                                  "target", "current", "unit", "teams", "roles", "due", "plan_key", "theme_plan_key", "theme_key", "theme_title", "epics")}
        raw = next(i for i in inits if i["key"] == key)
        keep.update(state=raw.get("state"), links=(releases or {}).get(r["plan_key"]) or {})  # the links in its release doc
        return {**keep, "today": today.isoformat(), "days_left": (d(r["due"]) - today).days, "kind": "initiative", "title": r.get("short") or r["text"],
                "full_title": r["text"], "initiative": None, "playbook": playbook(mine), "tickets": [task(t) for t in mine]}
    if kind == "epic":
        e = next((x for x in epics if x["key"] == key), None)
        if e is None:
            return None
        mine = [t for t in tickets if t.get("epic") == key]
        parent = next((r for r in rows if any(x["key"] == key for x in r["epics"])), None)
        done = sum(t["status"] == "done" for t in mine)
        return {"kind": "epic", "today": today.isoformat(), "key": key, "title": e["name"], "team": e["team"], "roles": roles.get(e["team"], NO_ROLES),
                "due": e["end"], "days_left": (d(e["end"]) - today).days, "done": done, "total": len(mine), "progress": round(done / len(mine), 3) if mine else None,
                "plan_key": links.get(f"epic:{key}"), "initiative": {"key": parent["key"], "title": parent["text"], "theme_no": parent["theme_no"], "quarter": parent["quarter"],
                                                            "theme_key": parent["theme_key"], "theme_title": parent["theme_title"]} if parent else None,
                "tickets": [task(t) for t in mine], "playbook": playbook(mine)}
    if kind == "theme":
        if key.startswith(("theme:", "stheme:")):  # the theme item a row sits under in Plane, as the page names it
            mine = [r for r in rows if r["theme_key"] == key]
            if not mine:
                return None
            title, owner, qkey, no = mine[0]["theme_title"], None, None, None
            due = max(r["due"] for r in mine)
        else:  # a quarter's numbered objective
            qkey, _, no = key.rpartition(":")
            q = next((x for x in quarters if x["key"] == qkey), None)
            if q is None or not no.isdigit() or not 1 <= int(no) <= len(q.get("objectives", [])):
                return None
            o = q["objectives"][int(no) - 1]
            mine = [r for r in rows if r["quarter"] == qkey and r["theme_no"] == int(no)]
            title, owner, no = o["title"], o["owner"], int(no)
            due = max((r["due"] for r in mine), default=q["end"])
        seen: dict[str, dict] = {}
        for r in mine:
            for t in under(r, {e["key"] for e in r["epics"]}, tickets):
                seen.setdefault(t["key"], t)
        theme_key = key if key.startswith(("theme:", "stheme:")) else next((i.get("theme") for i in inits if i["quarter"] == qkey and i["objective"] == title), None)
        plan_key = links.get(key if key.startswith(("theme:", "stheme:")) else f"theme:{theme_key}")
        done = sum(t["status"] == "done" for t in seen.values())
        return {"kind": "theme", "today": today.isoformat(), "key": key, "title": title, "owner": owner, "quarter": qkey, "theme_no": no,
                "plan_key": plan_key, "due": due, "days_left": (d(due) - today).days, "roles": None, "initiative": None,
                "progress": round(done / len(seen), 3) if seen else None, "teams": list(dict.fromkeys(t for r in mine for t in r["teams"])),
                "initiatives": [{k: r[k] for k in ("key", "text", "status", "progress", "due", "plan_key", "tickets", "teams")} for r in mine],
                "epics": [e for r in mine for e in r["epics"]], "tickets": [task(t) for t in seen.values()], "playbook": playbook(list(seen.values()))}
    return None


def code_of(tickets: list[dict], prs: list[dict], commits: list[dict], today: date, gitea: str) -> list[dict]:
    """PRs and commits of the last 30 days that name one of these tickets."""
    team = {t["key"]: t.get("team") for t in tickets}
    since = date.fromordinal(today.toordinal() - 30).isoformat()
    out = [{"name": f"{p['repo']}#{p['number']} {p['title']}", "url": f"{gitea}/kpal/{p['repo']}/pulls/{p['number']}", "kind": f"pr_{p['state']}",
            "repo": p["repo"], "dev": p.get("author") or "", "ticket": p["ticket"], "team": team[p["ticket"]], "day": p["updated"][:10]}
           for p in prs if p.get("ticket") in team and p["state"] in ("open", "merged") and p["updated"][:10] >= since]
    out += [{"name": f"{c['repo']} {c['sha']} {c.get('title', '')}", "url": f"{gitea}/kpal/{c['repo']}/commit/{c['sha']}", "kind": "commit_ai" if c["ai"] else "commit",
             "repo": c["repo"], "dev": c.get("author") or "", "ticket": c["ticket"], "team": team[c["ticket"]], "day": c["at"][:10]}
            for c in commits if c.get("ticket") in team and c["at"][:10] >= since]
    return sorted(out, key=lambda x: x["day"], reverse=True)


def current_sprint(sprints: list[dict], today: date) -> dict | None:
    started = sorted((s for s in sprints if d(s["start"]) <= today), key=lambda s: s["start"])
    return started[-1] if started else None


def sprint_dashboard(tickets: list[dict], sprints: list[dict], epics: list[dict], today: date, team: str = "") -> dict:
    sp = current_sprint(sprints, today)
    mine = [t for t in tickets if sp and t.get("sprint") == sp["key"] and (not team or t["team"] == team)]
    by_team: dict[str, Counter] = defaultdict(Counter)
    for t in mine:
        by_team[t["team"]][t["status"]] += 1
    names = {e["key"]: e for e in epics}
    rows = []
    for key in sorted({t["epic"] for t in mine if t.get("epic")}):
        all_ = [t for t in tickets if t.get("epic") == key]
        e = names.get(key, {})
        rows.append({"epic": key, "name": e.get("name", key), "team": e.get("team"), "lead": e.get("lead"),
                     "done": sum(t["status"] == "done" for t in all_), "total": len(all_)})
    day = (today - d(sp["start"])).days + 1 if sp else None
    return {"sprint": sp, "day": day, "total": len(mine), "by_team": {k: dict(v) for k, v in by_team.items()},
            "blocked": [t for t in mine if t["status"] == "blocked"], "epics": rows}


BUSY = ["blocked", "in_progress", "in_review", "in_qa", "todo"]


def my_status(username: str, people: list[dict], tickets: list[dict], updates: list[dict], sprints: list[dict],
              today: date) -> dict | None:
    by = {p["username"]: p for p in people}
    me = by.get(username)
    if me is None:
        return None
    sp = current_sprint(sprints, today)

    def now_on(u):
        live = [t for t in tickets if t.get("assignee") == u and t["status"] in OPEN and (not sp or t.get("sprint") == sp["key"])]
        return min(live, key=lambda t: BUSY.index(t["status"])) if live else None
    mates = [{"person": p, "ticket": now_on(p["username"])} for p in people
             if me.get("team") and p.get("team") == me["team"] and p["username"] != username]
    joined = d(me["joined"]) if me.get("joined") else None
    return {"person": me, "manager": by.get(me.get("manager")), "team": me.get("team"), "sprint": sp,
            "my_tickets": [t for t in tickets if t.get("assignee") == username and t["status"] in OPEN],
            "is_new": bool(joined and 0 <= (today - joined).days <= 14), "teammates": mates, "updates": updates[:5]}


def team_list(people: list[dict]) -> list[dict]:
    """Every team in the company, from People: head count, the usual manager as lead, and where they sit."""
    by: dict[str, list[dict]] = defaultdict(list)
    for p in people:
        if p.get("team"):
            by[p["team"]].append(p)
    return [{"team": t, "people": len(m), "lead": Counter(p.get("manager") for p in m).most_common(1)[0][0],
             "companies": dict(Counter(p.get("company") for p in m))}
            for t, m in sorted(by.items(), key=lambda kv: (-len(kv[1]), kv[0]))]


def team_status(team: str, people: list[dict], tickets: list[dict], sprints: list[dict], today: date) -> dict | None:
    sp = current_sprint(sprints, today)
    members = [p for p in people if p.get("team") == team]
    if not members:
        return None

    def now_on(u):
        live = [t for t in tickets if t.get("assignee") == u and t["status"] in OPEN and (not sp or t.get("sprint") == sp["key"])]
        return min(live, key=lambda t: BUSY.index(t["status"])) if live else None
    return {"team": team, "sprint": sp, "members": [{"person": p, "ticket": now_on(p["username"])} for p in sorted(members, key=lambda p: p["username"])]}


def kind_of(t: dict) -> str:
    """Dashboard widget a ticket belongs to: bugs, or tasks (everything else). Automation runs aren't tickets: that widget stays empty."""
    return "bug" if t.get("type") == "Bug" else "task"


def dashboard(quarters: list[dict], inits: list[dict], epics: list[dict], tickets: list[dict], today: date, links: dict) -> dict:
    """The current quarter, flattened for the Dashboards page: the tiles filter these lists and the widgets group the tickets."""
    q = current_quarter(quarters, today)
    known = {x["key"]: [o["title"] for o in x.get("objectives", [])] for x in quarters}
    mine = [i for i in inits if i["quarter"] in known]  # every quarter: the filter bar on the page narrows it
    objectives = known.get(q["key"], []) if q else []
    theme_no = {i["key"]: (known[i["quarter"]].index(i["objective"]) + 1 if i["objective"] in known[i["quarter"]] else None) for i in mine}
    quarter_of = {i["key"]: i["quarter"] for i in mine}
    by_epic = {e["key"]: e for e in epics}
    owner: dict[str, str] = {}  # ticket key -> initiative that claims it (its epic's, or the one naming it)
    for i in mine:
        for t in tickets:
            if t.get("epic") in i["epics"] or t["key"] in set(TICKET.findall(i.get("text") or "")):
                owner.setdefault(t["key"], i["key"])
    eps = [by_epic[k] for i in mine for k in i["epics"] if k in by_epic]
    out = [{**task(t), "kind": kind_of(t), "initiative": owner[t["key"]], "theme_no": theme_no[owner[t["key"]]], "quarter": quarter_of[owner[t["key"]]]}
           for t in tickets if t["key"] in owner]
    return {"today": today.isoformat(), "quarter": {"key": q["key"], "name": q["name"]} if q else None,
            "themes": [{"no": n, "title": t} for n, t in enumerate(objectives, 1)],
            "initiatives": [{"key": i["key"], "text": i["text"], "quarter": i["quarter"], "theme_no": theme_no[i["key"]], "epics": i["epics"]} for i in mine],
            "epics": [{"key": e["key"], "name": e["name"], "team": e["team"],
                       "initiative": next(i["key"] for i in mine if e["key"] in i["epics"])} for e in eps],
            "tickets": out}


def chat_summary(chat: dict | None) -> dict:
    """The Mattermost widget: whether chat is connected, and this person's week there (no week = quiet, or not connected)."""
    chat = chat or {}
    week = chat.get("week") or {}
    return {"connected": bool(chat.get("connected")), "total": week.get("total", 0),
            "channels": [{"name": n, "count": c} for n, c in sorted((week.get("channels") or {}).items(), key=lambda kv: (-kv[1], kv[0]))],
            "latest": week.get("latest", [])}


STAGES = [("design", "Design"), ("plan", "Plan"), ("dev", "Dev"), ("test", "Test"), ("release", "Release")]


def stage_of(t: dict) -> str:
    """Where a ticket sits in a feature's life: design tickets stay in Design; otherwise its status decides
    (to do = Plan, being worked or blocked = Dev, in QA = Test, done = Release)."""
    if "design" in (t.get("labels") or []):
        return "design"
    return {"todo": "plan", "in_qa": "test", "done": "release"}.get(t["status"], "dev")


def playbook(tickets: list[dict]) -> list[dict]:
    """The Playbook: Design, Plan, Dev, Test and Release, with how many tickets sit in each. `current` is the first stage that still has open work."""
    by: dict[str, list[dict]] = {k: [] for k, _ in STAGES}
    for t in tickets:
        by[stage_of(t)].append(t)
    out = [{"key": k, "name": n, "count": len(by[k]), "pct": round(100 * len(by[k]) / len(tickets)) if tickets else None,
            "tickets": [t["key"] for t in by[k]], "current": False} for k, n in STAGES]
    cur = next((s for s in out if any(t["status"] != "done" for t in by[s["key"]])), None)
    if cur:
        cur["current"] = True
    return out


STALE_DAYS = 7  # an open ticket on someone with no update for more than this needs their attention
ROLE_LABEL = [("em", "EM"), ("pm", "PM"), ("dev_lead", "Dev Lead"), ("qa_lead", "QA Lead")]


def person_work(username: str, quarters: list[dict], inits: list[dict], epics: list[dict], tickets: list[dict], prs: list[dict],
                people: list[dict], roles: dict, sprints: list[dict], today: date, links: dict | None = None,
                chat: dict | None = None, blockers: dict | None = None) -> dict | None:
    """Everything My Status shows for one person: their initiatives, sprint tickets, what needs attention, what is blocked,
    their PRs and how CI is doing on them. Automation runs aren't matched to people yet, so that stays empty."""
    me = next((p for p in people if p["username"] == username), None)
    if me is None:
        return None
    rows = initiatives_table(quarters, inits, epics, tickets, people, roles, today, links or {})["rows"]
    live = {q["key"] for q in quarters if q.get("state") != "done"}
    sp = current_sprint(sprints, today)
    mine = [t for t in tickets if t.get("assignee") == username]
    mine_keys = {t["key"] for t in mine}
    involved, leads = [], {}  # initiative -> the teams whose loose work they triage (None: all of it, they own it)
    for r in rows:
        if r["quarter"] not in live:
            continue
        why = ["Owner"] if r["owner"] == username else []
        for team in r["teams"]:
            why += [f"{label} of {team}" for role, label in ROLE_LABEL if roles.get(team, {}).get(role) == username]
        if mine_keys & {t["key"] for t in under(r, {e["key"] for e in r["epics"]}, tickets)}:
            why.append("Has tickets in it")
        if why:
            if r["status"] != "done":  # finished ones aren't listed; they still count below for what a lead should triage
                involved.append({**{k: r[k] for k in ("key", "text", "theme_no", "quarter", "status", "plan_key", "teams")}, "short": r.get("short") or r["text"], "why": why})
            led = {w.rsplit(" of ", 1)[1] for w in why if w.startswith(("EM of", "Dev Lead of"))}
            if "Owner" in why:
                leads[r["key"]] = None
            elif led:
                leads[r["key"]] = led
    attention = []
    for t in mine:
        if t["status"] not in OPEN:
            continue
        reasons = (["No priority"] if t.get("priority") in (None, "none", "") else []) + (["No estimate"] if t.get("estimate") is None else []) \
            + (["No epic"] if not t.get("epic") else [])
        idle = (today - d(t["updated"])).days if t.get("updated") else 0  # no date, nothing to say
        if idle > STALE_DAYS:
            reasons.append(f"No update for {idle} days")
        if reasons:
            attention.append({**task(t), "reasons": reasons})
    for r in rows:
        if r["key"] in leads:
            for t in under(r, {e["key"] for e in r["epics"]}, tickets):
                if (t["status"] in OPEN and not t.get("assignee") and t.get("priority") in ("urgent", "high") and all(a["key"] != t["key"] for a in attention)
                        and (leads[r["key"]] is None or t.get("team") in leads[r["key"]])):
                    attention.append({**task(t), "reasons": [f"Unassigned · {t['priority']}"]})
    attention.sort(key=lambda a: (-len(a["reasons"]), a["key"]))
    theirs = sorted((p for p in prs if p.get("author") == username), key=lambda p: p.get("updated") or "", reverse=True)[:10]
    runs = [{k: p.get(k) for k in ("repo", "number", "title", "ci", "ticket")} for p in theirs if p.get("ci")]
    passed = sum(r["ci"] == "success" for r in runs)
    failed = sum(r["ci"] in ("failure", "error") for r in runs)
    return {"person": me, "initiatives": involved, "sprint": sp,
            "sprint_tickets": sorted((task(t) for t in mine if sp and t.get("sprint") == sp["key"]), key=lambda t: (BUSY.index(t["status"]) if t["status"] in BUSY else 9, t["key"])),
            "attention": attention, "blocked": [{**task(t), "blocked_by": (blockers or {}).get(t["key"])} for t in mine if t["status"] == "blocked"],
            "prs": [{k: p.get(k) for k in ("repo", "number", "title", "state", "ci", "ticket", "reviewers", "updated")} for p in theirs],
            "ci": {"passed": passed, "failed": failed, "running": len(runs) - passed - failed, "total": len(runs),
                   "pass_pct": round(100 * passed / (passed + failed)) if passed + failed else None, "runs": runs},
            "automation": [], "chat": chat_summary(chat)}


def exec_pulse(months: list[dict], cash: list[dict], people: list[dict], customers: list[dict], inits: list[dict],
               quarters: list[dict], tickets: list[dict], commits: list[dict], today: date) -> dict:
    this_month = today.strftime("%Y-%m")
    past = sorted((m for m in months if m["month"] < this_month), key=lambda m: m["month"])  # closed months only
    bal = sorted((c for c in cash if c["month"] < this_month), key=lambda c: c["month"])
    last = past[-1] if past else {}
    q = current_quarter(quarters, today)
    goal = next((i["target"] for i in inits if q and i["quarter"] == q["key"] and i.get("unit") == "usd"), None)
    cash_now = bal[-1]["balance_usd"] if bal else None
    burn = last.get("burn_usd")
    team_of = {p["username"]: p.get("team") for p in people}
    since = today - timedelta(days=30)
    ai_teams = sorted({team_of[c["author"]] for c in commits if c.get("ai") and team_of.get(c.get("author"))
                       and d(c["at"]) >= since})
    open_ = [t for t in tickets if t.get("release") and t["status"] in OPEN]
    nxt = min((t["release"] for t in open_), default=None, key=lambda v: [int(x) for x in v.split(".")])
    rel = [t for t in open_ if t["release"] == nxt]
    cur_inits = [i for i in inits if q and i["quarter"] == q["key"] and i.get("status")]
    return {
        "as_of": last.get("month"),
        "mrr": {"value": last.get("revenue_usd"), "goal": goal,
                "series": [{"month": m["month"], "value": m["revenue_usd"]} for m in past[-6:]]},
        "burn": burn, "costs": last.get("costs_usd"), "cash": cash_now,
        "runway_months": int(cash_now // burn) if cash_now and burn else None,
        "headcount": {"total": len(people), "by_company": dict(Counter(p.get("company") for p in people))},
        "customers": len(customers),
        "okr_counts": dict(Counter(i["status"] for i in cur_inits)),
        "delivery": {"release": nxt, "open": len(rel), "blocked": sum(t["status"] == "blocked" for t in rel)},
        "ai_rollout": {"teams_with_ai": len(ai_teams), "teams": ai_teams,
                       "teams_total": len({p.get("team") for p in people if p.get("team")})},
    }


def org_tree(people: list[dict]) -> list[dict]:
    """Director > Engineering Manager > Team, from People, for Engineering only (teams whose lead reports up to the VP Engineering).
    A team's manager is its usual manager (its lead); their manager is the director."""
    by = {p["username"]: p for p in people}
    in_eng = lambda u: any((by.get(x) or {}).get("title") == "VP Engineering" for x in (u, (by.get(u) or {}).get("manager"), (by.get((by.get(u) or {}).get("manager")) or {}).get("manager")))  # noqa: E731
    lead = {t["team"]: t["lead"] for t in team_list(people) if in_eng(t["lead"])}
    tree: dict[str, dict[str, list[str]]] = defaultdict(lambda: defaultdict(list))
    for team, em in lead.items():
        tree[(by.get(em) or {}).get("manager") or "none"][em].append(team)
    name = lambda u: by.get(u, {}).get("name", u)  # noqa: E731
    return [{"director": dr, "name": name(dr), "ems": [{"em": em, "name": name(em), "teams": sorted(ts)} for em, ts in sorted(ems.items())]}
            for dr, ems in sorted(tree.items())]


def automation(runs: list[dict], tests: list[dict], prs: list[dict], commits: list[dict], people: list[dict], deploys: list[dict], jobs: list[dict], today: date,
               director: str = "", em: str = "", team: str = "") -> dict:
    """The Automation page: latest nightly check, run history, suite growth by month, coverage by team and by service, the PR pipeline.
    Director, EM and team narrow every widget to the teams under them."""
    tree = org_tree(people)
    teams = {t for d in tree if not director or d["director"] == director for e in d["ems"] if not em or e["em"] == em for t in e["teams"] if not team or t == team}
    narrowed = bool(director or em or team)
    mine = lambda t: (not narrowed) if t is None else t in teams  # noqa: E731  Engineering only; no team (old runs, bots) counts until you pick one
    who = {p["username"]: p.get("team") for p in people}
    em_of = {t["team"]: t["lead"] for t in team_list(people)}
    meta = {t["name"]: {k: v for k, v in t.items() if k not in ("removed", "last_seen")} for t in tests}
    # runs from before the suite classified its tests have only a name and an outcome: take the rest from the catalogue
    runs = sorted(({**r, "tests": [{**meta.get(t["name"], {}), **t} for t in r["tests"]]} for r in runs), key=lambda r: r.get("started") or "")
    if True:  # re-count each run for just these teams (a run from before tests carried a team is kept whole until you pick one)
        cut = []
        for r in runs:
            ts = [t for t in r["tests"] if mine(t.get("team"))]
            c = Counter(t["outcome"] for t in ts)
            cut.append({**r, "tests": ts, "passed": c["passed"], "failed": c["failed"] + c["error"], "skipped": c["skipped"],
                        "conclusion": "failure" if c["failed"] + c["error"] else "success"})
        runs = [r for r in cut if r["tests"]]
    prs = [p for p in prs if mine(who.get(p["author"]))]
    commits = [c for c in commits if mine(who.get(c.get("author")))]
    live = [t for t in tests if not t.get("removed") and mine(t.get("team"))]
    last = runs[-1] if runs else None
    latest = {t["name"]: t["outcome"] for t in (last or {}).get("tests", [])}
    since = (today - timedelta(days=30)).isoformat()
    by_service: dict[str, Counter] = defaultdict(Counter)
    for t in (last or {}).get("tests", []):
        if t.get("service"):
            by_service[t["service"]][t["outcome"]] += 1
    months = Counter((t.get("added") or "")[:7] for t in live if t.get("added"))
    total, growth = 0, []
    for m in sorted(months):
        total += months[m]
        growth.append({"month": m, "added": months[m], "total": total})
    team = defaultdict(Counter)
    for t in live:
        team[t.get("team") or "?"][t.get("category") or "?"] += 1
    done = [p for p in prs if p.get("ci")]
    recent = [x for x in deploys if x["at"][:10] >= since]
    main = [x for x in recent if x["ref"] == "main"]
    cats: dict[str, Counter] = defaultdict(Counter)
    for t in (last or {}).get("tests", []):
        if t["outcome"] != "not_run":
            cats[t.get("category") or "?"][t["outcome"]] += 1
    rate = lambda n, of: round(100 * n / of) if of else None  # noqa: E731
    releases = [x["seconds"] for x in recent if x["ref"] == "tag" and x["ok"] and x.get("seconds") is not None]
    kpi = {"deploys": sum(x["ok"] for x in main), "green_pct": rate(sum(x["ok"] for x in main), len(main)),
           "pass_pct": rate(sum(v["passed"] for v in cats.values()), sum(sum(v.values()) for v in cats.values())),
           "pass_tests": sum(sum(v.values()) for v in cats.values()),
           "automated": sum((t.get("added") or "") >= since for t in live),
           "release_seconds": round(sum(releases) / len(releases)) if releases else None}
    return {
        "last": last, "runs": [r for r in runs if (r.get("started") or "")[:10] >= since],
        # one row per thing, for the widgets to group however the viewer picks
        "rows": [{**t, "outcome": latest.get(t["name"], "not_run"), "month": (t.get("added") or "")[:7], "em": em_of.get(t.get("team"), ""), "run_url": (last or {}).get("url")} for t in live],
        "deploys": dict(Counter(x["service"] for x in recent if x["ref"] == "main" and x["ok"])),
        "jobs": [{**j, "runs": [r for r in j.get("runs", []) if r["at"][:10] >= since]} for j in sorted(jobs, key=lambda j: (j["repo"], j["file"]))],
        "kpi": kpi,
        # every deployment in 30 days, to staging (a build of main) or to prod (a run of infra-deploy), newest first
        "deploy_rows": sorted(({**{k: x.get(k) for k in ("service", "at", "version", "ok", "seconds", "url", "event", "title")}, "site": "prod" if x["ref"] == "prod" else "staging"}
                               for x in recent if x["ref"] in ("main", "prod")), key=lambda x: x["at"], reverse=True),
        # per service: its latest good build of main (what staging runs) and latest release (tag build)
        "service_info": {sv: {"deploys": sum(x["service"] == sv and x["ref"] == "main" and x["ok"] for x in recent), "green_pct": rate(sum(x["service"] == sv and x["ok"] for x in main), sum(x["service"] == sv for x in main)),
                              **{ref: max((x for x in deploys if x["service"] == sv and x["ref"] == ref and x["ok"]), key=lambda x: x["at"], default=None)
                              for ref in ("main", "tag")}} for sv in {x["service"] for x in deploys}},
        "pr_rows": [{"key": f"{p['repo']}#{p['number']}", "title": p["title"], "repo": p["repo"], "author": p["author"], "state": p["state"], "ci": p.get("ci") or "none", "team": who.get(p["author"]) or ""} for p in prs if (p.get("updated") or "9")[:10] >= since or p["state"] == "open"],
        "commit_rows": [{"repo": c.get("repo", ""), "author": c.get("author") or "", "ai": bool(c.get("ai")), "day": c["at"][:10], "sha": c.get("sha", ""), "team": who.get(c.get("author")) or ""} for c in commits if c["at"][:10] >= since],
        "pass_rate": round(sum(r["conclusion"] == "success" for r in runs) / len(runs), 3) if runs else None,
        "tests": len(live), "types": dict(Counter(t.get("type") or "?" for t in live)),
        "growth": growth,
        "teams": [{"team": k, **v, "total": sum(v.values())} for k, v in sorted(team.items(), key=lambda kv: -sum(kv[1].values()))],
        "services": [{"service": k, "passed": v["passed"], "failed": v["failed"] + v["error"], "skipped": v["skipped"]} for k, v in sorted(by_service.items())],
        "prs": {"open": sum(p["state"] == "open" for p in prs), "merged": sum(p["state"] == "merged" for p in prs),
                "ci_passing": sum(p["ci"] == "success" for p in done), "ci_total": len(done),
                "failing": [{"key": f"{p['repo']}#{p['number']}", "title": p["title"], "author": p["author"]} for p in prs if p["state"] == "open" and p.get("ci") in ("failure", "error")]},
        "commits": {"total": sum(c["at"][:10] >= since for c in commits), "ai": sum(c["at"][:10] >= since and c.get("ai", False) for c in commits)},
    }
