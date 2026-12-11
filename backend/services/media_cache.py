"""Transcripts of uploaded files, keyed by the file's SHA-256 and the Whisper settings.

Uploading the same recording again (after deleting it from the library, or under another
name) then takes a database lookup instead of minutes of Whisper.
"""

from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from config import get_settings
from models import MediaCacheRecord
from services.local_media import WHISPER_OPTIONS, Transcription

MAX_ENTRIES = 200


def model_key() -> str:
    settings = get_settings()
    language = settings.whisper_language.strip().lower() or "auto"
    if settings.engine == "whisper-cpp":
        return f"whisper-cpp/{Path(settings.whisper_cpp_model).name}/language={language}"
    options = ",".join(f"{name}={value}" for name, value in sorted(WHISPER_OPTIONS.items()))
    # Keys from before WHISPER_LANGUAGE existed end without it; "auto" keeps them valid.
    suffix = "" if language == "auto" else f",language={language}"
    return f"{settings.whisper_model_size}/{settings.whisper_compute_type}/{options}{suffix}"


def get(db: Session, content_sha256: str) -> Transcription | None:
    record = db.get(MediaCacheRecord, (content_sha256, model_key()))
    if record is None:
        return None
    return Transcription(
        segments=json.loads(record.transcript_json), language=record.language, duration=record.duration
    )


def put(db: Session, content_sha256: str, transcription: Transcription) -> None:
    key = model_key()
    record = db.get(MediaCacheRecord, (content_sha256, key))
    if record is None:
        record = MediaCacheRecord(content_sha256=content_sha256, model_key=key)
        db.add(record)
    record.language = transcription.language
    record.duration = transcription.duration
    record.transcript_json = json.dumps(transcription.segments, ensure_ascii=False)
    try:
        db.commit()
    except IntegrityError:  # two workers finished the same file at once; the first one wins
        db.rollback()
        return
    _prune(db)


def _prune(db: Session) -> None:
    newest_first = select(MediaCacheRecord.content_sha256, MediaCacheRecord.model_key).order_by(
        MediaCacheRecord.created_at.desc()
    )
    stale = db.execute(newest_first.offset(MAX_ENTRIES)).all()
    for content_sha256, key in stale:
        db.execute(
            delete(MediaCacheRecord).where(
                MediaCacheRecord.content_sha256 == content_sha256, MediaCacheRecord.model_key == key
            )
        )
    if stale:
        db.commit()
