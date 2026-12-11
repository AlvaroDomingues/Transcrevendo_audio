import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path

import structlog
from sqlalchemy import select

from app.core.database import SessionLocal
from app.models import JobStatus, TranscriptionJob, TranscriptionResult
from app.providers.gemini import GeminiUnavailableError, gemini
from app.providers.transcription import provider
from app.services.media import MediaValidationError, preprocess_audio, probe_media
from app.services.storage import storage
from app.workers.celery_app import celery_app

logger = structlog.get_logger()


def update_job(job_id: str, status: JobStatus, progress: int) -> TranscriptionJob | None:
    with SessionLocal() as db:
        job = db.get(TranscriptionJob, job_id)
        if not job:
            return None
        job.status = status
        job.progress = progress
        db.commit()
        return job


@celery_app.task(name="app.workers.tasks.transcribe_job", bind=True, autoretry_for=(), max_retries=0)
def transcribe_job(self, job_id: str) -> None:
    source: Path | None = None
    last_write: float | None = None
    last_progress: int | None = None
    try:
        job = update_job(job_id, JobStatus.validating, 10)
        if not job:
            return
        source = storage.path_for(job.stored_filename)
        info = probe_media(source)
        duration = info.duration
        with SessionLocal() as db:
            current = db.get(TranscriptionJob, job_id)
            if not current:
                return
            current.duration = info.duration
            current.status = JobStatus.preprocessing
            current.progress = 25
            db.commit()

        workdir = Path(tempfile.mkdtemp(prefix=f"job-{job_id}-", dir=storage.root))
        audio_path = workdir / "audio.wav"
        try:
            preprocess_audio(source, audio_path)
            update_job(job_id, JobStatus.transcribing, 45)

            def on_progress(end_seconds: float) -> None:
                nonlocal last_write, last_progress
                pct = int(45 + 44 * min(1.0, end_seconds / duration))
                now = time.monotonic()
                if (
                    last_progress is None
                    or pct - last_progress >= 2
                    or (last_write is not None and now - last_write >= 3.0)
                ):
                    with SessionLocal() as db:
                        current = db.get(TranscriptionJob, job_id)
                        if current:
                            current.progress = pct
                            db.commit()
                            last_progress = pct
                            last_write = now

            data = provider.transcribe(audio_path, job.language, on_progress=on_progress)
            with SessionLocal() as db:
                current = db.get(TranscriptionJob, job_id)
                if not current:
                    return
                current.status = JobStatus.post_processing
                current.progress = 90
                current.duration = info.duration
                db.add(
                    TranscriptionResult(
                        job_id=job_id,
                        raw_text=data.text,
                        detected_language=data.language,
                        segments=data.segments,
                    )
                )
                db.commit()
                current.status = JobStatus.completed
                current.progress = 100
                current.completed_at = datetime.now(UTC)
                db.commit()
        finally:
            storage.delete_workdir(workdir)
    except Exception as exc:
        logger.exception("transcription_failed", job_id=job_id, error_type=type(exc).__name__)
        with SessionLocal() as db:
            current = db.get(TranscriptionJob, job_id)
            if current:
                current.status = JobStatus.failed
                current.error_message = (
                    str(exc)
                    if isinstance(exc, MediaValidationError)
                    else "Falha interna durante a transcrição."
                )
                db.commit()
    finally:
        if source:
            source.unlink(missing_ok=True)


@celery_app.task(name="app.workers.tasks.enhance_result")
def enhance_result(job_id: str, actions: list[str]) -> None:
    with SessionLocal() as db:
        result = db.scalar(select(TranscriptionResult).where(TranscriptionResult.job_id == job_id))
        if not result:
            return
        result.ai_status = "processing"
        db.commit()
        raw_text = result.raw_text
    try:
        enhanced = gemini.enhance(raw_text, actions)
        with SessionLocal() as db:
            result = db.scalar(select(TranscriptionResult).where(TranscriptionResult.job_id == job_id))
            if not result:
                return
            for field, value in enhanced.items():
                if value is not None:
                    setattr(result, field, value)
            result.ai_processed = True
            result.ai_status = "completed"
            db.commit()
    except GeminiUnavailableError:
        with SessionLocal() as db:
            result = db.scalar(select(TranscriptionResult).where(TranscriptionResult.job_id == job_id))
            if result:
                result.ai_status = "failed"
                db.commit()


@celery_app.task(name="app.workers.tasks.cleanup_expired")
def cleanup_expired() -> int:
    now = datetime.now(UTC)
    count = 0
    with SessionLocal() as db:
        jobs = db.scalars(select(TranscriptionJob).where(TranscriptionJob.expires_at <= now)).all()
        for job in jobs:
            storage.delete(job.stored_filename)
            job.status = JobStatus.expired
            db.delete(job)
            count += 1
        db.commit()
    return count
