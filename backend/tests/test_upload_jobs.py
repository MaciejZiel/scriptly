"""Uploads as background jobs: 202 + job id, progress over SSE and polling, cancel, limits, cache, shutdown."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

import routers.transcript as transcript_router
from bootstrap import resolve_media_storage_path
from config import get_settings
from services import local_media, upload_jobs

MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\x00" * 64
OTHER_MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x01" + b"\x00" * 64


class ScriptedWhisper:
    """Yields one segment per second of audio."""

    def __init__(self, seconds: int = 3) -> None:
        self.seconds = seconds
        self.calls = 0

    def transcribe(self, _path: str, **_kwargs: object) -> tuple[Iterator[SimpleNamespace], SimpleNamespace]:
        self.calls += 1
        segments = [
            SimpleNamespace(text=f"Second {second + 1}.", start=float(second), end=float(second + 1))
            for second in range(self.seconds)
        ]
        return iter(segments), SimpleNamespace(language="en", duration=float(self.seconds))


class HeldWhisper(ScriptedWhisper):
    """Keeps a job running until `release` is set or the job is cancelled; bounded to ~10 s."""

    def __init__(self) -> None:
        super().__init__(seconds=2)
        self.release = threading.Event()
        self.started = threading.Event()

    def transcribe(self, _path: str, **_kwargs: object) -> tuple[Iterator[SimpleNamespace], SimpleNamespace]:
        self.calls += 1

        def generate() -> Iterator[SimpleNamespace]:
            self.started.set()
            yield SimpleNamespace(text="Started.", start=0.0, end=1.0)
            for _ in range(500):
                if self.release.wait(timeout=0.02):
                    break
                yield SimpleNamespace(text="", start=1.0, end=1.0)
            yield SimpleNamespace(text="Finished.", start=1.0, end=2.0)

        return generate(), SimpleNamespace(language="en", duration=2.0)


@pytest.fixture
def whisper(monkeypatch: pytest.MonkeyPatch) -> Callable[[ScriptedWhisper], ScriptedWhisper]:
    def install(model: ScriptedWhisper) -> ScriptedWhisper:
        monkeypatch.setattr(local_media, "_get_whisper_model", lambda: model)
        return model

    return install


def upload(client: TestClient, name: str = "Lecture.mp3", content: bytes = MP3, mime: str = "audio/mpeg"):
    return client.post("/transcript/jobs", files={"file": (name, content, mime)})


def wait_for(job_id: str, states: set[str]) -> dict:
    for _ in range(500):
        job = upload_jobs.get_job(job_id)
        if job is not None and job.state in states:
            return upload_jobs.get_status(job_id).model_dump(mode="json")
        time.sleep(0.01)
    raise AssertionError(f"job {job_id} never reached {states}")


def stored_uploads() -> list[Path]:
    return [path for path in resolve_media_storage_path().glob("*") if path.is_file()]


def test_upload_returns_202_and_the_job_finishes_with_the_saved_transcript(client: TestClient, whisper) -> None:
    whisper(ScriptedWhisper(seconds=3))

    response = upload(client)

    assert response.status_code == 202
    job_id = response.json()["job_id"]
    status = wait_for(job_id, {"done"})
    assert status["progress"] == 1.0
    assert status["result"]["title"] == "Lecture"
    assert status["result"]["transcript_text"] == "Second 1.\nSecond 2.\nSecond 3."
    assert status["result"]["duration"] == 3
    assert client.get(f"/transcript/jobs/{job_id}").json()["state"] == "done"
    assert stored_uploads() == []


def test_progress_is_the_last_segment_end_over_the_duration(client: TestClient, whisper) -> None:
    model = whisper(HeldWhisper())

    job_id = upload(client).json()["job_id"]
    assert model.started.wait(timeout=5)
    for _ in range(200):
        status = client.get(f"/transcript/jobs/{job_id}").json()
        if status["processed_seconds"] == 1.0:
            break
        time.sleep(0.01)

    assert status["state"] == "processing"
    assert status["stage"] == "transcribing"
    assert status["duration_seconds"] == 2.0
    assert status["progress"] == 0.5
    model.release.set()
    wait_for(job_id, {"done"})


def test_events_stream_reports_progress_until_the_job_is_done(client: TestClient, whisper) -> None:
    whisper(ScriptedWhisper(seconds=3))
    job_id = upload(client).json()["job_id"]

    with client.stream("GET", f"/transcript/jobs/{job_id}/events") as response:
        assert response.headers["content-type"].startswith("text/event-stream")
        events = [json.loads(line[len("data: ") :]) for line in response.iter_lines() if line.startswith("data: ")]

    assert events[-1]["state"] == "done"
    assert events[-1]["result"]["title"] == "Lecture"
    assert all(event["job_id"] == job_id for event in events)


def test_events_for_an_unknown_job(client: TestClient) -> None:
    with client.stream("GET", "/transcript/jobs/nope/events") as response:
        body = response.read().decode()

    assert "event: not_found" in body
    assert client.get("/transcript/jobs/nope").status_code == 404


def test_events_stream_ends_after_its_time_and_the_client_reconnects(
    client: TestClient, whisper, monkeypatch: pytest.MonkeyPatch
) -> None:
    model = whisper(HeldWhisper())
    monkeypatch.setattr(transcript_router, "SSE_STREAM_SECONDS", 0.05)
    job_id = upload(client).json()["job_id"]

    with client.stream("GET", f"/transcript/jobs/{job_id}/events") as response:
        body = response.read().decode()

    assert "retry: 1000" in body
    assert '"state":"done"' not in body
    model.release.set()
    wait_for(job_id, {"done"})


def test_cancel_while_queued_ends_the_job_at_once(client: TestClient, whisper) -> None:
    model = whisper(HeldWhisper())
    running = upload(client, "first.mp3").json()["job_id"]
    assert model.started.wait(timeout=5)
    queued = upload(client, "second.mp3", OTHER_MP3).json()

    assert queued["state"] == "queued"
    assert queued["queue_position"] == 1
    cancelled = client.post(f"/transcript/jobs/{queued['job_id']}/cancel").json()

    assert cancelled["state"] == "cancelled"
    assert cancelled["error"]["error_type"] == "JobCancelled"
    assert len(stored_uploads()) == 1  # only the running job's file is left
    model.release.set()
    wait_for(running, {"done"})
    assert model.calls == 1


def test_cancel_while_transcribing_stops_between_segments(client: TestClient, whisper) -> None:
    model = whisper(HeldWhisper())
    job_id = upload(client).json()["job_id"]
    assert model.started.wait(timeout=5)

    assert client.post(f"/transcript/jobs/{job_id}/cancel").json()["cancel_requested"] is True
    status = wait_for(job_id, {"cancelled"})

    assert status["stage"] == "cancelled"
    assert status["result"] is None
    assert client.get("/history").json() == []
    assert stored_uploads() == []


def test_cancel_kills_ffmpeg_for_a_video(client: TestClient, whisper, monkeypatch: pytest.MonkeyPatch) -> None:
    import sys

    whisper(ScriptedWhisper())
    monkeypatch.setattr(local_media, "_ffmpeg_executable", lambda: sys.executable)
    ffmpeg_started = threading.Event()
    real_run_command = local_media.run_command

    def slow_ffmpeg(_command: list[str], **kwargs: object):
        ffmpeg_started.set()
        return real_run_command([sys.executable, "-c", "import time; time.sleep(30)"], **kwargs)

    monkeypatch.setattr(local_media, "run_command", slow_ffmpeg)
    mp4 = b"\x00\x00\x00\x20ftypisom" + b"\x00" * 64
    job_id = upload(client, "talk.mp4", mp4, "video/mp4").json()["job_id"]
    assert ffmpeg_started.wait(timeout=5)

    started = time.monotonic()
    client.post(f"/transcript/jobs/{job_id}/cancel")
    status = wait_for(job_id, {"cancelled"})

    assert status["stage"] == "cancelled"
    assert time.monotonic() - started < 3


def test_cancelling_a_finished_or_unknown_job(client: TestClient, whisper) -> None:
    whisper(ScriptedWhisper(seconds=1))
    job_id = upload(client).json()["job_id"]
    wait_for(job_id, {"done"})

    assert client.post(f"/transcript/jobs/{job_id}/cancel").status_code == 409
    assert client.post("/transcript/jobs/nope/cancel").status_code == 404


def test_too_many_pending_jobs_is_a_429(client: TestClient, whisper, monkeypatch: pytest.MonkeyPatch) -> None:
    model = whisper(HeldWhisper())
    monkeypatch.setattr(get_settings(), "max_pending_jobs", 1)
    first = upload(client).json()["job_id"]
    assert model.started.wait(timeout=5)

    refused = upload(client, "second.mp3", OTHER_MP3)

    assert refused.status_code == 429
    assert refused.json()["error_type"] == "QueueFullError"
    assert len(stored_uploads()) == 1
    model.release.set()
    wait_for(first, {"done"})


@pytest.mark.parametrize(
    ("name", "content", "mime", "error_type"),
    [
        ("notes.txt", b"hello", "text/plain", "UnsupportedMediaError"),
        ("page.mp3", b"<html>not audio</html>", "audio/mpeg", "UnsupportedMediaError"),
        ("talk.mp3", MP3, "text/html", "UnsupportedMediaError"),
    ],
)
def test_bad_uploads_are_refused_before_a_job_exists(
    client: TestClient, name: str, content: bytes, mime: str, error_type: str
) -> None:
    response = upload(client, name, content, mime)

    assert response.status_code == 422
    assert response.json()["error_type"] == error_type
    assert stored_uploads() == []


def test_the_same_file_again_comes_from_the_cache(client: TestClient, whisper) -> None:
    model = whisper(ScriptedWhisper(seconds=2))
    first = wait_for(upload(client).json()["job_id"], {"done"})
    client.delete(f"/history/{first['result']['id']}")

    again = upload(client, "Renamed.mp3")

    assert again.status_code == 202
    assert again.json()["state"] == "done"
    assert again.json()["cached"] is True
    assert again.json()["result"]["title"] == "Renamed"
    assert again.json()["result"]["transcript_text"] == "Second 1.\nSecond 2."
    assert model.calls == 1
    assert stored_uploads() == []


def test_a_failed_transcription_is_reported_on_the_job(client: TestClient, whisper) -> None:
    whisper(ScriptedWhisper(seconds=0))

    status = wait_for(upload(client).json()["job_id"], {"error"})

    assert status["stage"] == "failed"
    assert status["error"]["error_type"] == "TranscriptionError"


def test_shutdown_interrupts_running_and_queued_jobs_and_deletes_their_files(whisper) -> None:
    from main import app

    model = whisper(HeldWhisper())
    with TestClient(app, base_url="http://localhost") as client:
        running = upload(client, "first.mp3").json()["job_id"]
        assert model.started.wait(timeout=5)
        queued = upload(client, "second.mp3", OTHER_MP3).json()["job_id"]
        assert len(stored_uploads()) == 2

    # Leaving the block ran the lifespan shutdown.
    assert stored_uploads() == []
    for job_id in (running, queued):
        job = upload_jobs.get_job(job_id)
        assert job is not None
        assert (job.state, job.stage) == ("cancelled", "interrupted")
        assert job.error["error_type"] == "JobInterrupted"
    assert model.calls == 1


def test_upload_route_caps_the_request_while_it_is_received() -> None:
    # Starlette spools the whole multipart body before the handler runs, so the route itself has to
    # refuse an oversized request as the bytes arrive. One file per request, plus multipart framing.
    [route] = [route for route in transcript_router.router.routes if route.path == "/transcript/jobs"]

    assert route.max_body_size == local_media.MAX_UPLOAD_REQUEST_BYTES
    assert local_media.MAX_UPLOAD_BYTES < local_media.MAX_UPLOAD_REQUEST_BYTES <= local_media.MAX_UPLOAD_BYTES + 2**20
