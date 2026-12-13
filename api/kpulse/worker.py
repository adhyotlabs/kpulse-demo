"""Runs each data source when it's due. One loop, one source at a time; in production it's a thread in the
API process (KPULSE_RUN_WORKER=1), on a laptop `python -m kpulse.worker`.
ponytail: sequential runs; move to a queue only if one slow source starts delaying the others."""
import threading
import time

import kpulse.sources.all  # noqa: F401  (registers every source)
from kpulse import connectors, db
from kpulse.sources import due, run_source


def tick() -> None:
    connectors.new_cycle()  # calls shared by several sources are made once per cycle
    with db.SessionLocal() as s:
        for name in due(s, db.now()):
            run = run_source(s, name)
            print(f"kpulse worker: {name:10} {'ok' if run.ok else 'FAILED ' + (run.error or '')} rows={run.rows}", flush=True)


def loop() -> None:
    while True:
        try:
            tick()
        except Exception as e:  # a database hiccup shouldn't end the worker
            print(f"kpulse worker: {type(e).__name__}: {e}", flush=True)
        time.sleep(60)


def start_thread() -> None:
    threading.Thread(target=loop, name="kpulse-worker", daemon=True).start()


if __name__ == "__main__":
    db.create_all()
    loop()
