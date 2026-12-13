"""Add ai.agent_templates.forbidden_tools — runtime-enforced tool deny-list.

The contract field `forbiddenTools` existed in agent.json manifests and was
read only by contract verification tests; nothing at runtime blocked those
tools. This column carries the deny-list from the seeded contract into the
runtime, where MaxPForbiddenToolsMiddleware blocks matching invocations
fail-closed (A0.5 follow-up, 2026-12-13). Additive + reversible.

Revision ID: 0035
Revises: 0034
Create Date: 2026-12-13 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0035"
down_revision: Union[str, None] = "0034"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "agent_templates",
        sa.Column(
            "forbidden_tools",
            JSONB,
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        schema="ai",
    )


def downgrade() -> None:
    op.drop_column("agent_templates", "forbidden_tools", schema="ai")
