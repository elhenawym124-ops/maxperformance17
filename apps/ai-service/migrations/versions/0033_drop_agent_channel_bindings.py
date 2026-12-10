"""Drop ai.agent_channel_bindings.

The per-account channel→agent bindings were removed from the product: routing
is back to the single source it had before, `ai.agents.channels`. The table is
dropped here instead of deleting 0032 so the migration chain stays linear on
databases that already stamped 0032.

Revision ID: 0033
Revises: 0032
Create Date: 2026-12-10 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0033"
down_revision: Union[str, None] = "0032"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("DROP TABLE IF EXISTS ai.agent_channel_bindings;")


def downgrade() -> None:
    # The table is intentionally not recreated: nothing reads it anymore.
    pass
