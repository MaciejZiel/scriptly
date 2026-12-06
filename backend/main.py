from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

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
    logger.info("Scriptly API ready")
    yield
    logger.info("Scriptly API shutting down")


app = FastAPI(title="Scriptly API", version="0.1.0", lifespan=lifespan)
register_exception_handlers(app)

settings_config = get_settings()

allowed_origins = [settings_config.frontend_url]
allowed_origin_regex = r"http://(localhost|127\.0\.0\.1):\d+$"

if settings_config.desktop_mode:
    allowed_origins.extend(["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"])
    allowed_origin_regex = r"(http://(localhost|127\.0\.0\.1):\d+$|https?://tauri\.localhost$|tauri://localhost$)"

# The API only ever runs on this machine. Checking the Host header stops DNS rebinding:
# a web page whose domain resolves to 127.0.0.1 would otherwise count as same-origin.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])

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


@app.get("/health", response_model=HealthResponse)
async def healthcheck() -> HealthResponse:
    return HealthResponse(status="ok", timestamp=datetime.now(UTC))
