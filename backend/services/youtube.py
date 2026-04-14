from __future__ import annotations

import asyncio
from typing import Any

from exceptions import NetworkError, PrivateVideoError
from utils import parse_published_at


def _fetch_video_metadata_sync(url: str) -> dict[str, Any]:
    try:
        from yt_dlp import YoutubeDL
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
    except Exception as exc:
        raise PrivateVideoError(
            "This video is private or unavailable.",
            details=str(exc),
        ) from exc

    return {
        "title": info.get("title") or "Untitled video",
        "channel": info.get("channel") or info.get("uploader") or "Unknown channel",
        "thumbnail_url": info.get("thumbnail") or "",
        "duration": info.get("duration"),
        "published_at": parse_published_at(info.get("upload_date") or info.get("release_date")),
    }


def _download_thumbnail_sync(url: str) -> bytes | None:
    if not url:
        return None

    try:
        import requests
    except ImportError as exc:
        raise NetworkError("requests is not installed.", details=str(exc)) from exc

    try:
        response = requests.get(url, timeout=20)
        response.raise_for_status()
        return response.content
    except Exception as exc:
        raise NetworkError("Failed to download the video thumbnail.", details=str(exc)) from exc


async def fetch_video_metadata(url: str) -> dict[str, Any]:
    metadata = await asyncio.to_thread(_fetch_video_metadata_sync, url)
    metadata["thumbnail_blob"] = await asyncio.to_thread(
        _download_thumbnail_sync,
        metadata.pop("thumbnail_url", ""),
    )
    return metadata
