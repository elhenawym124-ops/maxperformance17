"""Tenant timezone resolution shared by the prompt builder and the tools.

The platform prompt clock used to be hardcoded UTC, which reports "yesterday"
for Egypt/Saudi tenants between 22:00 and local midnight — the exact window
where a live demo-day answer came back one day off (2026-12-08 report).

Kept in its own module (no heavy imports) so it is unit-testable without the
context assembler's provider chain.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

import structlog
from sqlalchemy import text

logger = structlog.get_logger(__name__)

DEFAULT_COMPANY_TIMEZONE = "Africa/Cairo"

# companyId -> (tz_name, expires_at_epoch)
_TZ_CACHE: dict[str, tuple[str, float]] = {}
_TZ_TTL_SECONDS = 600.0


def _now_epoch() -> float:
    return datetime.now().timestamp()


async def resolve_company_timezone(ctx: Any) -> str:
    """IANA timezone for the tenant, falling back to Africa/Cairo.

    Never raises: a settings read must not break prompt assembly.
    """
    company_id = getattr(ctx, "company_id", None)
    session = getattr(ctx, "session", None)
    if not company_id or not session:
        return DEFAULT_COMPANY_TIMEZONE

    cached = _TZ_CACHE.get(company_id)
    if cached and cached[1] > _now_epoch():
        return cached[0]

    tz_name = DEFAULT_COMPANY_TIMEZONE
    try:
        result = await session.execute(
            text('SELECT timezone FROM public.companies WHERE id = :cid LIMIT 1'),
            {"cid": company_id},
        )
        row = result.fetchone()
        if row and row[0]:
            tz_name = str(row[0]).strip() or DEFAULT_COMPANY_TIMEZONE
    except Exception as exc:
        logger.debug("company_timezone_fetch_failed", company_id=company_id, error=str(exc))

    _TZ_CACHE[company_id] = (tz_name, _now_epoch() + _TZ_TTL_SECONDS)
    return tz_name
