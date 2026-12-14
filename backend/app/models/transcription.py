import enum
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, DateTime, Enum, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class JobStatus(str, enum.Enum):
    pending = "pending"
    validating = "validating"
    preprocessing = "preprocessing"
    transcribing = "transcribing"
    post_processing = "post_processing"
    completed = "completed"
    failed = "failed"
    expired = "expired"


class TranscriptionJob(Base):
    __tablename__ = "transcription_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    access_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    client_ip_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    size: Mapped[int] = mapped_column(Integer, nullable=False)
    duration: Mapped[float | None] = mapped_column(Float)
    language: Mapped[str | None] = mapped_column(String(20))
    status: Mapped[JobStatus] = mapped_column(Enum(JobStatus), default=JobStatus.pending, index=True)
    progress: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, index=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    result: Mapped["TranscriptionResult | None"] = relationship(
        back_populates="job", cascade="all, delete-orphan", uselist=False
    )


class TranscriptionResult(Base):
    __tablename__ = "transcription_results"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    job_id: Mapped[str] = mapped_column(ForeignKey("transcription_jobs.id", ondelete="CASCADE"), unique=True)
    raw_text: Mapped[str] = mapped_column(Text, default="")
    reviewed_text: Mapped[str | None] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    title: Mapped[str | None] = mapped_column(String(500))
    topics: Mapped[list[str] | None] = mapped_column(JSON)
    tasks: Mapped[list[str] | None] = mapped_column(JSON)
    decisions: Mapped[list[str] | None] = mapped_column(JSON)
    detected_language: Mapped[str | None] = mapped_column(String(20))
    segments: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    ai_processed: Mapped[bool] = mapped_column(default=False)
    ai_status: Mapped[str | None] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    job: Mapped[TranscriptionJob] = relationship(back_populates="result")
