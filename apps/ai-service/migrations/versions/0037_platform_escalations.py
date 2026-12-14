"""Add ai.platform_escalations table for merchant-to-platform agent escalations & Super Admin triage.

Revision ID: 0037
Revises: 0036
Create Date: 2026-12-14 18:30:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0037"
down_revision: Union[str, None] = "0036"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS ai.platform_escalations (
            id VARCHAR(100) PRIMARY KEY,
            company_id VARCHAR(100) NOT NULL,
            agent_id VARCHAR(120),
            agent_role VARCHAR(80),
            agent_name VARCHAR(200),
            thread_id VARCHAR(160),
            requested_by VARCHAR(120),
            category VARCHAR(50) NOT NULL DEFAULT 'missing_feature',
            severity VARCHAR(20) NOT NULL DEFAULT 'medium',
            title VARCHAR(240) NOT NULL,
            user_goal TEXT NOT NULL,
            summary TEXT NOT NULL,
            failed_tool VARCHAR(140),
            error_excerpt TEXT,
            dedup_key VARCHAR(128) NOT NULL,
            occurrences_count INTEGER NOT NULL DEFAULT 1,
            status VARCHAR(40) NOT NULL DEFAULT 'submitted',
            ai_triage_verdict VARCHAR(40),
            ai_triage_notes TEXT,
            ai_matched_capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
            ai_triaged_at TIMESTAMPTZ,
            platform_reply TEXT,
            resolved_by VARCHAR(140),
            notified_merchant_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_ai_platform_escalations_company_status "
        "ON ai.platform_escalations (company_id, status, created_at DESC);"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_ai_platform_escalations_dedup "
        "ON ai.platform_escalations (dedup_key, status);"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_ai_platform_escalations_unnotified "
        "ON ai.platform_escalations (company_id, status) WHERE notified_merchant_at IS NULL;"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS ai.platform_escalations;")
