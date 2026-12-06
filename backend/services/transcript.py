from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any

from exceptions import NetworkError, NoTranscriptError, PrivateVideoError, ScriptlyError

logger = logging.getLogger(__name__)


LANGUAGE_PRIORITY = ("en", "pl")
TIMESTAMP_RE = re.compile(
    r"^(?P<start>\d{2}:\d{2}(?::\d{2})?\.\d{3})\s+-->\s+(?P<end>\d{2}:\d{2}(?::\d{2})?\.\d{3})"
)


def _seconds_from_timestamp(raw_value: str) -> float:
    parts = raw_value.split(":")
    if len(parts) == 2:
        hours = 0
        minutes, seconds = parts
    else:
        hours, minutes, seconds = parts
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def _normalize_segments(segments: list[dict[str, float | str]]) -> list[dict[str, float | str]]:
    normalized: list[dict[str, float | str]] = []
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


def _parse_json3_captions(raw_text: str) -> list[dict[str, float | str]]:
    payload = json.loads(raw_text)
    segments: list[dict[str, float | str]] = []

    for event in payload.get("events", []):
        segs = event.get("segs") or []
        text = "".join(str(part.get("utf8", "")) for part in segs).replace("\n", " ").strip()
        if not text:
            continue
        start = float(event.get("tStartMs", 0)) / 1000
        duration = float(event.get("dDurationMs", 0)) / 1000
        segments.append({"text": text, "start": start, "duration": duration})

    return _normalize_segments(segments)


def _parse_vtt_captions(raw_text: str) -> list[dict[str, float | str]]:
    segments: list[dict[str, float | str]] = []
    lines = iter(raw_text.splitlines())

    for line in lines:
        match = TIMESTAMP_RE.match(line.strip())
        if not match:
            continue

        text_lines: list[str] = []
        for text_line in lines:
            stripped = text_line.strip()
            if not stripped:
                break
            text_lines.append(stripped)

        text = " ".join(text_lines).strip()
        if not text:
            continue

        start = _seconds_from_timestamp(match.group("start"))
        end = _seconds_from_timestamp(match.group("end"))
        segments.append({"text": text, "start": start, "duration": max(0.0, end - start)})

    return _normalize_segments(segments)


def _download_caption_track(track_url: str) -> str:
    try:
        import requests
    except ImportError as exc:
        raise NetworkError("requests is not installed.", details=str(exc)) from exc

    try:
        response = requests.get(track_url, timeout=30)
        response.raise_for_status()
        return response.text
    except requests.Timeout as exc:
        raise NetworkError("Timed out while downloading the transcript track.", details=str(exc)) from exc
    except requests.ConnectionError as exc:
        raise NetworkError("Connection error while downloading the transcript.", details=str(exc)) from exc
    except Exception as exc:
        raise NetworkError("Failed to download the transcript track.", details=str(exc)) from exc


def _parse_caption_payload(ext: str, raw_text: str) -> list[dict[str, float | str]]:
    if ext == "json3":
        return _parse_json3_captions(raw_text)
    if ext == "vtt":
        return _parse_vtt_captions(raw_text)
    raise NoTranscriptError("This video has no available transcript.", details=f"Unsupported subtitle format: {ext}")


def _pick_caption_track(info: dict[str, Any]) -> tuple[str, str] | None:
    caption_sets = [
        info.get("subtitles") or {},
        info.get("automatic_captions") or {},
    ]

    preferred_exts = ("json3", "vtt")

    for caption_map in caption_sets:
        for language_code in (*LANGUAGE_PRIORITY, *caption_map.keys()):
            tracks = caption_map.get(language_code) or []
            for preferred_ext in preferred_exts:
                for track in tracks:
                    if track.get("ext") == preferred_ext and track.get("url"):
                        return str(track["url"]), str(language_code)

    return None


def _fetch_transcript_via_yt_dlp(url: str) -> tuple[list[dict[str, float | str]], str]:
    try:
        from yt_dlp import YoutubeDL
        from yt_dlp.utils import DownloadError
    except ImportError as exc:
        raise NetworkError("yt-dlp is not installed.", details=str(exc)) from exc

    options = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "extract_flat": False,
    }

    try:
        with YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=False)
    except DownloadError as exc:
        message = str(exc).lower()
        if "private" in message or "unavailable" in message or "sign in" in message:
            raise PrivateVideoError("This video is private or unavailable.", details=str(exc)) from exc
        raise NetworkError("Failed to inspect subtitle tracks with yt-dlp.", details=str(exc)) from exc
    except Exception as exc:
        raise NetworkError("Failed to inspect subtitle tracks with yt-dlp.", details=str(exc)) from exc

    track = _pick_caption_track(info)
    if track is None:
        raise NoTranscriptError("This video doesn't have a transcript or subtitles are disabled.")

    track_url, language = track
    ext = "json3" if ".json3" in track_url or "fmt=json3" in track_url else "vtt"
    raw_text = _download_caption_track(track_url)
    segments = _parse_caption_payload(ext, raw_text)
    if not segments:
        raise NoTranscriptError("This video has no available transcript.")
    return segments, language


def _fetch_transcript_via_api(video_id: str) -> tuple[list[dict[str, float | str]], str]:
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
        from youtube_transcript_api._errors import (
            CouldNotRetrieveTranscript,
            NoTranscriptFound,
            TranscriptsDisabled,
            VideoUnavailable,
            YouTubeRequestFailed,
        )
    except ImportError as exc:
        raise NetworkError("youtube-transcript-api is not installed.", details=str(exc)) from exc

    try:
        transcript_list = YouTubeTranscriptApi.list_transcripts(video_id)
    except VideoUnavailable as exc:
        raise PrivateVideoError("This video is private or unavailable.", details=str(exc)) from exc
    except (TranscriptsDisabled, NoTranscriptFound) as exc:
        raise NoTranscriptError(
            "This video doesn't have a transcript or subtitles are disabled.",
            details=str(exc),
        ) from exc
    except (CouldNotRetrieveTranscript, YouTubeRequestFailed) as exc:
        raise NetworkError("Connection failed. Check your internet and try again.", details=str(exc)) from exc
    except Exception as exc:
        raise NetworkError("Failed to retrieve the transcript.", details=str(exc)) from exc

    for language_code in LANGUAGE_PRIORITY:
        try:
            transcript = transcript_list.find_transcript([language_code])
            fetched = transcript.fetch()
            return _normalize_segments([dict(item) for item in fetched]), transcript.language_code
        except Exception:
            continue

    try:
        transcript = next(iter(transcript_list))
        fetched = transcript.fetch()
        return _normalize_segments([dict(item) for item in fetched]), transcript.language_code
    except StopIteration as exc:
        raise NoTranscriptError("This video has no available transcript.") from exc
    except Exception as exc:
        raise NetworkError("Failed to parse the transcript response.", details=str(exc)) from exc


def _fetch_transcript_sync(video_id: str, url: str) -> tuple[list[dict[str, float | str]], str]:
    """Primary path: youtube-transcript-api. Fallback: yt-dlp.

    - If both paths fail, the most informative error wins (PrivateVideo > NoTranscript > Network).
    """
    primary_error: ScriptlyError | None = None
    try:
        return _fetch_transcript_via_api(video_id)
    except (NoTranscriptError, NetworkError) as exc:
        primary_error = exc
    except PrivateVideoError:
        # Private / unavailable videos never resolve via yt-dlp either.
        raise

    try:
        return _fetch_transcript_via_yt_dlp(url)
    except ScriptlyError as fallback_exc:
        # Prefer the most actionable error message.
        if isinstance(fallback_exc, PrivateVideoError):
            raise
        if isinstance(primary_error, NoTranscriptError) and isinstance(fallback_exc, NetworkError):
            # Primary already said "no transcript", yt-dlp's network hiccup is noise.
            raise primary_error from fallback_exc
        raise


async def fetch_transcript(video_id: str, url: str) -> tuple[list[dict[str, float | str]], str]:
    return await asyncio.to_thread(_fetch_transcript_sync, video_id, url)
