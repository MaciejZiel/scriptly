"""Background transcription of uploaded files.

The upload route checks and stores the file, then hands it to this module and answers 202 with a
job id. A small thread pool runs ffmpeg and Whisper; the browser follows the job over SSE (or by
polling) and can cancel it. Jobs live in memory only: a finished transcript is in the library, and
after a restart there is nothing to resume, so files left over from the last run are deleted.
"""

from __future__ import annotations

import logging
import re
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, replace
from pathlib import Path
from typing import BinaryIO, Literal
from uuid import uuid4

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from bootstrap import resolve_media_storage_path
from config import get_settings
from database import SessionLocal
from exceptions import ConflictError, NotFoundError, QueueFullError, ScriptlyError, TranscriptionError
from schemas import ErrorResponse, UploadJobStatus
from services import media_cache
from services.local_media import (
    JobCancelled,
    Transcription,
    build_upload_payload,
    engine_needs_wav,
    extract_audio,
    save_upload,
    transcribe_file,
    validate_upload,
)
from services.transcript_manager import build_success_response, upsert_transcript_record

logger = logging.getLogger(__name__)

JobState = Literal["queued", "processing", "done", "error", "cancelled"]
FINISHED_STATES: frozenset[str] = frozenset({"done", "error", "cancelled"})
# Finished jobs stay readable this long, so a client that reconnects late still sees the outcome.
FINISHED_JOB_TTL_SECONDS = 15 * 60
_STORED_UPLOAD_NAME = re.compile(r"[0-9a-f]{32}\.(mp3|mp4)")


@dataclass(frozen=True)
class UploadJob:
    """One snapshot of a job. Writers replace the stored snapshot instead of changing it."""

    id: str
    filename: str
    source_type: str
    sha256: str
    legacy_hash: str
    stored_path: Path | None
    created_at: float
    updated_at: float
    state: JobState = "queued"
    # queued, extracting, transcribing, saving, done, failed, cancelled or interrupted.
    stage: str = "queued"
    processed_seconds: float = 0.0
    duration_seconds: float | None = None
    cached: bool = False
    cancel_requested: bool = False
    error: dict[str, str] | None = None
    result: dict[str, object] | None = None


_jobs: dict[str, UploadJob] = {}
_futures: dict[str, Future[None]] = {}
# Reentrant: Future.cancel() runs the done callback, which takes the lock again, in the same thread.
_lock = threading.RLock()
_pool: ThreadPoolExecutor | None = None
_shutting_down = False


# --- lifecycle ----------------------------------------------------------------------------


def start(workers: int) -> None:
    global _pool, _shutting_down
    _shutting_down = False
    with _lock:
        _jobs.clear()
    _pool = ThreadPoolExecutor(max_workers=max(1, workers), thread_name_prefix="transcribe")
    _remove_leftover_uploads()


def stop() -> None:
    """Cancel running jobs, drop queued ones and wait for the workers, deleting every stored upload.

    A running job stops at its next check: between Whisper segments, or by killing ffmpeg.
    """
    global _pool, _shutting_down
    with _lock:
        _shutting_down = True
        unfinished = [job for job in _jobs.values() if job.state not in FINISHED_STATES]
        for job in unfinished:
            _jobs[job.id] = replace(job, cancel_requested=True, updated_at=time.time())

    if _pool is not None:
        _pool.shutdown(wait=True, cancel_futures=True)
        _pool = None

    # Jobs the pool dropped before they started never reached a worker to finish them.
    for job in unfinished:
        _finish(job.id, "cancelled", stage="interrupted", error=_interrupted_error())
        _remove_stored_file(job)

    with _lock:
        _futures.clear()


def _remove_leftover_uploads() -> None:
    """Uploads still on disk from the last run belong to jobs that died with it."""
    media_dir = resolve_media_storage_path()
    if not media_dir.is_dir():
        return
    for path in media_dir.iterdir():
        if path.is_file() and _STORED_UPLOAD_NAME.fullmatch(path.name):
            path.unlink(missing_ok=True)


# --- accepting uploads --------------------------------------------------------------------


def accept_upload(db: Session, source: BinaryIO, filename: str | None, content_type: str | None) -> UploadJobStatus:
    """Validate and store an upload, then queue it, or finish it at once from the transcript cache."""
    _ensure_capacity()
    extension, source_type = validate_upload(filename, content_type)

    media_dir = resolve_media_storage_path()
    media_dir.mkdir(parents=True, exist_ok=True)
    stored_path = media_dir / f"{uuid4().hex}{extension}"
    try:
        saved = save_upload(source, stored_path, extension)
    except OSError as exc:
        raise TranscriptionError("Couldn't store the uploaded file.", details=type(exc).__name__) from exc

    now = time.time()
    job = UploadJob(
        id=uuid4().hex,
        filename=filename or "upload",
        source_type=source_type,
        sha256=saved.sha256,
        legacy_hash=saved.legacy_hash,
        stored_path=stored_path,
        created_at=now,
        updated_at=now,
    )

    try:
        cached = media_cache.get(db, saved.sha256)
        if cached is None:
            _submit(job)
        else:
            stored_path.unlink(missing_ok=True)
            result = _save_transcript(db, job, cached)
            _add_finished(
                replace(
                    job,
                    stored_path=None,
                    state="done",
                    stage="done",
                    cached=True,
                    processed_seconds=cached.duration or 0.0,
                    duration_seconds=cached.duration,
                    result=result,
                )
            )
    except BaseException:
        stored_path.unlink(missing_ok=True)
        raise

    snapshot = get_status(job.id)
    assert snapshot is not None
    return snapshot


def _pending_count() -> int:
    return sum(1 for job in _jobs.values() if job.state not in FINISHED_STATES)


def _ensure_capacity() -> None:
    limit = get_settings().max_pending_jobs
    with _lock:
        if _pending_count() >= limit:
            raise QueueFullError(
                f"{limit} files are already waiting to be transcribed. Try again when one has finished.",
            )


def _submit(job: UploadJob) -> None:
    with _lock:
        # Checked again under the lock: two uploads can pass the early check together.
        _ensure_capacity()
        if _pool is None:
            raise TranscriptionError("The transcription queue is not running.")
        _prune_finished()
        _jobs[job.id] = job
        future = _pool.submit(_run, job.id)
        _futures[job.id] = future
    future.add_done_callback(lambda _: _forget_future(job.id))
    logger.info("Queued upload %s (%s)", job.id, job.filename)


def _add_finished(job: UploadJob) -> None:
    with _lock:
        _prune_finished()
        _jobs[job.id] = job


def _forget_future(job_id: str) -> None:
    with _lock:
        _futures.pop(job_id, None)


def _prune_finished() -> None:
    cutoff = time.time() - FINISHED_JOB_TTL_SECONDS
    for job_id, job in list(_jobs.items()):
        if job.state in FINISHED_STATES and job.updated_at < cutoff:
            del _jobs[job_id]


# --- reading and cancelling ---------------------------------------------------------------


def get_job(job_id: str) -> UploadJob | None:
    with _lock:
        return _jobs.get(job_id)


def get_status(job_id: str) -> UploadJobStatus | None:
    with _lock:
        job = _jobs.get(job_id)
        if job is None:
            return None
        queued = sorted((other for other in _jobs.values() if other.state == "queued"), key=lambda j: j.created_at)
        position = next((index for index, other in enumerate(queued, start=1) if other.id == job.id), None)
    return _to_status(job, position)


def _to_status(job: UploadJob, queue_position: int | None) -> UploadJobStatus:
    if job.state == "done":
        progress: float | None = 1.0
    elif job.duration_seconds:
        progress = min(1.0, job.processed_seconds / job.duration_seconds)
    else:
        progress = None
    return UploadJobStatus(
        job_id=job.id,
        filename=job.filename,
        state=job.state,
        stage=job.stage,
        progress=progress,
        processed_seconds=round(job.processed_seconds, 1),
        duration_seconds=round(job.duration_seconds, 1) if job.duration_seconds else None,
        queue_position=queue_position,
        cached=job.cached,
        cancel_requested=job.cancel_requested,
        error=ErrorResponse(**job.error) if job.error else None,
        result=job.result,
    )


def cancel(job_id: str) -> UploadJobStatus:
    """Stop a job: a queued one ends at once, a running one at its next check."""
    with _lock:
        job = _jobs.get(job_id)
        if job is None:
            raise NotFoundError("This upload is not in the queue.", details=job_id)
        if job.state in FINISHED_STATES:
            raise ConflictError("This upload has already finished.", details=job.state)
        _jobs[job_id] = replace(job, cancel_requested=True, updated_at=time.time())
        future = _futures.get(job_id)
        never_started = future is not None and future.cancel()
        if never_started:
            _finish(job_id, "cancelled", stage="cancelled", error=_cancelled_error())
    if never_started:
        _remove_stored_file(job)
    logger.info("Cancel requested for upload %s", job_id)
    snapshot = get_status(job_id)
    assert snapshot is not None
    return snapshot


# --- the worker ---------------------------------------------------------------------------


def _update(job_id: str, **changes: object) -> None:
    with _lock:
        job = _jobs.get(job_id)
        if job is None or job.state in FINISHED_STATES:
            return
        _jobs[job_id] = replace(job, **changes, updated_at=time.time())  # type: ignore[arg-type]


def _finish(
    job_id: str,
    state: JobState,
    *,
    stage: str,
    error: dict[str, str] | None = None,
    result: dict[str, object] | None = None,
) -> None:
    with _lock:
        job = _jobs.get(job_id)
        if job is None or job.state in FINISHED_STATES:
            return
        _jobs[job_id] = replace(
            job, state=state, stage=stage, error=error, result=result, stored_path=None, updated_at=time.time()
        )


def _run(job_id: str) -> None:
    job = get_job(job_id)
    if job is None or job.stored_path is None:
        return
    stored_path = job.stored_path

    def cancel_check() -> None:
        current = get_job(job_id)
        if current is None or current.cancel_requested:
            raise JobCancelled()

    def on_progress(processed: float, duration: float | None) -> None:
        _update(job_id, stage="transcribing", processed_seconds=processed, duration_seconds=duration)

    try:
        cancel_check()
        extracting = job.source_type == "video" or engine_needs_wav()
        _update(job_id, state="processing", stage="extracting" if extracting else "transcribing")
        with extract_audio(stored_path, job.source_type, cancel_check, force_wav=engine_needs_wav()) as audio_path:
            transcription = transcribe_file(audio_path, on_progress=on_progress, cancel_check=cancel_check)
        # Last chance to stop: from here on the transcript is written to the library.
        cancel_check()
        _update(job_id, stage="saving")
        with SessionLocal() as db:
            _store_in_cache(db, job.sha256, transcription)
            result = _save_transcript(db, job, transcription)
        _finish(job_id, "done", stage="done", result=result)
        logger.info("Upload %s transcribed", job_id)
    except JobCancelled:
        if _shutting_down:
            _finish(job_id, "cancelled", stage="interrupted", error=_interrupted_error())
        else:
            _finish(job_id, "cancelled", stage="cancelled", error=_cancelled_error())
        logger.info("Upload %s stopped", job_id)
    except ScriptlyError as exc:
        _finish(job_id, "error", stage="failed", error=_error_dict(exc))
        logger.warning("Upload %s failed: %s (%s)", job_id, exc.message, exc.details)
    except Exception:
        logger.exception("Upload %s failed with an unexpected error", job_id)
        _finish(
            job_id,
            "error",
            stage="failed",
            error={
                "error_type": "InternalServerError",
                "message": "An unexpected error stopped this transcription. The backend log has the traceback.",
                "details": "",
            },
        )
    finally:
        _remove_stored_file(job)


def _store_in_cache(db: Session, sha256: str, transcription: Transcription) -> None:
    # The cache only saves time later; failing to write it must not cost the user this transcript.
    try:
        media_cache.put(db, sha256, transcription)
    except SQLAlchemyError:
        db.rollback()
        logger.warning("Could not cache the transcript of %s", sha256, exc_info=True)


def _save_transcript(db: Session, job: UploadJob, transcription: Transcription) -> dict[str, object]:
    payload = build_upload_payload(
        original_filename=job.filename,
        source_type=job.source_type,
        stored_name=f"{job.id}{Path(job.filename).suffix.lower()}",
        legacy_hash=job.legacy_hash,
        transcription=transcription,
    )
    record, already_saved = upsert_transcript_record(db, payload)
    return build_success_response(record, already_saved=already_saved)


def _remove_stored_file(job: UploadJob) -> None:
    if job.stored_path is None:
        return
    try:
        job.stored_path.unlink(missing_ok=True)
    except OSError as exc:
        logger.warning("Failed to remove uploaded file %s: %s", job.stored_path, exc)


def _error_dict(exc: ScriptlyError) -> dict[str, str]:
    return {"error_type": exc.error_type, "message": exc.message, "details": exc.details}


def _cancelled_error() -> dict[str, str]:
    return {"error_type": "JobCancelled", "message": "Cancelled.", "details": ""}


def _interrupted_error() -> dict[str, str]:
    return {
        "error_type": "JobInterrupted",
        "message": "The backend stopped before this file was transcribed. Upload it again.",
        "details": "",
    }
