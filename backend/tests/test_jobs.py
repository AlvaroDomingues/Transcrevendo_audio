from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock, patch

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import JobStatus, TranscriptionJob, TranscriptionResult
from app.services.media import MediaInfo
from app.services.security import hash_value
from app.services.storage import storage
from app.workers.tasks import cleanup_expired, transcribe_job


def make_job(*, status: JobStatus = JobStatus.pending, expired: bool = False) -> tuple[str, str]:
    token = "test-access-token"
    filename = f"test-{datetime.now().timestamp()}.wav"
    storage.path_for(filename).write_bytes(b"RIFF-test")
    with SessionLocal() as db:
        job = TranscriptionJob(
            access_token_hash=hash_value(token),
            client_ip_hash=hash_value("127.0.0.1"),
            original_filename="audio.wav",
            stored_filename=filename,
            mime_type="audio/wav",
            size=9,
            status=status,
            expires_at=datetime.now(UTC) + (timedelta(hours=-1) if expired else timedelta(hours=1)),
        )
        db.add(job)
        db.commit()
        return job.id, token


def test_expired_job_and_file_are_deleted():
    job_id, _ = make_job(expired=True)
    with SessionLocal() as db:
        filename = db.get(TranscriptionJob, job_id).stored_filename
    assert cleanup_expired() == 1
    assert not storage.path_for(filename).exists()
    with SessionLocal() as db:
        assert db.get(TranscriptionJob, job_id) is None


def test_whisper_failure_marks_job_and_removes_source():
    job_id, _ = make_job()
    with SessionLocal() as db:
        filename = db.get(TranscriptionJob, job_id).stored_filename
    with (
        patch("app.workers.tasks.probe_media", return_value=MediaInfo(mime_type="audio/wav", duration=5)),
        patch("app.workers.tasks.preprocess_audio"),
        patch("app.workers.tasks.provider.transcribe", side_effect=RuntimeError("model crash")),
    ):
        transcribe_job(job_id)
    with SessionLocal() as db:
        job = db.get(TranscriptionJob, job_id)
        assert job.status == JobStatus.failed
        assert job.error_message == "Falha interna durante a transcrição."
    assert not storage.path_for(filename).exists()


def test_download_txt_and_subtitles(client):
    job_id, token = make_job(status=JobStatus.completed)
    with SessionLocal() as db:
        db.add(
            TranscriptionResult(
                job_id=job_id,
                raw_text="Texto final.",
                reviewed_text="Texto final revisado pela IA.",
                detected_language="pt",
                segments=[{"start": 0, "end": 2, "text": "Texto final."}],
            )
        )
        db.commit()
    headers = {"X-Transcription-Token": token}
    txt = client.get(f"/api/v1/transcriptions/{job_id}/download/txt", headers=headers)
    srt = client.get(f"/api/v1/transcriptions/{job_id}/download/srt", headers=headers)
    vtt = client.get(f"/api/v1/transcriptions/{job_id}/download/vtt", headers=headers)
    assert txt.text == "Texto final."
    assert "00:00:00,000 --> 00:00:02,000" in srt.text
    assert vtt.text.startswith("WEBVTT")

    reviewed_txt = client.get(
        f"/api/v1/transcriptions/{job_id}/download/txt?version=reviewed",
        headers=headers,
    )
    reviewed_json = client.get(
        f"/api/v1/transcriptions/{job_id}/download/json?version=reviewed",
        headers=headers,
    )
    reviewed_srt = client.get(
        f"/api/v1/transcriptions/{job_id}/download/srt?version=reviewed",
        headers=headers,
    )
    assert reviewed_txt.text == "Texto final revisado pela IA."
    assert 'filename="audio-revisada.txt"' in reviewed_txt.headers["content-disposition"]
    assert reviewed_json.json()["text"] == "Texto final revisado pela IA."
    assert reviewed_json.json()["version"] == "reviewed"
    assert reviewed_json.json()["segments"] == []
    assert reviewed_srt.status_code == 409


def test_rate_limit_returns_429(client, wav_bytes):
    mock_pipe = MagicMock()
    mock_pipe.execute.return_value = [True, settings.max_uploads_per_hour + 1]
    with patch("app.api.transcriptions.redis_client.pipeline", return_value=mock_pipe):
        response = client.post(
            "/api/v1/transcriptions",
            files={"file": ("fala.wav", wav_bytes, "audio/wav")},
        )
    assert response.status_code == 429
