from __future__ import annotations

import base64
import json
import math
import re
from datetime import datetime
from io import BytesIO
from urllib.parse import parse_qs, urlparse

from exceptions import InvalidURLError
from schemas import TranscriptSegment


YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"}
MASK_RE = re.compile(r"^(.{4})\*+$")


def extract_video_id(url: str) -> str:
    parsed = urlparse(url.strip())
    host = parsed.netloc.lower()

    if host not in YOUTUBE_HOSTS:
        raise InvalidURLError("Please enter a valid YouTube URL.", details=url)

    if host == "youtu.be":
        video_id = parsed.path.strip("/")
        if video_id:
            return video_id

    if parsed.path == "/watch":
        candidate = parse_qs(parsed.query).get("v", [""])[0]
        if candidate:
            return candidate

    if parsed.path.startswith("/shorts/"):
        candidate = parsed.path.split("/", maxsplit=2)[2]
        if candidate:
            return candidate

    raise InvalidURLError("Please enter a valid YouTube URL.", details=url)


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


def encode_thumbnail(data: bytes | None) -> str | None:
    if not data:
        return None
    return base64.b64encode(data).decode("ascii")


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


def bytes_io(data: bytes) -> BytesIO:
    stream = BytesIO()
    stream.write(data)
    stream.seek(0)
    return stream
