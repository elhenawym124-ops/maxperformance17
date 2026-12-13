"""Per-company web policy + in-process rate/daily guards.

Policy lives in `ai_settings.modelSettings` JSON under the "web" key, so no
migration is needed and every agent of a company inherits the same rules:

    {"web": {"enabled": true, "maxUrlsPerMessage": 2, "dailyFetchCap": 200,
             "allowDomains": ["python.org"], "denyDomains": ["competitor.com"]}}

Defaults are safe: enabled, 2 URLs per message, 200 fetches/day/company, any
public domain.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import structlog

logger = structlog.get_logger(__name__)

DEFAULT_MAX_URLS_PER_MESSAGE = 2
DEFAULT_DAILY_FETCH_CAP = 200
DEFAULT_RATE_PER_MINUTE = 20
_POLICY_TTL_SECONDS = 60


@dataclass
class WebPolicy:
    enabled: bool = True
    max_urls_per_message: int = DEFAULT_MAX_URLS_PER_MESSAGE
    daily_fetch_cap: int = DEFAULT_DAILY_FETCH_CAP
    rate_per_minute: int = DEFAULT_RATE_PER_MINUTE
    allow_domains: set[str] = field(default_factory=set)
    deny_domains: set[str] = field(default_factory=set)

    @classmethod
    def from_dict(cls, raw: Any) -> WebPolicy:
        if not isinstance(raw, dict):
            return cls()
        return cls(
            enabled=bool(raw.get("enabled", True)),
            max_urls_per_message=max(0, int(raw.get("maxUrlsPerMessage", DEFAULT_MAX_URLS_PER_MESSAGE) or 0)),
            daily_fetch_cap=max(0, int(raw.get("dailyFetchCap", DEFAULT_DAILY_FETCH_CAP) or 0)),
            rate_per_minute=max(1, int(raw.get("ratePerMinute", DEFAULT_RATE_PER_MINUTE) or 1)),
            allow_domains={str(d).strip().lower() for d in (raw.get("allowDomains") or []) if str(d).strip()},
            deny_domains={str(d).strip().lower() for d in (raw.get("denyDomains") or []) if str(d).strip()},
        )


# company_id -> (expires_at, WebPolicy)
_policy_cache: dict[str, tuple[float, WebPolicy]] = {}
# company_id -> list[monotonic timestamps]
_minute_hits: dict[str, list[float]] = {}
# (company_id, yyyy-mm-dd) -> count
_daily_counts: dict[tuple[str, str], int] = {}


def _cache_key(company_id: str | None) -> str:
    return company_id or "CENTRAL"


async def load_web_policy(company_id: str | None, session: Any = None) -> WebPolicy:
    """Read the tenant's web policy; never raises (falls back to defaults)."""
    key = _cache_key(company_id)
    cached = _policy_cache.get(key)
    if cached and time.monotonic() < cached[0]:
        return cached[1]

    policy = WebPolicy()
    try:
        if company_id:
            from sqlalchemy import text

            async def _read(sess: Any) -> str | None:
                row = await sess.execute(
                    text('SELECT "modelSettings" FROM ai.ai_settings WHERE "companyId" = :cid LIMIT 1'),
                    {"cid": company_id},
                )
                result = row.fetchone()
                return result[0] if result else None

            raw_settings: str | None = None
            if session is not None:
                raw_settings = await _read(session)
            else:
                from src.db.session import async_session

                if async_session is not None:
                    async with async_session() as sess:
                        raw_settings = await _read(sess)

            if raw_settings:
                parsed = json.loads(raw_settings) if isinstance(raw_settings, str) else raw_settings
                if isinstance(parsed, dict):
                    policy = WebPolicy.from_dict(parsed.get("web"))
    except Exception as exc:
        logger.warning("web_policy_load_failed", company_id=company_id, error=str(exc)[:120])

    _policy_cache[key] = (time.monotonic() + _POLICY_TTL_SECONDS, policy)
    return policy


def _today() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%d")


def check_quota(company_id: str | None, policy: WebPolicy) -> str | None:
    """Return an error code when the tenant is out of budget, else None."""
    key = _cache_key(company_id)
    now = time.monotonic()
    hits = [t for t in _minute_hits.get(key, []) if now - t < 60.0]
    _minute_hits[key] = hits
    if len(hits) >= policy.rate_per_minute:
        return "RATE_LIMITED"
    day_key = (key, _today())
    if policy.daily_fetch_cap and _daily_counts.get(day_key, 0) >= policy.daily_fetch_cap:
        return "DAILY_CAP_REACHED"
    return None


def note_fetch(company_id: str | None) -> None:
    key = _cache_key(company_id)
    _minute_hits.setdefault(key, []).append(time.monotonic())
    day_key = (key, _today())
    _daily_counts[day_key] = _daily_counts.get(day_key, 0) + 1


def reset_web_limits() -> None:
    """Test hook: clear rate/daily counters and the policy cache."""
    _policy_cache.clear()
    _minute_hits.clear()
    _daily_counts.clear()
