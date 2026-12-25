"""Add agent_id telemetry column and high-impact composite indexes on ai.* tables.

Additive, idempotent migration:
  - Adds nullable ``agent_id VARCHAR(128)`` to ``ai.ai_usage_events`` and ``ai.tool_calls``
    (enabling per-agent cost & tool telemetry rollups).
  - Adds composite tenant-first indexes on ``ai.approvals``, ``ai.tool_calls``,
    ``ai.knowledge_questions``, ``ai.ai_agent_runs``, ``ai.ai_usage_events``,
    and ``ai.self_review_log``.
  - Creates ``ai.ai_agent_tasks`` and ``ai.ai_agent_runs`` where they are missing.

First published as a second revision 0035, so no database ever ran it; moved to
the end of the chain.

Revision ID: 0039
Revises: 0038
Create Date: 2026-12-13 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0039"
down_revision: Union[str, None] = "0038"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Revision 4038cf1010f4 skipped these two tables on the live database.
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS ai.ai_agent_tasks (
            id VARCHAR PRIMARY KEY,
            company_id VARCHAR NOT NULL,
            agent_id VARCHAR NOT NULL,
            title VARCHAR NOT NULL,
            description TEXT,
            status VARCHAR NOT NULL,
            priority VARCHAR NOT NULL,
            dag_plan JSONB,
            checkpoint JSONB,
            checked_out_by VARCHAR,
            checked_out_at TIMESTAMPTZ,
            completed_at TIMESTAMPTZ,
            created_by VARCHAR,
            parent_task_id VARCHAR,
            trace_id VARCHAR,
            task_metadata JSONB,
            created_at TIMESTAMPTZ NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_ai_ai_agent_tasks_agent_id ON ai.ai_agent_tasks (agent_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_ai_ai_agent_tasks_company_id ON ai.ai_agent_tasks (company_id)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS ai.ai_agent_runs (
            id VARCHAR PRIMARY KEY,
            task_id VARCHAR NOT NULL REFERENCES ai.ai_agent_tasks (id),
            company_id VARCHAR NOT NULL,
            agent_id VARCHAR NOT NULL,
            step_name VARCHAR,
            step_index INTEGER NOT NULL,
            status VARCHAR NOT NULL,
            output JSONB,
            error TEXT,
            cost_tokens INTEGER,
            latency_ms INTEGER,
            model_used VARCHAR,
            provider_used VARCHAR,
            created_at TIMESTAMPTZ NOT NULL
        )
        """
    )

    bind = op.get_bind()
    inspector = sa.inspect(bind)
    ai_tables = set(inspector.get_table_names(schema="ai"))

    if "ai_usage_events" in ai_tables:
        op.execute("ALTER TABLE ai.ai_usage_events ADD COLUMN IF NOT EXISTS agent_id VARCHAR(128)")
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_ai_usage_events_company_agent_created "
            "ON ai.ai_usage_events (company_id, agent_id, created_at DESC)"
        )

    if "tool_calls" in ai_tables:
        op.execute("ALTER TABLE ai.tool_calls ADD COLUMN IF NOT EXISTS agent_id VARCHAR(128)")
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_ai_tool_calls_company_created "
            "ON ai.tool_calls (company_id, created_at DESC)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_ai_tool_calls_company_agent_created "
            "ON ai.tool_calls (company_id, agent_id, created_at DESC)"
        )

    if "approvals" in ai_tables:
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_ai_approvals_company_status_created "
            "ON ai.approvals (company_id, status, created_at DESC)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_ai_approvals_pending_expires "
            "ON ai.approvals (status, expires_at) WHERE status = 'pending'"
        )

    if "knowledge_questions" in ai_tables:
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_ai_knowledge_questions_company_status_created "
            "ON ai.knowledge_questions (company_id, status, created_at DESC)"
        )

    if "ai_agent_runs" in ai_tables:
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_ai_agent_runs_company_agent_created "
            "ON ai.ai_agent_runs (company_id, agent_id, created_at DESC)"
        )

    if "self_review_log" in ai_tables:
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_ai_self_review_log_company_status_created "
            "ON ai.self_review_log (company_id, status, created_at DESC)"
        )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ai.ix_ai_self_review_log_company_status_created")
    op.execute("DROP INDEX IF EXISTS ai.ix_ai_agent_runs_company_agent_created")
    op.execute("DROP INDEX IF EXISTS ai.ix_ai_knowledge_questions_company_status_created")
    op.execute("DROP INDEX IF EXISTS ai.ix_ai_approvals_pending_expires")
    op.execute("DROP INDEX IF EXISTS ai.ix_ai_approvals_company_status_created")
    op.execute("DROP INDEX IF EXISTS ai.ix_ai_tool_calls_company_agent_created")
    op.execute("DROP INDEX IF EXISTS ai.ix_ai_tool_calls_company_created")
    op.execute("DROP INDEX IF EXISTS ai.ix_ai_usage_events_company_agent_created")
    op.execute("ALTER TABLE IF EXISTS ai.tool_calls DROP COLUMN IF EXISTS agent_id")
    op.execute("ALTER TABLE IF EXISTS ai.ai_usage_events DROP COLUMN IF EXISTS agent_id")
