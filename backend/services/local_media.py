from __future__ import annotations

import contextlib
import hashlib
import logging
import shutil
import subprocess
import tempfile
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import BinaryIO

from config import get_settings
from exceptions import FileTooLargeError, TranscriptionError, UnsupportedMediaError
from schemas import TranscriptSegment

logger = logging.getLogger(__name__)


ALLOWED_MEDIA_EXTENSIONS = {
    ".mp3": "audio",
    ".mp4": "video",
}

# Safety cap to avoid filling the disk with pathological uploads. 1 GB is generous.
MAX_UPLOAD_BYTES = 1024 * 1024 * 1024
# Cap for one upload request, enforced by the route while the body is received, before Starlette
# spools it to a temp file. A request carries one file; the extra MiB covers the multipart framing.
MAX_UPLOAD_REQUEST_BYTES = MAX_UPLOAD_BYTES + 2**20

# Decoding options for every upload. They are part of the transcript cache key.
WHISPER_OPTIONS: dict[str, bool | int] = {"vad_filter": True, "beam_size": 5}

_CHUNK_SIZE = 2**20
# Enough to see past zero padding at the start of an mp3.
_HEADER_SIZE = 4096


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
            "faster-whisper is not installed. Run `pip install -r backend/requirements.txt`, "
            "or set SCRIPTLY_ENGINE=whisper-cpp to use the whisper.cpp binary instead.",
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


def validate_upload(filename: str | None, content_type: str | None) -> tuple[str, str]:
    """Check the name and the declared MIME type before any byte is stored. Returns (extension, source_type)."""
    extension = Path(filename or "").suffix.lower()
    source_type = ALLOWED_MEDIA_EXTENSIONS.get(extension)
    if not filename or source_type is None:
        raise UnsupportedMediaError("Only mp3 and mp4 files are supported.", details=filename or "")

    # Browsers send audio/mpeg or video/mp4, some send nothing or octet-stream. Anything else
    # (text/html, an executable) means the file is not what its name says.
    mime = (content_type or "").split(";")[0].strip().lower()
    if mime and mime != "application/octet-stream" and not mime.startswith(("audio/", "video/")):
        raise UnsupportedMediaError("Only mp3 and mp4 files are supported.", details=f"{filename}: {mime}")
    return extension, source_type


# Box types an ISO media file (mp4, mov) can start with; ftyp is usual but not required.
_MP4_FIRST_BOXES = {b"ftyp", b"free", b"skip", b"wide", b"mdat", b"moov", b"pnot"}


def _matches_container(header: bytes, extension: str) -> bool:
    """A cheap check that the first bytes belong to the claimed format, to refuse HTML pages,
    archives and executables renamed to .mp3/.mp4. ffmpeg and Whisper decide the rest."""
    if extension == ".mp4":
        return header[4:8] in _MP4_FIRST_BOXES
    # Encoders sometimes pad an mp3 with zeros before the first frame.
    body = header.lstrip(b"\x00")
    if body.startswith((b"ID3", b"APETAGEX")):
        return True
    if body.startswith(b"RIFF") and body[8:12] == b"WAVE":  # mp3 inside a WAV wrapper
        return True
    # A bare MPEG audio frame: 11 sync bits set.
    return len(body) >= 2 and body[0] == 0xFF and body[1] & 0xE0 == 0xE0


def _wrong_container(extension: str) -> UnsupportedMediaError:
    kind = "an MP4 video" if extension == ".mp4" else "an MP3 file"
    return UnsupportedMediaError(f"This is not {kind}. It may be damaged or renamed from another format.")


@dataclass(frozen=True)
class SavedUpload:
    size: int
    sha256: str
    # The shorter SHA-1 digest that record ids for uploads have always been built from.
    legacy_hash: str


def save_upload(source: BinaryIO, destination: Path, extension: str) -> SavedUpload:
    """Copy an upload to `destination`, checking its size and first bytes and hashing it on the way."""
    total = 0
    header = b""
    sha256 = hashlib.sha256()
    sha1 = hashlib.sha1()
    with contextlib.suppress(OSError, ValueError):
        source.seek(0)

    try:
        with destination.open("wb") as output:
            while chunk := source.read(_CHUNK_SIZE):
                if len(header) < _HEADER_SIZE:
                    header += chunk[: _HEADER_SIZE - len(header)]
                    if len(header) >= _HEADER_SIZE and not _matches_container(header, extension):
                        raise _wrong_container(extension)
                total += len(chunk)
                if total > MAX_UPLOAD_BYTES:
                    raise FileTooLargeError(f"The file is larger than the {MAX_UPLOAD_BYTES // 2**20} MB upload limit.")
                output.write(chunk)
                sha256.update(chunk)
                sha1.update(chunk)
        if total == 0:
            raise UnsupportedMediaError("Uploaded file is empty.")
        if not _matches_container(header, extension):
            raise _wrong_container(extension)
    except BaseException:
        destination.unlink(missing_ok=True)
        raise

    return SavedUpload(size=total, sha256=sha256.hexdigest(), legacy_hash=sha1.hexdigest()[:32])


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


class JobCancelled(Exception):  # noqa: N818 - it is a signal, not an error
    """Raised by a cancel check to stop the work in progress."""


CancelCheck = Callable[[], None]
ProgressCallback = Callable[[float, "float | None"], None]

# How often a running ffmpeg is checked for cancellation.
_POLL_SECONDS = 0.25


def run_command(
    command: list[str], *, timeout: float, cancel_check: CancelCheck | None = None
) -> subprocess.CompletedProcess[str]:
    """Run `command` and capture its output. The process is killed when it runs past `timeout`
    seconds or when `cancel_check` raises; the exception is then re-raised."""
    try:
        process = subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            errors="replace",
        )
    except FileNotFoundError as exc:
        raise TranscriptionError("ffmpeg executable was not found.", details=str(exc)) from exc

    deadline = time.monotonic() + timeout
    with process:
        while True:
            try:
                stdout, stderr = process.communicate(timeout=_POLL_SECONDS)
                break
            except subprocess.TimeoutExpired:
                try:
                    if cancel_check is not None:
                        cancel_check()
                    if time.monotonic() > deadline:
                        raise TranscriptionError(
                            f"{Path(command[0]).name} did not finish within {timeout:g} s.",
                            details=" ".join(command[:1]),
                        ) from None
                except BaseException:
                    process.kill()
                    process.communicate()
                    raise
    return subprocess.CompletedProcess(command, process.returncode, stdout, stderr)


def _ffmpeg_executable() -> str:
    try:
        import imageio_ffmpeg
    except ImportError as exc:
        raise TranscriptionError("imageio-ffmpeg is not installed.", details=str(exc)) from exc
    try:
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:
        raise TranscriptionError("Failed to locate a bundled ffmpeg binary.", details=str(exc)) from exc


def engine_needs_wav() -> bool:
    """whisper.cpp reads 16 kHz WAV reliably; faster-whisper decodes mp3 itself."""
    return get_settings().engine == "whisper-cpp"


@contextmanager
def extract_audio(
    source_path: Path, source_type: str, cancel_check: CancelCheck | None = None, *, force_wav: bool = False
) -> Iterator[Path]:
    """Yield a path Whisper can read: the mp3 itself (unless `force_wav`), or the first audio track
    as 16 kHz mono WAV in a temporary directory that is removed afterwards."""
    if source_type == "audio" and not force_wav:
        yield source_path
        return

    ffmpeg = _ffmpeg_executable()
    temp_dir = Path(tempfile.mkdtemp(prefix="scriptly-audio-"))
    output_path = temp_dir / "audio.wav"
    # -nostdin: never wait for keyboard input. -map a:0: fail clearly when there is no audio track.
    command = [ffmpeg, "-v", "error", "-nostdin", "-y", "-i", str(source_path), "-map", "a:0", "-vn"]
    command += ["-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1", str(output_path)]
    try:
        result = run_command(command, timeout=get_settings().ffmpeg_timeout_seconds, cancel_check=cancel_check)
        if result.returncode != 0:
            stderr = result.stderr or ""
            if any(pattern in stderr.lower() for pattern in ("matches no streams", "does not contain any stream")):
                raise UnsupportedMediaError("This file has no audio track to transcribe.")
            raise TranscriptionError(
                "Failed to extract audio from the uploaded file.",
                details=stderr.strip()[-2000:].replace(str(source_path.parent), "")
                or "ffmpeg returned a non-zero exit code.",
            )
        yield output_path
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def configured_language() -> str | None:
    """WHISPER_LANGUAGE as a language code, or None to detect it."""
    language = get_settings().whisper_language.strip().lower()
    return None if language in {"", "auto"} else language


@dataclass(frozen=True)
class Transcription:
    segments: list[dict[str, float | str]]
    language: str
    # Length of the audio in seconds, as Whisper measured it; None when it could not tell.
    duration: float | None


def transcribe_file(
    source_path: Path,
    *,
    on_progress: ProgressCallback | None = None,
    cancel_check: CancelCheck | None = None,
) -> Transcription:
    """Run the configured engine over the file. With faster-whisper, progress is the end of the last
    segment over the audio length and `cancel_check` runs between segments."""
    if get_settings().engine == "whisper-cpp":
        from services import whisper_cpp

        return whisper_cpp.transcribe(source_path, on_progress=on_progress, cancel_check=cancel_check)

    model = _get_whisper_model()
    normalized_segments: list[dict[str, float | str]] = []
    options: dict[str, object] = dict(WHISPER_OPTIONS)
    if (language := configured_language()) is not None:
        options["language"] = language
    try:
        segments, info = model.transcribe(str(source_path), **options)
        duration = float(getattr(info, "duration", 0.0) or 0.0) or None
        if on_progress is not None:
            on_progress(0.0, duration)
        if cancel_check is not None:
            cancel_check()
        # transcribe() returns a lazy generator; decoding (and its errors) happens here.
        for segment in segments:
            start = float(segment.start)
            end = float(segment.end)
            text = (segment.text or "").strip()
            if text:
                normalized_segments.append(
                    TranscriptSegment(text=text, start=start, duration=max(0.0, end - start)).model_dump()
                )
            if on_progress is not None:
                on_progress(min(end, duration) if duration else end, duration)
            # Checked before the next segment is decoded, which is where the time goes.
            if cancel_check is not None:
                cancel_check()
    except JobCancelled:
        raise
    except Exception as exc:
        raise TranscriptionError("Local transcription failed.", details=str(exc)) from exc

    language = getattr(info, "language", "unknown") or "unknown"
    return Transcription(segments=normalized_segments, language=language, duration=duration)


def build_upload_payload(
    *, original_filename: str, source_type: str, stored_name: str, legacy_hash: str, transcription: Transcription
) -> dict[str, object]:
    """The record fields for a transcribed upload, in the shape upsert_transcript_record takes."""
    segments_raw = transcription.segments
    transcript_text = "\n".join(str(segment["text"]) for segment in segments_raw if segment.get("text")).strip()
    if not transcript_text:
        raise TranscriptionError("Transcription returned no speech segments.", details=original_filename)

    duration_float = max(
        (float(segment.get("start", 0.0)) + float(segment.get("duration", 0.0)) for segment in segments_raw),
        default=0.0,
    )
    return {
        "url": f"upload://{stored_name}",
        "source_type": source_type,
        "original_filename": original_filename,
        "video_id": _stable_video_id(legacy_hash, original_filename),
        "title": _safe_stem(original_filename),
        "channel": "Local upload",
        "thumbnail_blob": None,
        "duration": int(duration_float) if duration_float > 0 else None,
        "language": transcription.language,
        "transcript_json": segments_raw,
        "transcript_text": transcript_text,
        "video_published_at": None,
    }
