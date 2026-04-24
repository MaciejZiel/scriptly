from __future__ import annotations

import asyncio
import logging

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from exceptions import NoTranscriptError
from models import TranscriptRecord
from schemas import TranscriptSegment
from services.transcript import fetch_transcript
from services.youtube import fetch_video_metadata
from utils import encode_thumbnail, extract_video_id, json_dump_segments, json_load_segments, segments_to_text


logger = logging.getLogger(__name__)


async def fetch_remote_transcript_payload(url: str) -> dict[str, object]:
    video_id = extract_video_id(url)
    metadata, transcript_result = await asyncio.gather(
        fetch_video_metadata(url),
        fetch_transcript(video_id, url),
    )
    segments_raw, language = transcript_result

    segments = [TranscriptSegment.model_validate(item) for item in segments_raw]
    if not segments:
        raise NoTranscriptError("This video has no available transcript.", details=url)

    transcript_text = segments_to_text(segments)
    if not transcript_text.strip():
        raise NoTranscriptError("The transcript returned by YouTube is empty.", details=url)

    return {
        "url": url,
        "source_type": "youtube",
        "original_filename": None,
        "video_id": video_id,
        "title": str(metadata.get("title") or "Untitled video"),
        "channel": str(metadata.get("channel") or "Unknown channel"),
        "thumbnail_blob": metadata.get("thumbnail_blob"),
        "duration": metadata.get("duration"),
        "language": language or "unknown",
        "transcript_json": [segment.model_dump() for segment in segments],
        "transcript_text": transcript_text,
        "video_published_at": metadata.get("published_at"),
    }


def _apply_payload_to_record(record: TranscriptRecord, payload: dict[str, object]) -> bool:
    """Overwrite mutable fields in `record` with values from `payload`. Returns True if the transcript itself changed."""
    transcript_text = str(payload["transcript_text"])
    transcript_changed = record.transcript_text != transcript_text

    record.url = str(payload["url"])
    record.source_type = str(payload.get("source_type", record.source_type))
    incoming_filename = payload.get("original_filename")
    if incoming_filename:
        record.original_filename = str(incoming_filename)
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


def upsert_transcript_record(db: Session, payload: dict[str, object]) -> TranscriptRecord:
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
            return existing

        db.refresh(record)
        return record

    transcript_changed = _apply_payload_to_record(existing, payload)
    if transcript_changed:
        existing.summary = None

    db.commit()
    db.refresh(existing)
    return existing


def build_success_response(record: TranscriptRecord) -> dict[str, object]:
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
        "thumbnail_base64": encode_thumbnail(record.thumbnail_blob),
        "video_published_at": record.video_published_at,
        "created_at": record.created_at,
        "updated_at": record.updated_at,
    }
