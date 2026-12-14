import shutil
import subprocess
from pathlib import Path
from unittest.mock import MagicMock

import httpx
import pytest

from app.core.config import settings
from app.providers import groq as groq_module
from app.providers.groq import GroqProvider, GroqUnavailableError, normalize_language

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg não instalado")


class FakeResponse:
    def __init__(self, status_code, json_data=None, headers=None):
        self.status_code = status_code
        self._json = json_data or {}
        self.headers = headers or {}
        self.text = ""

    def json(self):
        return self._json

    def raise_for_status(self):
        if status_code_is_error(self.status_code):
            raise httpx.HTTPStatusError("erro", request=MagicMock(), response=self)


def status_code_is_error(code: int) -> bool:
    return 400 <= code < 600


@pytest.fixture(autouse=True)
def _groq_key_and_no_sleep(monkeypatch):
    monkeypatch.setattr(settings, "groq_api_key", "test-key")
    monkeypatch.setattr(groq_module.time, "sleep", lambda _: None)


@pytest.fixture
def job_dir(tmp_path) -> Path:
    workdir = tmp_path / "job-123"
    workdir.mkdir()
    return workdir


def make_wav(path: Path, seconds: float) -> Path:
    subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "lavfi",
         "-i", f"sine=frequency=440:duration={seconds}", "-ac", "1", "-ar", "16000", str(path)],
        check=True,
    )
    return path


def groq_payload(segments, language="Portuguese"):
    return {"text": " ".join(s["text"] for s in segments), "language": language, "segments": segments}


@needs_ffmpeg
def test_transcribe_converts_once_maps_segments_and_cleans_up(monkeypatch, job_dir):
    audio = make_wav(job_dir / "audio.wav", 3)
    sent = []

    def fake_post(url, headers=None, files=None, data=None, timeout=None):
        name, handle, mime = files["file"]
        sent.append((Path(handle.name), mime, data))
        return FakeResponse(200, groq_payload([{"start": 0, "end": 1.5, "text": " Olá "},
                                               {"start": 1.5, "end": 3, "text": "mundo"}]))

    monkeypatch.setattr(groq_module.httpx, "post", fake_post)
    progress = []
    result = GroqProvider().transcribe(audio, language="pt", on_progress=progress.append)

    assert result.text == "Olá mundo"
    assert result.language == "pt"
    assert result.segments[0] == {"start": 0.0, "end": 1.5, "text": "Olá"}
    assert len(sent) == 1
    uploaded, mime, data = sent[0]
    assert mime == "audio/ogg" and uploaded.suffix == ".ogg"
    assert uploaded.parent.parent == job_dir  # temporários dentro do diretório do job
    assert data["language"] == "pt"
    assert progress == [3.0]
    assert sorted(p.name for p in job_dir.iterdir()) == ["audio.wav"]  # nada sobrou


@needs_ffmpeg
def test_large_audio_is_split_without_reencoding_and_offsets_are_applied(monkeypatch, job_dir):
    audio = make_wav(job_dir / "audio.wav", 9)
    monkeypatch.setattr(groq_module, "PART_SECONDS", 4)
    monkeypatch.setattr(settings, "groq_max_upload_mb", 0)  # força a divisão
    ffmpeg_calls = []
    real_run = groq_module.subprocess.run

    def spy_run(cmd, *args, **kwargs):
        if cmd[0] == "ffmpeg":
            ffmpeg_calls.append(cmd)
        return real_run(cmd, *args, **kwargs)

    monkeypatch.setattr(groq_module.subprocess, "run", spy_run)
    monkeypatch.setattr(
        groq_module.httpx, "post",
        lambda url, **kw: FakeResponse(200, groq_payload([{"start": 0.5, "end": 1.0, "text": "parte"}])),
    )
    progress = []
    result = GroqProvider().transcribe(audio, on_progress=progress.append)

    assert len(ffmpeg_calls) == 2  # uma conversão para Opus + uma divisão com "-c copy"
    assert "copy" in ffmpeg_calls[1]
    starts = [seg["start"] for seg in result.segments]
    assert len(starts) == 3
    assert starts[0] == 0.5
    assert starts[1] == pytest.approx(4.5, abs=0.1)
    assert starts[2] == pytest.approx(8.5, abs=0.1)
    assert progress == sorted(progress) and progress[0] == pytest.approx(4, abs=0.1)
    assert sorted(p.name for p in job_dir.iterdir()) == ["audio.wav"]


@needs_ffmpeg
def test_temp_files_removed_when_api_fails(monkeypatch, job_dir):
    audio = make_wav(job_dir / "audio.wav", 2)
    monkeypatch.setattr(groq_module.httpx, "post", lambda url, **kw: FakeResponse(500))
    with pytest.raises(GroqUnavailableError):
        GroqProvider().transcribe(audio)
    assert sorted(p.name for p in job_dir.iterdir()) == ["audio.wav"]


def test_retries_on_429_then_succeeds(monkeypatch, tmp_path):
    part = tmp_path / "a.ogg"
    part.write_bytes(b"x")
    calls = {"n": 0}

    def fake_post(url, **kwargs):
        calls["n"] += 1
        if calls["n"] == 1:
            return FakeResponse(429, headers={"retry-after": "0"})
        return FakeResponse(200, groq_payload([{"start": 0, "end": 1, "text": "ok"}], language="english"))

    monkeypatch.setattr(groq_module.httpx, "post", fake_post)
    result = GroqProvider()._transcribe_one(part, None)
    assert calls["n"] == 2
    assert result.language == "en"


def test_definitive_failure_after_three_attempts(monkeypatch, tmp_path):
    part = tmp_path / "a.ogg"
    part.write_bytes(b"x")
    calls = {"n": 0}

    def fake_post(url, **kwargs):
        calls["n"] += 1
        return FakeResponse(503)

    monkeypatch.setattr(groq_module.httpx, "post", fake_post)
    with pytest.raises(GroqUnavailableError):
        GroqProvider()._transcribe_one(part, None)
    assert calls["n"] == 3


def test_400_is_not_retried(monkeypatch, tmp_path):
    part = tmp_path / "a.ogg"
    part.write_bytes(b"x")
    calls = {"n": 0}

    def fake_post(url, **kwargs):
        calls["n"] += 1
        return FakeResponse(400)

    monkeypatch.setattr(groq_module.httpx, "post", fake_post)
    with pytest.raises(GroqUnavailableError):
        GroqProvider()._transcribe_one(part, None)
    assert calls["n"] == 1


def test_without_key_is_unavailable(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "groq_api_key", "")
    with pytest.raises(GroqUnavailableError, match="não está configurado"):
        GroqProvider().transcribe(tmp_path / "audio.wav")


@pytest.mark.parametrize(
    ("value", "requested", "expected"),
    [("Portuguese", None, "pt"), ("english", "en", "en"), ("pt", None, "pt"), (None, "es", "es"),
     (None, None, "auto"), ("klingon", "de", "de")],
)
def test_normalize_language(value, requested, expected):
    assert normalize_language(value, requested) == expected
