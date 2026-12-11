"""Transcription with the `whisper-cli` binary from whisper.cpp.

Used where faster-whisper cannot be installed (no ctranslate2/onnxruntime wheels, e.g. Termux on
an Android phone). The input is always the 16 kHz mono WAV that extract_audio produces. The binary
writes JSON (and SRT as a fallback) into a temporary directory; progress comes from its
`--print-progress` lines on stderr.
"""

from __future__ import annotations

import collections
import json
import logging
import re
import shutil
import subprocess
import tempfile
import threading
import time
import wave
from pathlib import Path

from config import get_settings
from exceptions import TranscriptionError
from schemas import TranscriptSegment
from services.local_media import CancelCheck, ProgressCallback, Transcription

logger = logging.getLogger(__name__)

_POLL_SECONDS = 0.25
_PROGRESS_LINE = re.compile(r"progress\s*=\s*(\d+)\s*%")
_DETECTED_LANGUAGE = re.compile(r"auto-detected language:\s*([a-z]{2,3})\b")
_SRT_TIME = re.compile(r"(\d+):(\d{2}):(\d{2})[,.](\d{3})")
_LANGUAGE_CODE = re.compile(r"[a-z]{2,3}")
# A segment that is only a non-speech tag: [BLANK_AUDIO], [MUSIC], (wind blowing), *laughs*.
_NON_SPEECH_ONLY = re.compile(r"\s*(\[[^\]]*\]|\([^)]*\)|\*[^*]*\*)\s*")
_STDERR_TAIL_LINES = 40


def language_option() -> str:
    """The `-l` value: a configured ISO code, or "auto"."""
    language = get_settings().whisper_language.strip().lower()
    return language if _LANGUAGE_CODE.fullmatch(language) else "auto"


def model_path() -> Path:
    configured = get_settings().whisper_cpp_model.strip()
    if not configured:
        raise TranscriptionError(
            "WHISPER_CPP_MODEL is not set. Point it at a ggml model file, e.g. ggml-base-q5_1.bin.",
        )
    return Path(configured).expanduser()


def binary_path() -> str:
    configured = get_settings().whisper_cpp_binary.strip() or "whisper-cli"
    found = shutil.which(configured)
    if found is None:
        raise TranscriptionError(
            "The whisper.cpp binary was not found. Set WHISPER_CPP_BINARY to the path of whisper-cli.",
            details=Path(configured).name,
        )
    return found


def wav_duration(path: Path) -> float | None:
    try:
        with wave.open(str(path), "rb") as audio:
            rate = audio.getframerate()
            return audio.getnframes() / rate if rate else None
    except (OSError, EOFError, wave.Error):
        return None


def build_command(audio_path: Path, output_base: Path) -> list[str]:
    settings = get_settings()
    return [
        binary_path(),
        "--model",
        str(model_path()),
        "--file",
        str(audio_path),
        "--language",
        language_option(),
        "--threads",
        str(settings.whisper_cpp_threads),
        "--output-json",
        "--output-srt",
        "--output-file",
        str(output_base),
        "--print-progress",
    ]


def _segment(text: str, start: float, end: float) -> dict[str, float | str] | None:
    cleaned = text.strip()
    if not cleaned or _NON_SPEECH_ONLY.fullmatch(cleaned):
        return None
    start = max(0.0, start)
    return TranscriptSegment(text=cleaned, start=start, duration=max(0.0, end - start)).model_dump()


def _clock_seconds(value: str) -> float:
    match = _SRT_TIME.search(value)
    if match is None:
        raise ValueError(f"not a timestamp: {value!r}")
    hours, minutes, seconds, millis = (int(part) for part in match.groups())
    return hours * 3600 + minutes * 60 + seconds + millis / 1000


def parse_json_output(raw: str) -> tuple[list[dict[str, float | str]], str | None]:
    """Segments and the detected language from whisper-cli's `--output-json` file."""
    data = json.loads(raw)
    segments: list[dict[str, float | str]] = []
    for item in data.get("transcription") or []:
        offsets = item.get("offsets") or {}
        if "from" in offsets and "to" in offsets:
            start, end = float(offsets["from"]) / 1000, float(offsets["to"]) / 1000
        else:
            timestamps = item.get("timestamps") or {}
            start, end = _clock_seconds(timestamps["from"]), _clock_seconds(timestamps["to"])
        segment = _segment(str(item.get("text") or ""), start, end)
        if segment is not None:
            segments.append(segment)
    language = (data.get("result") or {}).get("language")
    return segments, language if isinstance(language, str) and language else None


def parse_srt_output(raw: str) -> list[dict[str, float | str]]:
    """Segments from whisper-cli's `--output-srt` file."""
    segments: list[dict[str, float | str]] = []
    for block in re.split(r"\r?\n\s*\r?\n", raw.strip()):
        lines = [line.strip() for line in block.splitlines() if line.strip()]
        timing_index = next((index for index, line in enumerate(lines) if "-->" in line), None)
        if timing_index is None:
            continue
        start_text, _, end_text = lines[timing_index].partition("-->")
        segment = _segment(" ".join(lines[timing_index + 1 :]), _clock_seconds(start_text), _clock_seconds(end_text))
        if segment is not None:
            segments.append(segment)
    return segments


def _read_output(output_base: Path) -> tuple[list[dict[str, float | str]], str | None]:
    json_path = output_base.with_suffix(".json")
    srt_path = output_base.with_suffix(".srt")
    json_error: Exception | None = None
    if json_path.is_file():
        try:
            # Older builds wrote split UTF-8 sequences unescaped; replace them rather than fail.
            return parse_json_output(json_path.read_text(encoding="utf-8", errors="replace"))
        except (ValueError, KeyError, TypeError) as exc:
            json_error = exc
            logger.warning("whisper-cli JSON output unreadable, falling back to SRT: %s", exc)
    if srt_path.is_file():
        try:
            return parse_srt_output(srt_path.read_text(encoding="utf-8", errors="replace")), None
        except ValueError as exc:
            raise TranscriptionError("whisper.cpp output could not be read.", details=str(exc)) from exc
    raise TranscriptionError(
        "whisper.cpp finished without writing a transcript.", details=str(json_error) if json_error else ""
    )


class _StderrReader(threading.Thread):
    """Drains stderr so the pipe never fills, reporting progress and keeping the last lines."""

    def __init__(self, stream, duration: float | None, on_progress: ProgressCallback | None) -> None:
        super().__init__(daemon=True, name="whisper-cli-stderr")
        self.stream = stream
        self.duration = duration
        self.on_progress = on_progress
        self.tail: collections.deque[str] = collections.deque(maxlen=_STDERR_TAIL_LINES)
        self.detected_language: str | None = None

    def run(self) -> None:
        for line in self.stream:
            line = line.rstrip()
            self.tail.append(line)
            if (language := _DETECTED_LANGUAGE.search(line)) is not None:
                self.detected_language = language.group(1)
            progress = _PROGRESS_LINE.search(line)
            if progress is not None and self.on_progress is not None and self.duration:
                share = min(100, int(progress.group(1))) / 100
                self.on_progress(self.duration * share, self.duration)


def transcribe(
    audio_path: Path,
    *,
    on_progress: ProgressCallback | None = None,
    cancel_check: CancelCheck | None = None,
) -> Transcription:
    """Run whisper-cli over a 16 kHz WAV. The process is killed when `cancel_check` raises or the
    timeout passes; the exception is re-raised."""
    command_model = model_path()
    if not command_model.is_file():
        raise TranscriptionError("The whisper.cpp model file does not exist.", details=command_model.name)

    duration = wav_duration(audio_path)
    if on_progress is not None:
        on_progress(0.0, duration)
    if cancel_check is not None:
        cancel_check()

    timeout = get_settings().whisper_cpp_timeout_seconds
    output_dir = Path(tempfile.mkdtemp(prefix="scriptly-whispercpp-"))
    output_base = output_dir / "transcript"
    try:
        command = build_command(audio_path, output_base)
        try:
            process = subprocess.Popen(
                command,
                stdin=subprocess.DEVNULL,
                # Segments are also printed to stdout; the files have them, so stdout is dropped.
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                text=True,
                errors="replace",
            )
        except OSError as exc:
            raise TranscriptionError("whisper.cpp could not be started.", details=type(exc).__name__) from exc

        assert process.stderr is not None
        reader = _StderrReader(process.stderr, duration, on_progress)
        reader.start()
        deadline = time.monotonic() + timeout
        try:
            while True:
                try:
                    process.wait(timeout=_POLL_SECONDS)
                    break
                except subprocess.TimeoutExpired:
                    if cancel_check is not None:
                        cancel_check()
                    if time.monotonic() > deadline:
                        raise TranscriptionError(f"whisper.cpp did not finish within {timeout:g} s.") from None
        except BaseException:
            process.kill()
            process.wait()
            raise
        finally:
            reader.join(timeout=5)
            process.stderr.close()

        if process.returncode != 0:
            tail = "\n".join(reader.tail).replace(str(output_dir), "").replace(str(audio_path.parent), "")
            raise TranscriptionError(
                "whisper.cpp failed to transcribe the file.", details=tail[-2000:] or f"exit {process.returncode}"
            )

        segments, language = _read_output(output_base)
    finally:
        shutil.rmtree(output_dir, ignore_errors=True)

    configured = language_option()
    language = language or reader.detected_language or (configured if configured != "auto" else "unknown")
    if on_progress is not None and duration:
        on_progress(duration, duration)
    return Transcription(segments=segments, language=language, duration=duration)
