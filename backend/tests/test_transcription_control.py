"""ffmpeg timeouts and cancellation, Whisper progress and cancellation between segments."""

from __future__ import annotations

import sys
import time
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace

import pytest

from exceptions import TranscriptionError, UnsupportedMediaError
from services import local_media

SLEEPER = [sys.executable, "-c", "import time; time.sleep(30)"]


def test_run_command_returns_the_output_of_a_finished_process() -> None:
    result = local_media.run_command([sys.executable, "-c", "import sys; sys.stderr.write('hi')"], timeout=10)

    assert result.returncode == 0
    assert result.stderr == "hi"


def test_run_command_kills_the_process_when_the_job_is_cancelled() -> None:
    checks = 0

    def cancel_check() -> None:
        nonlocal checks
        checks += 1
        if checks >= 2:
            raise local_media.JobCancelled()

    started = time.monotonic()
    with pytest.raises(local_media.JobCancelled):
        local_media.run_command(SLEEPER, timeout=60, cancel_check=cancel_check)

    assert time.monotonic() - started < 5


def test_run_command_kills_a_process_that_runs_past_its_timeout() -> None:
    started = time.monotonic()
    with pytest.raises(TranscriptionError, match="did not finish"):
        local_media.run_command(SLEEPER, timeout=0.3)

    assert time.monotonic() - started < 5


def test_extract_audio_reports_a_video_without_sound(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setattr(local_media, "_ffmpeg_executable", lambda: "ffmpeg")
    monkeypatch.setattr(
        local_media,
        "run_command",
        lambda *_args, **_kwargs: SimpleNamespace(returncode=1, stderr="Stream map 'a:0' matches no streams."),
    )

    with pytest.raises(UnsupportedMediaError, match="no audio track"):
        with local_media.extract_audio(tmp_path / "silent.mp4", "video"):
            pass


def test_extract_audio_passes_mp3_through(tmp_path: Path) -> None:
    source = tmp_path / "talk.mp3"

    with local_media.extract_audio(source, "audio") as audio_path:
        assert audio_path == source


class FakeWhisper:
    def __init__(self, ends: list[float], duration: float) -> None:
        self.ends = ends
        self.duration = duration
        self.yielded = 0

    def transcribe(self, _path: str, **_kwargs: object) -> tuple[Iterator[SimpleNamespace], SimpleNamespace]:
        def generate() -> Iterator[SimpleNamespace]:
            start = 0.0
            for end in self.ends:
                self.yielded += 1
                yield SimpleNamespace(text=f"until {end}", start=start, end=end)
                start = end

        return generate(), SimpleNamespace(language="en", duration=self.duration)


def test_transcribe_reports_progress_as_last_segment_end_over_duration(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(local_media, "_get_whisper_model", lambda: FakeWhisper([30.0, 60.0, 120.0], duration=120.0))
    reports: list[tuple[float, float | None]] = []

    result = local_media.transcribe_file(
        tmp_path / "a.wav", on_progress=lambda done, total: reports.append((done, total))
    )

    assert reports == [(0.0, 120.0), (30.0, 120.0), (60.0, 120.0), (120.0, 120.0)]
    assert result.language == "en"
    assert result.duration == 120.0
    assert [segment["text"] for segment in result.segments] == ["until 30.0", "until 60.0", "until 120.0"]


def test_transcribe_stops_between_segments_once_cancelled(monkeypatch, tmp_path: Path) -> None:
    model = FakeWhisper([10.0, 20.0, 30.0, 40.0], duration=40.0)
    monkeypatch.setattr(local_media, "_get_whisper_model", lambda: model)
    cancelled = False

    def on_progress(done: float, _total: float | None) -> None:
        nonlocal cancelled
        cancelled = done >= 20.0

    def cancel_check() -> None:
        if cancelled:
            raise local_media.JobCancelled()

    with pytest.raises(local_media.JobCancelled):
        local_media.transcribe_file(tmp_path / "a.wav", on_progress=on_progress, cancel_check=cancel_check)

    assert model.yielded == 2
