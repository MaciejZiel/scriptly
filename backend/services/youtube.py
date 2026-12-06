"""Video info and thumbnails via yt-dlp."""

from __future__ import annotations

import logging
from typing import Any

import requests
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

from config import get_settings
from exceptions import NetworkError, PrivateVideoError
from services.transcript import BLOCKED_MESSAGE
from utils import parse_published_at

logger = logging.getLogger(__name__)

YDL_OPTIONS = {
    "quiet": True,
    "no_warnings": True,
    "skip_download": True,
    # A watch link with &list= would otherwise make yt-dlp extract the whole playlist.
    "noplaylist": True,
    "socket_timeout": 30,
}


def extract_video_info(url: str) -> dict[str, Any]:
    try:
        with YoutubeDL(YDL_OPTIONS) as ydl:
            info = ydl.extract_info(url, download=False)
    except DownloadError as exc:
        message = str(exc).lower()
        # "Sign in to confirm you're not a bot" is rate limiting, not a private video.
        if "not a bot" in message:
            raise NetworkError(BLOCKED_MESSAGE, details="yt-dlp: bot check") from exc
        if "private" in message or "unavailable" in message or "sign in" in message:
            raise PrivateVideoError("This video is private or unavailable.", details=str(exc)) from exc
        raise NetworkError("yt-dlp couldn't read this video.", details=str(exc)) from exc
    except Exception as exc:
        raise NetworkError("yt-dlp couldn't read this video.", details=type(exc).__name__) from exc

    return info or {}


def metadata_from_info(info: dict[str, Any]) -> dict[str, Any]:
    return {
        "title": info.get("title"),
        "channel": info.get("channel") or info.get("uploader"),
        "duration": info.get("duration"),
        "published_at": parse_published_at(info.get("upload_date") or info.get("release_date")),
        "thumbnail_url": info.get("thumbnail"),
    }


def download_thumbnail(url: str | None) -> bytes | None:
    """Best effort: a missing thumbnail should never cost the user their transcript."""
    if not url:
        return None
    try:
        response = requests.get(url, timeout=get_settings().request_timeout_seconds)
        response.raise_for_status()
    except Exception as exc:
        logger.warning("Thumbnail download failed (%s): %s", url, exc)
        return None
    return response.content
