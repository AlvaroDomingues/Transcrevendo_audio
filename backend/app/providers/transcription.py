from abc import ABC, abstractmethod
from collections.abc import Callable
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
    def transcribe(
        self,
        audio_path: Path,
        language: str | None = None,
        on_progress: Callable[[float], None] | None = None,
    ) -> TranscriptionData: ...


class FasterWhisperProvider(TranscriptionProvider):
    _model = None
    _pipeline = None
    _lock = Lock()

    def warm_up(self) -> None:
        """Pré-carrega o modelo (e o pipeline em lote, se configurado). Chama _get_model."""
        self._get_model()

    def _get_model(self):
        if self.__class__._model is None:
            with self._lock:
                if self.__class__._model is None:
                    from faster_whisper import WhisperModel

                    kwargs: dict = {}
                    if settings.whisper_cpu_threads and settings.whisper_cpu_threads > 0:
                        kwargs["cpu_threads"] = settings.whisper_cpu_threads
                    self.__class__._model = WhisperModel(
                        settings.whisper_model,
                        device=settings.whisper_device,
                        compute_type=settings.whisper_compute_type,
                        **kwargs,
                    )
                    if settings.whisper_batch_size and settings.whisper_batch_size > 0:
                        from faster_whisper import BatchedInferencePipeline

                        self.__class__._pipeline = BatchedInferencePipeline(
                            model=self.__class__._model
                        )
        return self.__class__._model

    def transcribe(
        self,
        audio_path: Path,
        language: str | None = None,
        on_progress: Callable[[float], None] | None = None,
    ) -> TranscriptionData:
        modelo = self._get_model()
        beam_size = settings.whisper_beam_size
        condition = settings.whisper_condition_on_previous_text
        batch_size = settings.whisper_batch_size
        vad_filter = settings.whisper_vad_filter

        if batch_size and batch_size > 0:
            pipeline = self.__class__._pipeline
            if pipeline is None:
                raise RuntimeError("BatchedInferencePipeline não foi inicializado.")
            segments_iter, info = pipeline.transcribe(
                str(audio_path),
                language=language or None,
                vad_filter=vad_filter,
                batch_size=batch_size,
                beam_size=beam_size,
                condition_on_previous_text=condition,
            )
        else:
            segments_iter, info = modelo.transcribe(
                str(audio_path),
                language=language or None,
                vad_filter=vad_filter,
                beam_size=beam_size,
                condition_on_previous_text=condition,
            )
        segments = []
        for segment in segments_iter:
            if not segment.text.strip():
                continue
            if on_progress is not None:
                on_progress(segment.end)
            segments.append(
                {
                    "start": round(segment.start, 3),
                    "end": round(segment.end, 3),
                    "text": segment.text.strip(),
                }
            )
        return TranscriptionData(
            text=" ".join(str(segment["text"]) for segment in segments),
            language=info.language,
            segments=segments,
        )


provider: TranscriptionProvider = FasterWhisperProvider()
