from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, TIMESTAMP
from sqlalchemy.orm import Mapped, mapped_column

from src.db.base import Base


class PlatformEscalation(Base):
    """Merchant-approved escalation from any agent in training/studio chat to the MaxP platform team."""

    __tablename__ = "platform_escalations"
    __table_args__ = ({"schema": "ai"},)

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    company_id: Mapped[str] = mapped_column(String(100), nullable=False)
    agent_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    agent_role: Mapped[str | None] = mapped_column(String(80), nullable=True)
    agent_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    thread_id: Mapped[str | None] = mapped_column(String(160), nullable=True)
    requested_by: Mapped[str | None] = mapped_column(String(120), nullable=True)

    category: Mapped[str] = mapped_column(String(50), nullable=False, default="missing_feature")
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default="medium")
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    user_goal: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    failed_tool: Mapped[str | None] = mapped_column(String(140), nullable=True)
    error_excerpt: Mapped[str | None] = mapped_column(Text, nullable=True)

    dedup_key: Mapped[str] = mapped_column(String(128), nullable=False)
    occurrences_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(40), nullable=False, default="submitted")

    ai_triage_verdict: Mapped[str | None] = mapped_column(String(40), nullable=True)
    ai_triage_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_matched_capabilities: Mapped[list[Any]] = mapped_column(JSONB, nullable=False, default=list)
    ai_triaged_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)

    platform_reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_by: Mapped[str | None] = mapped_column(String(140), nullable=True)
    notified_merchant_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)

    created_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)
