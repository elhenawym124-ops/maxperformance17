"""Remember the super admin's template edits, and add platform controls over tools.

Additive, idempotent migration:
  - ``ai.agent_templates.admin_fields``: columns the super admin edited, which the
    template files no longer overwrite on start.
  - ``ai.tool_controls``: tools switched off for one company or for all
    (``company_id = '*'``), and the platform's own wording of a tool description.

Revision ID: 0040
Revises: 0039
Create Date: 2026-12-27 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0040"
down_revision: Union[str, None] = "0039"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE ai.agent_templates "
        "ADD COLUMN IF NOT EXISTS admin_fields JSONB NOT NULL DEFAULT '[]'::jsonb"
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS ai.tool_controls (
            company_id VARCHAR(100) NOT NULL,
            tool_name VARCHAR(200) NOT NULL,
            blocked BOOLEAN NOT NULL DEFAULT FALSE,
            description TEXT,
            reason TEXT,
            updated_by VARCHAR(100),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (company_id, tool_name)
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS ai.tool_controls")
    op.execute("ALTER TABLE ai.agent_templates DROP COLUMN IF EXISTS admin_fields")
