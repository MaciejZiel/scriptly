from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import update

from database import DbSession
from exceptions import ConflictError, NotFoundError
from models import TranscriptRecord
from routers.common import get_transcript_or_404
from schemas import SummarizeRequest, SummaryResponse
from services.summarizer import summarize_text
from settings_service import get_setting

router = APIRouter(tags=["summarize"])


@router.post("/summarize")
def summarize_transcript(payload: SummarizeRequest, db: DbSession) -> SummaryResponse:
    record = get_transcript_or_404(db, payload.id)
    text, language = record.transcript_text, record.language
    gemini_api_key = get_setting(db, "gemini_api_key", "")
    # Gemini can take minutes. Don't hold the read transaction open meanwhile.
    db.rollback()

    summary = summarize_text(text, language, gemini_api_key)

    # Save only if the transcript is still the one that was summarized: it may have been
    # re-fetched with new text, or deleted, while Gemini was working.
    saved = db.execute(
        update(TranscriptRecord)
        .where(TranscriptRecord.id == payload.id, TranscriptRecord.transcript_text == text)
        .values(summary=summary)
    )
    db.commit()
    if saved.rowcount == 0:
        if db.get(TranscriptRecord, payload.id) is None:
            raise NotFoundError("This transcript was deleted while it was being summarized.")
        raise ConflictError("The transcript changed while it was being summarized. Summarize it again.")
    return SummaryResponse(summary=summary)
