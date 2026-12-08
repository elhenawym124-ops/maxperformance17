from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import String, func
from sqlalchemy.dialects.postgresql import JSONB, TIMESTAMP
from sqlalchemy.orm import Mapped, mapped_column

from src.db.base import Base


class ReplyGuardPattern(Base):
    """Editable reply-guard phrase lists — ONE platform-wide row (id='default').

    Read-only from ai-service; the super admin writes it through the Node
    backend. `patterns` holds the JSON shape documented in
    ``src/pipeline/reply_guard_config.py``.
    """

    __tablename__ = "reply_guard_patterns"
    __table_args__ = ({"schema": "ai"},)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default="default")
    patterns: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    updated_at: Mapped[datetime] = mapped_column(
        "updatedAt",
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
