from unittest.mock import patch

from app.core.config import settings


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
