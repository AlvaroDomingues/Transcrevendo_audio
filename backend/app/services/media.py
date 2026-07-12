import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

import filetype

from app.core.config import settings

ALLOWED_EXTENSIONS = {"mp3", "wav", "m4a", "aac", "ogg", "flac", "mp4", "mov", "avi", "mkv", "webm"}
ALLOWED_MIMES = {
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
    "audio/mp4",
    "audio/aac",
    "audio/ogg",
    "audio/flac",
    "audio/x-flac",
    "video/mp4",
    "video/quicktime",
    "video/x-msvideo",
    "video/x-matroska",
    "video/webm",
    "application/ogg",
}


class MediaValidationError(ValueError):
    pass


@dataclass(frozen=True)
class MediaInfo:
    mime_type: str
    duration: float


def sniff_media(path: Path, declared_mime: str, original_filename: str) -> str:
    extension = original_filename.rsplit(".", 1)[-1].lower() if "." in original_filename else ""
    if extension not in ALLOWED_EXTENSIONS:
        raise MediaValidationError("Formato de arquivo não suportado.")
    kind = filetype.guess(path)
    detected = kind.mime if kind else declared_mime.split(";", 1)[0].lower()
    if detected not in ALLOWED_MIMES:
        raise MediaValidationError("O conteúdo do arquivo não corresponde a áudio ou vídeo suportado.")
    return detected


def probe_media(path: Path) -> MediaInfo:
    try:
        process = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration,format_name",
                "-of",
                "json",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=True,
        )
        payload = json.loads(process.stdout)
        duration = float(payload.get("format", {}).get("duration", 0))
    except (subprocess.SubprocessError, ValueError, json.JSONDecodeError) as exc:
        raise MediaValidationError("Arquivo corrompido ou impossível de processar.") from exc
    if duration <= 0:
        raise MediaValidationError("Não foi possível identificar a duração do arquivo.")
    if duration > settings.max_duration_minutes * 60:
        raise MediaValidationError(f"O arquivo excede o limite de {settings.max_duration_minutes} minutos.")
    return MediaInfo(mime_type="", duration=duration)


def preprocess_audio(source: Path, destination: Path) -> None:
    try:
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-i",
                str(source),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-af",
                "loudnorm=I=-16:TP=-1.5:LRA=11",
                "-c:a",
                "pcm_s16le",
                "-y",
                str(destination),
            ],
            capture_output=True,
            text=True,
            timeout=max(120, settings.max_duration_minutes * 60),
            check=True,
        )
    except (subprocess.SubprocessError, OSError) as exc:
        raise MediaValidationError("Falha ao preparar o áudio com FFmpeg.") from exc
