from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
from exceptions import NotFoundError, UnsupportedLanguageError
from models import TranscriptRecord
from schemas import TranslateRequest, TranslateResponse
from services.translator import translate_text


router = APIRouter(tags=["translate"])


@router.post("/translate", response_model=TranslateResponse)
async def translate_transcript(payload: TranslateRequest, db: Session = Depends(get_db)) -> TranslateResponse:
    record = db.get(TranscriptRecord, payload.id)
    if record is None:
        raise NotFoundError("Transcript not found.", details=str(payload.id))

    source_language = record.language.lower()
    if payload.direction == "pl_to_en" and not source_language.startswith("pl"):
        raise UnsupportedLanguageError("This transcript is not in Polish.", details=record.language)
    if payload.direction == "en_to_pl" and not source_language.startswith("en"):
        raise UnsupportedLanguageError("This transcript is not in English.", details=record.language)

    translated_text = await translate_text(record.transcript_text, payload.direction)
    return TranslateResponse(
        translated_text=translated_text,
        language=record.language,
        direction=payload.direction,
    )
