"""PRs, CI and commits from Gitea. A commit with a Co-Authored-By: Claude line counts as AI-assisted."""
import re
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.connectors import connect
from kpulse.db import now, upsert
from kpulse.sources import Source, register

AI = re.compile(r"^co-authored-by:\s*claude\b", re.I | re.M)
TICKET = re.compile(r"\b([A-Za-z]{2,8})-(\d+)\b")


def is_ai(message: str) -> bool:
    return bool(AI.search(message or ""))


def ticket_of(title: str, branch: str) -> str | None:
    for text in (title, branch):
        m = TICKET.search(text or "")
        if m:
            return f"{m[1].upper()}-{m[2]}"
    return None


def wants_ci(pr: dict, at: datetime) -> bool:
    """CI status is fetched for open PRs and for ones updated in the last two weeks (My Status shows a pass rate)."""
    if pr["state"] == "open":
        return True
    try:
        return datetime.fromisoformat(pr["updated_at"].replace("Z", "+00:00")) >= at - timedelta(days=14)
    except (KeyError, ValueError, AttributeError):
        return False

def fetch(session: Session) -> int:
    h = {"Authorization": f"token {settings.gitea_token}"} if settings.gitea_token else {}
    api = f"{settings.gitea_url}/api/v1"
    since = (now() - timedelta(days=30)).isoformat()
    n = 0
    with connect("gitea", h) as c:
        repos = c.get(f"{api}/orgs/kpal/repos", params={"limit": 50}).raise_for_status().json()
        for r in repos:
            name = r["name"]
            for pr in c.get(f"{api}/repos/kpal/{name}/pulls", params={"state": "all", "limit": 50}).raise_for_status().json():
                ci = None
                if wants_ci(pr, now()):
                    ci = c.get(f"{api}/repos/kpal/{name}/commits/{pr['head']['sha']}/status").json().get("state")
                upsert(session, "gitea", "pr", f"{name}#{pr['number']}", {
                    "repo": name, "number": pr["number"], "title": pr["title"],
                    "state": "merged" if pr.get("merged") else pr["state"], "author": pr["user"]["login"],
                    "reviewers": [u["login"] for u in pr.get("requested_reviewers") or []],
                    "ticket": ticket_of(pr["title"], pr["head"]["ref"]), "ci": ci, "updated": pr["updated_at"]})
                n += 1
            commits = c.get(f"{api}/repos/kpal/{name}/commits", params={"since": since, "limit": 50, "stat": "false"})
            for cm in commits.raise_for_status().json() if commits.status_code != 409 else []:  # 409: empty repo
                upsert(session, "gitea", "commit", cm["sha"], {
                    "repo": name, "sha": cm["sha"][:10], "author": (cm.get("author") or {}).get("login"),
                    "at": cm["commit"]["author"]["date"], "ai": is_ai(cm["commit"]["message"]),
                    "title": cm["commit"]["message"].split("\n")[0][:120], "ticket": ticket_of(cm["commit"]["message"].split("\n")[0], "")})
                n += 1
    return n


register(Source("gitea", "PRs, CI runs and commits", "Gitea", 10, fetch))
