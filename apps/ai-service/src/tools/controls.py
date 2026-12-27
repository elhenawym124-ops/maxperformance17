"""Platform controls over agent tools: which are switched off, and their wording.

Rows live in ``ai.tool_controls``. Every path that runs a tool asks
``is_tool_blocked`` first: the chat pipeline, the gateway (SDK agents, MCP,
approved actions) and ``store_capability``. Each worker re-reads the table every
``_TTL_SECONDS``, so a switch reaches all of them within that time.
"""
from __future__ import annotations

import time

import structlog
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

import src.db.session as _db
from src.db.models.tool_control import ToolControl
from src.tools.names import canonical_tool_name

logger = structlog.get_logger(__name__)

ALL_COMPANIES = "*"
TOOL_BLOCKED_ERROR = "TOOL_SWITCHED_OFF"
TOOL_BLOCKED_MESSAGE = (
    "This tool is switched off by the platform team because of a fault. Do not call it again and never claim it ran: "
    "tell the user this action is unavailable right now. Promise that a person will follow up only if they need one."
)

_TTL_SECONDS = 30.0
_blocked: frozenset[tuple[str, str]] = frozenset()
_descriptions: dict[str, str] = {}
_read_at: float | None = None


def _key(tool_name: str | None) -> str:
    return canonical_tool_name(tool_name).lower()


async def refresh_controls(*, force: bool = False) -> None:
    """Re-read the table when the copy is old. A failed read keeps the last known copy."""
    global _blocked, _descriptions, _read_at
    if not force and _read_at is not None and time.monotonic() - _read_at < _TTL_SECONDS:
        return
    if _db.async_session is None:
        return
    _read_at = time.monotonic()
    try:
        async with _db.async_session() as session:
            rows = (await session.execute(select(ToolControl))).scalars().all()
    except Exception as exc:
        logger.error("tool_controls_read_failed", error=str(exc)[:200])
        return
    _blocked = frozenset((row.company_id, row.tool_name) for row in rows if row.blocked)
    _descriptions = {
        row.tool_name: row.description for row in rows if row.company_id == ALL_COMPANIES and row.description
    }


async def is_tool_blocked(company_id: str | None, tool_name: str | None) -> bool:
    await refresh_controls()
    name = _key(tool_name)
    return (ALL_COMPANIES, name) in _blocked or (str(company_id or ""), name) in _blocked


def tool_description(tool_name: str | None, default: str) -> str:
    """The platform's wording of a tool, as of the last refresh."""
    return _descriptions.get(_key(tool_name)) or default


async def set_control(company_id: str, tool_name: str, **values: object) -> None:
    if _db.async_session is None:
        raise RuntimeError("Database not configured")
    row = {"company_id": company_id, "tool_name": _key(tool_name), **values}
    async with _db.async_session() as session:
        stmt = insert(ToolControl).values(**row)
        await session.execute(
            stmt.on_conflict_do_update(
                index_elements=["company_id", "tool_name"],
                set_={**values, "updated_at": stmt.excluded.updated_at},
            )
        )
        await session.commit()
    await refresh_controls(force=True)
