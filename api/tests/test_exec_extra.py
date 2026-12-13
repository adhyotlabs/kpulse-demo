from datetime import date

from kpulse.exec_extra import cloud_costs, exec_extra

TODAY = date(2026, 12, 7)


def test_cloud_costs_uses_the_latest_closed_month():
    rows = [{"month": "2026-10", "service": "EC2", "category": "compute", "owner": "SRE", "usd": 100},
            {"month": "2026-11", "service": "EC2", "category": "compute", "owner": "SRE", "usd": 120},
            {"month": "2026-11", "service": "S3", "category": "storage", "owner": "CORE", "usd": 30},
            {"month": "2026-12", "service": "EC2", "category": "compute", "owner": "SRE", "usd": 999}]  # this month is still open
    out = cloud_costs(rows, TODAY)
    assert (out["month"], out["total"], out["previous"]) == ("2026-11", 150, 100)
    assert out["by"]["category"][0] == {"k": "compute", "usd": 120}


def test_exec_extra_counts_external_bugs_and_averages_the_health_score():
    auto = {"commits": {"ai": 1, "total": 4}, "types": {"unit": 3, "api": 1}, "tests": 4, "last": None, "jobs": [{"name": "ci", "repo": "r", "runs": [{"result": "success", "at": "2026-12-01"}]}],
            "kpi": {"pass_pct": 90, "deploys": 2, "green_pct": 100}}
    bugs = [{"key": "A-1", "type": "Bug", "team": "CORE", "status": "todo", "labels": ["bug", "customer:x"], "created": "2026-12-01", "title": "t"},
            {"key": "A-2", "type": "Bug", "team": "CORE", "status": "done", "labels": ["bug"], "created": "2026-12-01", "title": "t"}]
    out = exec_extra(auto, bugs, [], [], [{"service": "s", "status": "up", "uptime_30d": 99.0}], {"on_track": 1}, {"todo"}, TODAY)
    assert out["bugs"]["external"] == 1 and out["bugs"]["escape_pct"] == 50 and out["ai"]["commit_pct"] == 25
    assert out["health"]["score"] == round((90 + 100 + 99.0 + 100) / 4)
