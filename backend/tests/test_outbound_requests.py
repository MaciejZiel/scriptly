"""What the backend fetches from URLs it did not choose itself, and how long it waits."""

from __future__ import annotations

from typing import Any

import pytest

from exceptions import NoTranscriptError
from services import transcript, translator, youtube


class FakeResponse:
    def __init__(self, body: bytes, status_code: int = 200) -> None:
        self.body = body
        self.status_code = status_code
        self.text = body.decode("utf-8", "replace")

    def __enter__(self) -> FakeResponse:
        return self

    def __exit__(self, *_exc: object) -> None:
        return None

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise RuntimeError(self.status_code)

    def iter_content(self, chunk_size: int) -> Any:
        for start in range(0, len(self.body), chunk_size):
            yield self.body[start : start + chunk_size]


@pytest.fixture
def http(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    seen: dict[str, Any] = {"calls": []}

    def fake_get(url: str, **kwargs: Any) -> FakeResponse:
        seen["calls"].append((url, kwargs))
        return seen.get("response", FakeResponse(b"\xff\xd8jpeg"))

    monkeypatch.setattr(youtube.requests, "get", fake_get)
    return seen


@pytest.mark.parametrize(
    "url",
    [
        "http://i.ytimg.com/vi/abc/hq.jpg",  # not https
        "https://169.254.169.254/latest/meta-data/",
        "https://localhost:8000/settings",
        "https://ytimg.com.evil.example/x.jpg",
        "file:///etc/passwd",
    ],
)
def test_thumbnails_only_come_from_youtube_image_hosts(http: dict[str, Any], url: str) -> None:
    assert youtube.download_thumbnail(url) is None
    assert http["calls"] == []


def test_thumbnail_download_does_not_follow_redirects_and_has_a_timeout(http: dict[str, Any]) -> None:
    assert youtube.download_thumbnail("https://i.ytimg.com/vi/abc/hqdefault.jpg") == b"\xff\xd8jpeg"

    [(_url, kwargs)] = http["calls"]
    assert kwargs["allow_redirects"] is False
    assert kwargs["timeout"] > 0


def test_a_redirect_or_an_oversized_thumbnail_is_dropped(http: dict[str, Any], monkeypatch) -> None:
    http["response"] = FakeResponse(b"", status_code=302)
    assert youtube.download_thumbnail("https://i.ytimg.com/vi/abc/hq.jpg") is None

    monkeypatch.setattr(youtube, "MAX_THUMBNAIL_BYTES", 10)
    http["response"] = FakeResponse(b"x" * 11)
    assert youtube.download_thumbnail("https://i.ytimg.com/vi/abc/hq.jpg") is None


def test_caption_tracks_outside_youtube_are_ignored(monkeypatch: pytest.MonkeyPatch) -> None:
    info = {
        "subtitles": {"en": [{"ext": "vtt", "url": "http://127.0.0.1:8000/history"}]},
        "automatic_captions": {"en": [{"ext": "json3", "url": "https://attacker.example/c.json3"}]},
    }
    monkeypatch.setattr(transcript.requests, "get", lambda *_a, **_k: pytest.fail("must not fetch"))

    with pytest.raises(NoTranscriptError):
        transcript.fetch_captions_from_info(info)


def test_caption_tracks_on_youtube_are_used() -> None:
    info = {"subtitles": {"pl": [{"ext": "vtt", "url": "https://www.youtube.com/api/timedtext?v=x&fmt=vtt"}]}}

    assert transcript.pick_caption_track(info) == ("https://www.youtube.com/api/timedtext?v=x&fmt=vtt", "pl")


def test_yt_dlp_only_loads_the_youtube_extractor() -> None:
    from yt_dlp import YoutubeDL

    assert list(YoutubeDL(youtube.YDL_OPTIONS)._ies) == ["Youtube"]


def test_google_translate_requests_have_a_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}

    def fake_get(*_args: Any, **kwargs: Any) -> Any:
        seen.update(kwargs)
        raise TimeoutError("stalled")

    monkeypatch.setattr(translator.requests, "get", fake_get)
    monkeypatch.setattr(translator, "MAX_ATTEMPTS_PER_CHUNK", 1)

    with pytest.raises(Exception, match="Translation failed"):
        translator.translate_text("Dzień dobry.", "pl_to_en")

    assert seen["timeout"] > 0
