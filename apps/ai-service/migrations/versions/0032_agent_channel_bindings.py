"""Create ai.agent_channel_bindings for deterministic per-account channel routing.

One row answers a single question: "which agent replies on this channel
account?". Before this table the only routing signal was the
`ai.agents.channels` JSONB array, which:
  * could not distinguish two accounts of the same channel (two WhatsApp
    numbers always landed on the same agent),
  * resolved conflicts with "first ACTIVE agent wins" plus a warning log,
  * silently removed a channel from another agent on every save.

The unique index on (company_id, channel, account_id) makes the routing
deterministic in the database instead of in application order.

No backfill: agents that already answer keep answering through the legacy
array fallback until a binding is saved explicitly.

Revision ID: 0032
Revises: 0031
Create Date: 2026-12-10 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0032"
down_revision: Union[str, None] = "0031"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS ai.agent_channel_bindings (
            id TEXT PRIMARY KEY,
            company_id TEXT NOT NULL,
            channel TEXT NOT NULL,
            account_id TEXT NOT NULL DEFAULT '*',
            agent_id TEXT NOT NULL REFERENCES ai.agents(id) ON DELETE CASCADE,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            settings JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_by TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    """)
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_channel_binding_endpoint "
        "ON ai.agent_channel_bindings (company_id, channel, account_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_agent_channel_bindings_agent "
        "ON ai.agent_channel_bindings (agent_id)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS ai.agent_channel_bindings;")
