from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import TranscriptionJob
from app.services.security import token_matches

DbSession = Annotated[Session, Depends(get_db)]


def owned_job(
    job_id: str,
    db: DbSession,
    access_token: Annotated[str | None, Header(alias="X-Transcription-Token")] = None,
) -> TranscriptionJob:
    job = db.get(TranscriptionJob, job_id)
    if not job or not access_token or not token_matches(access_token, job.access_token_hash):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcrição não encontrada.")
    return job


OwnedJob = Annotated[TranscriptionJob, Depends(owned_job)]
