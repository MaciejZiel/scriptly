from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    backend_port: int = Field(default=8000, alias="BACKEND_PORT")
    frontend_url: str = Field(default="http://localhost:5173", alias="FRONTEND_URL")
    database_url: str = Field(default="sqlite:///./scriptly.db", alias="DATABASE_URL")
    huggingface_summarization_model: str = Field(
        default="facebook/bart-large-cnn",
        alias="HUGGINGFACE_SUMMARIZATION_MODEL",
    )
    huggingface_api_url: str = Field(
        default="https://router.huggingface.co/hf-inference/models/facebook/bart-large-cnn",
        alias="HUGGINGFACE_API_URL",
    )
    google_client_id: str = Field(default="", alias="GOOGLE_CLIENT_ID")
    google_client_secret: str = Field(default="", alias="GOOGLE_CLIENT_SECRET")
    google_redirect_uri: str = Field(
        default="http://localhost:8000/google/oauth/callback",
        alias="GOOGLE_REDIRECT_URI",
    )
    request_timeout_seconds: float = Field(default=30.0, alias="REQUEST_TIMEOUT_SECONDS")
    media_storage_dir: str = Field(default=".scriptly/media", alias="MEDIA_STORAGE_DIR")
    whisper_model_size: str = Field(default="small", alias="WHISPER_MODEL_SIZE")
    whisper_compute_type: str = Field(default="int8", alias="WHISPER_COMPUTE_TYPE")

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parent / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
