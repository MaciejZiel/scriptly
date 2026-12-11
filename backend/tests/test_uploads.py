from __future__ import annotations

import hashlib
import io
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from error_handlers import register_exception_handlers
from exceptions import FileTooLargeError, UnsupportedMediaError
from services import local_media

MP3_ID3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\x00" * 32
MP3_FRAME = b"\xff\xfb\x90\x64" + b"\x00" * 32
MP4 = b"\x00\x00\x00\x20ftypisom\x00\x00\x02\x00" + b"\x00" * 32


@pytest.mark.parametrize(
    ("filename", "content_type", "expected"),
    [
        ("talk.mp3", "audio/mpeg", (".mp3", "audio")),
        ("Talk.MP4", "video/mp4", (".mp4", "video")),
        ("talk.mp3", "", (".mp3", "audio")),
        ("talk.mp3", None, (".mp3", "audio")),
        ("talk.mp4", "application/octet-stream", (".mp4", "video")),
        ("talk.mp4", "audio/mp4", (".mp4", "video")),
    ],
)
def test_validate_upload_accepts_mp3_and_mp4(filename: str, content_type: str | None, expected: tuple) -> None:
    assert local_media.validate_upload(filename, content_type) == expected


@pytest.mark.parametrize(
    ("filename", "content_type"),
    [
        ("notes.txt", "text/plain"),
        ("clip.mkv", "video/x-matroska"),
        ("talk.mp3", "text/html"),
        ("talk.mp4", "application/x-msdownload"),
        ("", "audio/mpeg"),
    ],
)
def test_validate_upload_rejects_other_types(filename: str, content_type: str) -> None:
    with pytest.raises(UnsupportedMediaError):
        local_media.validate_upload(filename, content_type)


@pytest.mark.parametrize(
    ("extension", "content"),
    [
        (".mp3", MP3_ID3),
        (".mp3", MP3_FRAME),
        (".mp3", b"\x00" * 600 + MP3_FRAME),  # zero padding before the first frame
        (".mp3", b"APETAGEX" + b"\x00" * 40),  # an APE tag first
        (".mp3", b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x00" * 32),  # mp3 in a RIFF/WAV wrapper
        (".mp4", MP4),
        (".mp4", b"\x00\x00\x00\x08free" + MP4),  # a free box before ftyp
        (".mp4", b"\x00\x00\x10\x00mdat" + b"\x00" * 32),
        (".mp4", b"\x00\x00\x00\x20moov" + b"\x00" * 32),
    ],
)
def test_save_upload_checks_magic_bytes_and_hashes(tmp_path: Path, extension: str, content: bytes) -> None:
    target = tmp_path / f"upload{extension}"

    saved = local_media.save_upload(io.BytesIO(content), target, extension)

    assert target.read_bytes() == content
    assert saved.size == len(content)
    assert saved.sha256 == hashlib.sha256(content).hexdigest()


@pytest.mark.parametrize(
    ("extension", "content"),
    [
        (".mp3", MP4),  # an mp4 renamed to .mp3
        (".mp4", MP3_ID3),
        (".mp4", b"<html><body>not a video</body></html>"),
        (".mp3", b"\x00\x01"),
        (".mp3", b"\x00" * 5000),
        (".mp3", b"PK\x03\x04" + b"\x00" * 40),  # a zip
        (".mp4", b"MZ\x90\x00" + b"\x00" * 40),  # a Windows executable
    ],
)
def test_save_upload_rejects_a_container_that_does_not_match(tmp_path: Path, extension: str, content: bytes) -> None:
    target = tmp_path / f"upload{extension}"

    with pytest.raises(UnsupportedMediaError):
        local_media.save_upload(io.BytesIO(content), target, extension)

    assert not target.exists()


def test_save_upload_rejects_an_empty_file(tmp_path: Path) -> None:
    with pytest.raises(UnsupportedMediaError, match="empty"):
        local_media.save_upload(io.BytesIO(b""), tmp_path / "a.mp3", ".mp3")


def test_save_upload_stops_at_the_size_limit(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(local_media, "MAX_UPLOAD_BYTES", 64)
    target = tmp_path / "big.mp3"

    with pytest.raises(FileTooLargeError):
        local_media.save_upload(io.BytesIO(MP3_ID3 + b"\x00" * 100), target, ".mp3")

    assert not target.exists()


def test_a_request_over_the_body_limit_gets_a_scriptly_413() -> None:
    app = FastAPI()
    register_exception_handlers(app)

    @app.post("/small", max_body_size=16)
    async def small(request: Request) -> dict[str, int]:
        return {"size": len(await request.body())}

    with TestClient(app) as client:
        ok = client.post("/small", content=b"x" * 16)
        # A chunked body has no Content-Length, so the limit trips while the bytes arrive.
        too_big = client.post("/small", content=iter([b"x" * 10, b"x" * 10]))

    assert ok.json() == {"size": 16}
    assert too_big.status_code == 413
    assert too_big.json()["error_type"] == "FileTooLargeError"
