from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
from exceptions import NotFoundError
from models import TranscriptRecord
from schemas import SummarizeRequest, SummaryResponse
from services.summarizer import summarize_text
from settings_service import get_setting


router = APIRouter(tags=["summarize"])


@router.post("/summarize", response_model=SummaryResponse)
async def summarize_transcript(payload: SummarizeRequest, db: Session = Depends(get_db)) -> SummaryResponse:
    record = db.get(TranscriptRecord, payload.id)
    if record is None:
        raise NotFoundError("Transcript not found.", details=str(payload.id))

    gemini_api_key = get_setting(db, "gemini_api_key", "")
    summary = await summarize_text(record.transcript_text, record.language, gemini_api_key)
    record.summary = summary
    db.commit()
    return SummaryResponse(summary=summary)
