from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.models.checkpoint import Checkpoint
from src.db.session import fresh_session


_MAXP_NAMESPACE = uuid.UUID("e4b0113c-411a-4d24-912f-6825a0720448")

def _safe_thread_uuid(thread_id: str | uuid.UUID | None) -> uuid.UUID:
    if not thread_id:
        return uuid.uuid4()
    if isinstance(thread_id, uuid.UUID):
        return thread_id
    try:
        return uuid.UUID(str(thread_id))
    except ValueError:
        return uuid.uuid5(_MAXP_NAMESPACE, str(thread_id))


class RunStateManager:
    """
    Manages the persistence of agent execution states using the Checkpoint model.
    Allows agents to resume from the last known good state.
    """

    def __init__(self, session: AsyncSession):
        self.session = session

    async def save_state(self, thread_id: str | uuid.UUID, state_id: str, state: dict[str, Any]) -> str:
        """
        Persists the current agent state. 
        Returns the state_id of the saved checkpoint.
        """
        # Normalize thread_id to UUID safely
        t_id = _safe_thread_uuid(thread_id)

        checkpoint = Checkpoint(
            thread_id=t_id,
            checkpoint_id=state_id,
            state=state
        )

        # Use a short-lived session so post-LLM writes never touch a stale/invalidated
        # request session (prevents SQLAlchemy 8s2b / PgBouncer idle disconnects).
        async with fresh_session(fallback=self.session) as db:
            await db.merge(checkpoint)
            await db.commit()
        return state_id

    async def load_state(self, thread_id: str | uuid.UUID | None, state_id: str) -> dict[str, Any] | None:
        """Loads a specific state by its ID."""
        if not thread_id:
            return None
        t_id = _safe_thread_uuid(thread_id)

        stmt = select(Checkpoint).where(
            Checkpoint.thread_id == t_id,
            Checkpoint.checkpoint_id == state_id
        )
        result = await self.session.execute(stmt)
        checkpoint = result.scalar_one_or_none()

        return checkpoint.state if checkpoint else None

    async def get_latest_state(self, thread_id: str | uuid.UUID | None) -> tuple[str, dict[str, Any]] | None:
        """Retrieves the most recent checkpoint for the given thread."""
        if not thread_id:
            return None
        t_id = _safe_thread_uuid(thread_id)

        stmt = select(Checkpoint).where(
            Checkpoint.thread_id == t_id
        ).order_by(desc(Checkpoint.created_at)).limit(1)

        result = await self.session.execute(stmt)
        checkpoint = result.scalar_one_or_none()

        if checkpoint:
            return checkpoint.checkpoint_id, checkpoint.state
        return None
