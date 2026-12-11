"""Getting caption text for a YouTube video.

Two sources: youtube-transcript-api (fast, the primary path) and the caption tracks yt-dlp
lists in its video info (the fallback when the first one is blocked or finds nothing).
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any
from urllib.parse import urlparse

import requests
import youtube_transcript_api as yta
from youtube_transcript_api import YouTubeTranscriptApi

from config import get_settings
from exceptions import InvalidURLError, NetworkError, NoTranscriptError, PrivateVideoError

logger = logging.getLogger(__name__)

Segments = list[dict[str, float | str]]

LANGUAGE_PRIORITY = ("en", "pl")
BLOCKED_MESSAGE = (
    "YouTube is blocking transcript requests from this network. "
    "This happens on VPNs and cloud IPs; try again later or from another connection."
)
TIMESTAMP_RE = re.compile(r"^(?P<start>\d{2}:\d{2}(?::\d{2})?\.\d{3})\s+-->\s+(?P<end>\d{2}:\d{2}(?::\d{2})?\.\d{3})")


def normalize_segments(segments: list[dict[str, Any]]) -> Segments:
    normalized: Segments = []
    for segment in segments:
        text = str(segment.get("text", "")).strip()
        if not text:
            continue
        try:
            start = float(segment.get("start", 0.0))
        except (TypeError, ValueError):
            start = 0.0
        try:
            duration = max(0.0, float(segment.get("duration", 0.0)))
        except (TypeError, ValueError):
            duration = 0.0
        normalized.append({"text": text, "start": start, "duration": duration})
    return normalized


# --- youtube-transcript-api ------------------------------------------------------------


def _map_api_error(exc: Exception) -> Exception:
    # Order matters: most of these subclass CouldNotRetrieveTranscript.
    if isinstance(exc, yta.InvalidVideoId):
        return InvalidURLError("That doesn't look like a valid YouTube video ID.", details=type(exc).__name__)
    if isinstance(exc, (yta.VideoUnavailable, yta.VideoUnplayable, yta.AgeRestricted)):
        return PrivateVideoError("This video is private, age-restricted or unavailable.", details=type(exc).__name__)
    if isinstance(exc, (yta.TranscriptsDisabled, yta.NoTranscriptFound)):
        return NoTranscriptError("This video has no transcript, or subtitles are disabled.", details=type(exc).__name__)
    if isinstance(exc, (yta.RequestBlocked, yta.PoTokenRequired)):
        return NetworkError(BLOCKED_MESSAGE, details=type(exc).__name__)
    return NetworkError("Couldn't download the transcript from YouTube.", details=type(exc).__name__)


class _TimeoutSession(requests.Session):
    """youtube-transcript-api calls requests without a timeout; a stalled connection would hang
    the worker thread, and the per-URL lock with it, until the backend restarts."""

    def request(self, *args: Any, **kwargs: Any) -> requests.Response:  # type: ignore[override]
        kwargs.setdefault("timeout", get_settings().request_timeout_seconds)
        return super().request(*args, **kwargs)


def fetch_transcript_via_api(video_id: str) -> tuple[Segments, str]:
    try:
        transcript_list = YouTubeTranscriptApi(http_client=_TimeoutSession()).list(video_id)
        try:
            transcript = transcript_list.find_transcript(LANGUAGE_PRIORITY)
        except yta.NoTranscriptFound:
            transcript = next(iter(transcript_list), None)
            if transcript is None:
                raise
        fetched = transcript.fetch()
    except Exception as exc:  # the library also lets requests errors through
        logger.info("youtube-transcript-api failed for %s: %s", video_id, exc)
        raise _map_api_error(exc) from exc

    return normalize_segments(fetched.to_raw_data()), transcript.language_code


# --- yt-dlp caption tracks -------------------------------------------------------------


def _seconds_from_timestamp(raw_value: str) -> float:
    parts = raw_value.split(":")
    hours = parts[0] if len(parts) == 3 else "0"
    minutes, seconds = parts[-2], parts[-1]
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def parse_json3_captions(raw_text: str) -> Segments:
    payload = json.loads(raw_text)
    segments = []
    for event in payload.get("events", []):
        text = "".join(str(part.get("utf8", "")) for part in event.get("segs") or []).replace("\n", " ")
        segments.append(
            {
                "text": text,
                "start": float(event.get("tStartMs", 0)) / 1000,
                "duration": float(event.get("dDurationMs", 0)) / 1000,
            }
        )
    return normalize_segments(segments)


def parse_vtt_captions(raw_text: str) -> Segments:
    segments = []
    lines = iter(raw_text.splitlines())

    for line in lines:
        match = TIMESTAMP_RE.match(line.strip())
        if not match:
            continue

        text_lines = []
        for text_line in lines:
            if not text_line.strip():
                break
            text_lines.append(text_line.strip())

        start = _seconds_from_timestamp(match.group("start"))
        end = _seconds_from_timestamp(match.group("end"))
        segments.append({"text": " ".join(text_lines), "start": start, "duration": max(0.0, end - start)})

    return normalize_segments(segments)


def _is_youtube_url(url: str) -> bool:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and (host == "youtube.com" or host.endswith(".youtube.com"))


def _first_usable_track(tracks: list[dict[str, Any]]) -> str | None:
    # Track URLs come from the video page; only YouTube's own caption endpoint is fetched.
    for preferred_ext in ("json3", "vtt"):
        for track in tracks:
            url = str(track.get("url") or "")
            if track.get("ext") == preferred_ext and _is_youtube_url(url):
                return url
    return None


def pick_caption_track(info: dict[str, Any]) -> tuple[str, str] | None:
    """Return (track_url, language) from yt-dlp video info, or None.

    Manual subtitles win. For automatic captions yt-dlp lists a machine translation for
    every language and marks the real speech-recognition track with "-orig", so when such a
    track exists only that one is considered.
    """
    manual = info.get("subtitles") or {}
    for language in (*LANGUAGE_PRIORITY, *manual):
        if url := _first_usable_track(manual.get(language) or []):
            return url, language

    automatic = info.get("automatic_captions") or {}
    originals = [key for key in automatic if key.endswith("-orig")]
    candidates = originals or [*LANGUAGE_PRIORITY, *automatic]
    for language in candidates:
        if url := _first_usable_track(automatic.get(language) or []):
            return url, language.removesuffix("-orig")

    return None


def fetch_captions_from_info(info: dict[str, Any]) -> tuple[Segments, str]:
    picked = pick_caption_track(info)
    if picked is None:
        raise NoTranscriptError("This video has no transcript, or subtitles are disabled.")

    track_url, language = picked
    try:
        response = requests.get(track_url, timeout=get_settings().request_timeout_seconds, allow_redirects=False)
        response.raise_for_status()
        if response.status_code != 200:
            raise requests.HTTPError(f"HTTP {response.status_code}")
    except requests.RequestException as exc:
        raise NetworkError("Couldn't download the subtitle track.", details=type(exc).__name__) from exc

    is_json3 = ".json3" in track_url or "fmt=json3" in track_url
    segments = parse_json3_captions(response.text) if is_json3 else parse_vtt_captions(response.text)
    if not segments:
        raise NoTranscriptError("The subtitle track for this video is empty.")
    return segments, language
