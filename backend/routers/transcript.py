from __future__ import annotations

import asyncio
import logging
from typing import Annotated

from fastapi import APIRouter, File, UploadFile

from database import DbSession
from exceptions import ScriptlyError
from schemas import TranscriptBatchItem, TranscriptBatchRequest
from services.local_media import ingest_uploaded_media
from services.transcript_manager import (
    build_success_response,
    fetch_remote_transcript_payload,
    upsert_transcript_record,
)

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/transcript", tags=["transcript"])


# Coalesces concurrent fetches of the same URL. Without this, sending the same
# link twice (common when users hit "Process" after a stuck queue) doubles the
# load on YouTube and can race on the upsert.
_URL_LOCKS: dict[str, asyncio.Lock] = {}


def _lock_for(url: str) -> asyncio.Lock:
    lock = _URL_LOCKS.get(url)
    if lock is None:
        lock = asyncio.Lock()
        _URL_LOCKS[url] = lock
    return lock


async def _fetch_single(url: str):
    async with _lock_for(url):
        try:
            return await fetch_remote_transcript_payload(url)
        finally:
            # Lazy cleanup keeps the dict from growing indefinitely.
            if _URL_LOCKS.get(url) is not None and not _URL_LOCKS[url].locked():
                _URL_LOCKS.pop(url, None)


def _error_entry(url: str, exc: Exception) -> dict[str, object]:
    if isinstance(exc, ScriptlyError):
        return {
            "status": "error",
            "url": url,
            "error_type": exc.error_type,
            "message": exc.message,
            "details": exc.details,
        }

    logger.exception("Unexpected error while processing %s", url, exc_info=exc)
    return {
        "status": "error",
        "url": url,
        "error_type": "InternalServerError",
        "message": "An unexpected error occurred while processing this item. The backend log has the traceback.",
        "details": "",
    }


def _dedupe_urls(urls: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for url in urls:
        normalized = url.strip()
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        result.append(normalized)
    return result


@router.post("/batch", response_model=list[TranscriptBatchItem])
async def fetch_transcripts(payload: TranscriptBatchRequest, db: DbSession) -> list[dict[str, object]]:
    unique_urls = _dedupe_urls(list(payload.urls))
    if not unique_urls:
        return []

    results: list[dict[str, object]] = []

    remote_results = await asyncio.gather(
        *(_fetch_single(url) for url in unique_urls),
        return_exceptions=True,
    )

    for url, remote_result in zip(unique_urls, remote_results, strict=False):
        if isinstance(remote_result, Exception):
            results.append(_error_entry(url, remote_result))
            continue

        try:
            record = await asyncio.to_thread(upsert_transcript_record, db, remote_result)
            results.append(build_success_response(record))
        except Exception as exc:  # noqa: BLE001 - never let a single bad DB op sink the batch
            db.rollback()
            results.append(_error_entry(url, exc))

    return results


@router.post("/upload", response_model=list[TranscriptBatchItem])
async def upload_transcripts(
    files: Annotated[list[UploadFile], File()],
    db: DbSession,
) -> list[dict[str, object]]:
    results: list[dict[str, object]] = []

    for source_file in files:
        file_label = source_file.filename or "upload"
        try:
            local_payload = await ingest_uploaded_media(source_file)
            record = await asyncio.to_thread(upsert_transcript_record, db, local_payload)
            results.append(build_success_response(record))
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            results.append(_error_entry(file_label, exc))

    return results
