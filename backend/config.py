from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic import Field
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

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parent / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
