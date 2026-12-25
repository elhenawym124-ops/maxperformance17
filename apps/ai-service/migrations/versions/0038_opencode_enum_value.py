"""Add OPENCODE to public.ai_keys_provider enum (if enum exists) and ensure provider row.

First published as a second revision 0030, so no database ever ran it; moved to
the end of the chain.

Revision ID: 0038
Revises: 0037
Create Date: 2026-12-14 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0038"
down_revision: Union[str, None] = "0037"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute(
            """
            DO $$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM pg_type t
                    JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'ai_keys_provider' AND n.nspname = 'public'
                ) AND NOT EXISTS (
                    -- the backend's schema push usually adds it first, and ALTER TYPE
                    -- needs type ownership even when there is nothing to add
                    SELECT 1 FROM pg_enum e
                    JOIN pg_type t ON t.oid = e.enumtypid
                    JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'ai_keys_provider' AND n.nspname = 'public'
                      AND e.enumlabel = 'OPENCODE'
                ) THEN
                    ALTER TYPE public.ai_keys_provider ADD VALUE IF NOT EXISTS 'OPENCODE';
                END IF;
            END $$;
            """
        )

    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "providers" in inspector.get_table_names(schema="ai"):
        op.execute(
            sa.text(
                """
                INSERT INTO ai.providers
                    (name, display_name, adapter_type, base_url, default_model,
                     is_active, config, created_at)
                VALUES
                    ('OPENCODE', 'OpenCode Console', 'openai_compat',
                     'https://opencode.ai/inference/openai/v1',
                     'deepseek-v4.1-flash', true,
                     '{"authType":"bearer","healthEndpoint":"https://opencode.ai/inference/v1/models"}'::jsonb,
                     now())
                ON CONFLICT (name) DO NOTHING
                """
            )
        )


def downgrade() -> None:
    # PostgreSQL enum values cannot be removed safely without rebuilding the type.
    pass
