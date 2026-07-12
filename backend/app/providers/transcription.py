from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from threading import Lock

from app.core.config import settings


@dataclass(frozen=True)
class TranscriptionData:
    text: str
    language: str
    segments: list[dict[str, float | str]]


class TranscriptionProvider(ABC):
    @abstractmethod
    def transcribe(self, audio_path: Path, language: str | None = None) -> TranscriptionData: ...


class FasterWhisperProvider(TranscriptionProvider):
    _model = None
    _lock = Lock()

    def _get_model(self):
        if self.__class__._model is None:
            with self._lock:
                if self.__class__._model is None:
                    from faster_whisper import WhisperModel

                    self.__class__._model = WhisperModel(
                        settings.whisper_model,
                        device=settings.whisper_device,
                        compute_type=settings.whisper_compute_type,
                    )
        return self.__class__._model

    def transcribe(self, audio_path: Path, language: str | None = None) -> TranscriptionData:
        segments_iter, info = self._get_model().transcribe(
            str(audio_path),
            language=language or None,
            vad_filter=settings.whisper_vad_filter,
            beam_size=5,
            condition_on_previous_text=True,
        )
        segments = [
            {"start": round(segment.start, 3), "end": round(segment.end, 3), "text": segment.text.strip()}
            for segment in segments_iter
            if segment.text.strip()
        ]
        return TranscriptionData(
            text=" ".join(str(segment["text"]) for segment in segments),
            language=info.language,
            segments=segments,
        )


provider: TranscriptionProvider = FasterWhisperProvider()
