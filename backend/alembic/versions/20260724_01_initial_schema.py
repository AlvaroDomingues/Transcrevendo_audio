"""Create the initial transcription schema.

Revision ID: 20260724_01
Revises:
Create Date: 2026-07-24
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20260724_01"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

job_status = sa.Enum(
    "pending",
    "validating",
    "preprocessing",
    "transcribing",
    "post_processing",
    "completed",
    "failed",
    "expired",
    name="jobstatus",
)


def upgrade() -> None:
    op.create_table(
        "transcription_jobs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("access_token_hash", sa.String(length=64), nullable=False),
        sa.Column("client_ip_hash", sa.String(length=64), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("stored_filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=100), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("duration", sa.Float(), nullable=True),
        sa.Column("language", sa.String(length=20), nullable=True),
        sa.Column("status", job_status, nullable=False),
        sa.Column("progress", sa.Integer(), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("stored_filename"),
    )
    op.create_index(
        op.f("ix_transcription_jobs_client_ip_hash"),
        "transcription_jobs",
        ["client_ip_hash"],
        unique=False,
    )
    op.create_index(
        op.f("ix_transcription_jobs_created_at"),
        "transcription_jobs",
        ["created_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_transcription_jobs_expires_at"),
        "transcription_jobs",
        ["expires_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_transcription_jobs_status"),
        "transcription_jobs",
        ["status"],
        unique=False,
    )
    op.create_table(
        "transcription_results",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("job_id", sa.String(length=36), nullable=False),
        sa.Column("raw_text", sa.Text(), nullable=False),
        sa.Column("reviewed_text", sa.Text(), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("title", sa.String(length=500), nullable=True),
        sa.Column("topics", sa.JSON(), nullable=True),
        sa.Column("tasks", sa.JSON(), nullable=True),
        sa.Column("decisions", sa.JSON(), nullable=True),
        sa.Column("detected_language", sa.String(length=20), nullable=True),
        sa.Column("segments", sa.JSON(), nullable=False),
        sa.Column("ai_processed", sa.Boolean(), nullable=False),
        sa.Column("ai_status", sa.String(length=30), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["job_id"], ["transcription_jobs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("job_id"),
    )


def downgrade() -> None:
    op.drop_table("transcription_results")
    op.drop_index(op.f("ix_transcription_jobs_status"), table_name="transcription_jobs")
    op.drop_index(op.f("ix_transcription_jobs_expires_at"), table_name="transcription_jobs")
    op.drop_index(op.f("ix_transcription_jobs_created_at"), table_name="transcription_jobs")
    op.drop_index(op.f("ix_transcription_jobs_client_ip_hash"), table_name="transcription_jobs")
    op.drop_table("transcription_jobs")
