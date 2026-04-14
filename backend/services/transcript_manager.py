from __future__ import annotations

import asyncio

from sqlalchemy import select
from sqlalchemy.orm import Session

from models import TranscriptRecord
from schemas import TranscriptSegment
from services.transcript import fetch_transcript
from services.youtube import fetch_video_metadata
from utils import encode_thumbnail, extract_video_id, json_dump_segments, json_load_segments, segments_to_text


async def fetch_remote_transcript_payload(url: str) -> dict[str, object]:
    video_id = extract_video_id(url)
    metadata, transcript_result = await asyncio.gather(
        fetch_video_metadata(url),
        fetch_transcript(video_id, url),
    )
    segments_raw, language = transcript_result
    segments = [TranscriptSegment.model_validate(item) for item in segments_raw]
    transcript_text = segments_to_text(segments)

    return {
        "url": url,
        "source_type": "youtube",
        "original_filename": None,
        "video_id": video_id,
        "title": str(metadata["title"]),
        "channel": str(metadata["channel"]),
        "thumbnail_blob": metadata.get("thumbnail_blob"),
        "duration": metadata.get("duration"),
        "language": language,
        "transcript_json": [segment.model_dump() for segment in segments],
        "transcript_text": transcript_text,
        "video_published_at": metadata.get("published_at"),
    }


def upsert_transcript_record(db: Session, payload: dict[str, object]) -> TranscriptRecord:
    existing = db.scalar(select(TranscriptRecord).where(TranscriptRecord.video_id == payload["video_id"]))

    if existing is None:
        record = TranscriptRecord(
            url=str(payload["url"]),
            source_type=str(payload.get("source_type", "youtube")),
            original_filename=payload.get("original_filename"),
            video_id=str(payload["video_id"]),
            title=str(payload["title"]),
            channel=str(payload["channel"]),
            thumbnail_blob=payload.get("thumbnail_blob"),
            duration=payload.get("duration"),
            language=str(payload["language"]),
            transcript_json=json_dump_segments(payload["transcript_json"]),
            transcript_text=str(payload["transcript_text"]),
            video_published_at=payload.get("video_published_at"),
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return record

    transcript_changed = existing.transcript_text != payload["transcript_text"]
    existing.url = str(payload["url"])
    existing.source_type = str(payload.get("source_type", existing.source_type))
    existing.original_filename = payload.get("original_filename") or existing.original_filename
    existing.title = str(payload["title"])
    existing.channel = str(payload["channel"])
    existing.thumbnail_blob = payload.get("thumbnail_blob") or existing.thumbnail_blob
    existing.duration = payload.get("duration")
    existing.language = str(payload["language"])
    existing.transcript_json = json_dump_segments(payload["transcript_json"])
    existing.transcript_text = str(payload["transcript_text"])
    existing.video_published_at = payload.get("video_published_at")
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
        "created_at": record.created_at,
    }
