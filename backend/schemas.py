from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class ErrorResponse(BaseModel):
    error_type: str
    message: str
    details: str = ""


class TranscriptSegment(BaseModel):
    text: str
    start: float
    duration: float


class TranscriptBatchRequest(BaseModel):
    urls: list[str] = Field(min_length=1)
    include_timestamps: bool = True


class TranscriptSuccessResponse(BaseModel):
    id: int
    status: Literal["success"]
    url: str
    source_type: str
    original_filename: str | None = None
    title: str
    channel: str
    transcript_text: str
    transcript_json: list[TranscriptSegment]
    duration: int | None = None
    language: str
    label: str | None = None
    notes: str | None = None
    summary: str | None = None
    thumbnail_base64: str | None = None
    video_published_at: datetime | None = None
    created_at: datetime
    updated_at: datetime | None = None


class TranscriptErrorResponse(BaseModel):
    status: Literal["error"]
    url: str
    error_type: str
    message: str
    details: str = ""


class HistoryListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    source_type: str
    original_filename: str | None = None
    title: str
    channel: str
    duration: int | None = None
    language: str
    label: str | None = None
    created_at: datetime
    # Base64 is retained only for backward compatibility. New clients should use
    # `has_thumbnail` + GET /history/{id}/thumbnail to avoid payload bloat.
    thumbnail_base64: str | None = None
    has_thumbnail: bool = False


class HistoryDetailResponse(BaseModel):
    id: int
    url: str
    source_type: str
    original_filename: str | None = None
    video_id: str
    title: str
    channel: str
    duration: int | None = None
    language: str
    transcript_json: list[TranscriptSegment]
    transcript_text: str
    summary: str | None = None
    label: str | None = None
    notes: str | None = None
    video_published_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    thumbnail_base64: str | None = None


class HistoryUpdateRequest(BaseModel):
    label: str | None = None
    notes: str | None = None


class TranslateRequest(BaseModel):
    id: int
    direction: Literal["pl_to_en", "en_to_pl"]


class TranslateResponse(BaseModel):
    translated_text: str
    language: str
    direction: Literal["pl_to_en", "en_to_pl"]


class SummarizeRequest(BaseModel):
    id: int


class SummaryResponse(BaseModel):
    summary: str


class ExportRequest(BaseModel):
    id: int
    include_timestamps: bool = True


class SettingsResponse(BaseModel):
    settings: dict[str, str]


class SettingsPatchRequest(BaseModel):
    key: Literal["gemini_api_key", "onboarding_shown"]
    value: str
    # When True, permit clearing a secret key by sending an empty `value`.
    # Default False so a misclick with an empty input can't wipe the saved key.
    allow_clear: bool = False


class DeleteResponse(BaseModel):
    deleted: bool = True


class HealthResponse(BaseModel):
    status: str
    timestamp: datetime


TranscriptBatchItem = TranscriptSuccessResponse | TranscriptErrorResponse
JSONDict = dict[str, Any]
