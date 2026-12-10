from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, Index, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import JSONB, TIMESTAMP
from sqlalchemy.orm import Mapped, mapped_column

from src.db.base import Base


class AgentChannelBinding(Base):
    """Which agent answers on a channel account.

    `account_id = '*'` means "any account of this channel" (company default).
    A concrete account id (WhatsApp session, Telegram bot config, Facebook
    page id, widget key) overrides the default for that endpoint.
    """

    __tablename__ = "agent_channel_bindings"
    __table_args__ = (
        UniqueConstraint("company_id", "channel", "account_id", name="uq_agent_channel_binding_endpoint"),
        Index("ix_agent_channel_bindings_agent", "agent_id"),
        Index("ix_agent_channel_bindings_company", "company_id"),
        {"schema": "ai"},
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    company_id: Mapped[str] = mapped_column(String(100), nullable=False)
    channel: Mapped[str] = mapped_column(String(40), nullable=False)
    account_id: Mapped[str] = mapped_column(String(200), nullable=False, default="*", server_default=text("'*'"))
    agent_id: Mapped[str] = mapped_column(String(100), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    settings: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    created_by: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
