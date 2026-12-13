from pathlib import Path
from unittest.mock import MagicMock

import httpx
import pytest

from app.providers.groq import GroqProvider, GroqResponse, GroqSegment, GroqUnavailableError


class FakeResponse:
    def __init__(self, status_code, json_data=None, headers=None, text=""):
        self.status_code = status_code
        self._json = json_data or {}
        self.headers = headers or {}
        self.text = text

    def json(self):
        return self._json

    def raise_for_status(self):
        if 400 <= self.status_code < 600:
            raise httpx.HTTPStatusError(
                "error", request=MagicMock(), response=self
            )


def _fake_post_success(monkeypatch, segments=None, language="pt"):
    monkeypatch.setattr("app.providers.groq.settings.groq_api_key", "test-key")
    segments = segments or [
        {"start": 0, "end": 5, "text": "Olá mundo"},
        {"start": 5, "end": 10, "text": "Este é um teste"},
    ]

    def fake_post(url, headers=None, files=None, data=None, timeout=None):
        return FakeResponse(
            200,
            {
                "text": " ".join(str(s["text"]) for s in segments),
                "language": language,
                "segments": segments,
            },
        )

    monkeypatch.setattr("app.providers.groq.httpx.post", fake_post)


def _make_temp_audio(tmp_path, name="fake.mp3"):
    """Cria um arquivo de áudio pequeno para evitar FileNotFoundError no stat()."""
    p = tmp_path / name
    wav_header = (
        b"RIFF\x24\x00\x00\x00WAVEfmt "
        b"\x10\x00\x00\x00\x01\x00\x01\x00"
        b"\x44\xac\x00\x00\x88\x58\x01\x00"
        b"\x02\x00\x10\x00data\x00\x00\x00\x00"
    )
    p.write_bytes(wav_header)
    return p


def _mock_provider_io(monkeypatch, provider, audio_path: Path):
    """Evita acesso ao disco/ffmpeg nos testes de transcrição."""
    monkeypatch.setattr(
        GroqProvider,
        "_convert_to_opus",
        lambda self, p: audio_path,
    )
    monkeypatch.setattr(
        GroqProvider,
        "_split_if_needed",
        lambda self, p: [(audio_path, 0.0)],
    )


def _fake_post_429_then_success(monkeypatch, segments=None):
    monkeypatch.setattr("app.providers.groq.settings.groq_api_key", "test-key")
    segments = segments or [{"start": 0, "end": 5, "text": "Depois do retry"}]
    calls = {"n": 0}

    def fake_post(url, headers=None, files=None, data=None, timeout=None):
        calls["n"] += 1
        if calls["n"] == 1:
            return FakeResponse(
                429,
                headers={"retry-after": "0"},
                text='{"error":"rate limit"}',
            )
        return FakeResponse(
            200,
            {"text": " ".join(s["text"] for s in segments), "language": "pt", "segments": segments},
        )

    monkeypatch.setattr("app.providers.groq.httpx.post", fake_post)
    return calls


def test_groq_maps_segments(monkeypatch, tmp_path):
    _fake_post_success(
        monkeypatch,
        segments=[
            {"start": 0, "end": 5, "text": "Primeiro segmento"},
            {"start": 5, "end": 10, "text": "Segundo segmento"},
        ],
    )
    provider = GroqProvider()
    audio_path = _make_temp_audio(tmp_path)
    _mock_provider_io(monkeypatch, provider, audio_path)
    result = provider.transcribe(audio_path, language="pt")

    assert result.text == "Primeiro segmento Segundo segmento"
    assert result.language == "pt"
    assert len(result.segments) == 2
    assert result.segments[0] == {"start": 0.0, "end": 5.0, "text": "Primeiro segmento"}
    assert result.segments[1] == {"start": 5.0, "end": 10.0, "text": "Segundo segmento"}


def test_groq_splits_parts_with_offset(monkeypatch, tmp_path):
    """Parte 2 começa em 1200 s (20 min) após divisão."""
    monkeypatch.setattr("app.providers.groq.settings.groq_api_key", "test-key")

    # Cada chamada de _transcribe_one retorna um segmento com offset próprio
    def fake_transcribe_one(self, audio_path, language=None):
        if str(audio_path).endswith("parte2.ogg"):
            return GroqResponse(
                text="Parte dois",
                language="pt",
                segments=[GroqSegment(start=0, end=3, text="Parte dois")],
            )
        return GroqResponse(
            text="Parte um",
            language="pt",
            segments=[GroqSegment(start=0, end=5, text="Parte um")],
        )

    monkeypatch.setattr(GroqProvider, "_transcribe_one", fake_transcribe_one)
    monkeypatch.setattr(
        GroqProvider,
        "_split_if_needed",
        lambda self, p: [(Path("parte1.ogg"), 0.0), (Path("parte2.ogg"), 1200.0)],
    )

    provider = GroqProvider()
    result = provider.transcribe(Path("fake.mp3"), language="pt")

    assert len(result.segments) == 2
    assert result.segments[0]["start"] == 0.0
    assert result.segments[1]["start"] == 1200.0
    assert result.segments[1]["end"] == 1203.0


def test_groq_retries_on_429(monkeypatch, tmp_path):
    calls = _fake_post_429_then_success(monkeypatch)
    provider = GroqProvider()
    audio_path = _make_temp_audio(tmp_path)
    _mock_provider_io(monkeypatch, provider, audio_path)
    result = provider.transcribe(audio_path, language="pt")

    assert calls["n"] == 2
    assert result.text == "Depois do retry"


def test_groq_definitive_failure_raises(monkeypatch, tmp_path):
    monkeypatch.setattr("app.providers.groq.settings.groq_api_key", "test-key")
    def fake_post(url, headers=None, files=None, data=None, timeout=None):
        return FakeResponse(500, text="Internal error")

    monkeypatch.setattr("app.providers.groq.httpx.post", fake_post)
    provider = GroqProvider()
    audio_path = _make_temp_audio(tmp_path)
    _mock_provider_io(monkeypatch, provider, audio_path)

    with pytest.raises(GroqUnavailableError):
        provider.transcribe(audio_path, language="pt")
