from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from bootstrap import ensure_media_storage_dir, migrate_sqlite_schema
import routers.export as export_router
import routers.history as history_router
import routers.settings as settings_router
import routers.summarize as summarize_router
import routers.transcript as transcript_router
import routers.translate as translate_router
from config import get_settings
from database import Base, SessionLocal, engine
from error_handlers import register_exception_handlers
from schemas import HealthResponse
from settings_service import seed_default_settings


load_dotenv()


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
    yield


app = FastAPI(title="Scriptly API", version="0.1.0", lifespan=lifespan)
register_exception_handlers(app)

settings_config = get_settings()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings_config.frontend_url],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+$",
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


@app.exception_handler(KeyError)
async def handle_not_found(_: Request, exc: KeyError) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={
            "error_type": "NotFoundError",
            "message": "The requested resource was not found.",
            "details": str(exc),
        },
    )


@app.get("/health", response_model=HealthResponse)
async def healthcheck() -> HealthResponse:
    return HealthResponse(status="ok", timestamp=datetime.utcnow())
