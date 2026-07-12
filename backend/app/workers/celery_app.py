from celery import Celery

from app.core.config import settings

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
