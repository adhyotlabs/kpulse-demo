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
    out = exec_extra(auto, bugs, [], [], [{"service": "s", "status": "up", "uptime_30d": 99.0}], {"todo"}, TODAY)
    assert out["bugs"]["external"] == 1 and out["bugs"]["escape_pct"] == 50 and out["ai"]["commit_pct"] == 25
    assert out["health"]["score"] == round((90 + 100 + 99.0) / 3)


def test_a_team_filter_narrows_bugs():
    bugs = [{"key": "A-1", "type": "Bug", "team": "CORE", "status": "todo", "labels": [], "created": "2026-12-01", "title": "t"},
            {"key": "B-1", "type": "Bug", "team": "WEB", "status": "todo", "labels": [], "created": "2026-12-01", "title": "t"}]
    auto = {"commits": {"ai": 0, "total": 0}, "types": {}, "tests": 0, "last": None, "jobs": [], "kpi": {"pass_pct": None, "deploys": 0, "green_pct": None}}
    assert exec_extra(auto, bugs, [], [], [], {"todo"}, TODAY, {"CORE"})["bugs"]["open"] == 1
    assert exec_extra(auto, bugs, [], [], [], {"todo"}, TODAY)["bugs"]["open"] == 2


def test_cs_issues_count_escalated_customers_and_trend():
    mk = lambda k, st, c, u, cust: {"key": k, "type": "Bug", "team": "CORE", "status": st, "labels": ["bug"] + ([f"customer:{cust}"] if cust else []), "created": c, "updated": u, "title": "t"}  # noqa: E731
    bugs = [mk("A-1", "todo", "2026-11-03", "2026-11-03", "acme"), mk("A-2", "todo", "2026-11-10", "2026-11-20", "acme"), mk("A-3", "done", "2026-10-05", "2026-11-02", None)]
    auto = {"commits": {"ai": 0, "total": 0}, "types": {}, "tests": 0, "last": None, "jobs": [], "kpi": {"pass_pct": None, "deploys": 0, "green_pct": None}}
    cs = exec_extra(auto, bugs, [], [], [{"service": "s", "status": "up", "incidents_30d": 3}], {"todo"}, TODAY)["cs"]
    assert cs["escalated"] == ["acme"] and cs["incidents"] == 3 and cs["open"] == 2
    ex, inn = cs["kinds"]["external"], cs["kinds"]["internal"]
    assert len(ex["trend"]) == 8 and ex["trend"][0]["week"] == "2026-10-13" and ex["open"] == 2 and inn["open"] == 0
    assert ex["trend"][3] == {"week": "2026-11-03", "created": 1, "resolved": 0} and inn["trend"][2]["resolved"] == 1
