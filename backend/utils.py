from __future__ import annotations

import json
import math
import re
from datetime import datetime
from urllib.parse import parse_qs, urlparse

from exceptions import InvalidURLError
from schemas import TranscriptSegment

YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}
VIDEO_ID_RE = re.compile(r"[A-Za-z0-9_-]{11}")
# Path prefixes that are followed by exactly one video id: /shorts/<id>, /live/<id>, /embed/<id>.
VIDEO_PATH_PREFIXES = ("shorts", "live", "embed")
MASK_RE = re.compile(r"^(.{4})\*+$")


def extract_video_id(url: str) -> str:
    raw = url.strip()
    parsed = urlparse(raw if "://" in raw else f"https://{raw}")
    host = (parsed.hostname or "").lower()
    parts = [part for part in parsed.path.split("/") if part]

    candidate = ""
    if host == "youtu.be" and len(parts) == 1:
        candidate = parts[0]
    elif host in YOUTUBE_HOSTS:
        if parts == ["watch"]:
            candidate = parse_qs(parsed.query).get("v", [""])[0]
        elif len(parts) == 2 and parts[0] in VIDEO_PATH_PREFIXES:
            candidate = parts[1]

    # Every YouTube video id is 11 characters from this alphabet.
    if not VIDEO_ID_RE.fullmatch(candidate):
        raise InvalidURLError("Please enter a link to a single YouTube video.", details=url)
    return candidate


def segments_to_text(segments: list[TranscriptSegment], include_timestamps: bool = False) -> str:
    lines: list[str] = []
    for segment in segments:
        text = segment.text.strip()
        if not text:
            continue
        if include_timestamps:
            lines.append(f"[{format_timestamp(segment.start)}] {text}")
        else:
            lines.append(text)
    return "\n".join(lines)


def format_timestamp(seconds: float) -> str:
    total_seconds = max(0, int(seconds))
    minutes, secs = divmod(total_seconds, 60)
    hours, minutes = divmod(minutes, 60)
    if hours:
        return f"{hours:02d}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"


def format_duration(seconds: int | None) -> str:
    if seconds is None:
        return "Unknown"
    return format_timestamp(float(seconds))


def reading_time_minutes(text: str) -> int:
    words = len(text.split())
    return max(1, math.ceil(words / 200))


def json_load_segments(raw_json: str) -> list[TranscriptSegment]:
    data = json.loads(raw_json)
    return [TranscriptSegment.model_validate(item) for item in data]


def json_dump_segments(segments: list[dict[str, float | str]]) -> str:
    return json.dumps(segments, ensure_ascii=False)


def mask_setting_value(value: str) -> str:
    if len(value) <= 4:
        return "*" * len(value)
    return f"{value[:4]}****"


def is_masked_value(value: str) -> bool:
    return bool(MASK_RE.match(value))


def parse_published_at(raw_value: str | None) -> datetime | None:
    if not raw_value:
        return None
    for pattern in ("%Y%m%d", "%Y-%m-%d", "%Y%m%d%H%M%S"):
        try:
            return datetime.strptime(raw_value, pattern)
        except ValueError:
            continue
    return None
