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

        return generate(), SimpleNamespace(language="pl", duration=4.25)


@pytest.fixture
def whisper(monkeypatch: pytest.MonkeyPatch):
    def install(model: FakeWhisper) -> None:
        monkeypatch.setattr(local_media, "_get_whisper_model", lambda: model)

    return install


def test_decode_errors_during_iteration_become_transcription_errors(whisper, tmp_path: Path) -> None:
    whisper(FakeWhisper([segment("a", 0, 1), segment("b", 1, 2)], fail_after=1))

    with pytest.raises(TranscriptionError):
        local_media.transcribe_file(tmp_path / "audio.mp3")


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


def test_parallel_uploads_load_the_whisper_model_once(monkeypatch: pytest.MonkeyPatch) -> None:
    import sys
    import threading
    import time
    import types

    from services import local_media

    loads: list[int] = []

    class SlowModel:
        def __init__(self, *_args: object, **_kwargs: object) -> None:
            loads.append(1)
            time.sleep(0.05)  # long enough for a second thread to arrive while this one loads

    monkeypatch.setitem(sys.modules, "faster_whisper", types.SimpleNamespace(WhisperModel=SlowModel))
    local_media._load_whisper_model.cache_clear()
    try:
        threads = [threading.Thread(target=local_media._get_whisper_model) for _ in range(3)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=5)
    finally:
        local_media._load_whisper_model.cache_clear()

    assert len(loads) == 1


def test_upload_route_caps_the_request_before_it_is_spooled_to_disk() -> None:
    # The per-file check in _save_upload_to_disk only runs after Starlette has already spooled
    # the whole multipart body, so the route itself must refuse oversized requests.
    import routers.transcript as transcript_router

    [route] = [route for route in transcript_router.router.routes if route.path == "/transcript/upload"]

    assert route.max_body_size == local_media.MAX_UPLOAD_REQUEST_BYTES
    assert local_media.MAX_UPLOAD_REQUEST_BYTES >= local_media.MAX_UPLOAD_BYTES
