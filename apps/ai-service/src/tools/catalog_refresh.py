"""On-demand capability refresh after an app install.

The hourly drift loop already discovers new backend routes; this module makes
the same pass run immediately when a tenant installs an app, so its tools are
visible in the catalog without waiting for the next cycle or restarting the
service.

Runs in a FastAPI background task: install responses stay fast, and concurrent
installs share one refresh (the manifest pass is global, not per tenant).
"""

from __future__ import annotations

import asyncio
from typing import Any

import structlog

import src.db.session as _db_mod

logger = structlog.get_logger(__name__)

_refresh_lock: asyncio.Lock | None = None


def _lock() -> asyncio.Lock:
    global _refresh_lock
    if _refresh_lock is None:
        _refresh_lock = asyncio.Lock()
    return _refresh_lock


async def refresh_catalog(force_manifest: bool = True) -> dict[str, Any]:
    """Diff the backend manifest into ai.agent_tool_catalog and re-register."""
    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database not configured"}

    from src.tools.catalog import register_catalog_tools
    from src.tools.drift import fetch_capability_manifest, run_drift_check

    async with _lock(), sf() as session:
        try:
            manifest = await fetch_capability_manifest(force=force_manifest)
            drift = await run_drift_check(session, manifest=manifest)
            registered = await register_catalog_tools(session)
            return {"success": True, "drift": drift, "registry": registered}
        except Exception as exc:
            logger.warning("catalog_refresh_failed", error=str(exc))
            return {"success": False, "error": str(exc)}
