from __future__ import annotations

from fastapi import APIRouter

from database import DbSession
from exceptions import UnsupportedLanguageError
from routers.common import get_transcript_or_404
from schemas import TranslateRequest, TranslateResponse
from services.translator import translate_text

router = APIRouter(tags=["translate"])


@router.post("/translate")
def translate_transcript(payload: TranslateRequest, db: DbSession) -> TranslateResponse:
    record = get_transcript_or_404(db, payload.id)

    source_language = record.language.lower()
    if payload.direction == "pl_to_en" and not source_language.startswith("pl"):
        raise UnsupportedLanguageError("This transcript is not in Polish.", details=record.language)
    if payload.direction == "en_to_pl" and not source_language.startswith("en"):
        raise UnsupportedLanguageError("This transcript is not in English.", details=record.language)

    translated_text = translate_text(record.transcript_text, payload.direction)
    return TranslateResponse(translated_text=translated_text, language=record.language, direction=payload.direction)
