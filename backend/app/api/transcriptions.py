import uuid
from datetime import UTC, datetime, timedelta
from ipaddress import ip_address
from pathlib import Path
from typing import Annotated, Literal

import structlog
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import Response
from redis import Redis
from sqlalchemy import func, select

from app.api.dependencies import DbSession, OwnedJob
from app.core.config import settings
from app.models import JobStatus, TranscriptionJob
from app.schemas.transcription import EnhanceRequest, JobCreated, JobOut, ResultOut
from app.services.export import to_json, to_srt, to_vtt
from app.services.media import MediaValidationError, sniff_media
from app.services.security import hash_ip, hash_value, new_access_token, safe_display_filename
from app.services.storage import storage
from app.workers.tasks import enhance_result, transcribe_job

router = APIRouter(prefix="/transcriptions", tags=["transcriptions"])
redis_client = Redis.from_url(settings.redis_url, decode_responses=True)
logger = structlog.get_logger()


def client_ip(request: Request) -> str:
    direct_ip = request.client.host if request.client else "unknown"
    if not settings.trust_proxy_headers:
        return direct_ip

    forwarded_for = request.headers.get("x-forwarded-for", "")
    candidate = forwarded_for.split(",", maxsplit=1)[0].strip()
    if not candidate:
        return direct_ip
    try:
        return str(ip_address(candidate))
    except ValueError:
        return direct_ip


def enforce_rate_limit(ip_hash: str, db: DbSession) -> None:
    try:
        pipe = redis_client.pipeline()
        pipe.set(f"upload-rate:{ip_hash}", 0, ex=3600, nx=True)
        pipe.incr(f"upload-rate:{ip_hash}")
        results = pipe.execute()
        count = results[1]
        if count > settings.max_uploads_per_hour:
            raise HTTPException(
                status_code=429, detail="Limite de uploads atingido. Tente novamente mais tarde."
            )
    except HTTPException:
        raise
    except Exception:
        logger.exception("rate_limit_unavailable", ip_hash=ip_hash)
        pass
    active = db.scalar(
        select(func.count())
        .select_from(TranscriptionJob)
        .where(
            TranscriptionJob.client_ip_hash == ip_hash,
            TranscriptionJob.status.in_(
                [
                    JobStatus.pending,
                    JobStatus.validating,
                    JobStatus.preprocessing,
                    JobStatus.transcribing,
                    JobStatus.post_processing,
                ]
            ),
        )
    )
    if active and active >= settings.max_concurrent_jobs_per_ip:
        raise HTTPException(status_code=429, detail="Aguarde a conclusão dos trabalhos em andamento.")


def _processed_seconds(job: TranscriptionJob) -> float | None:
    """Tempo de áudio já processado, estimado a partir do progresso (faixa 45→89 da transcrição)."""
    if job.status != JobStatus.transcribing or job.duration is None or job.duration <= 0:
        return None
    if job.progress <= 45:
        return 0.0
    if job.progress >= 89:
        return round(job.duration, 1)
    return round((job.progress - 45) / 44 * job.duration, 1)


def serialize_job(job: TranscriptionJob) -> JobOut:
    result = None
    if job.result:
        result = ResultOut(
            raw_text=job.result.raw_text,
            reviewed_text=job.result.reviewed_text,
            summary=job.result.summary,
            title=job.result.title,
            topics=job.result.topics,
            tasks=job.result.tasks,
            decisions=job.result.decisions,
            detected_language=job.result.detected_language,
            segments=job.result.segments or [],
            ai_processed=job.result.ai_processed,
            ai_status=job.result.ai_status,
        )
    return JobOut(
        id=job.id,
        original_filename=job.original_filename,
        mime_type=job.mime_type,
        size=job.size,
        duration=job.duration,
        language=job.language,
        status=job.status,
        progress=job.progress,
        error_message=job.error_message,
        processed_seconds=_processed_seconds(job),
        created_at=job.created_at,
        completed_at=job.completed_at,
        expires_at=job.expires_at,
        result=result,
    )


@router.post("", response_model=JobCreated, status_code=status.HTTP_202_ACCEPTED)
async def create_transcription(
    request: Request,
    db: DbSession,
    file: Annotated[UploadFile, File()],
    language: Annotated[str | None, Form()] = None,
) -> JobCreated:
    # Requisição inválida não deve gastar uma das tentativas do limite por hora.
    allowed_languages = {"auto", "pt", "en", "es", "fr", "de", "it"}
    if language is not None and language not in allowed_languages:
        raise HTTPException(status_code=422, detail="Idioma não suportado.")
    ip_hash = hash_ip(client_ip(request), settings.ip_hash_secret)
    enforce_rate_limit(ip_hash, db)
    original = safe_display_filename(file.filename)
    suffix = Path(original).suffix.lower()[:10]
    stored_filename = f"{uuid.uuid4().hex}{suffix}"
    destination = storage.path_for(stored_filename)
    size = 0
    try:
        with destination.open("xb") as output:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > settings.max_file_size_bytes:
                    raise HTTPException(
                        status_code=413, detail=f"Arquivo maior que {settings.max_file_size_mb} MB."
                    )
                output.write(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail="O arquivo está vazio.")
        detected_mime = sniff_media(destination, file.content_type or "", original)
    except MediaValidationError as exc:
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        destination.unlink(missing_ok=True)
        raise
    finally:
        await file.close()

    token = new_access_token()
    job = TranscriptionJob(
        access_token_hash=hash_value(token),
        client_ip_hash=ip_hash,
        original_filename=original,
        stored_filename=stored_filename,
        mime_type=detected_mime,
        size=size,
        language=None if language in (None, "", "auto") else language,
        expires_at=datetime.now(UTC) + timedelta(hours=settings.transcription_retention_hours),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    try:
        transcribe_job.delay(job.id)
    except Exception as exc:
        storage.delete(job.stored_filename)
        db.delete(job)
        db.commit()
        raise HTTPException(
            status_code=503,
            detail="Fila de processamento indisponível. Tente novamente em instantes.",
        ) from exc
    return JobCreated(id=job.id, access_token=token, status=job.status, expires_at=job.expires_at)


@router.get("/{job_id}", response_model=JobOut)
def get_transcription(job: OwnedJob) -> JobOut:
    return serialize_job(job)


@router.post("/{job_id}/enhance", status_code=202)
def enhance(job: OwnedJob, payload: EnhanceRequest, db: DbSession) -> dict[str, str]:
    if not settings.gemini_api_key:
        raise HTTPException(status_code=503, detail="Recursos de IA não estão configurados.")
    if job.status != JobStatus.completed or not job.result:
        raise HTTPException(status_code=409, detail="A transcrição ainda não está pronta.")
    if job.result.ai_status in ("queued", "processing"):
        raise HTTPException(status_code=409, detail="A revisão por IA já está em andamento.")
    previous_ai_status = job.result.ai_status
    job.result.ai_status = "queued"
    db.commit()
    try:
        enhance_result.delay(job.id, payload.actions)
    except Exception as exc:
        job.result.ai_status = previous_ai_status
        db.commit()
        raise HTTPException(
            status_code=503,
            detail="Fila de processamento indisponível. Tente novamente em instantes.",
        ) from exc
    return {"status": "processing"}


@router.get("/{job_id}/download/{format_name}")
def download(
    job: OwnedJob,
    format_name: str,
    version: Literal["original", "reviewed"] = "original",
) -> Response:
    if job.status != JobStatus.completed or not job.result:
        raise HTTPException(status_code=409, detail="A transcrição ainda não está pronta.")
    if version == "reviewed" and not job.result.reviewed_text:
        raise HTTPException(status_code=409, detail="A versão revisada ainda não está disponível.")
    if version == "reviewed" and format_name in {"srt", "vtt"}:
        raise HTTPException(
            status_code=409,
            detail="SRT e VTT usam os timestamps da transcrição original.",
        )
    base = Path(job.original_filename).stem[:100] or "transcricao"
    filename_base = f"{base}-revisada" if version == "reviewed" else base
    segments = job.result.segments or []
    selected_text = job.result.reviewed_text if version == "reviewed" else job.result.raw_text
    if format_name == "txt":
        content, media = selected_text or "", "text/plain; charset=utf-8"
    elif format_name == "srt":
        content, media = to_srt(segments), "application/x-subrip; charset=utf-8"
    elif format_name == "vtt":
        content, media = to_vtt(segments), "text/vtt; charset=utf-8"
    elif format_name == "json":
        content, media = (
            to_json(
                {
                    "text": selected_text,
                    "version": version,
                    "language": job.result.detected_language,
                    "duration": job.duration,
                    "segments": segments if version == "original" else [],
                }
            ),
            "application/json; charset=utf-8",
        )
    else:
        raise HTTPException(status_code=404, detail="Formato de exportação inválido.")
    return Response(
        content=content.encode("utf-8"),
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{filename_base}.{format_name}"'},
    )


@router.delete("/{job_id}", status_code=204)
def delete_transcription(job: OwnedJob, db: DbSession) -> Response:
    storage.delete(job.stored_filename)
    db.delete(job)
    db.commit()
    return Response(status_code=204)
