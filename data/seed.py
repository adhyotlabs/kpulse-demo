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

# ---- the test suite: a pyramid (many unit, fewer api, few ui, a handful of smoke) and nightly runs ---------------------------------
SERVICES = ["service-vm-api", "service-vm-ui", "service-docs"]
MIX = [("unit", 36, "regression"), ("api", 9, "regression"), ("ui", 12, "regression"), ("smoke", 6, "smoke")]
n = 0
for typ, count, cat in MIX:
    for i in range(count):
        n += 1
        team = R.choice(["CORE", "CORE", "SCAN", "VULN", "WEB"])
        svc = "service-vm-ui" if typ == "ui" else R.choice(SERVICES[:2])
        put("qa", "test", f"demo-{n}", {"name": f"test_{typ}_{n:02d}.py::test_{typ}_case_{i + 1}", "category": cat, "owner": R.choice(devs[team]), "team": team,
            "initiative": "core-import", "automated_by": R.choice(qa), "type": typ, "service": svc,
            "added": (date(2026, 5, 4) + timedelta(days=R.randint(0, 200))).isoformat(), "removed": None, "last_seen": "2026-12-06T20:30:22Z"})
catalogue = rows("qa", "test")


def outcome(fail_rate):
    x = R.random()
    return "failed" if x < fail_rate else "skipped" if x < fail_rate + 0.03 else "passed"


run_no = 59
for back in range(8, 0, -1):  # one nightly run a day, 29 Nov .. 6 Dec; the latest carries a few real failures
    run_no += 1
    d = TODAY - timedelta(days=back)
    tests = [{"name": t["name"], "outcome": outcome(0.05 if back == 1 else 0.02)} for t in catalogue]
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


for repo, count, ok in [("service-vm-api", 26, 0.88), ("service-vm-ui", 21, 0.92), ("service-docs", 9, 0.95)]:
    put("jobs", "job", f"{repo}/ci.yml", {"repo": repo, "file": "ci.yml", "name": "ci", "crons": [], "runs": job_runs(repo, count, ok)})
nightly = [r for r in rows("qa", "run") if r["event"] == "schedule" and int(r["run"]) >= 60]
key = "qa-automation/staging-check.yml"
job = json.loads(con.execute("select data from records where source='jobs' and key=?", (key,)).fetchone()[0])
job["runs"] = [r for r in job["runs"] if not r["url"].endswith(tuple(f"/runs/{n}" for n in range(60, 70)))]  # rerun-safe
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
for i in range(18):
    team = AI_TEAMS[i % 5] if i < 10 else R.choice(["CORE", "CORE", "SCAN", "VULN", "WEB", "SRE"])
    tk = R.choice(team_tickets[team])
    put("agentusage", "usage", f"demo-{i}", {"at": iso(TODAY - timedelta(days=R.randint(0, 20)), R.randint(8, 22)), "character": AI_PEOPLE[team], "ticket": tk["key"], "pr": None,
        "tokens": {"input_tokens": R.randint(40_000, 400_000), "output_tokens": R.randint(8_000, 90_000), "cache_creation_input_tokens": R.randint(0, 200_000)}, "session_pct": R.randint(5, 45), "week_pct": R.randint(10, 60)})

# ---- external bugs: a few open and recent bugs came from customers -----------------------------------------------------------------
customers = ["deccan-agro", "borealis-energy", "driftwood-retail"]  # three customers, so some have two or more escalations
bugs = sorted((t for t in tickets if t["type"] == "Bug" and t["created"][:10] >= "2026-09-08"), key=lambda t: t["key"])
for i, t in enumerate(bugs[::5]):
    t["labels"] = sorted({*t["labels"], f"customer:{customers[i % 3]}"})
    con.execute("update records set data=? where source='plane' and kind='ticket' and key=?", (json.dumps(t), t["key"]))

# ---- prod monitoring --------------------------------------------------------------------------------------------------------------
for name, up, p95, inc, status in [("service-vm-api", 99.97, 182, 1, "up"), ("service-vm-ui", 99.99, 96, 0, "up"), ("service-docs", 99.82, 240, 2, "degraded"),
                                   ("scan-worker", 99.91, 1450, 1, "up"), ("postgres", 100.0, 8, 0, "up"), ("edge-proxy", 99.99, 22, 0, "up")]:
    put("monitoring", "service", f"demo-{name}", {"service": name, "status": status, "uptime_30d": up, "p95_ms": p95, "incidents_30d": inc,
        "last_incident": iso(TODAY - timedelta(days=R.randint(2, 20)), 3) if inc else None})

# ---- AWS spend by service, category (compute / storage / network) and owner, June to November ------------------------------------
LINES = [("EC2", "compute", "SCAN", 5200), ("EKS", "compute", "SRE", 3900), ("Lambda", "compute", "WEB", 700), ("S3", "storage", "CORE", 1500), ("EBS", "storage", "SRE", 1100),
         ("RDS", "storage", "CORE", 3300), ("CloudFront", "network", "WEB", 900), ("NAT gateway", "network", "DEVOPS", 1300), ("Data transfer", "network", "SCAN", 1800)]
for m, month in enumerate(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]):
    for svc, cat, owner, base in LINES:
        usd = round(base * (1.04 ** m) * R.uniform(0.95, 1.05) * (1.25 if (svc, month) == ("Data transfer", "2026-11") else 1))
        put("cloud", "cost", f"demo-{month}|{svc}", {"month": month, "service": svc, "category": cat, "owner": owner, "usd": usd})

con.commit()
print(con.execute("select source, kind, count(*) from records group by 1,2").fetchall())
