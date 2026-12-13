import subprocess
import tempfile
import time
from collections.abc import Callable
from pathlib import Path

import httpx
from pydantic import BaseModel

from app.core.config import settings
from app.providers.base import TranscriptionData, TranscriptionProvider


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


class GroqProvider(TranscriptionProvider):
    def __init__(self) -> None:
        self.base_url = "https://api.groq.com/openai/v1/audio/transcriptions"

    @property
    def available(self) -> bool:
        return bool(settings.groq_api_key)

    def _convert_to_opus(self, audio_path: Path) -> Path:
        """Converte o áudio para Ogg/Opus mono 16 kHz 32 kbps."""
        output = Path(tempfile.mktemp(suffix=".ogg"))
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(audio_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "libopus",
            "-b:a",
            "32k",
            "-application",
            "audio",
            str(output),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            raise GroqUnavailableError(f"Falha ao converter áudio para Opus: {result.stderr}")
        return output

    def _split_if_needed(self, audio_path: Path) -> list[tuple[Path, float]]:
        """Divide em partes de até 20 min se o arquivo exceder groq_max_upload_mb.

        Retorna lista de (caminho, deslocamento_em_segundos).
        """
        size_mb = audio_path.stat().st_size / (1024 * 1024)
        if size_mb <= settings.groq_max_upload_mb:
            return [(audio_path, 0.0)]

        parts: list[tuple[Path, float]] = []
        part_duration = 20 * 60  # 20 minutos por parte
        offset = 0.0
        while True:
            part = Path(tempfile.mktemp(suffix=".ogg"))
            cmd = [
                "ffmpeg",
                "-y",
                "-i",
                str(audio_path),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-c:a",
                "libopus",
                "-b:a",
                "32k",
                "-application",
                "audio",
                "-ss",
                str(offset),
                "-t",
                str(part_duration),
                str(part),
            ]
            result = subprocess.run(cmd, capture_output=True, text=True)
            if result.returncode != 0 or not part.exists() or part.stat().st_size == 0:
                part.unlink(missing_ok=True)
                break
            parts.append((part, offset))
            offset += part_duration
        return parts

    def _transcribe_one(self, audio_path: Path, language: str | None) -> GroqResponse:
        if not self.available:
            raise GroqUnavailableError("Groq não está configurado.")

        opus_path = self._convert_to_opus(audio_path)
        try:
            last_error: Exception | None = None
            for attempt in range(3):
                try:
                    with opus_path.open("rb") as f:
                        files = {"file": ("audio.ogg", f, "audio/ogg")}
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
                            files=files,
                            data=data,
                            timeout=300,
                        )
                        if response.status_code in (429, 500, 502, 503, 504):
                            retry_after = response.headers.get("retry-after")
                            wait = float(retry_after) if retry_after else 2 ** (attempt + 1)
                            last_error = GroqUnavailableError(
                                f"Groq retornou {response.status_code}: {response.text}"
                            )
                            time.sleep(wait)
                            continue
                        response.raise_for_status()
                        payload = response.json()
                        return GroqResponse(
                            text=payload.get("text", ""),
                            language=payload.get("language", language or "auto"),
                            segments=[
                                GroqSegment(
                                    start=s.get("start", 0),
                                    end=s.get("end", 0),
                                    text=s.get("text", ""),
                                )
                                for s in payload.get("segments", [])
                            ],
                        )
                except httpx.HTTPError as exc:
                    if isinstance(exc, httpx.TimeoutException) and attempt < 2:
                        last_error = exc
                        time.sleep(2 ** (attempt + 1))
                        continue
                    raise GroqUnavailableError("Falha na requisição ao Groq.") from exc
            raise GroqUnavailableError("Falha definitiva no Groq após retentativas.") from last_error
        finally:
            opus_path.unlink(missing_ok=True)

    def transcribe(
        self,
        audio_path: Path,
        language: str | None = None,
        on_progress: Callable[[float], None] | None = None,
    ) -> TranscriptionData:
        from app.providers.transcription import TranscriptionData

        parts = self._split_if_needed(audio_path)
        all_segments: list[dict] = []
        full_text_parts: list[str] = []
        detected_language = language or "auto"

        for part_path, offset in parts:
            result = self._transcribe_one(part_path, language)
            detected_language = result.language
            for seg in result.segments:
                all_segments.append(
                    {
                        "start": round(seg.start + offset, 3),
                        "end": round(seg.end + offset, 3),
                        "text": seg.text.strip(),
                    }
                )
            if result.text.strip():
                full_text_parts.append(result.text.strip())
            if on_progress is not None:
                on_progress(offset)

        # Limpeza de partes temporárias (exceto o original)
        for part_path, _ in parts:
            if part_path != audio_path:
                part_path.unlink(missing_ok=True)

        return TranscriptionData(
            text=" ".join(t for t in full_text_parts if t),
            language=detected_language,
            segments=all_segments,
        )


groq = GroqProvider()
