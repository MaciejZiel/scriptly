from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import AsyncIterable, AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, File, UploadFile
from fastapi.sse import EventSourceResponse, ServerSentEvent

from database import DbSession
from exceptions import NotFoundError, ScriptlyError
from schemas import TranscriptBatchItem, TranscriptBatchRequest, UploadJobStatus
from services import upload_jobs
from services.local_media import MAX_UPLOAD_REQUEST_BYTES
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


@router.post("/jobs", status_code=202, max_body_size=MAX_UPLOAD_REQUEST_BYTES)
def create_upload_job(file: Annotated[UploadFile, File()], db: DbSession) -> UploadJobStatus:
    """Store one mp3 or mp4 and queue it for Whisper. Follow it at /transcript/jobs/{id}/events."""
    return upload_jobs.accept_upload(db, file.file, file.filename, file.content_type)


@router.get("/jobs/{job_id}")
def get_upload_job(job_id: str) -> UploadJobStatus:
    status = upload_jobs.get_status(job_id)
    if status is None:
        raise NotFoundError("This upload is not in the queue.", details=job_id)
    return status


@router.post("/jobs/{job_id}/cancel")
def cancel_upload_job(job_id: str) -> UploadJobStatus:
    return upload_jobs.cancel(job_id)


# A stream ends after this long and EventSource reconnects by itself. Uvicorn waits for open
# responses before it shuts down, so a stream that lasts as long as the job would hold Ctrl+C up.
SSE_STREAM_SECONDS = 15.0
SSE_POLL_SECONDS = 0.5


@router.get("/jobs/{job_id}/events", response_class=EventSourceResponse)
async def stream_upload_job(job_id: str) -> AsyncIterable[ServerSentEvent]:
    """Send the job status whenever it changes, until the job finishes."""
    yield ServerSentEvent(retry=1000, comment="connected")
    deadline = time.monotonic() + SSE_STREAM_SECONDS
    last: UploadJobStatus | None = None
    while True:
        status = upload_jobs.get_status(job_id)
        if status is None:
            # Not named "error": EventSource uses that name for connection errors.
            yield ServerSentEvent(event="not_found", data={"job_id": job_id})
            return
        if status != last:
            yield ServerSentEvent(data=status.model_dump(mode="json"))
            last = status
        if status.state in upload_jobs.FINISHED_STATES or time.monotonic() > deadline:
            return
        await asyncio.sleep(SSE_POLL_SECONDS)
