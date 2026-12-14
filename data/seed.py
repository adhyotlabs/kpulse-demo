"""Adds FICTIONAL data to demo.db for the Executive Pulse and AWS-spend widgets: test pyramid, CI runs, commits, AI usage,
external bugs, prod monitoring and cloud costs. Deterministic (fixed seed) and safe to rerun.   python data/seed.py"""
import json
import random
import sqlite3
from datetime import date, datetime, timedelta
from pathlib import Path

R = random.Random(7)
TODAY = date(2026, 12, 7)  # the demo's pinned "today" (KPULSE_DEMO_TODAY in the Dockerfile)
con = sqlite3.connect(Path(__file__).with_name("demo.db"))
SYNCED = "2026-12-06 09:00:00.000000"


def put(source, kind, key, data):
    con.execute("insert or replace into records(source, kind, key, data, synced_at) values (?,?,?,?,?)", (source, kind, key, json.dumps(data), SYNCED))


def rows(source, kind):
    return [json.loads(r[0]) for r in con.execute("select data from records where source=? and kind=?", (source, kind))]


def iso(d: date, h=9, m=0):
    return datetime(d.year, d.month, d.day, h, m, R.randint(0, 59)).strftime("%Y-%m-%dT%H:%M:%SZ")


for kind in ("test", "run", "job", "deploy", "commit", "usage", "service", "cost"):  # start clean: only our own rows
    con.execute("delete from records where key like 'demo-%' and kind=?", (kind,))
con.execute("delete from records where source='deploys' and key like '%#demo-%'")
con.execute("delete from records where source='qa' and kind='run' and key>='60' and length(key)=2")
con.execute("delete from records where source='jobs' and key like '%/ci.yml'")

people = rows("people", "person")
ENG = ["CORE", "SCAN", "VULN", "WEB", "SRE", "DEVOPS"]
devs = {t: [p["username"] for p in people if p["team"] == t] for t in ENG}
qa = [p["username"] for p in people if p["team"] == "Quality"]
tickets = [t for t in rows("plane", "ticket")]
team_tickets = {t: [x for x in tickets if x["team"] == t] for t in ENG}

# ---- the test suite: a real pyramid (a lot of unit, fewer db and api, some ui, a few llm evals); smoke is a category, not a type ---------------
SERVICES = ["service-vm-api", "service-vm-ui", "service-docs"]
MIX = [("unit", 212), ("db", 46), ("api", 128), ("ui", 64), ("llm", 22)]
FAIL = {"unit": 0.01, "db": 0.03, "api": 0.04, "ui": 0.08, "llm": 0.12}  # higher up the pyramid, flakier
TEAM_INIT = {"CORE": ["core-14", "core-org", "core-assets"], "SCAN": ["scan-reliability"], "VULN": ["vuln-priority"], "WEB": ["web-reports", "core-import"]}
n = 0
for typ, count in MIX:
    for i in range(count):
        n += 1
        team = R.choices(["CORE", "SCAN", "VULN", "WEB"], weights=[40, 22, 18, 20])[0]
        svc = "service-vm-ui" if typ == "ui" else R.choice(SERVICES[:2])
        smoke = typ in ("api", "ui") and R.random() < 0.2
        put("qa", "test", f"demo-{n}", {"name": f"test_{typ}_{n:03d}.py::test_{typ}_case_{i + 1}", "category": "smoke" if smoke else "regression", "owner": R.choice(devs[team]), "team": team,
            "initiative": R.choice(TEAM_INIT[team]), "automated_by": R.choice(qa), "type": typ, "service": svc,
            "added": (date(2026, 5, 4) + timedelta(days=R.randint(0, 200))).isoformat(), "removed": None, "last_seen": "2026-12-06T20:30:22Z"})
catalogue = rows("qa", "test")


def outcome(fail_rate):
    x = R.random()
    return "failed" if x < fail_rate else "skipped" if x < fail_rate + 0.03 else "passed"


run_no = 59
for back in range(8, 0, -1):  # one nightly run a day, 29 Nov .. 6 Dec; the latest carries a few real failures
    run_no += 1
    d = TODAY - timedelta(days=back)
    tests = [{"name": t["name"], "outcome": outcome(FAIL.get(t.get("type"), 0.04) * (1.5 if back == 1 else 0.6))} for t in catalogue]
    c = {o: sum(t["outcome"] == o for t in tests) for o in ("passed", "failed", "skipped")}
    put("qa", "run", str(run_no), {"run": run_no, "event": "schedule", "conclusion": "failure" if c["failed"] else "success", "started": iso(d, 20, 30), "finished": iso(d, 20, 41),
        "seconds": R.randint(420, 700), "url": f"https://gitea.example/kpal/qa-automation/actions/runs/{run_no}", "passed": c["passed"], "failed": c["failed"], "skipped": c["skipped"],
        "tests": tests, "env": "staging"})

# ---- CI jobs and deployments over the last 30 days -----------------------------------------------------------------------------------
def job_runs(repo, count, ok, event="push"):
    out = []
    for i in range(count):
        d = TODAY - timedelta(days=R.randint(0, 29))
        out.append({"result": "success" if R.random() < ok else "failure", "at": iso(d, R.randint(8, 19), R.randint(0, 59)), "url": f"https://gitea.example/kpal/{repo}/actions/runs/{100 + i}", "event": event})
    return sorted(out, key=lambda r: r["at"])


OWNER = {"service-vm-api": "CORE", "service-vm-ui": "WEB", "service-docs": "VULN", "scan-worker": "SCAN", "postgres": "CORE", "edge-proxy": "WEB", "qa-automation": "Quality"}  # who owns what, so the team filter reaches CI and prod
for repo, count, ok in [("service-vm-api", 26, 0.88), ("service-vm-ui", 21, 0.92), ("service-docs", 9, 0.95)]:
    job_runs_ = job_runs(repo, count, ok)
    if repo == "service-vm-api":
        job_runs_[-1]["result"] = "failure"  # the newest run is red, so the owning team has something to look at
    put("jobs", "job", f"{repo}/ci.yml", {"repo": repo, "file": "ci.yml", "name": "ci", "team": OWNER[repo], "crons": [], "runs": job_runs_})
nightly = [r for r in rows("qa", "run") if r["event"] == "schedule" and int(r["run"]) >= 60]
key = "qa-automation/staging-check.yml"
job = json.loads(con.execute("select data from records where source='jobs' and key=?", (key,)).fetchone()[0])
job["runs"] = [r for r in job["runs"] if not r["url"].endswith(tuple(f"/runs/{n}" for n in range(60, 70)))]  # rerun-safe
job["team"] = OWNER["qa-automation"]
job["runs"] += [{"result": "failure" if r["failed"] else "success", "at": r["started"], "url": r["url"], "event": "schedule"} for r in nightly]
con.execute("update records set data=? where source='jobs' and key=?", (json.dumps(job), key))
for sv in SERVICES:
    for i in range(4):
        d = TODAY - timedelta(days=R.randint(0, 20))
        put("deploys", "deploy", f"{sv}#demo-{i}", {"service": sv, "at": iso(d, 14), "ref": "main", "ok": R.random() < 0.9, "seconds": R.randint(40, 120), "url": f"https://gitea.example/kpal/{sv}/actions/runs/{200 + i}",
            "event": "push", "title": "Merge pull request", "version": f"{R.getrandbits(28):07x}"})
    put("deploys", "deploy", f"{sv}#demo-tag", {"service": sv, "at": iso(TODAY - timedelta(days=R.randint(3, 15)), 15), "ref": "tag", "ok": True, "seconds": R.randint(300, 700),
        "url": f"https://gitea.example/kpal/{sv}/actions/runs/300", "event": "push", "title": "Release", "version": "1.4.0"})

# ---- commits (about 40% AI-assisted) and the AI sessions behind them ------------------------------------------------------------
for i in range(120):
    team = R.choice(ENG)
    who, tk = R.choice(devs[team]), R.choice(team_tickets[team])
    put("gitea", "commit", f"demo-{i}", {"repo": R.choice(SERVICES), "sha": f"{R.getrandbits(160):040x}", "author": who, "at": iso(TODAY - timedelta(days=R.randint(0, 29)), R.randint(8, 19)),
        "ai": R.random() < 0.4, "ticket": tk["key"], "title": tk["title"]})
AI_TEAMS = ["CORE", "SCAN", "VULN", "WEB", "SRE"]
AI_PEOPLE = {t: R.choice(devs[t]) for t in AI_TEAMS}  # one person per team runs the AI sessions: a short widget, still by team
RM = random.Random(17)  # its own stream, so the main one is untouched
BEDROCK = ["Claude Sonnet 4.5", "Claude Haiku 4.5", "Claude Opus 4.1", "Amazon Nova Pro", "Llama 3.3 70B", "Mistral Large 2"]
for i in range(18):
    team = AI_TEAMS[i % 5] if i < 10 else R.choice(["CORE", "CORE", "SCAN", "VULN", "WEB", "SRE"])
    tk = R.choice(team_tickets[team])
    put("agentusage", "usage", f"demo-{i}", {"at": iso(TODAY - timedelta(days=R.randint(0, 20)), R.randint(8, 22)), "character": AI_PEOPLE[team], "ticket": tk["key"] if RM.random() < 0.35 else None, "model": RM.choices(BEDROCK, weights=[40, 25, 10, 12, 8, 5])[0], "pr": None,
        "tokens": {"input_tokens": R.randint(40_000, 400_000), "output_tokens": R.randint(8_000, 90_000), "cache_creation_input_tokens": R.randint(0, 200_000)}, "session_pct": R.randint(5, 45), "week_pct": R.randint(10, 60)})

# ---- bugs: a realistic flow (about 65-80 created a month across the teams, most resolved, a backlog that builds, ~11% reported by customers) ----
con.execute("delete from records where source='plane' and kind='ticket' and json_extract(data, '$.demo_seed') = 1")  # rerun-safe
tickets = rows("plane", "ticket")
nums = {}
for t in tickets:
    team, n = t["key"].rsplit("-", 1)
    nums[team] = max(nums.get(team, 0), int(n))
AREAS = {"CORE": ["Asset list", "Org settings", "API keys", "CSV import", "Tenancy checks", "User invites", "Audit log"], "SCAN": ["Scheduler", "Scan queue", "Domain verify", "Port scan", "TLS check", "Agent heartbeat"],
         "VULN": ["Feed sync", "CVE matching", "Severity scoring", "Report export", "Email digest"], "WEB": ["Dashboard", "Asset table", "Filters", "Settings form", "Login page", "Charts"],
         "SRE": ["Alert rules", "Grafana panel", "Backup job", "Autoscaling", "Log shipping"], "DEVOPS": ["CI pipeline", "Image build", "Deploy job", "Secrets rotation"]}
SYMPTOMS = ["times out on large orgs", "shows stale data after refresh", "returns 500 for empty input", "duplicates rows after a retry", "wrong count after filtering", "is slow (over 5s) at peak",
            "drops the last item", "fails silently", "double-sends notifications", "shows the wrong timezone", "breaks on non-ASCII names", "paginates incorrectly"]
TEAM_W = {"CORE": 24, "SCAN": 22, "VULN": 18, "WEB": 20, "SRE": 10, "DEVOPS": 6}
cust = [c["name"].lower().replace(" ", "-") for c in rows("customers", "customer")][:10]
cust_w = [9, 6, 4, 3, 2, 2, 1, 1, 1, 1]  # a few customers raise most of the issues
RL = random.Random(11)
MONTHS = [(date(2026, 9, 1), 30, 71, 0.97), (date(2026, 10, 1), 31, 64, 0.95), (date(2026, 11, 1), 30, 78, 0.90), (date(2026, 12, 1), 6, 24, 0.55)]
for start, days, count, resolve in MONTHS:
    for _ in range(count):
        team = R.choices(list(TEAM_W), weights=TEAM_W.values())[0]
        nums[team] = nums.get(team, 0) + 1
        made = start + timedelta(days=R.randint(0, days - 1), hours=0)
        lag = R.randint(1, 12)
        done = R.random() < resolve and made + timedelta(days=lag) < TODAY
        status = "done" if done else R.choices(["todo", "in_progress", "in_review", "in_qa", "blocked"], weights=[40, 25, 12, 13, 10])[0]
        upd = made + timedelta(days=lag) if done else made + timedelta(days=R.randint(0, max(0, (TODAY - made).days - 1)))
        labels = ["bug"] + ([f"customer:{R.choices(cust, weights=cust_w)[0]}"] if R.random() < 0.11 else [])
        if len(labels) == 1 and RL.random() < 0.08:  # a second stream, so the main one is untouched: about 18% reach customers, escape rate ~18%
            labels.append(f"customer:{RL.choices(cust, weights=cust_w)[0]}")
        key = f"{team}-{nums[team]}"
        put("plane", "ticket", key, {"key": key, "team": team, "title": f"{R.choice(AREAS[team])}: {R.choice(SYMPTOMS)}", "status": status,
            "assignee": R.choice(devs[team]) if (done or status != "todo" or R.random() < 0.5) else None, "sprint": None, "epic": None, "release": None, "priority": R.choice(["low", "medium", "medium", "high", "urgent"]),
            "updated": datetime(upd.year, upd.month, upd.day, 10, R.randint(0, 59)).isoformat(), "labels": labels, "type": "Bug", "in_plane": None,
            "created": datetime(made.year, made.month, made.day, 9, R.randint(0, 59)).isoformat(), "estimate": R.choice([1, 2, 3, 5]), "demo_seed": 1})

# ---- prod monitoring --------------------------------------------------------------------------------------------------------------
for name, up, p95, inc, status in [("service-vm-api", 99.97, 182, 1, "up"), ("service-vm-ui", 99.99, 96, 0, "up"), ("service-docs", 99.82, 240, 2, "degraded"),
                                   ("scan-worker", 99.91, 1450, 1, "up"), ("postgres", 100.0, 8, 0, "up"), ("edge-proxy", 99.99, 22, 0, "up")]:
    put("monitoring", "service", f"demo-{name}", {"service": name, "team": OWNER[name], "status": status, "uptime_30d": up, "p95_ms": p95, "incidents_30d": inc,
        "last_incident": iso(TODAY - timedelta(days=R.randint(2, 20)), 3) if inc else None})

# the monitoring summary: sites watched, synthetic monitors run on them, issues those runs found (30 days), on-call alerts per week (oldest first)
SHARE = {"CORE": (5, 56, 2, 37), "SCAN": (3, 38, 1, 20), "VULN": (2, 22, 0, 10), "WEB": (3, 40, 2, 25), "Quality": (1, 12, 0, 8)}  # sites, monitors, issues, % of alerts
ALERTS = [112, 98, 121, 104, 99, 108, 101, 95]  # alerts to on-call per week, oldest first; split by team below
by_team = {t: {"sites": v[0], "monitors": v[1], "issues": v[2], "alerts_weekly": [a * v[3] // 100 for a in ALERTS]} for t, v in SHARE.items()}
for i, a in enumerate(ALERTS):
    by_team["CORE"]["alerts_weekly"][i] += a - sum(t["alerts_weekly"][i] for t in by_team.values())  # the rounding lands on CORE
put("monitoring", "summary", "demo", {"by_team": by_team})

# ---- AWS spend by service, category (compute / storage / network) and owner, June to November ------------------------------------
LINES = [("EC2", "compute", "SCAN", 5200), ("EKS", "compute", "SRE", 3900), ("Lambda", "compute", "WEB", 700), ("S3", "storage", "CORE", 1500), ("EBS", "storage", "SRE", 1100),
         ("RDS", "storage", "CORE", 3300), ("CloudFront", "network", "WEB", 900), ("NAT gateway", "network", "DEVOPS", 1300), ("Data transfer", "network", "SCAN", 1800)]
for m, month in enumerate(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]):
    for svc, cat, owner, base in LINES:
        usd = round(base * (1.04 ** m) * R.uniform(0.95, 1.05) * (1.25 if (svc, month) == ("Data transfer", "2026-11") else 1))
        put("cloud", "cost", f"demo-{month}|{svc}", {"month": month, "service": svc, "category": cat, "owner": owner, "usd": usd})

# My Status > Action items: a couple per person so the widget is not empty (the table is empty in the frozen snapshot)
con.execute("delete from action_items")
for who, text, by, done, d in [
    ("kunal-deshpande", "Read the CSV import design doc (CORE-130)", "anand-rao", 0, 5), ("kunal-deshpande", "Set up local dev environment and run the API tests", "anand-rao", 1, 6),
    ("anand-rao", "Review the Kestrel duplicate-assets fix before Friday", "kavita-nair", 0, 4), ("anand-rao", "Agree the API rate-limit numbers with Web", "kavita-nair", 0, 3),
    ("pooja-bhattacharya", "Look into the three failing smoke tests", "anand-rao", 0, 2), ("pooja-bhattacharya", "Add the new fixtures to the nightly run", "pooja-bhattacharya", 1, 5),
]:
    at = datetime(2026, 12, 7 - d, 10, 0).strftime("%Y-%m-%d %H:%M:%S.000000")
    con.execute("insert into action_items(person, text, created_by, done, created_at, done_at) values (?,?,?,?,?,?)", (who, text, by, done, at, at if done else None))

# Kunal's board (the demo user): sprint 16 tickets in the 1.4.1 initiatives, PRs with CI results
con.execute("delete from records where source='plane' and key between 'CORE-201' and 'CORE-209' and length(key)=8")
con.execute("delete from records where source='gitea' and kind='pr' and json_extract(data,'$.author')='kunal-deshpande'")
con.execute("update records set data=json_set(data,'$.sprint','S16','$.epic','core-14','$.release','1.4.1') where source='plane' and key='CORE-130'")
KT = [("CORE-201", "Kestrel: duplicate assets after CSV import", "Bug", "in_progress", "core-assets", "urgent", 5, "2026-12-06T16:20:00"),
      ("CORE-202", "CSV import: batch the asset inserts", "Task", "in_review", "core-14", "high", 3, "2026-12-07T09:40:00"),
      ("CORE-203", "Assets table: add a 'last seen' column", "Task", "in_progress", "core-assets", "medium", 2, "2026-11-27T14:05:00"),
      ("CORE-204", "API rate limits: per-key limit config", "Task", "todo", "core-14", "medium", 5, "2026-11-25T11:00:00"),
      ("CORE-205", "Import: validate headers before parsing", "Task", "in_qa", "core-14", "medium", 2, "2026-12-07T08:15:00"),
      ("CORE-206", "Tests: import: duplicate rows are merged", "Task", "done", "core-14", "medium", 1, "2026-12-04T17:30:00"),
      ("CORE-207", "Docs: describe the CSV format", "Task", "done", "core-14", "low", 1, "2026-12-02T10:10:00")]
for key, title, typ, status, epic, prio, est, upd in KT:
    put("plane", "ticket", key, {"key": key, "team": "CORE", "title": title, "status": status, "assignee": "kunal-deshpande", "sprint": "S16", "epic": epic, "release": "1.4.1", "priority": prio,
        "updated": upd, "labels": ["bug"] if typ == "Bug" else ["chore"], "type": typ, "in_plane": None, "created": "2026-11-30T09:00:00", "estimate": est, "demo_seed": 1})
KP = [(111, "CORE-206", "Tests: import: duplicate rows are merged", "merged", "success", "2026-12-04T17:40:00Z"), (112, "CORE-202", "CSV import: batch the asset inserts", "open", "success", "2026-12-07T09:45:00Z"),
      (113, "CORE-201", "Kestrel: duplicate assets after CSV import", "open", "failure", "2026-12-06T16:30:00Z"), (114, "CORE-205", "Import: validate headers before parsing", "open", "pending", "2026-12-07T08:20:00Z"),
      (115, "CORE-207", "Docs: describe the CSV format", "merged", "success", "2026-12-02T10:20:00Z")]
for n, tk, title, state, ci, upd in KP:
    put("gitea", "pr", f"service-vm-api#{n}", {"repo": "service-vm-api", "number": n, "title": f"{tk}: {title}", "state": state, "author": "kunal-deshpande", "reviewers": ["anand-rao", "uday-bhosale"][: 1 + n % 2], "ticket": tk, "ci": ci, "updated": upd})

con.execute("update records set data=json_set(data,'$.epics',json('[\"core-assets\"]')) where source='planning' and kind='initiative' and key='2026-Q4-1-2'")  # the Kestrel initiative's work lives in the assets epic
# Anand's board is as full as Kunal's: more sprint 16 tickets, his PRs with CI results
con.execute("delete from records where source='plane' and key between 'CORE-210' and 'CORE-219' and length(key)=8")
con.execute("update records set data=json_set(data,'$.sprint','S16','$.epic','core-14') where source='plane' and key in ('CORE-121','CORE-132')")
AT = [("CORE-210", "Review: batch insert design for CSV import", "Task", "in_review", "high", "2026-12-07T10:05:00"), ("CORE-211", "1.4.1 release checklist", "Task", "in_progress", "medium", "2026-12-06T15:00:00"),
      ("CORE-212", "Plan: API rate-limit rollout", "Task", "todo", "medium", "2026-12-04T09:30:00")]
for key, title, typ, status, prio, upd in AT:
    put("plane", "ticket", key, {"key": key, "team": "CORE", "title": title, "status": status, "assignee": "anand-rao", "sprint": "S16", "epic": "core-14", "release": "1.4.1", "priority": prio,
        "updated": upd, "labels": ["chore"], "type": typ, "in_plane": None, "created": "2026-11-30T09:00:00", "estimate": 2, "demo_seed": 1})
con.execute("update records set data=json_set(data,'$.ci','success') where source='gitea' and key in ('service-vm-api#107','service-vm-api#110')")
for n, tk, title, state, ci, upd in [(116, "CORE-211", "1.4.1: bump version and changelog", "open", "success", "2026-12-06T15:10:00Z"), (117, "CORE-210", "Design note: batch inserts", "open", "failure", "2026-12-07T10:10:00Z")]:
    put("gitea", "pr", f"service-vm-api#{n}", {"repo": "service-vm-api", "number": n, "title": f"{tk}: {title}", "state": state, "author": "anand-rao", "reviewers": ["kunal-deshpande"], "ticket": tk, "ci": ci, "updated": upd})

# Mattermost: chat is "connected" and every engineer has a week of messages; Blocked by: the blocked tickets say what blocks them
RC = random.Random(13)
CHANNELS = ["team-core", "engineering", "standup", "releases", "incidents"]
LINES = ["Can someone review the fix for {t} before standup?", "{t} is waiting on the API change, I will pick it up after lunch.", "Heads up: the nightly run is red on {t}, looking now.",
         "Who can take {t}? It has been idle for a week.", "Merged the rate-limit change, please re-test {t}.", "Kestrel asked for an update on {t} today, can we give them a date?",
         "Blocked on {t}: need the staging key rotated, can SRE help?", "Pairing on {t} at 3pm, join if you can.", "Release 1.4.1 notes are in the wiki, please check {t} is listed."]
con.execute("delete from records where source='chat'")
put("chat", "status", "status", {"connected": True})
tick = [k for (k,) in con.execute("select key from records where source='plane' and kind='ticket' and key like 'CORE-%' limit 30")]
for (u,) in con.execute("select json_extract(data,'$.username') from records where source='people' and kind='person' and json_extract(data,'$.team') in ('CORE','SCAN','VULN','WEB','Quality')").fetchall():
    chans = {c: RC.randint(1, 9) for c in RC.sample(CHANNELS, RC.randint(2, 4))}
    latest = [{"channel": RC.choice(list(chans)), "at": f"2026-12-0{RC.randint(1, 6)}T{RC.randint(8, 18):02d}:{RC.randint(0, 59):02d}:00Z", "id": f"m{RC.randint(10000, 99999)}",
               "text": RC.choice(LINES).format(t=RC.choice(tick))} for i in range(3)]
    latest.sort(key=lambda m: m["at"], reverse=True)
    put("chat", "week", u, {"username": u, "total": sum(chans.values()), "channels": chans, "latest": latest})
con.execute("update records set data=json_set(data,'$.assignee','kunal-deshpande') where source='plane' and key='CORE-134'")  # a blocked ticket on Kunal, so his Blocked by is not empty
con.execute("update records set data=json_set(data,'$.status','blocked') where source='plane' and key='CORE-121'")  # and one on Anand
con.execute("delete from blockers")
for tk, text, by, d in [("CORE-134", "CORE-52: waiting on the org default scan window change before the import can be fixed", "anand-rao", 2),
                        ("CORE-121", "CORE-134: the import fix has to land first, the API keys job reads the same table", "anand-rao", 1),
                        ("CORE-52", "Decision needed from Product on the default window (7 or 14 days)", "pooja-bhattacharya", 4)]:
    con.execute("insert into blockers(ticket, text, by, at) values (?,?,?,?)", (tk, text, by, datetime(2026, 12, 7 - d, 11, 0).strftime("%Y-%m-%d %H:%M:%S.000000")))

# The Quality team (anil-kamath manages them) is the one the demo shows: a full sprint 16 board, PRs in qa-automation in every state, blockers, action items
con.execute("delete from records where source='plane' and key between 'QA-40' and 'QA-59'")
con.execute("delete from records where source='gitea' and kind='pr' and key like 'qa-automation#4%'")
QT = [("QA-40", "1.4.1 release sign-off", "Task", "in_progress", "qa-14", "high", "anil-kamath", "2026-12-07T09:10:00"),
      ("QA-41", "Quarterly test-automation report", "Task", "todo", "qa-14", "low", "anil-kamath", "2026-11-12T10:00:00"),
      ("QA-42", "Kestrel: regression test for duplicate assets", "Task", "in_progress", "core-assets", "urgent", "amit-shukla", "2026-12-06T17:30:00"),
      ("QA-43", "staging-check: fix the flaky login smoke test", "Bug", "blocked", "qa-14", "high", "amit-shukla", "2026-12-03T12:00:00"),
      ("QA-44", "Automate CSV import edge cases (non-ASCII names)", "Task", "in_progress", "qa-14", "medium", "bhavna-joshi", "2026-12-07T08:40:00"),
      ("QA-45", "Staging: nightly test-data refresh job", "Task", "in_review", "qa-14", "high", "bhavna-joshi", "2026-12-06T16:00:00"),
      ("QA-46", "Tests: assets api: duplicate rows are merged", "Task", "done", "core-assets", "medium", "bhavna-joshi", "2026-12-04T15:30:00"),
      ("QA-47", "Scan results API: contract tests", "Task", "in_qa", "qa-14", "medium", "girish-nambiar", "2026-12-07T09:00:00"),
      ("QA-48", "Smoke: health checks for scan-worker", "Task", "todo", "qa-14", "medium", "girish-nambiar", "2026-11-20T11:00:00"),
      ("QA-49", "Tests: findings api: csv export columns", "Task", "done", "qa-14", "low", "girish-nambiar", "2026-12-02T14:00:00"),
      ("QA-50", "UI: asset list sort regression tests", "Task", "in_progress", "core-assets", "medium", "karthik-pillai", "2026-12-05T13:20:00"),
      ("QA-51", "e2e: sign in with SSO", "Task", "todo", "qa-14", "medium", "karthik-pillai", "2026-11-05T09:30:00"),
      ("QA-52", "AI evals: priority-scoring baseline", "Task", "in_review", "qa-14", "medium", "keerthi-venkataraman", "2026-12-06T11:45:00"),
      ("QA-53", "Test plan for the Kestrel fix", "Task", "done", "core-assets", "high", "keerthi-venkataraman", "2026-12-03T16:10:00"),
      ("QA-54", "staging-check failed 7 times this week", "Bug", "blocked", "qa-14", "high", "keerthi-venkataraman", "2026-12-04T10:30:00")]
for key, title, typ, status, epic, prio, who, upd in QT:
    put("plane", "ticket", key, {"key": key, "team": "QA", "title": title, "status": status, "assignee": who, "sprint": "S16", "epic": epic, "release": "1.4.1", "priority": prio,
        "updated": upd, "labels": ["bug"] if typ == "Bug" else ["chore"], "type": typ, "in_plane": None, "created": "2026-11-30T09:00:00", "estimate": 2, "demo_seed": 1})
for n, tk, who, state, ci, upd, rv in [(40, "QA-42", "amit-shukla", "open", "success", "2026-12-07T09:30:00Z", ["girish-nambiar"]), (41, "QA-43", "amit-shukla", "open", "failure", "2026-12-03T12:20:00Z", ["bhavna-joshi"]),
        (42, "QA-44", "bhavna-joshi", "open", "pending", "2026-12-07T08:50:00Z", ["amit-shukla"]), (43, "QA-45", "bhavna-joshi", "open", "success", "2026-12-06T16:10:00Z", []),
        (44, "QA-46", "bhavna-joshi", "merged", "success", "2026-12-04T15:40:00Z", ["amit-shukla"]), (45, "QA-47", "girish-nambiar", "open", "success", "2026-12-07T09:05:00Z", ["karthik-pillai"]),
        (46, "QA-49", "girish-nambiar", "merged", "success", "2026-12-02T14:10:00Z", ["bhavna-joshi"]), (47, "QA-50", "karthik-pillai", "open", "failure", "2026-12-05T13:30:00Z", ["keerthi-venkataraman"]),
        (48, "QA-52", "keerthi-venkataraman", "open", "success", "2026-12-06T11:50:00Z", ["amit-shukla"]), (49, "QA-53", "keerthi-venkataraman", "merged", "success", "2026-12-03T16:20:00Z", ["amit-shukla"]),
        (50, "QA-51", "karthik-pillai", "closed", None, "2026-11-30T10:00:00Z", ["girish-nambiar"]), (51, "QA-48", "girish-nambiar", "closed", "failure", "2026-12-01T10:00:00Z", ["karthik-pillai"])]:
    title = next(t[1] for t in QT if t[0] == tk)
    put("gitea", "pr", f"qa-automation#{n}", {"repo": "qa-automation", "number": n, "title": f"{tk}: {title}", "state": state, "author": who, "reviewers": rv, "ticket": tk, "ci": ci, "updated": upd})
for tk, text, by, d in [("QA-43", "CORE-134: the login smoke test uses the staging import fixture, which breaks until the import fix lands", "amit-shukla", 3),
                        ("QA-54", "QA-45: the staging test-data refresh job has to land first, the failures are stale data", "anil-kamath", 3)]:
    con.execute("insert into blockers(ticket, text, by, at) values (?,?,?,?)", (tk, text, by, datetime(2026, 12, 7 - d, 11, 0).strftime("%Y-%m-%d %H:%M:%S.000000")))
for who, text, by, done, d in [("anil-kamath", "Sign off 1.4.1 with Anand once the staging checks are green", "suresh-raghavan", 0, 2), ("anil-kamath", "Share the test-automation numbers in Thursday's review", "suresh-raghavan", 0, 3),
                               ("amit-shukla", "Get the login smoke test off the import fixture (QA-43)", "anil-kamath", 0, 3), ("bhavna-joshi", "Finish the test-data refresh job so staging-check goes green", "anil-kamath", 0, 2)]:
    at = datetime(2026, 12, 7 - d, 10, 0).strftime("%Y-%m-%d %H:%M:%S.000000")
    con.execute("insert into action_items(person, text, created_by, done, created_at, done_at) values (?,?,?,?,?,?)", (who, text, by, done, at, at if done else None))

con.commit()
print(con.execute("select source, kind, count(*) from records group by 1,2").fetchall())
