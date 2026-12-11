from __future__ import annotations

import hashlib
from typing import Annotated

from fastapi import APIRouter, Header, Response
from sqlalchemy import or_, select

from database import DbSession
from models import TranscriptRecord
from routers.common import get_transcript_or_404
from schemas import DeleteResponse, HistoryDetailResponse, HistoryListItem, HistoryUpdateRequest
from utils import json_load_segments

router = APIRouter(prefix="/history", tags=["history"])


def _to_history_list_item(record: TranscriptRecord) -> HistoryListItem:
    # Thumbnails are served by /history/{id}/thumbnail; inlining them as base64 made the
    # payload grow by megabytes once the library had a few dozen items.
    return HistoryListItem(
        id=record.id,
        source_type=record.source_type,
        original_filename=record.original_filename,
        title=record.title,
        channel=record.channel,
        duration=record.duration,
        language=record.language,
        label=record.label,
        created_at=record.created_at,
        has_thumbnail=bool(record.thumbnail_blob),
    )


def _to_history_detail(record: TranscriptRecord) -> HistoryDetailResponse:
    return HistoryDetailResponse(
        id=record.id,
        url=record.url,
        source_type=record.source_type,
        original_filename=record.original_filename,
        video_id=record.video_id,
        title=record.title,
        channel=record.channel,
        duration=record.duration,
        language=record.language,
        transcript_json=json_load_segments(record.transcript_json),
        transcript_text=record.transcript_text,
        summary=record.summary,
        label=record.label,
        notes=record.notes,
        video_published_at=record.video_published_at,
        created_at=record.created_at,
        updated_at=record.updated_at,
        has_thumbnail=bool(record.thumbnail_blob),
    )


@router.get("")
def get_history(db: DbSession, search: str = "") -> list[HistoryListItem]:
    query = select(TranscriptRecord).order_by(TranscriptRecord.created_at.desc())
    if search.strip():
        # % and _ are LIKE wildcards; a search for "50%" means the text, not "anything after 50".
        escaped = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like = f"%{escaped}%"
        query = query.where(
            or_(
                TranscriptRecord.title.ilike(like, escape="\\"),
                TranscriptRecord.channel.ilike(like, escape="\\"),
                TranscriptRecord.label.ilike(like, escape="\\"),
            )
        )

    return [_to_history_list_item(record) for record in db.scalars(query).all()]


@router.get("/{transcript_id}")
def get_history_item(transcript_id: int, db: DbSession) -> HistoryDetailResponse:
    return _to_history_detail(get_transcript_or_404(db, transcript_id))


@router.get("/{transcript_id}/thumbnail")
def get_thumbnail(transcript_id: int, db: DbSession, if_none_match: Annotated[str | None, Header()] = None) -> Response:
    record = db.get(TranscriptRecord, transcript_id)
    if record is None or not record.thumbnail_blob:
        return Response(status_code=404)

    # Row ids get reused after a delete, so the browser revalidates instead of caching forever.
    etag = f'"{hashlib.sha1(record.thumbnail_blob).hexdigest()[:16]}"'
    headers = {"Cache-Control": "no-cache", "ETag": etag, "X-Content-Type-Options": "nosniff"}
    if if_none_match == etag:
        return Response(status_code=304, headers=headers)
    return Response(content=record.thumbnail_blob, media_type=_image_type(record.thumbnail_blob), headers=headers)


def _image_type(blob: bytes) -> str:
    if blob.startswith(b"RIFF") and blob[8:12] == b"WEBP":
        return "image/webp"
    if blob.startswith(b"\x89PNG"):
        return "image/png"
    return "image/jpeg"


@router.patch("/{transcript_id}")
def update_history_item(transcript_id: int, payload: HistoryUpdateRequest, db: DbSession) -> HistoryDetailResponse:
    record = get_transcript_or_404(db, transcript_id)

    if payload.label is not None:
        record.label = payload.label.strip() or None
    if payload.notes is not None:
        record.notes = payload.notes

    db.commit()
    db.refresh(record)
    return _to_history_detail(record)


@router.delete("/{transcript_id}")
def delete_history_item(transcript_id: int, db: DbSession) -> DeleteResponse:
    record = db.get(TranscriptRecord, transcript_id)
    if record is not None:
        db.delete(record)
        db.commit()
    return DeleteResponse(deleted=True)
