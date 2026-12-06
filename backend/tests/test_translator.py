from __future__ import annotations

import pytest

from exceptions import NetworkError, TranscriptTooLongError
from services import translator


class FakeTranslator:
    def __init__(self, source: str, target: str) -> None:
        self.calls: list[str] = []

    def translate(self, chunk: str) -> str:
        self.calls.append(chunk)
        return chunk.upper()


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(translator.time, "sleep", lambda _seconds: None)


def test_translates_chunk_by_chunk_and_keeps_line_breaks(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(translator, "GoogleTranslator", FakeTranslator)

    assert translator.translate_text("first line\nsecond line", "en_to_pl") == "FIRST LINE\nSECOND LINE"


def test_too_long_transcript_raises_its_own_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(translator, "GoogleTranslator", FakeTranslator)
    line = "x" * (translator.MAX_CHUNK_CHARS - 10)
    text = "\n".join(line for _ in range(translator.MAX_CHUNKS_PER_CALL + 1))

    with pytest.raises(TranscriptTooLongError):
        translator.translate_text(text, "en_to_pl")


def test_gives_up_after_retries(monkeypatch: pytest.MonkeyPatch) -> None:
    class Broken(FakeTranslator):
        def translate(self, chunk: str) -> str:
            raise ConnectionError("translator down")

    monkeypatch.setattr(translator, "GoogleTranslator", Broken)

    with pytest.raises(NetworkError) as excinfo:
        translator.translate_text("hello", "en_to_pl")

    assert "1/1" in excinfo.value.details
