# KPulse demo

A public, read-only demo of **KPulse**, an internal company-pulse app (initiatives, team status, executive metrics, an AI assistant over the company's tools) built by an SRE team with Claude. Everything you see is a frozen snapshot of a **fictional** company, "Kpal".

- FastAPI + SQLite on the back, React/Vite/TypeScript on the front, one Docker container.
- Visitors are a fixed guest (Kunal Deshpande, a new joiner), never an admin. Every write is refused by one middleware (`read_only` in `api/kpulse/app.py`), except comment mode (Alt+Shift+C, capped at 500 comments) and chat, which says "not set up" until `KPULSE_ANTHROPIC_API_KEY` is given.
- No data-source worker and no sign-in: the data is `data/demo.db` (comments, chats and usage wiped). Links to the company's other tools (Plane, Gitea, wiki) point at private systems and will not open.
- See `ARCHITECTURE.md` for how the real app is built.

Run it: `docker build -t kpulse-demo . && docker run -p 8000:8000 kpulse-demo`, then open http://localhost:8000.

Deploy (behind Caddy on the same Docker network): `docker compose -f deploy/docker-compose.yml up -d --build`, plus `deploy/Caddyfile.snippet`. To update a running demo and keep its comments, run `deploy/redeploy.sh`.

The Executive Pulse and AWS widgets use fictional data added by `data/seed.py` (deterministic; rerun it on a fresh copy of the snapshot). The demo pins "today" to 2026-12-07 (`KPULSE_DEMO_TODAY`) so its 30-day windows stay filled.
