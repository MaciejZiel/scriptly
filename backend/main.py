from __future__ import annotations

import logging
import os
import re
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

import access
import routers.auth as auth_router
import routers.export as export_router
import routers.history as history_router
import routers.settings as settings_router
import routers.summarize as summarize_router
import routers.transcript as transcript_router
import routers.translate as translate_router
from bootstrap import ensure_media_storage_dir, migrate_sqlite_schema
from config import get_settings
from database import Base, SessionLocal, engine
from error_handlers import register_exception_handlers
from schemas import HealthResponse
from services import upload_jobs
from settings_service import seed_default_settings

load_dotenv()


_LOG_LEVEL = os.environ.get("SCRIPTLY_LOG_LEVEL", "INFO").upper()
logging.basicConfig(
    level=getattr(logging, _LOG_LEVEL, logging.INFO),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("scriptly")


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    migrate_sqlite_schema()
    ensure_media_storage_dir()
    db = SessionLocal()
    try:
        seed_default_settings(db)
    finally:
        db.close()
    upload_jobs.start(get_settings().transcribe_workers)
    logger.info("Scriptly API ready")
    try:
        yield
    finally:
        logger.info("Scriptly API shutting down")
        upload_jobs.stop()


settings_config = get_settings()
_public = settings_config.public_mode

# Bodies other than uploads are small JSON; the upload route sets its own, larger limit.
app = FastAPI(
    title="Scriptly API",
    version="0.1.0",
    lifespan=lifespan,
    max_body_size=1 * 2**20,
    docs_url=None if _public else "/docs",
    redoc_url=None if _public else "/redoc",
    openapi_url=None if _public else "/openapi.json",
)
register_exception_handlers(app)

allowed_origins = [settings_config.frontend_url]
allowed_origin_regex = r"http://(localhost|127\.0\.0\.1):\d+$"

if settings_config.desktop_mode:
    allowed_origins.extend(["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"])
    allowed_origin_regex = r"(http://(localhost|127\.0\.0\.1):\d+$|https?://tauri\.localhost$|tauri://localhost$)"

_origin_allowed = re.compile(allowed_origin_regex)
_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@app.middleware("http")
async def refuse_cross_site_writes(request: Request, call_next):
    # CORS hides responses from other sites but does not stop "simple" requests such as a
    # multipart form posted to /transcript/upload. Browsers always send Origin on those, so a
    # write from an unknown origin is refused. Clients without Origin (curl, tests) pass.
    origin = request.headers.get("origin")
    if request.method not in _SAFE_METHODS and origin and origin not in allowed_origins:
        if not _origin_allowed.fullmatch(origin):
            return JSONResponse(
                status_code=403,
                content={
                    "error_type": "ForbiddenOrigin",
                    "message": "Request from another site refused.",
                    "details": "",
                },
            )
    return await call_next(request)


# Public mode: anonymous visitors may only read (access.PUBLIC_ROUTES). Registered after the
# cross-site check, so it runs before it and before any request body is read.
app.middleware("http")(access.require_admin_for_writes)


# Locally the API only runs on this machine. Checking the Host header stops DNS rebinding:
# a web page whose domain resolves to 127.0.0.1 would otherwise count as same-origin.
# A public deployment adds its own domain through SCRIPTLY_ALLOWED_HOSTS.
_extra_hosts = [host.strip() for host in settings_config.allowed_hosts.split(",") if host.strip()]
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", *_extra_hosts])

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=allowed_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(transcript_router.router)
app.include_router(history_router.router)
app.include_router(translate_router.router)
app.include_router(summarize_router.router)
app.include_router(settings_router.router)
app.include_router(export_router.router)
app.include_router(auth_router.router)


@app.get("/health", response_model=HealthResponse)
async def healthcheck() -> HealthResponse:
    return HealthResponse(status="ok", timestamp=datetime.now(UTC))
