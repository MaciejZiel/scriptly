from __future__ import annotations

import pytest

from exceptions import InvalidURLError
from schemas import TranscriptSegment
from utils import (
    extract_video_id,
    format_duration,
    format_timestamp,
    is_masked_value,
    mask_setting_value,
    parse_published_at,
    reading_time_minutes,
    segments_to_text,
)


@pytest.mark.parametrize(
    ("url", "expected_video_id"),
    [
        ("https://www.youtube.com/watch?v=abc123", "abc123"),
        ("https://youtu.be/xyz789", "xyz789"),
        ("https://www.youtube.com/shorts/qwe456", "qwe456"),
    ],
)
def test_extract_video_id_supported_urls(url: str, expected_video_id: str) -> None:
    assert extract_video_id(url) == expected_video_id


def test_extract_video_id_raises_for_invalid_host() -> None:
    with pytest.raises(InvalidURLError):
        extract_video_id("https://example.com/watch?v=abc123")


def test_segments_to_text_with_timestamps_and_empty_entries() -> None:
    segments = [
        TranscriptSegment(text="  First line  ", start=5, duration=2.5),
        TranscriptSegment(text="   ", start=10, duration=1),
        TranscriptSegment(text="Second line", start=65, duration=3),
    ]

    assert segments_to_text(segments, include_timestamps=True) == "[00:05] First line\n[01:05] Second line"


@pytest.mark.parametrize(
    ("seconds", "expected"),
    [
        (0, "00:00"),
        (65, "01:05"),
        (3661, "01:01:01"),
        (-50, "00:00"),
    ],
)
def test_format_timestamp(seconds: float, expected: str) -> None:
    assert format_timestamp(seconds) == expected


def test_format_duration_and_reading_time() -> None:
    assert format_duration(None) == "Unknown"
    assert format_duration(125) == "02:05"
    assert reading_time_minutes("word " * 401) == 3
    assert reading_time_minutes("") == 1


def test_mask_helpers() -> None:
    assert mask_setting_value("abcd1234") == "abcd****"
    assert mask_setting_value("abc") == "***"
    assert is_masked_value("abcd****")
    assert not is_masked_value("abcd1234")


def test_parse_published_at_multiple_formats() -> None:
    assert parse_published_at("20250414") is not None
    assert parse_published_at("2025-04-14") is not None
    assert parse_published_at("20250414153020") is not None
    assert parse_published_at("invalid-date") is None
