from __future__ import annotations

import asyncio
import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from exceptions import NoTranscriptError, PrivateVideoError, ScriptlyError
from models import TranscriptRecord
from schemas import TranscriptSegment
from services.transcript import Segments, fetch_captions_from_info, fetch_transcript_via_api
from services.youtube import download_thumbnail, extract_video_info, metadata_from_info
from utils import extract_video_id, json_dump_segments, json_load_segments, segments_to_text

logger = logging.getLogger(__name__)


def _most_useful_error(primary: Exception, fallback: Exception) -> Exception:
    """Pick the error that tells the user the most: private > no transcript > the primary one."""
    for kind in (PrivateVideoError, NoTranscriptError):
        for error in (primary, fallback):
            if isinstance(error, kind):
                return error
    return primary


async def _resolve_transcript(
    api_result: tuple[Segments, str] | BaseException,
    info_result: dict[str, Any] | BaseException,
) -> tuple[Segments, str]:
    if not isinstance(api_result, BaseException):
        return api_result
    if not isinstance(api_result, ScriptlyError):
        raise api_result
    if isinstance(api_result, PrivateVideoError):
        raise api_result

    if isinstance(info_result, BaseException):
        if not isinstance(info_result, ScriptlyError):
            raise info_result
        raise _most_useful_error(api_result, info_result)

    try:
        return await asyncio.to_thread(fetch_captions_from_info, info_result)
    except ScriptlyError as fallback_error:
        raise _most_useful_error(api_result, fallback_error) from fallback_error


async def fetch_remote_transcript_payload(url: str) -> dict[str, object]:
    video_id = extract_video_id(url)

    # Both run in parallel; the yt-dlp info doubles as metadata and as the caption fallback.
    api_result, info_result = await asyncio.gather(
        asyncio.to_thread(fetch_transcript_via_api, video_id),
        # The canonical link drops &list= and friends, so yt-dlp only ever reads this one video.
        asyncio.to_thread(extract_video_info, f"https://www.youtube.com/watch?v={video_id}"),
        return_exceptions=True,
    )
    segments_raw, language = await _resolve_transcript(api_result, info_result)

    segments = [TranscriptSegment.model_validate(item) for item in segments_raw]
    transcript_text = segments_to_text(segments)
    if not transcript_text.strip():
        raise NoTranscriptError("The transcript returned by YouTube is empty.", details=url)

    if isinstance(info_result, BaseException):
        logger.warning("No metadata for %s, saving the transcript without it: %s", url, info_result)
        metadata: dict[str, Any] = {}
    else:
        metadata = metadata_from_info(info_result)
    thumbnail_blob = await asyncio.to_thread(download_thumbnail, metadata.get("thumbnail_url"))

    return {
        "url": url,
        "source_type": "youtube",
        "original_filename": None,
        "video_id": video_id,
        "title": str(metadata.get("title") or f"YouTube video {video_id}"),
        "channel": str(metadata.get("channel") or "Unknown channel"),
        "thumbnail_blob": thumbnail_blob,
        "duration": metadata.get("duration"),
        "language": language or "unknown",
        "transcript_json": [segment.model_dump() for segment in segments],
        "transcript_text": transcript_text,
        "video_published_at": metadata.get("published_at"),
        # The title and channel above are placeholders; don't let them replace real ones on a re-fetch.
        "metadata_missing": not metadata,
    }


def _apply_payload_to_record(record: TranscriptRecord, payload: dict[str, object]) -> bool:
    """Copy `payload` onto an existing record. Returns True if the transcript text changed."""
    transcript_text = str(payload["transcript_text"])
    transcript_changed = record.transcript_text != transcript_text

    record.url = str(payload["url"])
    record.source_type = str(payload.get("source_type", record.source_type))
    incoming_filename = payload.get("original_filename")
    if incoming_filename:
        record.original_filename = str(incoming_filename)
    if not payload.get("metadata_missing"):
        record.title = str(payload["title"])
        record.channel = str(payload["channel"])
    incoming_thumbnail = payload.get("thumbnail_blob")
    if incoming_thumbnail:
        record.thumbnail_blob = incoming_thumbnail  # type: ignore[assignment]
    incoming_duration = payload.get("duration")
    if incoming_duration is not None:
        record.duration = int(incoming_duration) if isinstance(incoming_duration, (int, float)) else record.duration
    record.language = str(payload.get("language") or record.language)
    record.transcript_json = json_dump_segments(payload["transcript_json"])
    record.transcript_text = transcript_text
    incoming_published = payload.get("video_published_at")
    if incoming_published is not None:
        record.video_published_at = incoming_published  # type: ignore[assignment]

    return transcript_changed


def upsert_transcript_record(db: Session, payload: dict[str, object]) -> tuple[TranscriptRecord, bool]:
    """Insert or refresh the record for payload["video_id"]; the flag says whether it already existed."""
    video_id = str(payload["video_id"])
    existing = db.scalar(select(TranscriptRecord).where(TranscriptRecord.video_id == video_id))

    if existing is None:
        record = TranscriptRecord(
            url=str(payload["url"]),
            source_type=str(payload.get("source_type", "youtube")),
            original_filename=payload.get("original_filename"),
            video_id=video_id,
            title=str(payload["title"]),
            channel=str(payload["channel"]),
            thumbnail_blob=payload.get("thumbnail_blob"),
            duration=payload.get("duration"),
            language=str(payload.get("language") or "unknown"),
            transcript_json=json_dump_segments(payload["transcript_json"]),
            transcript_text=str(payload["transcript_text"]),
            video_published_at=payload.get("video_published_at"),
        )
        db.add(record)
        try:
            db.commit()
        except IntegrityError:
            # Concurrent insert of the same video_id raced us — recover by updating the winning row.
            db.rollback()
            existing = db.scalar(select(TranscriptRecord).where(TranscriptRecord.video_id == video_id))
            if existing is None:
                raise
            transcript_changed = _apply_payload_to_record(existing, payload)
            if transcript_changed:
                existing.summary = None
            db.commit()
            db.refresh(existing)
            return existing, True

        db.refresh(record)
        return record, False

    transcript_changed = _apply_payload_to_record(existing, payload)
    if transcript_changed:
        existing.summary = None

    db.commit()
    db.refresh(existing)
    return existing, True


def build_success_response(record: TranscriptRecord, *, already_saved: bool = False) -> dict[str, object]:
    return {
        "id": record.id,
        "status": "success",
        "url": record.url,
        "source_type": record.source_type,
        "original_filename": record.original_filename,
        "title": record.title,
        "channel": record.channel,
        "transcript_text": record.transcript_text,
        "transcript_json": [segment.model_dump() for segment in json_load_segments(record.transcript_json)],
        "duration": record.duration,
        "language": record.language,
        "label": record.label,
        "notes": record.notes,
        "summary": record.summary,
        "has_thumbnail": bool(record.thumbnail_blob),
        "video_published_at": record.video_published_at,
        "created_at": record.created_at,
        "updated_at": record.updated_at,
        "already_saved": already_saved,
    }
