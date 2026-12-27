from __future__ import annotations

import time

import structlog

logger = structlog.get_logger(__name__)

# Provider -> (apiKey, expires_at_monotonic) with 5-minute TTL
_CACHE_TTL_SECONDS = 300.0
_cache: dict[str, tuple[str, float]] = {}

# These helpers do not know which company is asking, so they only ever return the
# platform's own keys. A key a company added for itself is picked with its owner
# checked in ModelManager.
_PLATFORM_KEYS_ONLY = """AND ("keyType"::text = 'CENTRAL' OR "companyId" IS NULL) """


def invalidate_key_cache(provider: str | None = None) -> None:
    """Evict cached API key(s) so rotated/disabled keys take effect immediately."""
    if provider:
        _cache.pop(provider.upper(), None)
    else:
        _cache.clear()


def _get_cached_key(provider_upper: str) -> str | None:
    entry = _cache.get(provider_upper)
    if not entry:
        return None
    if isinstance(entry, tuple):
        key_val, exp = entry
        if time.monotonic() < exp:
            return key_val
        _cache.pop(provider_upper, None)
        return None
    # Backward compat if tests inject raw string into _cache directly
    return str(entry)


async def get_active_key(provider: str = "GOOGLE") -> str | None:
    """Return the platform's active API key for a provider from the DB (ai_keys table).

    This is the DB-first source of truth for API keys. Environment variables
    are intentionally not consulted here.
    """
    from src.db.session import async_session
    from sqlalchemy import text

    prov = provider.upper()
    cached = _get_cached_key(prov)
    if cached:
        return cached

    if async_session is None:
        logger.warning("key_resolver.db_uninitialized", provider=provider)
        return None

    try:
        async with async_session() as db:
            row = await db.execute(
                text(
                    'SELECT "apiKey" FROM public.ai_keys '
                    'WHERE provider::text = :provider AND "isActive" = true '
                    f"{_PLATFORM_KEYS_ONLY}"
                    'ORDER BY priority ASC, "createdAt" ASC LIMIT 1'
                ),
                {"provider": prov},
            )
            result = row.fetchone()
            if result and result[0]:
                _cache[prov] = (result[0], time.monotonic() + _CACHE_TTL_SECONDS)
                return result[0]
    except Exception as exc:
        logger.warning("key_resolver.db_fetch_failed", provider=provider, error=str(exc)[:120])
        return _get_cached_key(prov)

    return None


async def get_active_keys(provider: str = "GOOGLE") -> list[str]:
    """Return all of the platform's active API keys for a provider in priority order."""
    from src.db.session import async_session
    from sqlalchemy import text

    prov = provider.upper()
    if async_session is None:
        cached = _get_cached_key(prov)
        return [cached] if cached else []

    try:
        async with async_session() as db:
            rows = (
                await db.execute(
                    text(
                        'SELECT "apiKey" FROM public.ai_keys '
                        'WHERE provider::text = :provider AND "isActive" = true '
                        f"{_PLATFORM_KEYS_ONLY}"
                        'ORDER BY priority ASC, "createdAt" ASC'
                    ),
                    {"provider": prov},
                )
            ).fetchall()
            keys = [str(r[0]).strip() for r in rows if r and r[0] and str(r[0]).strip()]
            if keys:
                _cache[prov] = (keys[0], time.monotonic() + _CACHE_TTL_SECONDS)
            return keys
    except Exception as exc:
        logger.warning("key_resolver.db_fetch_all_failed", provider=provider, error=str(exc)[:120])
        cached = _get_cached_key(prov)
        return [cached] if cached else []


def get_active_key_sync(provider: str = "GOOGLE") -> str | None:
    """Sync variant for callers that cannot await (psycopg2 direct read)."""
    import psycopg2
    from urllib.parse import urlparse

    from src.config import get_settings

    prov = provider.upper()
    cached = _get_cached_key(prov)
    if cached:
        return cached

    settings = get_settings()
    url = settings.database_url.replace("+asyncpg", "")
    parsed = urlparse(url)

    try:
        conn = psycopg2.connect(
            host=parsed.hostname,
            port=parsed.port or 5432,
            user=parsed.username,
            password=parsed.password,
            dbname=parsed.path.lstrip("/"),
            connect_timeout=5,
        )
        try:
            cur = conn.cursor()
            cur.execute(
                'SELECT "apiKey" FROM public.ai_keys '
                'WHERE provider::text = %s AND "isActive" = true '
                f"{_PLATFORM_KEYS_ONLY}"
                'ORDER BY priority ASC, "createdAt" ASC LIMIT 1',
                (prov,),
            )
            row = cur.fetchone()
            cur.close()
            if row and row[0]:
                _cache[prov] = (row[0], time.monotonic() + _CACHE_TTL_SECONDS)
                return row[0]
        finally:
            conn.close()
    except Exception as exc:
        logger.warning("key_resolver.sync_fetch_failed", provider=provider, error=str(exc)[:120])
        return _get_cached_key(prov)

    return None
