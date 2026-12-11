"""Tenant app activation scope — one cache for every app-bound capability.

The source of truth is the backend ``GET /api/v1/my-apps`` list (CompanyApp +
installation validity). Capabilities, skills and tools that declare an
``app_slug`` are only visible/executable when that app is active for the
company.

Cached per company for 60 seconds. Install/uninstall events invalidate the
entry explicitly; the short TTL is only a safety net for missed events.
``None`` means the lookup failed — callers that gate access must treat it as
"no app is active" (fail-closed).
"""

from __future__ import annotations

import time

import structlog

logger = structlog.get_logger(__name__)

_APPS_TTL_SECONDS = 60.0

# company_id -> (active slugs | None, expiry)
_cache: dict[str, tuple[set[str] | None, float]] = {}


def invalidate_company_apps(company_id: str | None = None) -> None:
    """Drop the cached activation list for one company, or all companies."""
    if company_id:
        _cache.pop(str(company_id), None)
    else:
        _cache.clear()


async def get_company_app_slugs(company_id: str) -> set[str] | None:
    """Active app slugs for the tenant, or None when the lookup failed."""
    if not company_id:
        return set()

    now = time.monotonic()
    cached = _cache.get(company_id)
    if cached and cached[1] > now:
        return cached[0]

    try:
        from src.tools.backend_client import get_backend_client
        from src.tools.capability_policy import active_app_slugs_from

        apps = await get_backend_client().list_company_apps(company_id)
        slugs = active_app_slugs_from(apps)
    except Exception as exc:
        logger.warning("company_apps_lookup_failed", company_id=company_id, error=str(exc))
        return None

    _cache[company_id] = (slugs, now + _APPS_TTL_SECONDS)
    return slugs


async def is_app_active(company_id: str, app_slug: str | None) -> bool:
    """True when the app is active for the company. Unknown lookup = False."""
    if not app_slug:
        return True
    if not company_id:
        return False
    slugs = await get_company_app_slugs(company_id)
    return slugs is not None and str(app_slug).strip().lower() in slugs


def cached_company_app_slugs(company_id: str) -> set[str] | None:
    """Last known activation list without a network call (sync call sites)."""
    cached = _cache.get(company_id)
    if not cached:
        return None
    return cached[0]
