from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from exceptions import TranscriptionError
from services import local_media


def segment(text: str, start: float, end: float) -> SimpleNamespace:
    return SimpleNamespace(text=text, start=start, end=end)


class FakeWhisper:
    def __init__(self, segments: list[SimpleNamespace], fail_after: int | None = None) -> None:
        self._segments = segments
        self._fail_after = fail_after

    def transcribe(self, _path: str, **_kwargs: object) -> tuple[Iterator[SimpleNamespace], SimpleNamespace]:
        def generate() -> Iterator[SimpleNamespace]:
            # faster-whisper decodes lazily: errors surface while iterating, not in transcribe().
            for index, item in enumerate(self._segments):
                if self._fail_after is not None and index == self._fail_after:
                    raise RuntimeError("decoder crashed")
                yield item

        return generate(), SimpleNamespace(language="pl")


@pytest.fixture
def whisper(monkeypatch: pytest.MonkeyPatch):
    def install(model: FakeWhisper) -> None:
        monkeypatch.setattr(local_media, "_get_whisper_model", lambda: model)

    return install


def test_decode_errors_during_iteration_become_transcription_errors(whisper, tmp_path: Path) -> None:
    whisper(FakeWhisper([segment("a", 0, 1), segment("b", 1, 2)], fail_after=1))

    with pytest.raises(TranscriptionError):
        local_media._transcribe_file_sync(tmp_path / "audio.mp3")


def test_upload_mp3_is_transcribed_and_saved(client: TestClient, whisper) -> None:
    whisper(FakeWhisper([segment(" Dzień dobry ", 0.0, 1.5), segment("", 1.5, 2.0), segment("Do widzenia", 2.0, 4.25)]))

    response = client.post("/transcript/upload", files=[("files", ("Nagranie.mp3", b"ID3fake-audio", "audio/mpeg"))])

    [item] = response.json()
    assert item["status"] == "success"
    assert item["title"] == "Nagranie"
    assert item["language"] == "pl"
    assert item["transcript_text"] == "Dzień dobry\nDo widzenia"
    assert item["duration"] == 4


def test_upload_rejects_other_file_types(client: TestClient) -> None:
    response = client.post("/transcript/upload", files=[("files", ("notes.txt", b"hello", "text/plain"))])

    [item] = response.json()
    assert item["status"] == "error"
    assert item["error_type"] == "UnsupportedMediaError"
    assert item["url"] == "notes.txt"
