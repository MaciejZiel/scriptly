from __future__ import annotations

import json
import os
import socket
import tempfile
from collections.abc import Callable, Iterator
from datetime import datetime
from pathlib import Path

import pytest

# database.py builds its engine at import time, so the environment has to point at a
# throwaway SQLite file before any app module is imported.
_TMP_DIR = Path(tempfile.mkdtemp(prefix="scriptly-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP_DIR / 'test.db').as_posix()}"
os.environ["APP_DATA_DIR"] = str(_TMP_DIR / "appdata")
os.environ["MEDIA_STORAGE_DIR"] = str(_TMP_DIR / "media")
os.environ["SCRIPTLY_DESKTOP_MODE"] = "false"

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from database import Base, SessionLocal, engine  # noqa: E402
from main import app  # noqa: E402
from models import TranscriptRecord  # noqa: E402
from settings_service import seed_default_settings  # noqa: E402


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Fail loudly if a test forgets to mock YouTube, Gemini or the translator."""

    def guard(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("Tests must not open network connections.")

    monkeypatch.setattr(socket.socket, "connect", guard)
    monkeypatch.setattr(socket, "create_connection", guard)


@pytest.fixture(autouse=True)
def fresh_db() -> Iterator[None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_default_settings(db)
    yield


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app, base_url="http://localhost") as test_client:
        yield test_client


@pytest.fixture
def db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session


@pytest.fixture
def make_transcript(db: Session) -> Callable[..., TranscriptRecord]:
    counter = 0

    def factory(**overrides: object) -> TranscriptRecord:
        nonlocal counter
        counter += 1
        segments = overrides.pop(
            "segments",
            [
                {"text": "First line.", "start": 0.0, "duration": 2.0},
                {"text": "Second line.", "start": 2.0, "duration": 2.5},
            ],
        )
        values: dict[str, object] = {
            "url": f"https://www.youtube.com/watch?v=vid{counter:08d}",
            "video_id": f"vid{counter:08d}",
            "title": f"Test video {counter}",
            "channel": "Test channel",
            "language": "en",
            "transcript_json": json.dumps(segments, ensure_ascii=False),
            "transcript_text": "\n".join(str(segment["text"]) for segment in segments),
            "created_at": datetime(2026, 12, 1, 12, 0),
        }
        values.update(overrides)
        record = TranscriptRecord(**values)
        db.add(record)
        db.commit()
        db.refresh(record)
        return record

    return factory
