"""Service runs: every green main build of a service repo deploys it to staging (infra-deploy's deploy.yml is called from ci.yml);
a tag build is a release. Kept with result and duration, for deploy counts, the green %, and time to release."""
from datetime import datetime

from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.connectors import connect
from kpulse.db import upsert
from kpulse.sources import Source, public_url, register

SERVICES = ("service-vm-api", "service-vm-ui", "service-docs")  # the repos whose builds deploy to staging
PROD_SERVICES = SERVICES  # what product/infra-deploy/docker-compose.prod.yml runs from our own repos (api and worker are both service-vm-api)


def ref_of(run: dict) -> str | None:
    """"main" for a build of main (which deploys to staging), "tag" for a release build, else None."""
    if run["status"] != "completed":
        return None
    return "main" if run["path"].startswith("ci.yml@refs/heads/main") else "tag" if run["path"].startswith("ci.yml@refs/tags/") else None


def seconds(run: dict) -> int | None:
    a, b = run.get("started_at"), run.get("completed_at")
    return int((datetime.fromisoformat(b.replace("Z", "+00:00")) - datetime.fromisoformat(a.replace("Z", "+00:00"))).total_seconds()) if a and b else None


def fetch(session: Session) -> int:
    h = {"Authorization": f"token {settings.gitea_token}"} if settings.gitea_token else {}
    n = 0
    with connect("gitea", h) as c:
        for repo in SERVICES:
            runs = c.get(f"{settings.gitea_url}/api/v1/repos/kpal/{repo}/actions/runs", params={"limit": 50}).raise_for_status().json()["workflow_runs"]
            for r in runs:
                if ref_of(r):
                    upsert(session, "deploys", "deploy", f"{repo}#{r['id']}", {"service": repo, "at": r.get("completed_at") or r["started_at"], "ref": ref_of(r),
                                                                                 "ok": r.get("conclusion") == "success", "seconds": seconds(r), "url": public_url(r["html_url"]), "event": r["event"], "title": r.get("display_title", ""),
                                                                                 "version": r["path"].split("refs/tags/")[1] if ref_of(r) == "tag" else (r.get("head_sha") or "")[:7]})
                n += 1
        # a prod deploy is a manual run of infra-deploy's deploy.yml; it puts every service on prod at once
        runs = c.get(f"{settings.gitea_url}/api/v1/repos/kpal/infra-deploy/actions/runs", params={"limit": 50}).raise_for_status().json()["workflow_runs"]
        for r in runs:
            if r["status"] == "completed" and r["path"].startswith("deploy.yml@") and r["event"] == "workflow_dispatch":
                for repo in PROD_SERVICES:
                    upsert(session, "deploys", "deploy", f"{repo}#prod{r['id']}", {"service": repo, "at": r.get("completed_at") or r["started_at"], "ref": "prod",
                                                                                      "ok": r.get("conclusion") == "success", "seconds": seconds(r), "url": public_url(r["html_url"]), "event": r["event"],
                                                                                      "title": r.get("display_title", ""), "version": (r.get("head_sha") or "")[:7]})
                    n += 1
    return n


register(Source("deploys", "Deployments to staging and prod", "Gitea Actions", 60, fetch))
