from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

APP_NAME = "Scriptly"


def resolve_app_data_dir(app_name: str = APP_NAME) -> Path:
    env_override = os.getenv("APP_DATA_DIR")
    if env_override:
        return Path(env_override).expanduser()

    if os.name == "nt":
        local_app_data = os.getenv("LOCALAPPDATA")
        if local_app_data:
            return Path(local_app_data) / app_name

    xdg_data_home = os.getenv("XDG_DATA_HOME")
    if xdg_data_home:
        return Path(xdg_data_home) / app_name

    return Path.home() / ".local" / "share" / app_name


class Settings(BaseSettings):
    backend_port: int = Field(default=8000, alias="BACKEND_PORT")
    frontend_url: str = Field(default="http://localhost:5173", alias="FRONTEND_URL")
    database_url: str = Field(default="sqlite:///./scriptly.db", alias="DATABASE_URL")
    app_data_dir: str = Field(default="", alias="APP_DATA_DIR")
    desktop_mode: bool = Field(default=False, alias="SCRIPTLY_DESKTOP_MODE")
    gemini_summarization_model: str = Field(
        default="gemini-2.5-flash-lite",
        alias="GEMINI_SUMMARIZATION_MODEL",
    )
    request_timeout_seconds: float = Field(default=30.0, alias="REQUEST_TIMEOUT_SECONDS")
    media_storage_dir: str = Field(default=".scriptly/media", alias="MEDIA_STORAGE_DIR")
    whisper_model_size: str = Field(default="small", alias="WHISPER_MODEL_SIZE")
    whisper_compute_type: str = Field(default="int8", alias="WHISPER_COMPUTE_TYPE")
    # ffmpeg only copies the audio track out of a video; half an hour means it is stuck.
    ffmpeg_timeout_seconds: float = Field(default=1800.0, alias="FFMPEG_TIMEOUT_SECONDS")
    # Whisper uses every core it gets, so by default one file is transcribed at a time.
    transcribe_workers: int = Field(default=1, ge=1, alias="TRANSCRIBE_WORKERS")
    # Uploads waiting or running at once; one more is refused with 429.
    max_pending_jobs: int = Field(default=10, ge=1, alias="MAX_PENDING_JOBS")

    # Speech-to-text engine. faster-whisper needs ctranslate2/onnxruntime wheels; whisper-cpp runs
    # the `whisper-cli` binary from whisper.cpp, which builds anywhere cmake and a C++ compiler do.
    engine: Literal["faster-whisper", "whisper-cpp"] = Field(default="faster-whisper", alias="SCRIPTLY_ENGINE")
    # Spoken language as an ISO 639-1 code ("en", "pl"), or "auto" to let the model detect it.
    whisper_language: str = Field(default="auto", alias="WHISPER_LANGUAGE")
    whisper_cpp_binary: str = Field(default="whisper-cli", alias="WHISPER_CPP_BINARY")
    whisper_cpp_model: str = Field(default="", alias="WHISPER_CPP_MODEL")
    whisper_cpp_threads: int = Field(default=4, ge=1, alias="WHISPER_CPP_THREADS")
    # A phone CPU needs about real time with a small quantized model; six hours means it is stuck.
    whisper_cpp_timeout_seconds: float = Field(default=6 * 3600.0, gt=0, alias="WHISPER_CPP_TIMEOUT_SECONDS")

    # Public read-only mode: anyone can browse, search, read and export the library; uploads,
    # fetching, edits, deletes, translation, summaries and settings need the admin token.
    public_mode: bool = Field(default=False, alias="SCRIPTLY_PUBLIC")
    admin_token: SecretStr = Field(default=SecretStr(""), alias="SCRIPTLY_ADMIN_TOKEN")
    # Extra Host header values to accept besides localhost, e.g. "scriptly.example.com".
    allowed_hosts: str = Field(default="", alias="SCRIPTLY_ALLOWED_HOSTS")
    # Header with the visitor's address set by the proxy in front (e.g. CF-Connecting-IP for a
    # Cloudflare tunnel). Trusted only on connections from loopback. Empty: the socket address.
    client_ip_header: str = Field(default="", alias="SCRIPTLY_CLIENT_IP_HEADER")
    # Built frontend (frontend/dist) served by public_server.py next to the API under /api.
    frontend_dir: str = Field(default="", alias="SCRIPTLY_FRONTEND_DIR")

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parent / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
