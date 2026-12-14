"""Add updated_at to transcription_jobs.

Revision ID: 20261212_01
Revises: 20260724_01
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261212_01"
down_revision: str | None = "20260724_01"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "transcription_jobs",
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.execute("UPDATE transcription_jobs SET updated_at = created_at")
    op.alter_column("transcription_jobs", "updated_at", nullable=False)
    op.create_index(
        op.f("ix_transcription_jobs_updated_at"),
        "transcription_jobs",
        ["updated_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_transcription_jobs_updated_at"), table_name="transcription_jobs")
    op.drop_column("transcription_jobs", "updated_at")
