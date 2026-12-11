from celery import Celery
from celery.signals import worker_process_init

from app.core.config import settings
from app.providers.transcription import provider

celery_app = Celery("transcreve", broker=settings.redis_url, backend=settings.redis_url)
celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    task_track_started=True,
    worker_prefetch_multiplier=1,
    task_acks_late=True,
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "cleanup-expired-hourly": {"task": "app.workers.tasks.cleanup_expired", "schedule": 3600.0}
    },
)
celery_app.autodiscover_tasks(["app.workers"])


@worker_process_init.connect
def warm_up_whisper_model(**kwargs):
    """Pré-carrega o modelo do Whisper na inicialização do processo do worker.

    Só executa quando whisper_preload estiver ligado (default True). Nunca roda
    na API nem nos testes (o conftest desliga a flag).
    """
    if settings.whisper_preload:
        provider.warm_up()  # type: ignore[attr-defined]  # provider é FasterWhisperProvider no runtime
