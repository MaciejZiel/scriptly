from __future__ import annotations

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.orm import Session

from database import get_db
from exceptions import ScriptlyError
from schemas import TranscriptBatchItem, TranscriptBatchRequest
from services.local_media import ingest_uploaded_media
from services.transcript_manager import build_success_response, fetch_remote_transcript_payload, upsert_transcript_record


router = APIRouter(prefix="/transcript", tags=["transcript"])


@router.post("/batch", response_model=list[TranscriptBatchItem])
async def fetch_transcripts(payload: TranscriptBatchRequest, db: Session = Depends(get_db)) -> list[dict[str, object]]:
    results: list[dict[str, object]] = []

    for url in payload.urls:
        try:
            remote_payload = await fetch_remote_transcript_payload(url)
            record = upsert_transcript_record(db, remote_payload)
            results.append(build_success_response(record))
        except ScriptlyError as exc:
            results.append(
                {
                    "status": "error",
                    "url": url,
                    "error_type": exc.error_type,
                    "message": exc.message,
                    "details": exc.details,
                }
            )

    return results


@router.post("/upload", response_model=list[TranscriptBatchItem])
async def upload_transcripts(
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
) -> list[dict[str, object]]:
    results: list[dict[str, object]] = []

    for source_file in files:
        file_label = source_file.filename or "upload"
        try:
            local_payload = await ingest_uploaded_media(source_file)
            record = upsert_transcript_record(db, local_payload)
            results.append(build_success_response(record))
        except ScriptlyError as exc:
            results.append(
                {
                    "status": "error",
                    "url": file_label,
                    "error_type": exc.error_type,
                    "message": exc.message,
                    "details": exc.details,
                }
            )

    return results
