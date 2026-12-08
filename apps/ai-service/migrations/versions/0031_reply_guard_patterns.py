"""Create ai.reply_guard_patterns — super-admin-editable reply guard phrases.

One platform-wide row (id = 'default') holds the JSON phrase lists the
ai-service honesty gate reads (read-only; the Node backend owns the writer).

Revision ID: 0031
Revises: 0030
Create Date: 2026-12-08 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0031"
down_revision: Union[str, None] = "0030"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names(schema="ai")
    if "reply_guard_patterns" not in tables:
        op.create_table(
            "reply_guard_patterns",
            sa.Column("id", sa.Text(), primary_key=True, server_default="default"),
            sa.Column("patterns", postgresql.JSONB(), nullable=False, server_default="{}"),
            sa.Column(
                "updatedAt",
                sa.TIMESTAMP(timezone=True),
                nullable=False,
                server_default=sa.func.now(),
            ),
            schema="ai",
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names(schema="ai")
    if "reply_guard_patterns" in tables:
        op.drop_table("reply_guard_patterns", schema="ai")
