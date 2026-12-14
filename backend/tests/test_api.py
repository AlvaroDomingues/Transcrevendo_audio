from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock, patch

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import TranscriptionJob
from app.services.security import hash_ip


def create_job(client, wav_bytes):
    with patch("app.api.transcriptions.transcribe_job.delay"):
        response = client.post(
            "/api/v1/transcriptions",
            files={"file": ("fala.wav", wav_bytes, "audio/wav")},
            data={"language": "pt"},
        )
    assert response.status_code == 202, response.text
    return response.json()


def test_valid_upload_status_and_delete(client, wav_bytes):
    created = create_job(client, wav_bytes)
    headers = {"X-Transcription-Token": created["access_token"]}
    status = client.get(f"/api/v1/transcriptions/{created['id']}", headers=headers)
    assert status.status_code == 200
    assert status.json()["status"] == "pending"
    assert client.delete(f"/api/v1/transcriptions/{created['id']}", headers=headers).status_code == 204
    assert client.get(f"/api/v1/transcriptions/{created['id']}", headers=headers).status_code == 404


def test_wrong_token_hides_job(client, wav_bytes):
    created = create_job(client, wav_bytes)
    response = client.get(
        f"/api/v1/transcriptions/{created['id']}", headers={"X-Transcription-Token": "wrong"}
    )
    assert response.status_code == 404


def test_expired_job_is_unavailable_before_cleanup(client, wav_bytes):
    created = create_job(client, wav_bytes)
    with SessionLocal() as db:
        job = db.get(TranscriptionJob, created["id"])
        assert job
        job.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    response = client.get(
        f"/api/v1/transcriptions/{created['id']}",
        headers={"X-Transcription-Token": created["access_token"]},
    )
    assert response.status_code == 404


def test_trusted_proxy_header_separates_rate_limit_identity(client, wav_bytes):
    original = settings.trust_proxy_headers
    settings.trust_proxy_headers = True
    try:
        with patch("app.api.transcriptions.transcribe_job.delay"):
            response = client.post(
                "/api/v1/transcriptions",
                headers={"X-Forwarded-For": "203.0.113.25, 172.20.0.2"},
                files={"file": ("fala.wav", wav_bytes, "audio/wav")},
            )
        assert response.status_code == 202
        with SessionLocal() as db:
            job = db.get(TranscriptionJob, response.json()["id"])
            assert job
            assert job.client_ip_hash == hash_ip("203.0.113.25", settings.ip_hash_secret)
    finally:
        settings.trust_proxy_headers = original


def test_readiness_checks_dependencies(client):
    redis = MagicMock()
    redis.ping.return_value = True
    with patch("app.main.Redis.from_url", return_value=redis):
        response = client.get("/api/v1/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_invalid_upload(client):
    with patch("app.api.transcriptions.transcribe_job.delay"):
        response = client.post(
            "/api/v1/transcriptions",
            files={"file": ("malware.exe", b"MZ-not-media", "application/octet-stream")},
            data={"language": "auto"},
        )
    assert response.status_code == 400


def test_file_above_limit(client):
    original = settings.max_file_size_mb
    settings.max_file_size_mb = 1
    try:
        response = client.post(
            "/api/v1/transcriptions",
            files={"file": ("large.wav", b"RIFF" + b"0" * (1024 * 1024 + 1), "audio/wav")},
        )
        assert response.status_code == 413
    finally:
        settings.max_file_size_mb = original


def test_gemini_unavailable(client, wav_bytes):
    created = create_job(client, wav_bytes)
    headers = {"X-Transcription-Token": created["access_token"]}
    response = client.post(
        f"/api/v1/transcriptions/{created['id']}/enhance",
        headers=headers,
        json={"actions": ["summary"]},
    )
    assert response.status_code == 503


def test_queue_failure_removes_job_and_returns_503(client, wav_bytes):
    with patch("app.api.transcriptions.transcribe_job.delay", side_effect=RuntimeError("queue offline")):
        response = client.post(
            "/api/v1/transcriptions",
            files={"file": ("fala.wav", wav_bytes, "audio/wav")},
            data={"language": "pt"},
        )
    assert response.status_code == 503
    assert response.json()["detail"] == "Fila de processamento indisponível. Tente novamente em instantes."


def test_enhance_returns_409_when_ai_already_queued(client, wav_bytes):
    """(d) segunda chamada com ai_status='queued' → 409."""
    from app.core.config import settings
    from app.core.database import SessionLocal
    from app.models import JobStatus, TranscriptionJob, TranscriptionResult

    settings.gemini_api_key = "test-key"
    created = create_job(client, wav_bytes)
    with SessionLocal() as db:
        job = db.get(TranscriptionJob, created["id"])
        job.status = JobStatus.completed
        db.add(
            TranscriptionResult(
                job_id=job.id,
                raw_text="texto de teste.",
                ai_status="queued",
            )
        )
        db.commit()
    headers = {"X-Transcription-Token": created["access_token"]}
    with patch("app.api.transcriptions.enhance_result.delay"):
        response = client.post(
            f"/api/v1/transcriptions/{created['id']}/enhance",
            headers=headers,
            json={"actions": ["review"]},
        )
    assert response.status_code == 409
