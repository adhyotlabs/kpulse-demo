"""QA results: every finished staging-check run of kpal/qa-automation, with each test's outcome. Kept for good (one row per run)."""
import json
import re
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.connectors import connect
from kpulse.db import Record, upsert
from kpulse.sources import Source, public_url, register

REPO = "kpal/qa-automation"
WORKFLOW = "staging-check.yml"
RESULT = re.compile(r"(\S+\.py::\S+) (PASSED|FAILED|ERROR|SKIPPED|XFAIL|XPASS)\b")  # pytest -v lines; the -rs summary has no "::"


REPORT = re.compile(r"KPAL_RESULTS (\{.*\})")  # one line from the suite: every test, its classification and outcome


def tests_from(log: str) -> list[dict]:
    """The suite's own report when the log has it (owner, team, initiative...), else the bare pytest -v lines of older runs."""
    m = REPORT.search(log)
    if m:
        return json.loads(m[1])["tests"]
    return [{"name": name, "outcome": outcome.lower()} for name, outcome in RESULT.findall(log)]


def run_record(run: dict, tests: list[dict]) -> dict:
    start, end = run.get("started_at"), run.get("completed_at")
    secs = None
    if start and end:
        secs = int((datetime.fromisoformat(end.replace("Z", "+00:00")) - datetime.fromisoformat(start.replace("Z", "+00:00"))).total_seconds())
    tests = [t for t in tests if t["outcome"] != "not_run"]  # the run's own results; the catalogue keeps the rest
    count = lambda o: sum(t["outcome"] == o for t in tests)  # noqa: E731
    return {"run": run["id"], "event": run["event"], "conclusion": run["conclusion"], "started": start, "finished": end,
            "seconds": secs, "url": public_url(run["html_url"]), "passed": count("passed"), "failed": count("failed") + count("error"),
            "skipped": count("skipped"), "tests": tests, "env": "staging"}


def catalogue(session: Session, tests: list[dict], at: str | None) -> None:
    """One `test` record per test in the suite, run or not: today's classification, `added` (when it was automated)
    and `removed` (set when a run's suite no longer has it). Growth by month is a count of `added`."""
    names = {t["name"] for t in tests}
    for t in tests:
        meta = {k: v for k, v in t.items() if k != "outcome"}
        upsert(session, "qa", "test", t["name"], {**meta, "removed": None, "last_seen": at})
    for r in session.scalars(select(Record).where(Record.source == "qa", Record.kind == "test")):
        if r.key not in names and not r.data.get("removed"):
            upsert(session, "qa", "test", r.key, {**r.data, "removed": (at or "")[:10]})


def fetch(session: Session) -> int:
    h = {"Authorization": f"token {settings.gitea_token}"} if settings.gitea_token else {}
    api = f"{settings.gitea_url}/api/v1/repos/{REPO}/actions"
    have = set(session.scalars(select(Record.key).where(Record.source == "qa", Record.kind == "run")))
    n = 0
    with connect("gitea", h) as c:
        runs = c.get(f"{api}/runs", params={"limit": 50}).raise_for_status().json()["workflow_runs"]
        for run in sorted(runs, key=lambda r: r["id"]):  # oldest first, so the catalogue ends as the newest suite
            # a finished run never changes, so it is read once; ci.yml image builds are not test results
            if run["status"] != "completed" or not run["path"].startswith(WORKFLOW) or str(run["id"]) in have:
                continue
            tests = []
            for job in c.get(f"{api}/runs/{run['id']}/jobs").raise_for_status().json()["jobs"]:
                log = c.get(f"{api}/jobs/{job['id']}/logs")
                if log.status_code == 200:
                    tests += tests_from(log.text)
            upsert(session, "qa", "run", str(run["id"]), run_record(run, tests))
            if any("team" in t for t in tests):  # only runs that carry the suite's report know the whole suite
                catalogue(session, tests, run.get("started_at"))
            n += 1
    return n


register(Source("qa", "Test runs and results", "Gitea Actions", 30, fetch))
