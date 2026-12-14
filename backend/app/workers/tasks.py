import shutil
import tempfile
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import structlog
from celery.exceptions import SoftTimeLimitExceeded
from redis import Redis
from sqlalchemy import select

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import JobStatus, TranscriptionJob, TranscriptionResult
from app.providers.gemini import GeminiUnavailableError, gemini
from app.providers.transcription import provider
from app.services.media import MediaValidationError, preprocess_audio, probe_media
from app.services.storage import storage
from app.workers.celery_app import (
    HARD_TIME_LIMIT,
    RECONCILE_STUCK_OLDER_THAN,
    SOFT_TIME_LIMIT,
    celery_app,
)

redis_client = Redis.from_url(settings.redis_url, decode_responses=True)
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


@celery_app.task(
    name="app.workers.tasks.transcribe_job",
    bind=True,
    autoretry_for=(),
    max_retries=0,
    time_limit=HARD_TIME_LIMIT,
    soft_time_limit=SOFT_TIME_LIMIT,
)
def transcribe_job(self, job_id: str) -> None:
    source: Path | None = None
    last_write: float | None = None
    last_progress: int | None = None
    try:
        with SessionLocal() as db:
            job = db.get(TranscriptionJob, job_id)
            if not job:
                return
            # Idempotência: job já terminado não é reprocessado.
            if job.status in (JobStatus.completed, JobStatus.failed):
                logger.info("transcription_duplicate_skipped", job_id=job_id, status=job.status)
                return
            # Estado de processamento ativo e atualizado recentemente (< 2 min):
            # outro worker já está cuidando ou este worker está reprocessando.
            # `pending` não entra aqui: é o primeiro processamento, deve seguir.
            now = datetime.now(UTC)
            if (
                job.status
                in (
                    JobStatus.validating,
                    JobStatus.preprocessing,
                    JobStatus.transcribing,
                    JobStatus.post_processing,
                )
                and job.updated_at is not None
                and (now - job.updated_at) < timedelta(minutes=2)
            ):
                logger.info("transcription_duplicate_skipped", job_id=job_id, status=job.status)
                return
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
    except SoftTimeLimitExceeded:
        logger.exception("transcription_time_limit_exceeded", job_id=job_id)
        with SessionLocal() as db:
            current = db.get(TranscriptionJob, job_id)
            if current:
                current.status = JobStatus.failed
                current.error_message = "O processamento excedeu o tempo máximo."
                db.commit()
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
        segments = list(result.segments or [])
    try:
        enhanced = gemini.enhance(raw_text, actions, segments=segments)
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
    except Exception as exc:
        # Qualquer falha (inclusive inesperada) precisa tirar o status de "processing",
        # senão a interface fica consultando para sempre.
        if not isinstance(exc, GeminiUnavailableError):
            logger.exception("enhance_failed", job_id=job_id)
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
            db.delete(job)
            count += 1
        db.commit()
    return count


ACTIVE_STATUSES = [
    JobStatus.pending,
    JobStatus.validating,
    JobStatus.preprocessing,
    JobStatus.transcribing,
    JobStatus.post_processing,
]


def workdir_job_id(name: str) -> str:
    """Extrai o id do job de um diretório "job-<id>-<sufixo do mkdtemp>"."""
    return name.removeprefix("job-").rsplit("-", 1)[0]


@celery_app.task(name="app.workers.tasks.reconcile_jobs")
def reconcile_jobs() -> dict[str, int]:
    """Reconcilia jobs travados e limpa arquivos órfãos do storage.

    - Jobs em estado ativo com `updated_at` mais antigo que o hard limit + 15 min
      viram `failed` e o arquivo bruto é apagado.
    - Arquivos soltos na raiz do storage com mais de 2 horas que não pertencem a
      nenhum job são apagados.
    - Diretórios `job-*` com mais de 2 horas são apagados com `delete_workdir`,
      exceto os de jobs que ainda estão em processamento.
    Retorna contagens e registra um log estruturado `reconcile_done`.
    """
    stuck_older_than = datetime.now(UTC) - timedelta(seconds=RECONCILE_STUCK_OLDER_THAN)
    file_older_than = datetime.now(UTC) - timedelta(hours=2)

    jobs_marked_failed = 0
    orphan_files_removed = 0
    workdirs_removed = 0

    queue_length = 0
    try:
        queue_length = redis_client.llen("celery")
    except Exception:
        pass

    storage_used = 0
    storage_free = 0
    try:
        usage = shutil.disk_usage(str(storage.root))
        storage_used = usage.used
        storage_free = usage.free
    except Exception:
        pass

    with SessionLocal() as db:
        stuck_jobs = db.scalars(
            select(TranscriptionJob).where(
                TranscriptionJob.status.in_(ACTIVE_STATUSES),
                TranscriptionJob.updated_at < stuck_older_than,
            )
        ).all()
        for job in stuck_jobs:
            job.status = JobStatus.failed
            job.error_message = "O processamento foi interrompido. Envie o arquivo novamente."
            storage.delete(job.stored_filename)
            jobs_marked_failed += 1
        db.commit()

        active_stored = {row[0] for row in db.execute(select(TranscriptionJob.stored_filename)).all()}
        # Jobs ainda em processamento depois de marcar os travados: o diretório deles não pode sumir.
        active_job_ids = {
            str(row[0])
            for row in db.execute(
                select(TranscriptionJob.id).where(TranscriptionJob.status.in_(ACTIVE_STATUSES))
            ).all()
        }

    for entry in storage.root.iterdir():
        if not entry.is_file():
            continue
        try:
            mtime = datetime.fromtimestamp(entry.stat().st_mtime, tz=UTC)
        except OSError:
            continue
        if mtime > file_older_than:
            continue
        if entry.name in active_stored:
            continue
        entry.unlink(missing_ok=True)
        orphan_files_removed += 1

    for entry in storage.root.iterdir():
        if not entry.is_dir():
            continue
        if not entry.name.startswith("job-"):
            continue
        try:
            mtime = datetime.fromtimestamp(entry.stat().st_mtime, tz=UTC)
        except OSError:
            continue
        if mtime > file_older_than:
            continue
        if workdir_job_id(entry.name) in active_job_ids:
            continue
        storage.delete_workdir(entry)
        workdirs_removed += 1

    logger.info(
        "reconcile_done",
        jobs_marked_failed=jobs_marked_failed,
        orphan_files_removed=orphan_files_removed,
        workdirs_removed=workdirs_removed,
        queue_length=queue_length,
        storage_used_bytes=storage_used,
        storage_free_bytes=storage_free,
    )
    return {
        "jobs_marked_failed": jobs_marked_failed,
        "orphan_files_removed": orphan_files_removed,
        "workdirs_removed": workdirs_removed,
        "queue_length": queue_length,
        "storage_used_bytes": storage_used,
        "storage_free_bytes": storage_free,
    }
