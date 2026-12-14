import os
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

from celery.exceptions import SoftTimeLimitExceeded

from app.core.database import SessionLocal
from app.models import JobStatus, TranscriptionJob
from app.services.media import MediaInfo
from app.services.storage import storage
from app.workers.celery_app import celery_app
from app.workers.tasks import reconcile_jobs, transcribe_job
from tests.test_jobs import make_job


def _set_updated_at(job_id: str, updated_at: datetime) -> None:
    with SessionLocal() as db:
        job = db.get(TranscriptionJob, job_id)
        job.updated_at = updated_at
        db.commit()


def test_reconcile_marks_stuck_job_failed_and_removes_file():
    """(a) job ativo com updated_at velho vira failed e o arquivo some."""
    job_id, _ = make_job(status=JobStatus.transcribing)
    with SessionLocal() as db:
        filename = db.get(TranscriptionJob, job_id).stored_filename
    storage.path_for(filename).write_bytes(b"old-audio")
    _set_updated_at(job_id, datetime.now(UTC) - timedelta(hours=7))

    result = reconcile_jobs()

    with SessionLocal() as db:
        job = db.get(TranscriptionJob, job_id)
    assert job.status == JobStatus.failed
    assert job.error_message == "O processamento foi interrompido. Envie o arquivo novamente."
    assert not storage.path_for(filename).exists()
    assert result["jobs_marked_failed"] == 1


def test_reconcile_does_not_touch_recent_active_job():
    """(b) job ativo recente não é tocado."""
    job_id, _ = make_job(status=JobStatus.transcribing)
    with SessionLocal() as db:
        filename = db.get(TranscriptionJob, job_id).stored_filename
    storage.path_for(filename).write_bytes(b"recent-audio")
    _set_updated_at(job_id, datetime.now(UTC) - timedelta(minutes=1))

    reconcile_jobs()

    with SessionLocal() as db:
        job = db.get(TranscriptionJob, job_id)
    assert job.status == JobStatus.transcribing
    assert storage.path_for(filename).exists()


def test_reconcile_removes_orphan_file_and_keeps_active_file():
    """(c) arquivo órfão velho é apagado e arquivo de job ativo não."""
    job_id, _ = make_job(status=JobStatus.transcribing)
    with SessionLocal() as db:
        active_filename = db.get(TranscriptionJob, job_id).stored_filename
    storage.path_for(active_filename).write_bytes(b"active-audio")

    orphan_name = "orphan-old-file.wav"
    orphan_path = storage.path_for(orphan_name)
    orphan_path.write_bytes(b"orphan")
    mtime = (datetime.now(UTC) - timedelta(hours=5)).timestamp()
    os.utime(orphan_path, (mtime, mtime))

    result = reconcile_jobs()

    assert not orphan_path.exists()
    assert storage.path_for(active_filename).exists()
    assert result["orphan_files_removed"] == 1


def test_transcribe_job_duplicate_skipped_for_completed():
    """(d) transcribe_job chamado duas vezes para um job completed não chama o provider."""
    job_id, _ = make_job(status=JobStatus.completed)
    with SessionLocal() as db:
        filename = db.get(TranscriptionJob, job_id).stored_filename
    storage.path_for(filename).write_bytes(b"completed-audio")

    call_count = 0

    def fake_transcribe(*args, **kwargs):
        nonlocal call_count
        call_count += 1
        raise AssertionError("provider não deve ser chamado para job completed")

    with (
        patch("app.workers.tasks.probe_media", return_value=MediaInfo(mime_type="audio/wav", duration=5)),
        patch("app.workers.tasks.preprocess_audio"),
        patch("app.workers.tasks.provider.transcribe", side_effect=fake_transcribe),
    ):
        transcribe_job(job_id)
        transcribe_job(job_id)

    assert call_count == 0
    with SessionLocal() as db:
        job = db.get(TranscriptionJob, job_id)
    assert job.status == JobStatus.completed


def test_soft_time_limit_exceeded_marks_failed_and_removes_files():
    """(e) SoftTimeLimitExceeded pelo provider falso → failed, mensagem correta, sem arquivos."""
    job_id, _ = make_job(status=JobStatus.pending)
    with SessionLocal() as db:
        filename = db.get(TranscriptionJob, job_id).stored_filename
    storage.path_for(filename).write_bytes(b"timeout-audio")

    with (
        patch("app.workers.tasks.probe_media", return_value=MediaInfo(mime_type="audio/wav", duration=5)),
        patch("app.workers.tasks.preprocess_audio"),
        patch(
            "app.workers.tasks.provider.transcribe",
            side_effect=SoftTimeLimitExceeded(),
        ),
    ):
        transcribe_job(job_id)

    with SessionLocal() as db:
        job = db.get(TranscriptionJob, job_id)
    assert job.status == JobStatus.failed
    assert job.error_message == "O processamento excedeu o tempo máximo."
    assert not storage.path_for(filename).exists()
    workdirs = [p for p in storage.root.iterdir() if p.is_dir() and p.name.startswith("job-")]
    assert not any(p.exists() for p in workdirs)


def test_visibility_timeout_greater_than_hard_time_limit():
    """Configuração: visibility_timeout > task_time_limit da transcribe_job."""
    task = celery_app.tasks["app.workers.tasks.transcribe_job"]
    vto = celery_app.conf.broker_transport_options["visibility_timeout"]
    assert vto > task.time_limit, f"{vto} <= {task.time_limit}"


def test_reconcile_keeps_old_workdir_of_active_job_and_removes_finished_one():
    """Diretório de job em processamento não some, mesmo com mais de 2 h; o de job concluído some."""
    import tempfile
    from pathlib import Path

    from app.workers.tasks import workdir_job_id

    active_id, _ = make_job(status=JobStatus.transcribing)
    done_id, _ = make_job(status=JobStatus.completed)
    old = (datetime.now(UTC) - timedelta(hours=5)).timestamp()
    dirs = {}
    for job_id in (active_id, done_id):
        workdir = Path(tempfile.mkdtemp(prefix=f"job-{job_id}-", dir=storage.root))  # igual ao worker
        (workdir / "audio.wav").write_bytes(b"x")
        os.utime(workdir, (old, old))
        assert workdir_job_id(workdir.name) == job_id
        dirs[job_id] = workdir

    result = reconcile_jobs()

    assert dirs[active_id].exists()
    assert not dirs[done_id].exists()
    assert result["workdirs_removed"] == 1
