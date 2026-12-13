# KPulse architecture

Internal app for initiatives, dashboards, status, QA results and exec numbers. Built and run by SRE. One container: FastAPI serves the built React UI and runs the data-source worker as a thread.

```mermaid
flowchart LR
  staff([Kpal staff]) --> caddy[Caddy<br/>pulse.kpal.adhyotlabs.in] --> app
  other["other Kpal pages<br/>comment-mode.js"] -->|CORS *.kpal.adhyotlabs.in| app
  subgraph app["kpulse container :8000"]
    api["FastAPI app.py<br/>routes_*, views.py"]
    ui[built React UI<br/>/assets]
    worker["worker thread (worker.py)<br/>one source at a time, every 60 s"]
    ai[ai.py<br/>Playground, KBot]
    api --- ui
  end
  api <--> db[(KPulse DB<br/>records, runs, comments)]
  worker --> db
  api -->|JWT check| kc[Keycloak client kpulse]
  worker -->|pull| gitea[Gitea]
  worker -->|pull| plane[Plane]
  worker -->|pull| chat[Mattermost]
  worker -->|pull| qa[qa-automation KPAL_RESULTS]
  worker -->|read| files["content, staff.json, characters.json"]
  ai -->|Claude API| anthropic[(Anthropic)]
```

**Rule: pages read KPulse's own tables, never the tools live.** Data sources copy each tool's data into `records` on their own interval:

| Source (`sources/`) | From |
|---|---|
| gitea, deploys, jobs | Gitea repos, PRs, commits, CI jobs |
| plane, planning | Plane tickets and planning content |
| chat | Mattermost |
| qa | qa-automation results |
| customers, finance, people, dates | product data and staff/story files |

Routes by area: `routes_pages` (dashboards, initiatives), `routes_updates` (status), `routes_chat` and `ai.py` (Playground, KBot), `routes_comments` (comment mode), `routes_queries`, `routes_notes`, `routes_actions`, `routes_blockers`, `routes_settings` (data sources). Auth: Keycloak sign-in (`auth.py`); `KPULSE_ENV=dev` allows `KPULSE_DEV_USER` on a laptop only. Config is all environment (`KPULSE_*`, `config.py`).
