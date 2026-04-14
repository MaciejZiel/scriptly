from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from database import get_db
from models import TranscriptRecord
from schemas import ExportRequest, GoogleDocsExportResponse, NotionExportResponse
from services.exporter_docx import build_docx_export
from services.exporter_gdocs import export_to_google_docs
from services.exporter_notion import export_to_notion
from services.exporter_pdf import build_pdf_export
from settings_service import get_setting, update_setting
from utils import bytes_io, json_load_segments, segments_to_text


router = APIRouter(prefix="/export", tags=["export"])


def _get_body_text(record: TranscriptRecord, include_timestamps: bool) -> str:
    segments = json_load_segments(record.transcript_json)
    return segments_to_text(segments, include_timestamps=include_timestamps)


def _filename_slug(title: str) -> str:
    keep = "".join(character if character.isalnum() or character in {"-", "_"} else "-" for character in title.lower())
    return "-".join(part for part in keep.split("-") if part) or "transcript"


@router.post("/txt")
async def export_txt(payload: ExportRequest, db: Session = Depends(get_db)) -> StreamingResponse:
    record = db.get(TranscriptRecord, payload.id)
    if record is None:
        raise KeyError(payload.id)

    body_text = _get_body_text(record, payload.include_timestamps)
    filename = f"{_filename_slug(record.title)}.txt"
    return StreamingResponse(
        bytes_io(body_text.encode("utf-8")),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/pdf")
async def export_pdf(payload: ExportRequest, db: Session = Depends(get_db)) -> StreamingResponse:
    record = db.get(TranscriptRecord, payload.id)
    if record is None:
        raise KeyError(payload.id)

    pdf_bytes = build_pdf_export(
        title=record.title,
        channel=record.channel,
        duration=record.duration,
        video_published_at=record.video_published_at,
        created_at=record.created_at,
        body_text=_get_body_text(record, payload.include_timestamps),
        thumbnail_blob=record.thumbnail_blob,
    )
    filename = f"{_filename_slug(record.title)}.pdf"
    return StreamingResponse(
        bytes_io(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/docx")
async def export_docx(payload: ExportRequest, db: Session = Depends(get_db)) -> StreamingResponse:
    record = db.get(TranscriptRecord, payload.id)
    if record is None:
        raise KeyError(payload.id)

    docx_bytes = build_docx_export(
        title=record.title,
        channel=record.channel,
        duration=record.duration,
        video_published_at=record.video_published_at,
        created_at=record.created_at,
        body_text=_get_body_text(record, payload.include_timestamps),
    )
    filename = f"{_filename_slug(record.title)}.docx"
    return StreamingResponse(
        bytes_io(docx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/notion", response_model=NotionExportResponse)
async def export_notion(payload: ExportRequest, db: Session = Depends(get_db)) -> NotionExportResponse:
    record = db.get(TranscriptRecord, payload.id)
    if record is None:
        raise KeyError(payload.id)

    notion_api_key = get_setting(db, "notion_api_key", "")
    result = await export_to_notion(record.title, _get_body_text(record, payload.include_timestamps), notion_api_key)
    return NotionExportResponse(page_id=str(result["page_id"]), url=result.get("url"))


@router.post("/gdocs", response_model=GoogleDocsExportResponse)
async def export_gdocs(payload: ExportRequest, db: Session = Depends(get_db)) -> GoogleDocsExportResponse:
    record = db.get(TranscriptRecord, payload.id)
    if record is None:
        raise KeyError(payload.id)

    refresh_token = get_setting(db, "google_refresh_token", "")
    result = await export_to_google_docs(record.title, _get_body_text(record, payload.include_timestamps), refresh_token)
    new_refresh_token = result.get("refresh_token")
    if isinstance(new_refresh_token, str) and new_refresh_token and new_refresh_token != refresh_token:
        update_setting(db, "google_refresh_token", new_refresh_token)

    return GoogleDocsExportResponse(
        document_id=result.get("document_id"),
        url=result.get("url"),
        auth_url=result.get("auth_url"),
    )
