"""Template text changes reach companies in waves.

Additive, idempotent: ``ai.agent_templates.text_release`` holds the stage of the last text change, the texts from
before it and the companies of its second wave. NULL means everyone reads the template's own columns.

Revision ID: 0041
Revises: 0040
Create Date: 2027-01-01 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0041"
down_revision: Union[str, None] = "0040"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE ai.agent_templates ADD COLUMN IF NOT EXISTS text_release JSONB")


def downgrade() -> None:
    op.execute("ALTER TABLE ai.agent_templates DROP COLUMN IF EXISTS text_release")
