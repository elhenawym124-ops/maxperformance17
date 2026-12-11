"""Add ai.skills.app_slug — bind a skill to the marketplace app that owns it.

Core skills stay NULL (available to every tenant). App-bound skills (education,
hotel, ...) are only injected/loadable while that app is active for the tenant.
Enforced in src/skills/integration.py + src/tools/app_scope.py.

Revision ID: 0034
Revises: 0033
Create Date: 2026-12-11 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0034"
down_revision: Union[str, None] = "0033"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "skills",
        sa.Column("app_slug", sa.String(length=100), nullable=True),
        schema="ai",
    )
    op.create_index(
        "ix_ai_skills_app_slug",
        "skills",
        ["app_slug"],
        unique=False,
        schema="ai",
    )


def downgrade() -> None:
    op.drop_index("ix_ai_skills_app_slug", table_name="skills", schema="ai")
    op.drop_column("skills", "app_slug", schema="ai")
