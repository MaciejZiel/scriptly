from __future__ import annotations

import json
import stat
import sys
import textwrap
import wave
from pathlib import Path

import pytest

from config import Settings
from exceptions import TranscriptionError
from services import local_media, media_cache, whisper_cpp

# A stand-in for whisper-cli: reads the arguments it is given, prints progress to stderr and
# writes the JSON/SRT files the real binary would. Behaviour is steered by FAKE_MODE.
FAKE_CLI = textwrap.dedent(
    """\
    import json, os, sys, time
    args = sys.argv[1:]
    out = args[args.index("--output-file") + 1]
    mode = os.environ.get("FAKE_MODE", "json")
    sys.stderr.write("whisper_full_with_state: auto-detected language: pl (p = 0.9)\\n")
    for p in (0, 50, 100):
        sys.stderr.write(f"whisper_print_progress_callback: progress = {p}%\\n")
        sys.stderr.flush()
    if mode == "hang":
        time.sleep(30)
    if mode == "fail":
        sys.stderr.write("error: failed to read audio\\n")
        sys.exit(3)
    if mode in ("json", "bad-json"):
        body = {
            "result": {"language": "en"},
            "transcription": [
                {"offsets": {"from": 0, "to": 1500}, "text": " Hello there."},
                {"offsets": {"from": 1500, "to": 2000}, "text": " [BLANK_AUDIO]"},
                {"offsets": {"from": 2000, "to": 4250}, "text": " General Kenobi."},
            ],
        }
        with open(out + ".json", "w", encoding="utf-8") as f:
            f.write("{not json" if mode == "bad-json" else json.dumps(body))
    if mode in ("srt", "bad-json"):
        with open(out + ".srt", "w", encoding="utf-8") as f:
            f.write("1\\n00:00:00,000 --> 00:00:01,500\\nFrom SRT.\\n\\n2\\n00:00:01,500 --> 00:00:03,000\\n(music)\\n")
    """
)


@pytest.fixture
def fake_cli(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    script = tmp_path / "fake_cli.py"
    script.write_text(FAKE_CLI, encoding="utf-8")
    launcher = tmp_path / "whisper-cli"
    launcher.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{script}" "$@"\n', encoding="utf-8")
    launcher.chmod(launcher.stat().st_mode | stat.S_IXUSR)
    model = tmp_path / "ggml-test.bin"
    model.write_bytes(b"model")
    settings = Settings(
        SCRIPTLY_ENGINE="whisper-cpp",
        WHISPER_CPP_BINARY=str(launcher),
        WHISPER_CPP_MODEL=str(model),
        WHISPER_CPP_TIMEOUT_SECONDS=20,
    )
    for module in (whisper_cpp, local_media, media_cache):
        monkeypatch.setattr(module, "get_settings", lambda: settings)
    return launcher


@pytest.fixture
def wav(tmp_path: Path) -> Path:
    path = tmp_path / "audio.wav"
    with wave.open(str(path), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(b"\0\0" * 16000 * 4)
    return path


def test_transcribes_from_json_and_drops_non_speech(fake_cli: Path, wav: Path) -> None:
    progress: list[tuple[float, float | None]] = []
    result = whisper_cpp.transcribe(wav, on_progress=lambda done, total: progress.append((done, total)))

    assert [segment["text"] for segment in result.segments] == ["Hello there.", "General Kenobi."]
    assert result.segments[1]["start"] == 2.0
    assert result.segments[1]["duration"] == 2.25
    assert result.language == "en"
    assert result.duration == 4.0
    assert progress[0] == (0.0, 4.0)
    assert (2.0, 4.0) in progress
    assert progress[-1] == (4.0, 4.0)


@pytest.mark.parametrize("mode", ["srt", "bad-json"])
def test_falls_back_to_srt_and_the_language_from_stderr(
    fake_cli: Path, wav: Path, monkeypatch: pytest.MonkeyPatch, mode: str
) -> None:
    monkeypatch.setenv("FAKE_MODE", mode)
    result = whisper_cpp.transcribe(wav)

    assert [segment["text"] for segment in result.segments] == ["From SRT."]
    assert result.language == "pl"


def test_failure_reports_stderr_without_temp_paths(fake_cli: Path, wav: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FAKE_MODE", "fail")
    with pytest.raises(TranscriptionError) as error:
        whisper_cpp.transcribe(wav)

    assert "failed to read audio" in str(error.value.details)
    assert "scriptly-whispercpp-" not in str(error.value.details)


def test_cancel_kills_the_process(fake_cli: Path, wav: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FAKE_MODE", "hang")
    calls = 0

    class Cancelled(Exception):
        pass

    def cancel_check() -> None:
        nonlocal calls
        calls += 1
        if calls > 2:
            raise Cancelled

    with pytest.raises(Cancelled):
        whisper_cpp.transcribe(wav, cancel_check=cancel_check)


def test_missing_model_is_a_clear_error(fake_cli: Path, wav: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(SCRIPTLY_ENGINE="whisper-cpp", WHISPER_CPP_BINARY=str(fake_cli), WHISPER_CPP_MODEL="/nope.bin")
    monkeypatch.setattr(whisper_cpp, "get_settings", lambda: settings)
    with pytest.raises(TranscriptionError, match="model file does not exist"):
        whisper_cpp.transcribe(wav)


def test_transcribe_file_dispatches_to_whisper_cpp(fake_cli: Path, wav: Path) -> None:
    result = local_media.transcribe_file(wav)
    assert result.language == "en"
    assert local_media.engine_needs_wav() is True


def test_cache_key_separates_engines_and_languages(fake_cli: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert media_cache.model_key() == "whisper-cpp/ggml-test.bin/language=auto"
    plain = Settings()
    monkeypatch.setattr(media_cache, "get_settings", lambda: plain)
    assert not media_cache.model_key().startswith("whisper-cpp")
    assert "language" not in media_cache.model_key()


def test_parse_json_accepts_clock_timestamps() -> None:
    raw = json.dumps({"transcription": [{"timestamps": {"from": "00:00:01,250", "to": "00:00:02,000"}, "text": "Hi"}]})
    segments, language = whisper_cpp.parse_json_output(raw)
    assert segments == [{"text": "Hi", "start": 1.25, "duration": 0.75}]
    assert language is None


def test_language_option_rejects_junk(monkeypatch: pytest.MonkeyPatch) -> None:
    for value, expected in (("PL", "pl"), ("auto", "auto"), ("-x; rm", "auto"), ("", "auto")):
        settings = Settings(WHISPER_LANGUAGE=value)
        monkeypatch.setattr(whisper_cpp, "get_settings", lambda settings=settings: settings)
        assert whisper_cpp.language_option() == expected
