from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Transcreve"
    environment: Literal["development", "test", "production"] = "development"
    api_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./transcreve.db"
    redis_url: str = "redis://localhost:6379/0"
    storage_path: Path = Path("./storage")
    frontend_url: str = "http://localhost:3000"
    auto_create_schema: bool = True
    enable_api_docs: bool = True
    trust_proxy_headers: bool = False
    ip_hash_secret: str = ""
    whisper_model: str = "small"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"
    whisper_vad_filter: bool = True
    whisper_beam_size: int = Field(1, ge=1, le=10)
    whisper_batch_size: int = 0
    whisper_condition_on_previous_text: bool = True
    whisper_cpu_threads: int = 0
    whisper_preload: bool = True
    audio_loudnorm: bool = False
    max_file_size_mb: int = Field(500, ge=1, le=2048)
    max_duration_minutes: int = Field(120, ge=1, le=1440)
    transcription_retention_hours: int = Field(24, ge=1, le=168)
    max_uploads_per_hour: int = Field(5, ge=1, le=100)
    max_concurrent_jobs_per_ip: int = Field(2, ge=1, le=10)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    transcription_provider: Literal["local", "groq"] = "local"
    transcription_fallback: Literal["none", "local"] = "local"
    groq_api_key: str = ""
    groq_model: str = "whisper-large-v3-turbo"
    groq_max_upload_mb: int = Field(100, ge=1, le=1024)
    log_level: str = "INFO"

    @property
    def max_file_size_bytes(self) -> int:
        return self.max_file_size_mb * 1024 * 1024

    @model_validator(mode="after")
    def _validate_production_secrets(self) -> "Settings":
        if self.environment == "production" and not self.ip_hash_secret:
            raise ValueError(
                "IP_HASH_SECRET é obrigatório em produção "
                "(gere com: python -c 'import secrets; print(secrets.token_urlsafe(32))')"
            )
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
