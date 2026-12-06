from __future__ import annotations

from fastapi import APIRouter

from database import DbSession
from routers.common import get_transcript_or_404
from schemas import SummarizeRequest, SummaryResponse
from services.summarizer import summarize_text
from settings_service import get_setting

router = APIRouter(tags=["summarize"])


@router.post("/summarize")
def summarize_transcript(payload: SummarizeRequest, db: DbSession) -> SummaryResponse:
    record = get_transcript_or_404(db, payload.id)
    gemini_api_key = get_setting(db, "gemini_api_key", "")
    summary = summarize_text(record.transcript_text, record.language, gemini_api_key)
    record.summary = summary
    db.commit()
    return SummaryResponse(summary=summary)
