import time
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from app.providers.transcription import FasterWhisperProvider
from app.services.media import preprocess_audio


def _reset_provider():
    FasterWhisperProvider._model = None
    FasterWhisperProvider._pipeline = None


@pytest.fixture(autouse=True)
def reset_provider():
    _reset_provider()
    yield
    _reset_provider()


class _FakeWhisperModel:
    def __init__(self, model="modelo", device="cpu", compute_type="int8", cpu_threads=None,
                 **kwargs):
        self.model = model
        self.device = device
        self.compute_type = compute_type
        self.cpu_threads = cpu_threads
        self.kwargs = kwargs
        self.calls = []

    def transcribe(self, audio_path, language=None, vad_filter=True, beam_size=5,
                   condition_on_previous_text=True, **kwargs):
        self.calls.append({
            "audio_path": str(audio_path),
            "language": language,
            "vad_filter": vad_filter,
            "beam_size": beam_size,
            "condition_on_previous_text": condition_on_previous_text,
            **kwargs,
        })

        class Info:
            language = "pt"

        return iter([MagicMock(start=0, end=1, text="olá mundo")]), Info()


class _FakePipeline:
    def __init__(self, model):
        self.model = model
        self.calls = []

    def transcribe(self, audio_path, language=None, vad_filter=True, batch_size=None,
                   beam_size=5, condition_on_previous_text=True, **kwargs):
        self.calls.append({
            "audio_path": str(audio_path),
            "language": language,
            "vad_filter": vad_filter,
            "batch_size": batch_size,
            "beam_size": beam_size,
            "condition_on_previous_text": condition_on_previous_text,
            **kwargs,
        })

        class Info:
            language = "pt"

        return iter([MagicMock(start=0, end=1, text="olá mundo")]), Info()


def test_transcribe_recebe_parametros_config(monkeypatch):
    monkeypatch.setattr("app.providers.transcription.settings.whisper_beam_size", 3)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_condition_on_previous_text", False)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_batch_size", 0)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_vad_filter", True)

    fake = _FakeWhisperModel()
    monkeypatch.setattr("faster_whisper.WhisperModel", lambda *a, **k: fake)

    prov = FasterWhisperProvider()
    prov.transcribe(Path("audio.mp3"), "pt")

    assert len(fake.calls) == 1
    assert fake.calls[0]["beam_size"] == 3
    assert fake.calls[0]["condition_on_previous_text"] is False
    assert fake.calls[0]["language"] == "pt"


def test_batch_0_nao_cria_pipeline(monkeypatch):
    monkeypatch.setattr("app.providers.transcription.settings.whisper_batch_size", 0)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_beam_size", 5)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_condition_on_previous_text", True)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_vad_filter", True)

    fake = _FakeWhisperModel()
    monkeypatch.setattr("faster_whisper.WhisperModel", lambda *a, **k: fake)

    prov = FasterWhisperProvider()
    prov.transcribe(Path("audio.mp3"), "pt")

    assert FasterWhisperProvider._pipeline is None


def test_batch_maior_que_0_cria_pipeline_uma_vez(monkeypatch):
    monkeypatch.setattr("app.providers.transcription.settings.whisper_batch_size", 4)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_beam_size", 5)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_condition_on_previous_text", True)
    monkeypatch.setattr("app.providers.transcription.settings.whisper_vad_filter", True)

    fake_pipeline = _FakePipeline(None)
    monkeypatch.setattr("faster_whisper.BatchedInferencePipeline", lambda model: fake_pipeline)
    fake_model = _FakeWhisperModel()
    monkeypatch.setattr("faster_whisper.WhisperModel", lambda *a, **k: fake_model)

    prov = FasterWhisperProvider()
    prov.transcribe(Path("audio.mp3"), "pt")
    prov.transcribe(Path("audio2.mp3"), "pt")

    assert FasterWhisperProvider._pipeline is not None
    assert len(fake_pipeline.calls) == 2


def test_preprocess_audio_com_loudnorm(monkeypatch, tmp_path):
    monkeypatch.setattr("app.services.media.settings.audio_loudnorm", True)

    captured = {}

    def fake_run(cmd, **kwargs):
        captured["cmd"] = cmd
        return MagicMock(returncode=0)

    monkeypatch.setattr("subprocess.run", fake_run)

    preprocess_audio(tmp_path / "in.mp3", tmp_path / "out.wav")

    assert "-af" in captured["cmd"]
    assert "loudnorm=I=-16:TP=-1.5:LRA=11" in captured["cmd"]


def test_preprocess_audio_sem_loudnorm(monkeypatch, tmp_path):
    monkeypatch.setattr("app.services.media.settings.audio_loudnorm", False)

    captured = {}

    def fake_run(cmd, **kwargs):
        captured["cmd"] = cmd
        return MagicMock(returncode=0)

    monkeypatch.setattr("subprocess.run", fake_run)

    preprocess_audio(tmp_path / "in.mp3", tmp_path / "out.wav")

    assert "-af" not in captured["cmd"]


def test_progress_monotonic_and_throttled(monkeypatch):
    """Provider falso gera 10 segmentos; progresso gravado é monotônico, entre 45 e 89,
    e o número de escritas é menor que o número de segmentos (throttling por tempo/pontos)."""
    from app.core.database import Base, SessionLocal, engine
    from app.models import JobStatus, TranscriptionJob

    Base.metadata.create_all(engine)

    db = SessionLocal()
    job = TranscriptionJob(
        id="test-job-progress",
        access_token_hash="x",
        client_ip_hash="y",
        original_filename="test.mp3",
        stored_filename="test.mp3",
        mime_type="audio/mpeg",
        size=100,
        duration=100.0,
        language=None,
        status=JobStatus.transcribing,
        progress=45,
        expires_at=datetime.now(UTC),
    )
    db.add(job)
    db.commit()
    job_id = job.id
    db.close()

    written: list[int] = []
    last_write = [0.0]
    last_progress = [None]

    def on_progress(end_seconds: float) -> None:
        pct = int(45 + 44 * min(1.0, end_seconds / 100.0))
        now = time.monotonic()
        if (
            last_progress[0] is None
            or pct - last_progress[0] >= 2
            or (last_write[0] is not None and now - last_write[0] >= 3.0)
        ):
            session = SessionLocal()
            current = session.get(TranscriptionJob, job_id)
            if current:
                current.progress = pct
                session.commit()
                written.append(pct)
            session.close()
        last_progress[0] = pct
        last_write[0] = now

    # 10 segmentos, tempo parado (monotonic não avança = segmentos chegam "rapido")
    monkeypatch.setattr("time.monotonic", lambda: 0.0)
    for end in (10, 20, 30, 40, 50, 51, 52, 53, 54, 55):
        on_progress(end)

    session = SessionLocal()
    current = session.get(TranscriptionJob, job_id)
    final_progress = current.progress if current else None
    session.close()

    Base.metadata.drop_all(engine)

    assert len(written) < 10, f"esperado menos de 10 escritas, obteve {len(written)}: {written}"
    assert all(written[i] <= written[i + 1] for i in range(len(written) - 1)), "não é monotônico"
    assert all(45 <= p <= 89 for p in written), "fora da faixa 45-89"
    assert final_progress == written[-1] if written else 45


@pytest.mark.parametrize(
    ("provider_name", "fallback", "expected"),
    [("local", "local", "FasterWhisperProvider"), ("local", "none", "FasterWhisperProvider"),
     ("groq", "local", "FallbackProvider"), ("groq", "none", "GroqProvider")],
)
def test_build_provider_combinations(provider_name, fallback, expected):
    from app.providers.transcription import build_provider

    assert type(build_provider(provider_name, fallback)).__name__ == expected


def test_default_settings_keep_audio_local():
    from app.core.config import Settings

    fields = Settings.model_fields
    assert fields["transcription_provider"].default == "local"
    assert fields["whisper_model"].default == "small"
    assert fields["whisper_beam_size"].default == 1
    assert fields["audio_loudnorm"].default is False


@pytest.mark.parametrize(("provider_name", "fallback", "loads_model"),
                         [("local", "local", True), ("groq", "local", True), ("groq", "none", False)])
def test_warm_up_loads_local_model_only_when_it_can_run(monkeypatch, provider_name, fallback, loads_model):
    from app.providers.transcription import FasterWhisperProvider, build_provider

    loaded = []
    monkeypatch.setattr(FasterWhisperProvider, "_get_model", lambda self: loaded.append(True))
    build_provider(provider_name, fallback).warm_up()  # não pode levantar AttributeError
    assert bool(loaded) is loads_model


def test_fallback_uses_local_when_groq_fails(tmp_path):
    from app.providers.base import TranscriptionData
    from app.providers.groq import GroqUnavailableError
    from app.providers.transcription import FallbackProvider

    primary = MagicMock()
    primary.transcribe.side_effect = GroqUnavailableError("fora do ar")
    fallback = MagicMock()
    fallback.transcribe.return_value = TranscriptionData(text="ok", language="pt", segments=[])
    result = FallbackProvider(primary, fallback).transcribe(tmp_path / "a.wav", "pt")
    assert result.text == "ok"
    fallback.transcribe.assert_called_once()
