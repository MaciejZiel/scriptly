from __future__ import annotations

import asyncio
from typing import Any

import pytest
import youtube_transcript_api as yta
from fastapi.testclient import TestClient

from exceptions import NetworkError, NoTranscriptError, PrivateVideoError
from services import transcript, transcript_manager, youtube

VIDEO_URL = "https://www.youtube.com/watch?v=abcdefghijk"
VIDEO_ID = "abcdefghijk"


# --- youtube-transcript-api fakes (1.2.x instance API) ---------------------------------


class FakeFetched:
    def __init__(self, snippets: list[dict[str, Any]]) -> None:
        self._snippets = snippets

    def to_raw_data(self) -> list[dict[str, Any]]:
        return self._snippets


class FakeTranscript:
    def __init__(
        self, language_code: str, snippets: list[dict[str, Any]] | None = None, error: Exception | None = None
    ) -> None:
        self.language_code = language_code
        self._snippets = snippets or [{"text": f"hello in {language_code}", "start": 0.0, "duration": 1.5}]
        self._error = error

    def fetch(self) -> FakeFetched:
        if self._error:
            raise self._error
        return FakeFetched(self._snippets)


class FakeTranscriptList:
    def __init__(self, transcripts: list[FakeTranscript]) -> None:
        self._transcripts = transcripts

    def find_transcript(self, language_codes: list[str] | tuple[str, ...]) -> FakeTranscript:
        for code in language_codes:
            for item in self._transcripts:
                if item.language_code == code:
                    return item
        raise yta.NoTranscriptFound(VIDEO_ID, list(language_codes), self)

    def __iter__(self):
        return iter(self._transcripts)


def install_api(
    monkeypatch: pytest.MonkeyPatch,
    *,
    transcripts: list[FakeTranscript] | None = None,
    list_error: Exception | None = None,
) -> None:
    class FakeApi:
        def __init__(self, **_kwargs: Any) -> None:
            pass

        def list(self, video_id: str) -> FakeTranscriptList:
            assert video_id == VIDEO_ID
            if list_error:
                raise list_error
            return FakeTranscriptList(transcripts or [])

    monkeypatch.setattr(transcript, "YouTubeTranscriptApi", FakeApi)


# --- youtube-transcript-api path -------------------------------------------------------


def test_api_prefers_english_and_returns_plain_segments(monkeypatch: pytest.MonkeyPatch) -> None:
    install_api(monkeypatch, transcripts=[FakeTranscript("de"), FakeTranscript("pl"), FakeTranscript("en")])

    segments, language = transcript.fetch_transcript_via_api(VIDEO_ID)

    assert language == "en"
    assert segments == [{"text": "hello in en", "start": 0.0, "duration": 1.5}]


def test_api_falls_back_to_the_first_listed_language(monkeypatch: pytest.MonkeyPatch) -> None:
    install_api(monkeypatch, transcripts=[FakeTranscript("de")])

    _, language = transcript.fetch_transcript_via_api(VIDEO_ID)

    assert language == "de"


def test_api_fetch_failure_is_reported_not_skipped(monkeypatch: pytest.MonkeyPatch) -> None:
    blocked = yta.RequestBlocked(VIDEO_ID)
    install_api(monkeypatch, transcripts=[FakeTranscript("en", error=blocked), FakeTranscript("pl")])

    with pytest.raises(NetworkError) as excinfo:
        transcript.fetch_transcript_via_api(VIDEO_ID)

    assert "blocking" in excinfo.value.message


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (yta.TranscriptsDisabled(VIDEO_ID), NoTranscriptError),
        (yta.VideoUnavailable(VIDEO_ID), PrivateVideoError),
        (yta.IpBlocked(VIDEO_ID), NetworkError),
        (yta.RequestBlocked(VIDEO_ID), NetworkError),
        (ConnectionError("dns failure"), NetworkError),
    ],
)
def test_api_errors_map_to_app_errors(monkeypatch: pytest.MonkeyPatch, error: Exception, expected: type) -> None:
    install_api(monkeypatch, list_error=error)

    with pytest.raises(expected):
        transcript.fetch_transcript_via_api(VIDEO_ID)


# --- yt-dlp captions -----------------------------------------------------------------


def track(lang: str) -> list[dict[str, str]]:
    return [{"ext": "json3", "url": f"https://www.youtube.com/api/timedtext?lang={lang}&fmt=json3"}]


def test_auto_captions_use_the_original_language_not_a_machine_translation() -> None:
    # yt-dlp lists auto-translated tracks for every language and marks the real ASR
    # track with an "-orig" suffix.
    info = {"subtitles": {}, "automatic_captions": {"en": track("en"), "pl": track("pl"), "pl-orig": track("pl-orig")}}

    picked = transcript.pick_caption_track(info)

    assert picked == ("https://www.youtube.com/api/timedtext?lang=pl-orig&fmt=json3", "pl")


def test_manual_subtitles_win_over_auto_captions() -> None:
    info = {"subtitles": {"pl": track("pl")}, "automatic_captions": {"en-orig": track("en-orig")}}

    assert transcript.pick_caption_track(info) == ("https://www.youtube.com/api/timedtext?lang=pl&fmt=json3", "pl")


def test_bot_check_is_not_reported_as_a_private_video(monkeypatch: pytest.MonkeyPatch) -> None:
    from yt_dlp.utils import DownloadError

    class BlockedYDL:
        def __init__(self, _options: dict[str, Any]) -> None:
            pass

        def __enter__(self) -> BlockedYDL:
            return self

        def __exit__(self, *_exc: object) -> None:
            return None

        def extract_info(self, *_args: Any, **_kwargs: Any) -> dict[str, Any]:
            raise DownloadError("ERROR: [youtube] abc: Sign in to confirm you’re not a bot.")

    monkeypatch.setattr(youtube, "YoutubeDL", BlockedYDL)

    with pytest.raises(NetworkError) as excinfo:
        youtube.extract_video_info(VIDEO_URL)

    assert "blocking" in excinfo.value.message


# --- orchestration -------------------------------------------------------------------

INFO = {
    "title": "A real title",
    "channel": "A channel",
    "duration": 61,
    "upload_date": "20261102",
    "thumbnail": "https://img.example/thumb.jpg",
    "subtitles": {},
    "automatic_captions": {"en-orig": track("en-orig")},
}


def stub_sources(
    monkeypatch: pytest.MonkeyPatch, *, api: Any, info: Any, thumbnail: bytes | None = b"jpeg"
) -> list[str]:
    calls: list[str] = []

    def fake_api(video_id: str):
        calls.append("api")
        if isinstance(api, Exception):
            raise api
        return api

    def fake_info(url: str):
        calls.append("info")
        if isinstance(info, Exception):
            raise info
        return info

    def fake_thumbnail(url: str | None):
        calls.append("thumbnail")
        return thumbnail if url else None

    def fake_captions(info_dict: dict[str, Any]):
        calls.append("captions")
        return [{"text": "from yt-dlp", "start": 0.0, "duration": 1.0}], "en"

    monkeypatch.setattr(transcript_manager, "fetch_transcript_via_api", fake_api)
    monkeypatch.setattr(transcript_manager, "extract_video_info", fake_info)
    monkeypatch.setattr(transcript_manager, "download_thumbnail", fake_thumbnail)
    monkeypatch.setattr(transcript_manager, "fetch_captions_from_info", fake_captions)
    return calls


API_OK = ([{"text": "from the api", "start": 0.0, "duration": 1.0}], "en")


def test_metadata_failure_keeps_the_transcript(monkeypatch: pytest.MonkeyPatch) -> None:
    stub_sources(monkeypatch, api=API_OK, info=NetworkError("yt-dlp broke"))

    payload = asyncio.run(transcript_manager.fetch_remote_transcript_payload(VIDEO_URL))

    assert payload["transcript_text"] == "from the api"
    assert payload["title"] == f"YouTube video {VIDEO_ID}"
    assert payload["thumbnail_blob"] is None


def test_thumbnail_download_errors_are_not_fatal(monkeypatch: pytest.MonkeyPatch) -> None:
    def broken_get(*_args: Any, **_kwargs: Any):
        raise ConnectionError("cdn down")

    monkeypatch.setattr(youtube.requests, "get", broken_get)

    assert youtube.download_thumbnail("https://i.ytimg.com/vi/abc/hqdefault.jpg") is None


def test_yt_dlp_captions_are_the_fallback_and_reuse_the_same_info(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = stub_sources(monkeypatch, api=NetworkError("blocked"), info=INFO)

    payload = asyncio.run(transcript_manager.fetch_remote_transcript_payload(VIDEO_URL))

    assert payload["transcript_text"] == "from yt-dlp"
    assert payload["title"] == "A real title"
    assert calls.count("info") == 1


def test_private_video_error_wins(monkeypatch: pytest.MonkeyPatch) -> None:
    stub_sources(monkeypatch, api=NoTranscriptError("none"), info=PrivateVideoError("private"))

    with pytest.raises(PrivateVideoError):
        asyncio.run(transcript_manager.fetch_remote_transcript_payload(VIDEO_URL))


def test_batch_endpoint_saves_a_fetched_transcript(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    stub_sources(monkeypatch, api=API_OK, info=INFO)

    response = client.post("/transcript/batch", json={"urls": [VIDEO_URL]})

    [item] = response.json()
    assert item["status"] == "success"
    assert item["title"] == "A real title"
    assert item["has_thumbnail"] is True
    assert "thumbnail_base64" not in item
    assert client.get("/history").json()[0]["has_thumbnail"] is True


def test_json3_parser_joins_segment_parts_and_drops_empty_events() -> None:
    raw = (
        '{"events": [{"tStartMs": 1500, "dDurationMs": 2000, "segs": [{"utf8": "Hello"}, {"utf8": " world"}]},'
        ' {"tStartMs": 3500, "segs": [{"utf8": "\\n"}]}]}'
    )

    assert transcript.parse_json3_captions(raw) == [{"text": "Hello world", "start": 1.5, "duration": 2.0}]


def test_vtt_parser_handles_hours_and_multiline_cues() -> None:
    raw = "WEBVTT\n\n00:00:01.000 --> 00:00:03.500\nfirst\nline\n\n01:00:00.000 --> 01:00:02.000\nlater\n"

    assert transcript.parse_vtt_captions(raw) == [
        {"text": "first line", "start": 1.0, "duration": 2.5},
        {"text": "later", "start": 3600.0, "duration": 2.0},
    ]


def test_refetch_without_metadata_keeps_the_saved_title(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    stub_sources(monkeypatch, api=API_OK, info=INFO)
    client.post("/transcript/batch", json={"urls": [VIDEO_URL]})

    stub_sources(monkeypatch, api=API_OK, info=NetworkError("bot check"))
    [item] = client.post("/transcript/batch", json={"urls": [VIDEO_URL]}).json()

    assert item["status"] == "success"
    saved = client.get("/history").json()[0]
    assert (saved["title"], saved["channel"]) == ("A real title", "A channel")


# --- timeouts and playlists ------------------------------------------------------------


def test_transcript_api_requests_have_a_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    import requests

    clients: list[Any] = []

    class CapturingApi:
        def __init__(self, http_client: Any = None, **_kwargs: Any) -> None:
            clients.append(http_client)

        def list(self, _video_id: str) -> Any:
            raise yta.TranscriptsDisabled("abcdefghijk")

    monkeypatch.setattr(transcript, "YouTubeTranscriptApi", CapturingApi)
    with pytest.raises(NoTranscriptError):
        transcript.fetch_transcript_via_api(VIDEO_ID)

    seen: dict[str, Any] = {}
    monkeypatch.setattr(requests.Session, "request", lambda _self, *_a, **kw: seen.update(kw))
    clients[0].get("https://www.youtube.com/watch?v=abcdefghijk")

    # Without one, a stalled connection holds the worker thread and the per-URL lock forever.
    assert seen["timeout"] > 0


def test_yt_dlp_reads_one_video_even_from_a_playlist_link(monkeypatch: pytest.MonkeyPatch) -> None:
    stub_sources(monkeypatch, api=API_OK, info=INFO)
    seen_urls: list[str] = []

    def record_url(url: str) -> dict[str, Any]:
        seen_urls.append(url)
        return INFO

    monkeypatch.setattr(transcript_manager, "extract_video_info", record_url)

    asyncio.run(transcript_manager.fetch_remote_transcript_payload(f"{VIDEO_URL}&list=RDabcdefghijk&index=3"))

    # A mix or playlist link must not make yt-dlp walk hundreds of entries.
    assert seen_urls == [VIDEO_URL]


def test_yt_dlp_options_never_expand_playlists() -> None:
    assert youtube.YDL_OPTIONS["noplaylist"] is True
    assert youtube.YDL_OPTIONS["socket_timeout"] > 0
