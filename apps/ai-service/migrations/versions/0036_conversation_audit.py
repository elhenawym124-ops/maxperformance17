"""Add ai.conversation_audit_runs and ai.conversation_audit_findings tables.

Powers comprehensive 100%-coverage conversation quality auditing via deepseek-flash
with KV-cached live ground-truth snapshots and deduplicated findings per agent.

Revision ID: 0036
Revises: 0035
Create Date: 2026-12-14 07:30:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0036"
down_revision: Union[str, None] = "0035"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS ai.conversation_audit_runs (
            id UUID PRIMARY KEY,
            company_id VARCHAR(100) NOT NULL,
            agent_id VARCHAR(100) NOT NULL,
            status VARCHAR(24) NOT NULL DEFAULT 'RUNNING',
            trigger VARCHAR(24) NOT NULL DEFAULT 'scheduled',
            model_used VARCHAR(120),
            conversations_scanned INTEGER NOT NULL DEFAULT 0,
            issues_found INTEGER NOT NULL DEFAULT 0,
            watermark_at TIMESTAMPTZ,
            error TEXT,
            started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            finished_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_conv_audit_runs_company_agent_created
        ON ai.conversation_audit_runs (company_id, agent_id, created_at DESC);
        """
    )

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS ai.conversation_audit_findings (
            id UUID PRIMARY KEY,
            company_id VARCHAR(100) NOT NULL,
            agent_id VARCHAR(100) NOT NULL,
            issue_key VARCHAR(120) NOT NULL,
            category VARCHAR(48) NOT NULL DEFAULT 'factual_error',
            severity VARCHAR(16) NOT NULL DEFAULT 'medium',
            title VARCHAR(240) NOT NULL,
            summary TEXT NOT NULL,
            evidence_quote TEXT,
            suggested_fix_target VARCHAR(32) NOT NULL DEFAULT 'SOUL',
            suggested_fix TEXT NOT NULL,
            occurrence_count INTEGER NOT NULL DEFAULT 1,
            sample_conversations JSONB NOT NULL DEFAULT '[]'::jsonb,
            status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
            resolved_by VARCHAR(100),
            resolved_at TIMESTAMPTZ,
            resolution_note TEXT,
            first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_conv_audit_findings_company_agent_status
        ON ai.conversation_audit_findings (company_id, agent_id, status, occurrence_count DESC);
        """
    )
    # The service creates these tables itself (ensure_audit_tables) without this
    # index, so repeated OPEN rows may exist: keep the most-seen one open.
    op.execute(
        """
        UPDATE ai.conversation_audit_findings f
        SET status = 'DISMISSED', resolved_by = 'migration-0036', resolved_at = NOW(),
            resolution_note = 'Duplicate of an open finding', updated_at = NOW()
        FROM (
            SELECT id, ROW_NUMBER() OVER (
                PARTITION BY company_id, agent_id, issue_key
                ORDER BY occurrence_count DESC, last_seen_at DESC, id
            ) AS n
            FROM ai.conversation_audit_findings
            WHERE status = 'OPEN'
        ) d
        WHERE f.id = d.id AND d.n > 1;
        """
    )
    op.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS uq_conv_audit_findings_open_key
        ON ai.conversation_audit_findings (company_id, agent_id, issue_key)
        WHERE status = 'OPEN';
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS ai.conversation_audit_findings;")
    op.execute("DROP TABLE IF EXISTS ai.conversation_audit_runs;")
