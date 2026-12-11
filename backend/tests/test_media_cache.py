from __future__ import annotations

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from config import get_settings
from models import MediaCacheRecord
from services import media_cache
from services.local_media import Transcription

SHA = "a" * 64
RESULT = Transcription(segments=[{"text": "Cześć", "start": 0.0, "duration": 1.5}], language="pl", duration=1.5)


def test_a_stored_transcript_comes_back_for_the_same_file(db: Session) -> None:
    media_cache.put(db, SHA, RESULT)

    assert media_cache.get(db, SHA) == RESULT
    assert media_cache.get(db, "b" * 64) is None


def test_another_whisper_model_does_not_reuse_the_transcript(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    media_cache.put(db, SHA, RESULT)

    monkeypatch.setattr(get_settings(), "whisper_model_size", "tiny")

    assert media_cache.get(db, SHA) is None


def test_storing_twice_keeps_one_row(db: Session) -> None:
    media_cache.put(db, SHA, RESULT)
    media_cache.put(db, SHA, RESULT)

    assert db.scalar(select(func.count()).select_from(MediaCacheRecord)) == 1


def test_the_cache_keeps_only_the_newest_entries(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(media_cache, "MAX_ENTRIES", 3)

    for index in range(5):
        media_cache.put(db, f"{index:064d}", RESULT)

    assert db.scalar(select(func.count()).select_from(MediaCacheRecord)) == 3
