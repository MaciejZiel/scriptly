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
    has_thumbnail: bool = False
    video_published_at: datetime | None = None
    created_at: datetime
    updated_at: datetime | None = None
    # True when the video was in the library before and this fetch refreshed it.
    already_saved: bool = False


class TranscriptErrorResponse(BaseModel):
    status: Literal["error"]
    url: str
    error_type: str
    message: str
    details: str = ""


class UploadJobStatus(BaseModel):
    job_id: str
    filename: str
    state: Literal["queued", "processing", "done", "error", "cancelled"]
    stage: Literal["queued", "extracting", "transcribing", "saving", "done", "failed", "cancelled", "interrupted"]
    # Share of the audio Whisper has got through (end of the last segment over the length), 0 to 1.
    # None until the length is known.
    progress: float | None = None
    processed_seconds: float = 0.0
    duration_seconds: float | None = None
    # 1 for the next job a worker picks up; None once the job is no longer waiting.
    queue_position: int | None = None
    # True when the transcript came from an earlier upload of the same file.
    cached: bool = False
    cancel_requested: bool = False
    error: ErrorResponse | None = None
    # The saved transcript, once the job is done.
    result: TranscriptSuccessResponse | None = None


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
    has_thumbnail: bool = False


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
    key: Literal["gemini_api_key"]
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
