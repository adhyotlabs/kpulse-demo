# One container: the API serves the built UI and runs the data-source worker as a thread (the server's
# memory budget for tools is nearly used up; see workshop/test_tools_stack.py).
FROM node:22-alpine AS ui
WORKDIR /ui
COPY ui/package.json ui/package-lock.json ./
RUN npm ci
COPY ui/ .
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY api/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api/kpulse kpulse
COPY --from=ui /ui/dist /app/ui
# the demo: a frozen snapshot, no data-source worker, no sign-in, no outside tokens
COPY --chown=1000 data/demo.db /app/data/demo.db
ENV KPULSE_UI_DIR=/app/ui KPULSE_RUN_WORKER=0 KPULSE_ENV=dev KPULSE_DEV_USER=kunal-deshpande KPULSE_DEMO_TODAY=2026-12-07 KPULSE_DATABASE_URL=sqlite:////app/data/demo.db
USER 1000
EXPOSE 8000
CMD ["uvicorn", "kpulse.app:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
