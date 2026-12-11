from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models.transcription import JobStatus


class SegmentOut(BaseModel):
    start: float
    end: float
    text: str
    speaker: str | None = None


class ResultOut(BaseModel):
    raw_text: str
    reviewed_text: str | None = None
    summary: str | None = None
    title: str | None = None
    topics: list[str] | None = None
    tasks: list[str] | None = None
    decisions: list[str] | None = None
    detected_language: str | None = None
    segments: list[SegmentOut] = Field(default_factory=list)
    ai_processed: bool = False
    ai_status: str | None = None


class JobCreated(BaseModel):
    id: str
    access_token: str
    status: JobStatus
    expires_at: datetime


class JobOut(BaseModel):
    id: str
    original_filename: str
    mime_type: str
    size: int
    duration: float | None
    language: str | None
    status: JobStatus
    progress: int
    error_message: str | None
    processed_seconds: float | None = None
    created_at: datetime
    completed_at: datetime | None
    expires_at: datetime
    result: ResultOut | None = None


class EnhanceRequest(BaseModel):
    actions: list[Literal["review", "summary", "topics", "tasks", "decisions", "title"]] = Field(
        min_length=1, max_length=6
    )


class HealthOut(BaseModel):
    status: str
    gemini_available: bool
    whisper_model: str | None = None
