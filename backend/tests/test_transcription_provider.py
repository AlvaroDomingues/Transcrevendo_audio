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
