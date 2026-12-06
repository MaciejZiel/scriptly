from __future__ import annotations

from fastapi import APIRouter, Response

from database import DbSession
from models import TranscriptRecord
from routers.common import get_transcript_or_404
from schemas import ExportRequest
from services.exporter_docx import build_docx_export
from services.exporter_pdf import build_pdf_export
from utils import json_load_segments, segments_to_text

router = APIRouter(prefix="/export", tags=["export"])

DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _get_body_text(record: TranscriptRecord, include_timestamps: bool) -> str:
    segments = json_load_segments(record.transcript_json)
    return segments_to_text(segments, include_timestamps=include_timestamps)


def _filename_slug(title: str) -> str:
    keep = "".join(character if character.isalnum() or character in {"-", "_"} else "-" for character in title.lower())
    return "-".join(part for part in keep.split("-") if part) or "transcript"


def _attachment(content: bytes, media_type: str, title: str, extension: str) -> Response:
    filename = f"{_filename_slug(title)}.{extension}"
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/txt")
def export_txt(payload: ExportRequest, db: DbSession) -> Response:
    record = get_transcript_or_404(db, payload.id)
    body_text = _get_body_text(record, payload.include_timestamps)
    return _attachment(body_text.encode("utf-8"), "text/plain; charset=utf-8", record.title, "txt")


@router.post("/pdf")
def export_pdf(payload: ExportRequest, db: DbSession) -> Response:
    record = get_transcript_or_404(db, payload.id)
    pdf_bytes = build_pdf_export(
        title=record.title,
        channel=record.channel,
        duration=record.duration,
        video_published_at=record.video_published_at,
        created_at=record.created_at,
        body_text=_get_body_text(record, payload.include_timestamps),
        thumbnail_blob=record.thumbnail_blob,
    )
    return _attachment(pdf_bytes, "application/pdf", record.title, "pdf")


@router.post("/docx")
def export_docx(payload: ExportRequest, db: DbSession) -> Response:
    record = get_transcript_or_404(db, payload.id)
    docx_bytes = build_docx_export(
        title=record.title,
        channel=record.channel,
        duration=record.duration,
        video_published_at=record.video_published_at,
        created_at=record.created_at,
        body_text=_get_body_text(record, payload.include_timestamps),
    )
    return _attachment(docx_bytes, DOCX_MEDIA_TYPE, record.title, "docx")
