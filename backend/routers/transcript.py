from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, File, UploadFile

from database import DbSession
from exceptions import ScriptlyError
from schemas import TranscriptBatchItem, TranscriptBatchRequest
from services.local_media import MAX_UPLOAD_REQUEST_BYTES, ingest_uploaded_media
from services.transcript_manager import (
    build_success_response,
    fetch_remote_transcript_payload,
    upsert_transcript_record,
)

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/transcript", tags=["transcript"])


# YouTube starts rate limiting quickly, so a pasted list of 30 links is fetched a few at a time.
MAX_PARALLEL_FETCHES = 3

# Two batches asking for the same URL at once (e.g. the button clicked again while the first
# request is still running) fetch it one after the other rather than hitting YouTube twice in
# parallel. The upsert happens later, outside the lock; upsert_transcript_record recovers from
# a duplicate insert on its own. Entries are reference counted so the dict only holds URLs in flight.
_URL_LOCKS: dict[str, tuple[asyncio.Lock, int]] = {}


@asynccontextmanager
async def _url_lock(url: str) -> AsyncIterator[None]:
    lock, users = _URL_LOCKS.get(url, (asyncio.Lock(), 0))
    _URL_LOCKS[url] = (lock, users + 1)
    try:
        async with lock:
            yield
    finally:
        lock, users = _URL_LOCKS[url]
        if users == 1:
            del _URL_LOCKS[url]
        else:
            _URL_LOCKS[url] = (lock, users - 1)


async def _fetch_single(url: str, slots: asyncio.Semaphore | None = None) -> dict[str, object]:
    async with _url_lock(url), slots or contextlib.nullcontext():
        return await fetch_remote_transcript_payload(url)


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

    slots = asyncio.Semaphore(MAX_PARALLEL_FETCHES)
    remote_results = await asyncio.gather(
        *(_fetch_single(url, slots) for url in unique_urls),
        return_exceptions=True,
    )

    for url, remote_result in zip(unique_urls, remote_results, strict=False):
        if isinstance(remote_result, Exception):
            results.append(_error_entry(url, remote_result))
            continue

        try:
            record, already_saved = await asyncio.to_thread(upsert_transcript_record, db, remote_result)
            results.append(build_success_response(record, already_saved=already_saved))
        except Exception as exc:  # one bad row should not sink the whole batch
            db.rollback()
            results.append(_error_entry(url, exc))

    return results


@router.post("/upload", response_model=list[TranscriptBatchItem], max_body_size=MAX_UPLOAD_REQUEST_BYTES)
async def upload_transcripts(
    files: Annotated[list[UploadFile], File()],
    db: DbSession,
) -> list[dict[str, object]]:
    results: list[dict[str, object]] = []

    for source_file in files:
        file_label = source_file.filename or "upload"
        try:
            local_payload = await ingest_uploaded_media(source_file)
            record, already_saved = await asyncio.to_thread(upsert_transcript_record, db, local_payload)
            results.append(build_success_response(record, already_saved=already_saved))
        except Exception as exc:  # report per file, keep going
            db.rollback()
            results.append(_error_entry(file_label, exc))

    return results
