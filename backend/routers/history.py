from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from database import get_db
from exceptions import NotFoundError
from models import TranscriptRecord
from schemas import DeleteResponse, HistoryDetailResponse, HistoryListItem, HistoryUpdateRequest
from utils import encode_thumbnail, json_load_segments


router = APIRouter(prefix="/history", tags=["history"])


def _to_history_list_item(record: TranscriptRecord) -> HistoryListItem:
    # Drop the base64 thumbnail from the list response — a full history payload with
    # dozens of images grows into megabytes and slows the initial UI render. Clients
    # should request individual thumbnails via /history/{id}/thumbnail.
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
        thumbnail_base64=None,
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
        thumbnail_base64=encode_thumbnail(record.thumbnail_blob),
    )


@router.get("", response_model=list[HistoryListItem])
async def get_history(search: str = "", db: Session = Depends(get_db)) -> list[HistoryListItem]:
    query = select(TranscriptRecord).order_by(TranscriptRecord.created_at.desc())
    if search.strip():
        like = f"%{search.strip()}%"
        query = query.where(
            or_(
                TranscriptRecord.title.ilike(like),
                TranscriptRecord.channel.ilike(like),
                TranscriptRecord.label.ilike(like),
            )
        )

    records = db.scalars(query).all()
    return [_to_history_list_item(record) for record in records]


@router.get("/{transcript_id}", response_model=HistoryDetailResponse)
async def get_history_item(transcript_id: int, db: Session = Depends(get_db)) -> HistoryDetailResponse:
    record = db.get(TranscriptRecord, transcript_id)
    if record is None:
        raise NotFoundError("Transcript not found.", details=str(transcript_id))
    return _to_history_detail(record)


@router.get("/{transcript_id}/thumbnail")
async def get_thumbnail(transcript_id: int, db: Session = Depends(get_db)) -> Response:
    record = db.get(TranscriptRecord, transcript_id)
    if record is None or not record.thumbnail_blob:
        return Response(status_code=404)

    return Response(
        content=record.thumbnail_blob,
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.patch("/{transcript_id}", response_model=HistoryDetailResponse)
async def update_history_item(
    transcript_id: int,
    payload: HistoryUpdateRequest,
    db: Session = Depends(get_db),
) -> HistoryDetailResponse:
    record = db.get(TranscriptRecord, transcript_id)
    if record is None:
        raise NotFoundError("Transcript not found.", details=str(transcript_id))

    if payload.label is not None:
        record.label = payload.label.strip() or None
    if payload.notes is not None:
        record.notes = payload.notes

    db.commit()
    db.refresh(record)
    return _to_history_detail(record)


@router.delete("/{transcript_id}", response_model=DeleteResponse)
async def delete_history_item(transcript_id: int, db: Session = Depends(get_db)) -> DeleteResponse:
    record = db.get(TranscriptRecord, transcript_id)
    if record is None:
        return DeleteResponse(deleted=True)

    db.delete(record)
    db.commit()
    return DeleteResponse(deleted=True)
