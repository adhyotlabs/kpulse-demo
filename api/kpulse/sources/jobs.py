"""CI jobs: every Gitea workflow that has a cron schedule, with the result of its last run."""
import re

from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.connectors import connect
from kpulse.db import upsert
from kpulse.sources import Source, public_url, register

CRON = re.compile(r"""-\s*cron:\s*['"]?([^'"\n#]+?)['"]?\s*(?:#.*)?$""", re.M)
NAME = re.compile(r"^name:\s*['\"]?(.+?)['\"]?\s*$", re.M)


def schedules(text: str) -> list[str]:
    return CRON.findall(text)


def fetch(session: Session) -> int:
    h = {"Authorization": f"token {settings.gitea_token}"} if settings.gitea_token else {}
    api = f"{settings.gitea_url}/api/v1"
    n = 0
    with connect("gitea", h) as c:
        for repo in c.get(f"{api}/orgs/kpal/repos", params={"limit": 50}).raise_for_status().json():
            name = repo["name"]
            files = c.get(f"{api}/repos/kpal/{name}/contents/.gitea/workflows")
            if files.status_code != 200:  # no workflows, or an empty repo
                continue
            runs = None
            for f in files.json():
                text = c.get(f"{api}/repos/kpal/{name}/raw/.gitea/workflows/{f['name']}").text
                crons = schedules(text)
                if not crons:
                    continue
                if runs is None:
                    runs = c.get(f"{api}/repos/kpal/{name}/actions/runs", params={"limit": 50}).raise_for_status().json()["workflow_runs"]
                mine = [r for r in runs if r["path"].startswith(f["name"] + "@") and r["status"] == "completed"]
                last = max(mine, key=lambda r: r["id"]) if mine else None
                upsert(session, "jobs", "job", f"{name}/{f['name']}", {
                    "repo": name, "file": f["name"], "name": (NAME.search(text) or [None, f["name"]])[1], "crons": crons,
                    "runs": [{"result": r["conclusion"], "at": r.get("completed_at") or r["started_at"], "url": public_url(r["html_url"]), "event": r["event"]} for r in sorted(mine, key=lambda r: r["id"])],
                    "last": last and {"result": last["conclusion"], "at": last.get("completed_at") or last["started_at"], "url": public_url(last["html_url"]), "event": last["event"]}})
                n += 1
    return n


register(Source("jobs", "Scheduled CI jobs", "Gitea Actions", 60, fetch))
