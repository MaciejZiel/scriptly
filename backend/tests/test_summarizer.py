from __future__ import annotations

from typing import Any

import pytest
import requests
from fastapi.testclient import TestClient

from exceptions import NetworkError
from services import summarizer

API_KEY = "AIzaSyTESTKEY0000000000000000000000000"


class FakeResponse:
    def __init__(self, status_code: int = 200, payload: dict[str, Any] | None = None, text: str = "") -> None:
        self.status_code = status_code
        self._payload = payload if payload is not None else gemini_payload("- point one\n- point two")
        self.text = text or str(self._payload)

    def json(self) -> dict[str, Any]:
        return self._payload


def gemini_payload(summary: str) -> dict[str, Any]:
    return {"candidates": [{"content": {"parts": [{"text": summary}]}}]}


@pytest.fixture
def gemini_calls(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []

    def fake_post(url: str, **kwargs: Any) -> FakeResponse:
        calls.append({"url": url, **kwargs})
        return FakeResponse()

    monkeypatch.setattr(summarizer.requests, "post", fake_post)
    return calls


def test_api_key_goes_in_a_header_not_the_url(gemini_calls: list[dict[str, Any]]) -> None:
    summarizer.summarize_text("Some English transcript text.", "en", API_KEY)

    assert len(gemini_calls) == 1
    assert API_KEY not in gemini_calls[0]["url"]
    assert gemini_calls[0]["headers"]["x-goog-api-key"] == API_KEY


def test_connection_error_does_not_leak_the_key(monkeypatch: pytest.MonkeyPatch) -> None:
    def failing_post(url: str, **_kwargs: Any) -> FakeResponse:
        # requests puts the full URL into the exception text.
        raise requests.ConnectionError(f"Max retries exceeded with url: {url}?key={API_KEY}")

    monkeypatch.setattr(summarizer.requests, "post", failing_post)

    with pytest.raises(NetworkError) as excinfo:
        summarizer.summarize_text("Some English transcript text.", "en", API_KEY)

    assert API_KEY not in excinfo.value.message
    assert API_KEY not in excinfo.value.details


def test_summarize_endpoint_response_never_contains_the_key(
    client: TestClient, make_transcript, monkeypatch: pytest.MonkeyPatch
) -> None:
    def failing_post(url: str, **_kwargs: Any) -> FakeResponse:
        raise requests.ConnectionError(f"failed: {url}?key={API_KEY}")

    monkeypatch.setattr(summarizer.requests, "post", failing_post)
    client.patch("/settings", json={"key": "gemini_api_key", "value": API_KEY})
    record = make_transcript()

    response = client.post("/summarize", json={"id": record.id})

    assert response.status_code == 503
    assert API_KEY not in response.text


def test_unexpected_errors_do_not_echo_exception_text(make_transcript, monkeypatch: pytest.MonkeyPatch) -> None:
    import routers.summarize as summarize_router
    from main import app

    def explode(*_args: Any) -> str:
        raise RuntimeError(f"boom with {API_KEY}")

    monkeypatch.setattr(summarize_router, "summarize_text", explode)
    record = make_transcript()

    with TestClient(app, base_url="http://localhost", raise_server_exceptions=False) as client:
        response = client.post("/summarize", json={"id": record.id})

    assert response.status_code == 500
    assert response.json()["error_type"] == "InternalServerError"
    assert API_KEY not in response.text


def test_polish_transcript_is_summarized_in_polish(gemini_calls: list[dict[str, Any]]) -> None:
    summary = summarizer.summarize_text("Dzisiaj pieczemy chleb na zakwasie.", "pl", API_KEY)

    prompt = gemini_calls[0]["json"]["contents"][0]["parts"][0]["text"]
    assert summary == "- point one\n- point two"
    assert "in Polish" in prompt


def test_other_languages_are_rejected_before_calling_gemini(gemini_calls: list[dict[str, Any]]) -> None:
    from exceptions import UnsupportedLanguageError

    with pytest.raises(UnsupportedLanguageError):
        summarizer.summarize_text("Heute backen wir Brot.", "de", API_KEY)

    assert gemini_calls == []


def test_transcript_over_the_chunk_limit_gets_its_own_error(gemini_calls: list[dict[str, Any]]) -> None:
    from exceptions import TranscriptTooLongError

    words_per_line = summarizer.GEMINI_MAX_WORDS_PER_CHUNK
    text = "\n".join("word " * words_per_line for _ in range(summarizer.GEMINI_MAX_INPUT_CHUNKS + 1))

    with pytest.raises(TranscriptTooLongError):
        summarizer.summarize_text(text, "en", API_KEY)

    assert gemini_calls == []


def _summary_racing_with(monkeypatch: pytest.MonkeyPatch, change: Any) -> None:
    import routers.summarize as summarize_router

    def slow_summary(*_args: Any) -> str:
        change()
        return "- a summary of the old text"

    monkeypatch.setattr(summarize_router, "summarize_text", slow_summary)


def test_summary_of_old_text_is_not_saved_over_a_refetch(client: TestClient, db, make_transcript, monkeypatch) -> None:
    from models import TranscriptRecord

    record = make_transcript()
    client.patch("/settings", json={"key": "gemini_api_key", "value": API_KEY})

    def refetch() -> None:
        from database import SessionLocal

        with SessionLocal() as other:
            other.get(TranscriptRecord, record.id).transcript_text = "corrected captions"
            other.commit()

    _summary_racing_with(monkeypatch, refetch)
    response = client.post("/summarize", json={"id": record.id})

    assert response.status_code == 409
    db.expire_all()
    assert db.get(TranscriptRecord, record.id).summary is None


def test_summary_for_a_transcript_deleted_meanwhile_is_a_404(client: TestClient, make_transcript, monkeypatch) -> None:
    record = make_transcript()
    client.patch("/settings", json={"key": "gemini_api_key", "value": API_KEY})

    _summary_racing_with(monkeypatch, lambda: client.delete(f"/history/{record.id}"))
    response = client.post("/summarize", json={"id": record.id})

    assert response.status_code == 404
