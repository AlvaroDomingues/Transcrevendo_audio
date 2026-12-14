from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path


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

    def warm_up(self) -> None:
        """Prepara o provider antes do primeiro job. Por padrão, não faz nada."""
        return None
