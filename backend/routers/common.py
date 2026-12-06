from __future__ import annotations

from sqlalchemy.orm import Session

from exceptions import NotFoundError
from models import TranscriptRecord


def get_transcript_or_404(db: Session, transcript_id: int) -> TranscriptRecord:
    record = db.get(TranscriptRecord, transcript_id)
    if record is None:
        raise NotFoundError("Transcript not found.", details=str(transcript_id))
    return record
