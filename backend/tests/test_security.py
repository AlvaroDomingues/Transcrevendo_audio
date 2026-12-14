import shutil
import subprocess
from unittest.mock import patch

import fakeredis
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import app
from app.services.security import hash_ip
from tests.test_api import create_job  # noqa: F401  # garante conftest carregado


def test_ip_hash_stable_with_same_secret():
    """(a) hash do IP é estável com o mesmo segredo."""
    h1 = hash_ip("203.0.113.25", "segredo-teste")
    h2 = hash_ip("203.0.113.25", "segredo-teste")
    assert h1 == h2
    assert len(h1) == 64


def test_ip_hash_changes_when_secret_changes():
    """(a) hash do IP muda quando o segredo muda."""
    assert hash_ip("203.0.113.25", "segredo-a") != hash_ip("203.0.113.25", "segredo-b")


def test_production_requires_ip_hash_secret():
    """(b) Settings em produção lança erro sem IP_HASH_SECRET."""
    with pytest.raises(ValueError, match="IP_HASH_SECRET"):
        Settings(environment="production", ip_hash_secret="")


def test_production_health_hides_whisper_model():
    """(d) /health em produção não devolve whisper_model."""
    import app.main as main_module

    original_settings = main_module.settings
    try:
        main_module.settings = Settings(
            environment="production", whisper_model="base", ip_hash_secret="test-secret"
        )
        client = TestClient(app)
        response = client.get("/api/v1/health")
        assert response.status_code == 200
        assert response.json()["whisper_model"] is None
    finally:
        main_module.settings = original_settings


def test_unsupported_language_returns_422(client, wav_bytes):
    """(c) language='xx' → 422."""
    with patch("app.api.transcriptions.transcribe_job.delay"):
        response = client.post(
            "/api/v1/transcriptions",
            files={"file": ("fala.wav", wav_bytes, "audio/wav")},
            data={"language": "xx"},
        )
    assert response.status_code == 422


def test_rate_limit_key_has_ttl(client, wav_bytes, monkeypatch):
    """(e) chave do rate limit sempre tem TTL depois da primeira requisição (fakeredis)."""
    fake = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr("app.api.transcriptions.redis_client", fake)
    with patch("app.api.transcriptions.transcribe_job.delay"):
        client.post(
            "/api/v1/transcriptions",
            files={"file": ("fala.wav", wav_bytes, "audio/wav")},
        )
    ttl = fake.ttl("upload-rate:0bdbaeb4d625b78198790dd4791034c1cb2370174c06e58d6ebce2e9bc111bb2")
    assert ttl is not None and ttl > 0 and ttl <= 3600


def test_upload_with_invalid_mime_container_is_rejected(client, wav_bytes):
    """Validação de conteúdo: MP4 com assinatura não reconhecida e MIME de vídeo declarado é rejeitado."""
    with patch("app.api.transcriptions.transcribe_job.delay"):
        response = client.post(
            "/api/v1/transcriptions",
            files={"file": ("video.mp4", b"not-a-real-mp4", "video/mp4")},
            data={"language": "pt"},
        )
    assert response.status_code == 400


def test_upload_wav_without_signature_is_accepted(client):
    """WAV sem assinatura reconhecida pelo filetype é aceito via fallback de áudio."""

    # Cabeçalho WAV mínimo sem dados de áudio válidos (filetype não reconhece)
    wav_header = b"RIFF" + (36).to_bytes(4, "little") + b"WAVEfmt "
    wav_header += (16).to_bytes(4, "little") + (1).to_bytes(2, "little") + (1).to_bytes(2, "little")
    wav_header += (8000).to_bytes(4, "little") + (8000).to_bytes(4, "little") + (1).to_bytes(2, "little")
    wav_header += (8).to_bytes(2, "little") + b"data" + (0).to_bytes(4, "little")
    with patch("app.api.transcriptions.transcribe_job.delay"):
        response = client.post(
            "/api/v1/transcriptions",
            files={"file": ("som.wav", wav_header, "audio/wav")},
            data={"language": "pt"},
        )
    assert response.status_code == 202, response.text


def test_invalid_language_does_not_consume_rate_limit(client, wav_bytes, monkeypatch):
    fake = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr("app.api.transcriptions.redis_client", fake)
    response = client.post(
        "/api/v1/transcriptions",
        files={"file": ("fala.wav", wav_bytes, "audio/wav")},
        data={"language": "xx"},
    )
    assert response.status_code == 422
    assert not list(fake.scan_iter("upload-rate:*"))


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg não instalado")
def test_audio_only_webm_from_browser_is_accepted(tmp_path):
    """O navegador envia WebM só com Opus (extração no cliente): precisa passar na validação."""
    from app.services.media import sniff_media

    path = tmp_path / "audio.webm"
    subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=duration=1",
         "-ac", "1", "-c:a", "libopus", "-b:a", "32k", str(path)],
        check=True,
    )
    assert sniff_media(path, "audio/webm", "reuniao.webm") in {"video/webm", "audio/webm"}
