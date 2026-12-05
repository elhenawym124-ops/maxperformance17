"""Create ai.conversation_reviews for post-action conversation re-evaluation.

Records one row per agent action (message sent / site action) carrying the
judge score, verdict, findings, and the recommended next step shown in the
orders chat "إعادة تقييم الإيجنت" tab.

Revision ID: 0030
Revises: 0029
Create Date: 2026-12-05 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0030"
down_revision: Union[str, None] = "0029"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS ai.conversation_reviews (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            company_id TEXT NOT NULL,
            thread_id TEXT NOT NULL,
            reviewer_user_id TEXT,
            agent_name TEXT,
            trigger TEXT NOT NULL DEFAULT 'manual',
            activity_label TEXT,
            score INTEGER,
            verdict TEXT,
            summary TEXT,
            issues JSONB,
            strengths JSONB,
            next_action JSONB,
            model_used TEXT,
            latency_ms INTEGER,
            verdict_raw JSONB,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_conversation_reviews_company_thread "
        "ON ai.conversation_reviews (company_id, thread_id, created_at DESC)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_conversation_reviews_created_at "
        "ON ai.conversation_reviews (created_at DESC)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS ai.conversation_reviews;")
