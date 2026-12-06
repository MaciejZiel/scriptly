from __future__ import annotations

import asyncio
import hashlib
import logging
import shutil
import subprocess
import tempfile
import threading
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from fastapi import UploadFile

from bootstrap import resolve_media_storage_path
from config import get_settings
from exceptions import NetworkError, TranscriptionError, UnsupportedMediaError
from schemas import TranscriptSegment

logger = logging.getLogger(__name__)


ALLOWED_MEDIA_EXTENSIONS = {
    ".mp3": "audio",
    ".mp4": "video",
}

# Safety cap to avoid filling the disk with pathological uploads. 1 GB is generous.
MAX_UPLOAD_BYTES = 1024 * 1024 * 1024
# Cap for one upload request, enforced by the route while the body is received, before Starlette
# spools it to a temp file. The frontend sends one file per request; the rest is headroom.
MAX_UPLOAD_REQUEST_BYTES = 2 * MAX_UPLOAD_BYTES


def _safe_stem(filename: str) -> str:
    stem = Path(filename).stem.strip() or "upload"
    safe = "".join(character if character.isalnum() or character in {"-", "_", " "} else "-" for character in stem)
    return safe.strip() or "upload"


_WHISPER_LOCK = threading.Lock()


def _get_whisper_model():
    # lru_cache alone lets two parallel uploads both load the model (and download it twice).
    with _WHISPER_LOCK:
        return _load_whisper_model()


@lru_cache(maxsize=1)
def _load_whisper_model():
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise TranscriptionError(
            "faster-whisper is not installed. Run `pip install -r backend/requirements.txt` to enable local media.",
            details=str(exc),
        ) from exc

    settings = get_settings()
    logger.info(
        "Loading Whisper model (%s / %s). First run downloads ~500 MB.",
        settings.whisper_model_size,
        settings.whisper_compute_type,
    )
    try:
        return WhisperModel(settings.whisper_model_size, device="cpu", compute_type=settings.whisper_compute_type)
    except Exception as exc:  # download or runtime init failures
        hint = (
            "The Whisper model could not be initialised. On the first run the backend downloads a ~500 MB model "
            "from Hugging Face, which requires an internet connection. If you are offline, pre-download the model "
            "or set WHISPER_MODEL_SIZE to a smaller variant (tiny/base)."
        )
        raise TranscriptionError(hint, details=str(exc)) from exc


def _save_upload_to_disk(source_file: UploadFile) -> tuple[Path, str, str]:
    original_filename = source_file.filename or "upload"
    extension = Path(original_filename).suffix.lower()
    source_type = ALLOWED_MEDIA_EXTENSIONS.get(extension)
    if source_type is None:
        raise UnsupportedMediaError("Only mp3 and mp4 files are supported.", details=original_filename)

    target_dir = resolve_media_storage_path()
    target_dir.mkdir(parents=True, exist_ok=True)

    stored_path = target_dir / f"{uuid4().hex}{extension}"
    total_bytes = 0
    try:
        source_file.file.seek(0)
    except Exception:
        # Some file-like wrappers don't support seek; ignore.
        pass

    with stored_path.open("wb") as destination:
        while True:
            chunk = source_file.file.read(1024 * 1024)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > MAX_UPLOAD_BYTES:
                stored_path.unlink(missing_ok=True)
                raise UnsupportedMediaError(
                    "Uploaded file exceeds the maximum allowed size.",
                    details=f"{original_filename} > {MAX_UPLOAD_BYTES} bytes",
                )
            destination.write(chunk)

    if total_bytes == 0:
        stored_path.unlink(missing_ok=True)
        raise UnsupportedMediaError(
            "Uploaded file is empty.",
            details=original_filename,
        )

    return stored_path, original_filename, source_type


def _file_hash(path: Path) -> str:
    digest = hashlib.sha1()
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()[:32]


def _stable_video_id(content_hash: str, original_filename: str) -> str:
    """Combine content hash with filename so re-uploads with a distinct name keep their own record.

    - Same content + same filename → stable id, safe to re-run (updates the existing row).
    - Same content + different filename → distinct id, avoids silently overwriting prior notes.
    """
    combined = hashlib.sha1()
    combined.update(content_hash.encode("ascii"))
    combined.update(b"::")
    combined.update(original_filename.strip().lower().encode("utf-8", errors="ignore"))
    return combined.hexdigest()[:32]


def _extract_audio_path(source_path: Path, source_type: str) -> Path:
    if source_type == "audio":
        return source_path

    try:
        import imageio_ffmpeg
    except ImportError as exc:
        raise TranscriptionError("imageio-ffmpeg is not installed.", details=str(exc)) from exc

    try:
        ffmpeg_executable = imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:
        raise TranscriptionError(
            "Failed to locate a bundled ffmpeg binary.",
            details=str(exc),
        ) from exc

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
        shutil.rmtree(temp_dir, ignore_errors=True)
        stderr_text = exc.stderr.decode("utf-8", errors="ignore") if exc.stderr else ""
        raise TranscriptionError(
            "Failed to extract audio from the uploaded video.",
            details=stderr_text[:2000] or "ffmpeg returned a non-zero exit code.",
        ) from exc
    except FileNotFoundError as exc:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise TranscriptionError(
            "ffmpeg executable was not found.",
            details=str(exc),
        ) from exc

    return output_path


def _transcribe_file_sync(source_path: Path) -> tuple[list[dict[str, float | str]], str]:
    model = _get_whisper_model()
    normalized_segments: list[dict[str, float | str]] = []
    try:
        segments, info = model.transcribe(str(source_path), vad_filter=True, beam_size=5)
        # transcribe() returns a lazy generator; decoding (and its errors) happens here.
        for segment in segments:
            text = (segment.text or "").strip()
            if not text:
                continue
            start = float(segment.start)
            end = float(segment.end)
            normalized_segments.append(
                TranscriptSegment(text=text, start=start, duration=max(0.0, end - start)).model_dump()
            )
    except Exception as exc:
        raise TranscriptionError("Local transcription failed.", details=str(exc)) from exc

    language = getattr(info, "language", "unknown") or "unknown"
    return normalized_segments, language


async def ingest_uploaded_media(source_file: UploadFile) -> dict[str, object]:
    stored_path: Path | None = None
    audio_path: Path | None = None
    try:
        stored_path, original_filename, source_type = await asyncio.to_thread(_save_upload_to_disk, source_file)
    except UnsupportedMediaError:
        raise
    except OSError as exc:
        raise NetworkError("Failed to save the uploaded media file.", details=str(exc)) from exc

    try:
        audio_path = await asyncio.to_thread(_extract_audio_path, stored_path, source_type)
        segments_raw, language = await asyncio.to_thread(_transcribe_file_sync, audio_path)

        if not segments_raw:
            raise TranscriptionError(
                "Transcription returned no speech segments.",
                details=original_filename,
            )

        transcript_text = "\n".join(str(segment["text"]) for segment in segments_raw if segment.get("text")).strip()

        if not transcript_text:
            raise TranscriptionError(
                "Transcription produced an empty transcript.",
                details=original_filename,
            )

        duration_float = max(
            (float(segment.get("start", 0.0)) + float(segment.get("duration", 0.0)) for segment in segments_raw),
            default=0.0,
        )
        duration = int(duration_float) if duration_float > 0 else None

        content_hash = _file_hash(stored_path)

        return {
            "url": f"upload://{stored_path.name}",
            "source_type": source_type,
            "original_filename": original_filename,
            "video_id": _stable_video_id(content_hash, original_filename),
            "title": _safe_stem(original_filename),
            "channel": "Local upload",
            "thumbnail_blob": None,
            "duration": duration,
            "language": language,
            "transcript_json": segments_raw,
            "transcript_text": transcript_text,
            "video_published_at": None,
        }
    finally:
        if audio_path is not None and audio_path != stored_path:
            shutil.rmtree(audio_path.parent, ignore_errors=True)
        if stored_path is not None and stored_path.exists():
            try:
                stored_path.unlink(missing_ok=True)
            except OSError as exc:
                logger.warning("Failed to remove uploaded file %s: %s", stored_path, exc)
