from __future__ import annotations

import asyncio
import hashlib
import shutil
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from fastapi import UploadFile

from config import get_settings
from exceptions import NetworkError, TranscriptionError, UnsupportedMediaError
from schemas import TranscriptSegment


ALLOWED_MEDIA_EXTENSIONS = {
    ".mp3": "audio",
    ".mp4": "video",
}


def _safe_stem(filename: str) -> str:
    stem = Path(filename).stem.strip() or "upload"
    safe = "".join(character if character.isalnum() or character in {"-", "_", " "} else "-" for character in stem)
    return safe.strip() or "upload"


@lru_cache(maxsize=1)
def _get_whisper_model():
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise TranscriptionError("faster-whisper is not installed.", details=str(exc)) from exc

    settings = get_settings()
    return WhisperModel(settings.whisper_model_size, device="cpu", compute_type=settings.whisper_compute_type)


def _save_upload_to_disk(source_file: UploadFile) -> tuple[Path, str, str]:
    settings = get_settings()
    original_filename = source_file.filename or "upload"
    extension = Path(original_filename).suffix.lower()
    source_type = ALLOWED_MEDIA_EXTENSIONS.get(extension)
    if source_type is None:
        raise UnsupportedMediaError("Only mp3 and mp4 files are supported.", details=original_filename)

    target_dir = Path(settings.media_storage_dir)
    target_dir.mkdir(parents=True, exist_ok=True)

    stored_path = target_dir / f"{uuid4().hex}{extension}"
    with stored_path.open("wb") as destination:
        source_file.file.seek(0)
        shutil.copyfileobj(source_file.file, destination)

    return stored_path, original_filename, source_type


def _file_hash(path: Path) -> str:
    digest = hashlib.sha1()
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()[:32]


def _extract_audio_path(source_path: Path, source_type: str) -> Path:
    if source_type == "audio":
        return source_path

    try:
        import imageio_ffmpeg
    except ImportError as exc:
        raise TranscriptionError("imageio-ffmpeg is not installed.", details=str(exc)) from exc

    ffmpeg_executable = imageio_ffmpeg.get_ffmpeg_exe()
    temp_dir = Path(tempfile.mkdtemp(prefix="scriptly-audio-"))
    output_path = temp_dir / f"{source_path.stem}.wav"

    command = [
        ffmpeg_executable,
        "-y",
        "-i",
        str(source_path),
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        str(output_path),
    ]

    try:
        subprocess.run(command, check=True, capture_output=True)
    except subprocess.CalledProcessError as exc:
        raise TranscriptionError("Failed to extract audio from the uploaded video.", details=exc.stderr.decode("utf-8", errors="ignore")) from exc

    return output_path


def _transcribe_file_sync(source_path: Path) -> tuple[list[dict[str, float | str]], str]:
    model = _get_whisper_model()
    try:
        segments, info = model.transcribe(str(source_path), vad_filter=True, beam_size=5)
    except Exception as exc:
        raise TranscriptionError("Local transcription failed.", details=str(exc)) from exc

    normalized_segments: list[dict[str, float | str]] = []
    for segment in segments:
        text = segment.text.strip()
        if not text:
            continue
        start = float(segment.start)
        end = float(segment.end)
        normalized_segments.append(
            TranscriptSegment(text=text, start=start, duration=max(0.0, end - start)).model_dump()
        )

    language = getattr(info, "language", "unknown") or "unknown"
    return normalized_segments, language


async def ingest_uploaded_media(source_file: UploadFile) -> dict[str, object]:
    stored_path: Path | None = None
    audio_path: Path | None = None
    try:
        stored_path, original_filename, source_type = await asyncio.to_thread(_save_upload_to_disk, source_file)
    except OSError as exc:
        raise NetworkError("Failed to save the uploaded media file.", details=str(exc)) from exc

    try:
        audio_path = await asyncio.to_thread(_extract_audio_path, stored_path, source_type)
        segments_raw, language = await asyncio.to_thread(_transcribe_file_sync, audio_path)
        transcript_text = "\n".join(segment["text"] for segment in segments_raw if isinstance(segment.get("text"), str))
        duration = int(max((float(segment["start"]) + float(segment["duration"]) for segment in segments_raw), default=0))

        return {
            "url": f"upload://{stored_path.name}",
            "source_type": source_type,
            "original_filename": original_filename,
            "video_id": _file_hash(stored_path),
            "title": _safe_stem(original_filename),
            "channel": "Local upload",
            "thumbnail_blob": None,
            "duration": duration or None,
            "language": language,
            "transcript_json": segments_raw,
            "transcript_text": transcript_text,
            "video_published_at": None,
        }
    finally:
        if audio_path is not None and audio_path != stored_path:
            shutil.rmtree(audio_path.parent, ignore_errors=True)
        if stored_path is not None and stored_path.exists():
            stored_path.unlink(missing_ok=True)
