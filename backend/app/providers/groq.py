import json
import subprocess
import tempfile
import time
from collections.abc import Callable
from pathlib import Path

import httpx
from pydantic import BaseModel

from app.core.config import settings
from app.providers.base import TranscriptionData, TranscriptionProvider

# Duração de cada parte quando o áudio comprimido passa do limite de upload.
PART_SECONDS = 20 * 60

# O Groq devolve o idioma por extenso; o Whisper local devolve o código ISO 639-1.
_LANGUAGE_CODES = {
    "portuguese": "pt",
    "english": "en",
    "spanish": "es",
    "castilian": "es",
    "french": "fr",
    "german": "de",
    "italian": "it",
    "dutch": "nl",
    "japanese": "ja",
    "chinese": "zh",
    "russian": "ru",
    "korean": "ko",
    "arabic": "ar",
    "hindi": "hi",
    "turkish": "tr",
    "polish": "pl",
    "catalan": "ca",
    "galician": "gl",
}


def normalize_language(value: str | None, requested: str | None) -> str:
    if not value:
        return requested or "auto"
    value = value.strip().lower()
    if len(value) == 2:
        return value
    return _LANGUAGE_CODES.get(value, requested or value)


class GroqUnavailableError(RuntimeError):
    pass


class GroqSegment(BaseModel):
    start: float
    end: float
    text: str


class GroqResponse(BaseModel):
    text: str
    language: str
    segments: list[GroqSegment]


def _run_ffmpeg(args: list[str], error: str) -> None:
    result = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", *args], capture_output=True, text=True, timeout=1800
    )
    if result.returncode != 0:
        raise GroqUnavailableError(f"{error}: {result.stderr[-500:]}")


def _duration(path: Path) -> float:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
        capture_output=True,
        text=True,
        timeout=60,
    )
    try:
        return float(json.loads(result.stdout)["format"]["duration"])
    except (KeyError, ValueError, json.JSONDecodeError) as exc:
        raise GroqUnavailableError("Não foi possível medir a duração do áudio.") from exc


class GroqProvider(TranscriptionProvider):
    def __init__(self) -> None:
        self.base_url = "https://api.groq.com/openai/v1/audio/transcriptions"

    @property
    def available(self) -> bool:
        return bool(settings.groq_api_key)

    def _convert_to_opus(self, audio_path: Path, output: Path) -> Path:
        """Converte para Ogg/Opus mono 16 kHz 32 kbps (cerca de 14 MB por hora)."""
        _run_ffmpeg(
            [
                "-i", str(audio_path), "-vn", "-ac", "1", "-ar", "16000",
                "-c:a", "libopus", "-b:a", "32k", "-application", "voip", str(output),
            ],
            "Falha ao converter o áudio para Opus",
        )
        return output

    def _split_if_needed(self, opus_path: Path, workdir: Path) -> list[tuple[Path, float]]:
        """Divide o Opus (já comprimido) em partes de PART_SECONDS, sem reconverter.

        A decisão usa o tamanho do arquivo que será enviado, não o do WAV de entrada.
        Retorna (caminho, deslocamento em segundos) de cada parte.
        """
        if opus_path.stat().st_size <= settings.groq_max_upload_mb * 1024 * 1024:
            return [(opus_path, 0.0)]
        pattern = workdir / "parte-%03d.ogg"
        _run_ffmpeg(
            [
                "-i", str(opus_path), "-c", "copy", "-f", "segment",
                "-segment_time", str(PART_SECONDS), "-reset_timestamps", "1", str(pattern),
            ],
            "Falha ao dividir o áudio",
        )
        parts: list[tuple[Path, float]] = []
        offset = 0.0
        for part in sorted(workdir.glob("parte-*.ogg")):
            parts.append((part, offset))
            offset += _duration(part)
        if not parts:
            raise GroqUnavailableError("Falha ao dividir o áudio.")
        return parts

    def _transcribe_one(self, audio_path: Path, language: str | None) -> GroqResponse:
        last_error: Exception | None = None
        for attempt in range(3):
            try:
                with audio_path.open("rb") as f:
                    data = {
                        "model": settings.groq_model,
                        "response_format": "verbose_json",
                        "timestamp_granularities[]": "segment",
                    }
                    if language:
                        data["language"] = language
                    response = httpx.post(
                        self.base_url,
                        headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                        files={"file": ("audio.ogg", f, "audio/ogg")},
                        data=data,
                        timeout=300,
                    )
                if response.status_code in (429, 500, 502, 503, 504):
                    last_error = GroqUnavailableError(f"Groq retornou {response.status_code}.")
                    if attempt < 2:
                        retry_after = response.headers.get("retry-after")
                        try:
                            wait = min(float(retry_after), 60.0) if retry_after else 2.0 ** (attempt + 1)
                        except ValueError:
                            wait = 2.0 ** (attempt + 1)
                        time.sleep(wait)
                    continue
                response.raise_for_status()
                payload = response.json()
                return GroqResponse(
                    text=payload.get("text", ""),
                    language=normalize_language(payload.get("language"), language),
                    segments=[
                        GroqSegment(start=s.get("start", 0), end=s.get("end", 0), text=s.get("text", ""))
                        for s in payload.get("segments", [])
                    ],
                )
            except httpx.TimeoutException as exc:
                last_error = exc
                if attempt < 2:
                    time.sleep(2 ** (attempt + 1))
                continue
            except (httpx.HTTPError, ValueError) as exc:
                raise GroqUnavailableError("Falha na requisição ao Groq.") from exc
        raise GroqUnavailableError("Falha definitiva no Groq após retentativas.") from last_error

    def transcribe(
        self,
        audio_path: Path,
        language: str | None = None,
        on_progress: Callable[[float], None] | None = None,
    ) -> TranscriptionData:
        if not self.available:
            raise GroqUnavailableError("Groq não está configurado.")

        segments: list[dict[str, float | str]] = []
        detected_language = language or "auto"
        # Arquivos temporários ficam dentro do diretório do job e somem mesmo se der erro no meio.
        with tempfile.TemporaryDirectory(prefix="groq-", dir=audio_path.parent) as tmp:
            workdir = Path(tmp)
            opus_path = self._convert_to_opus(audio_path, workdir / "audio.ogg")
            parts = self._split_if_needed(opus_path, workdir)
            for index, (part_path, offset) in enumerate(parts):
                result = self._transcribe_one(part_path, language)
                detected_language = result.language
                for seg in result.segments:
                    text = seg.text.strip()
                    if text:
                        segments.append(
                            {
                                "start": round(seg.start + offset, 3),
                                "end": round(seg.end + offset, 3),
                                "text": text,
                            }
                        )
                if on_progress is not None:
                    next_offset = parts[index + 1][1] if index + 1 < len(parts) else None
                    last_end = float(segments[-1]["end"]) if segments else offset
                    on_progress(next_offset if next_offset is not None else last_end)

        return TranscriptionData(
            text=" ".join(str(seg["text"]) for seg in segments),
            language=detected_language,
            segments=segments,
        )


groq = GroqProvider()
