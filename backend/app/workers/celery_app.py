from celery import Celery
from celery.signals import worker_process_init

from app.core.config import settings
from app.providers.transcription import provider

celery_app = Celery("transcreve", broker=settings.redis_url, backend=settings.redis_url)

# Limites de tempo derivados da configuração.
# Pior caso assumido: RTF de 3x (transcrição demora até 3x a duração do áudio).
HARD_TIME_LIMIT = settings.max_duration_minutes * 60 * 3  # segundos
SOFT_TIME_LIMIT = int(HARD_TIME_LIMIT * 0.9)
VISIBILITY_TIMEOUT = HARD_TIME_LIMIT + 1800  # 30 min a mais que o hard limit
RECONCILE_STUCK_OLDER_THAN = HARD_TIME_LIMIT + 15 * 60  # hard limit + 15 min


celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    task_track_started=True,
    worker_prefetch_multiplier=1,
    task_acks_late=True,
    broker_connection_retry_on_startup=True,
    broker_transport_options={"visibility_timeout": VISIBILITY_TIMEOUT},
    beat_schedule={
        "cleanup-expired-hourly": {"task": "app.workers.tasks.cleanup_expired", "schedule": 3600.0},
        "reconcile-jobs-every-10-min": {"task": "app.workers.tasks.reconcile_jobs", "schedule": 600.0},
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
