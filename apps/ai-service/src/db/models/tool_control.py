from __future__ import annotations

from datetime import datetime

from sqlalchemy import TIMESTAMP, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column

from src.db.base import Base


class ToolControl(Base):
    """Platform control over one agent tool, for one company or for all (``*``)."""

    __tablename__ = "tool_controls"
    __table_args__ = {"schema": "ai"}

    company_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    tool_name: Mapped[str] = mapped_column(String(200), primary_key=True)
    blocked: Mapped[bool] = mapped_column(nullable=False, default=False, server_default=text("false"))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str | None] = mapped_column(String(100), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
