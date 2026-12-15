from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from kpulse import db
import kpulse.sources.all  # noqa: F401  (registers every data source)
from kpulse import routes_actions, routes_blockers, routes_chat, routes_comments, routes_kbot, routes_notes, routes_pages, routes_queries, routes_settings, routes_storyboards, routes_updates
from kpulse.auth import User, current_user
from kpulse.config import settings


@asynccontextmanager
async def lifespan(_):
    db.create_all()
    if settings.run_worker:
        from kpulse.worker import start_thread
        start_thread()
    yield


app = FastAPI(title="KPulse", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origin_regex=settings.cors_origin_regex, allow_methods=["GET", "POST", "PATCH", "DELETE"],
                   allow_headers=["authorization", "content-type"], allow_credentials=False)


@app.middleware("http")
async def read_only(request, call_next):  # the public demo: look, never write (chat and comment mode are allowed; with no AI key it only says "not set up")
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.url.path != "/api/chat" and not request.url.path.startswith("/api/comments"):
        return JSONResponse({"detail": "This is a read-only demo of KPulse."}, status_code=403)
    return await call_next(request)


app.include_router(routes_settings.router)
app.include_router(routes_pages.router)
app.include_router(routes_updates.router)
app.include_router(routes_chat.router)
app.include_router(routes_comments.router)
app.include_router(routes_queries.router)
app.include_router(routes_notes.router)
app.include_router(routes_actions.router)
app.include_router(routes_blockers.router)
app.include_router(routes_kbot.router)
app.include_router(routes_storyboards.router)


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/me")
def me(user: User = Depends(current_user)) -> User:
    return user


if settings.ui_dir and settings.ui_dir.exists():  # the built UI; any other path is the app (its router decides)
    app.mount("/assets", StaticFiles(directory=settings.ui_dir / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def ui(path: str):
        if path.startswith("api/"):
            from fastapi import HTTPException
            raise HTTPException(404)
        f = settings.ui_dir / path
        if path and f.is_file() and settings.ui_dir in f.resolve().parents:
            return FileResponse(f, headers={"Cache-Control": "no-cache"} if path == "comment-mode.js" else None)
        return FileResponse(settings.ui_dir / "index.html", headers={"Cache-Control": "no-cache"})
