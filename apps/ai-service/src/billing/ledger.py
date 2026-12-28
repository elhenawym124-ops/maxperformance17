"""
@module billing.ledger
@description What each agent has spent today, against the daily budget in its contract.
"""

from __future__ import annotations

import asyncio
import json
import secrets
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import structlog

logger = structlog.get_logger(__name__)

PREFIX = "provider_budget"
BUDGET_EXCEEDED_NOTIFICATION_TYPE = "BUDGET_EXCEEDED"


def get_model_cost(model: str) -> dict[str, float]:
    """Get cost per token for model. Simplified version - in production, load from config."""
    FALLBACK_COST = {"input": 0.00001, "output": 0.00003}
    MODEL_COSTS = {
        "gemini-2.5-flash": {"input": 0.000075, "output": 0.0003},
        "gemini-2.5-pro": {"input": 0.00125, "output": 0.005},
        "claude-sonnet-4-6": {"input": 0.003, "output": 0.015},
        "claude-3-5-sonnet": {"input": 0.003, "output": 0.015},
        "gpt-4o": {"input": 0.005, "output": 0.015},
        "gpt-4o-mini": {"input": 0.00015, "output": 0.0006},
        "deepseek-flash": {"input": 0.00000015, "cache_input": 0.000000003, "output": 0.0000006},
        "deepseek-v4-flash": {"input": 0.00000015, "cache_input": 0.000000003, "output": 0.0000006},
        "deepseek-v4-pro": {"input": 0.00000015, "cache_input": 0.000000003, "output": 0.0000006},
        "openai/gpt-oss-120b": {"input": 0.00000015, "cache_input": 0.000000075, "output": 0.0000006},
        "openai/gpt-oss-20b": {"input": 0.000000075, "cache_input": 0.0000000375, "output": 0.0000003},
    }
    return MODEL_COSTS.get(model, FALLBACK_COST)


@dataclass
class BudgetIdentity:
    provider: str
    model: str
    key_id: str
    hash: str
    raw: str


@dataclass
class WindowKeys:
    minute: str
    day: str
    minute_bucket: int
    day_bucket: str
    minute_reset_at: int
    day_reset_at: int


class LocalCache:
    """Simple in-memory cache with TTL."""

    def __init__(self) -> None:
        self._cache: dict[str, dict[str, Any]] = {}

    def get(self, key: str) -> Any | None:
        cached = self._cache.get(key)
        if not cached:
            return None
        if cached.get("expires_at") and cached["expires_at"] <= time.time() * 1000:
            del self._cache[key]
            return None
        return cached.get("value")

    def set(self, key: str, value: Any, ttl_seconds: int) -> bool:
        self._cache[key] = {
            "value": value,
            "expires_at": time.time() * 1000 + ttl_seconds * 1000,
        }
        return True

    def clear(self) -> None:
        self._cache.clear()


class BudgetLedgerService:
    """Counts what an agent spends in a day and says when its budget is used up."""

    def __init__(self) -> None:
        self._local_cache = LocalCache()
        self._redis_client = None
        self._agent_local_lock: asyncio.Lock | None = None
        self._log = logger

    def _get_redis(self) -> Any | None:
        """Get Redis client if available."""
        if self._redis_client is None:
            try:
                from src.services.redis_client import redis_client
                self._redis_client = redis_client
            except Exception:
                pass
        return self._redis_client

    def _get_window_keys(self, identity: BudgetIdentity, now_ms: int | None = None) -> WindowKeys:
        """Generate Redis keys for usage windows."""
        now = now_ms or int(time.time() * 1000)
        minute_bucket = now // 60000
        day_bucket = datetime.fromtimestamp(now / 1000, tz=UTC).strftime("%Y-%m-%d")
        minute_key = f"{PREFIX}:usage:{identity.hash}:minute:{minute_bucket}"
        day_key = f"{PREFIX}:usage:{identity.hash}:day:{day_bucket}"
        return WindowKeys(
            minute=minute_key,
            day=day_key,
            minute_bucket=minute_bucket,
            day_bucket=day_bucket,
            minute_reset_at=(minute_bucket + 1) * 60000,
            day_reset_at=int(
                datetime.fromisoformat(f"{day_bucket}T00:00:00.000Z").timestamp() * 1000
                + 24 * 60 * 60 * 1000
            ),
        )

    async def _read_cache(self, key: str) -> dict[str, Any] | None:
        """Read value from Redis or local cache."""
        redis = self._get_redis()
        if redis and redis.available:
            try:
                value = await redis.get(key)
                if value and isinstance(value, str):
                    import json
                    return json.loads(value)
                return value
            except Exception as exc:
                self._log.warning("redis read failed", key=key, error=str(exc))

        return self._local_cache.get(key)

    async def _write_cache(self, key: str, value: Any, ttl_seconds: int) -> bool:
        """Write value to Redis or local cache."""
        ttl = max(1, int(ttl_seconds or 60))
        redis = self._get_redis()
        if redis and redis.available:
            try:
                import json
                await redis.set(key, json.dumps(value), ttl=ttl)
                return True
            except Exception as exc:
                self._log.warning("redis write failed", key=key, error=str(exc))

        self._local_cache.set(key, value, ttl)
        return True

    # ── Per-agent daily budget (contract budget.dailyUsd) ──────────────

    def _agent_day_key(
        self, company_id: str, agent_role: str, now_ms: int | None = None
    ) -> tuple[str, int]:
        now = int(now_ms or time.time() * 1000)
        windows = self._get_window_keys(
            BudgetIdentity(provider="", model="", key_id="", hash=f"agent:{company_id}:{agent_role}", raw=""),
            now,
        )
        key = f"{PREFIX}:agent:{company_id}:{agent_role}:day:{windows.day_bucket}"
        ttl_seconds = max(60, int((windows.day_reset_at - now) / 1000) + 60)
        return key, ttl_seconds

    async def read_agent_daily_spend(
        self, company_id: str, agent_role: str, now_ms: int | None = None
    ) -> float:
        key, _ = self._agent_day_key(company_id, agent_role, now_ms)
        raw = await self._read_cache(key)
        return round(float((raw or {}).get("cost") or 0.0), 6)

    async def check_agent_daily_budget(
        self,
        company_id: str,
        agent_role: str,
        daily_usd_limit: Any = None,
        now_ms: int | None = None,
    ) -> dict[str, Any]:
        """Gate an agent run on its contract budget (``budget.dailyUsd``).

        Fail-open when no limit is declared or inputs are missing; deny with
        a merchant-facing Arabic reason when the day's spend reached the cap.
        """
        if not company_id or not agent_role or daily_usd_limit in (None, "", 0, "0"):
            return {"allowed": True}
        try:
            limit = float(daily_usd_limit)
        except (TypeError, ValueError):
            return {"allowed": True}
        if limit <= 0:
            return {"allowed": True}
        spent = await self.read_agent_daily_spend(company_id, agent_role, now_ms)
        if spent >= limit:
            return {
                "allowed": False,
                "reason": "AGENT_DAILY_BUDGET_EXCEEDED",
                "limit": limit,
                "spent": round(spent, 4),
            }
        return {"allowed": True, "limit": limit, "spent": round(spent, 4)}

    async def notify_agent_budget_exhausted(
        self,
        company_id: str,
        agent_role: str,
        *,
        limit: Any = None,
        spent: Any = None,
        now_ms: int | None = None,
    ) -> None:
        """Record a cap event when an agent hits its contract daily cap — once per agent-day.

        Writes to ``public.ai_notifications`` (Prisma ``AiNotification``): camelCase
        columns, and ``id`` / ``updatedAt`` have no DB default because Prisma fills
        them client-side. No dashboard list reads ``BUDGET_EXCEEDED`` rows yet, so
        this is the durable record, not a merchant-facing alert.
        """
        try:
            key, ttl = self._agent_day_key(company_id, agent_role, now_ms)
            lock_key = f"{key}:notified"
            if await self._read_cache(lock_key):
                return

            from src.db import session as db_session

            factory = getattr(db_session, "async_session", None)
            if factory is not None:
                from sqlalchemy import text

                async with factory() as db:
                    await db.execute(
                        text("""
                            INSERT INTO public.ai_notifications
                            (id, "companyId", type, severity, title, message, metadata, "createdAt", "updatedAt")
                            VALUES (:id, :company_id, :type, :severity, :title, :message, :metadata,
                                    NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC')
                        """),
                        {
                            "id": f"bud_{secrets.token_urlsafe(16)}",
                            "company_id": company_id,
                            "type": BUDGET_EXCEEDED_NOTIFICATION_TYPE,
                            "severity": "high",
                            "title": "وكيل وصل للحد اليومي لميزانيته",
                            "message": (
                                f"توقف الوكيل اليوم بعد ما وصل الحد اليومي لميزانيته ({limit}$). "
                                "يكمّل أول اليوم الجديد."
                            ),
                            "metadata": json.dumps({
                                "reason": "AGENT_DAILY_BUDGET_EXCEEDED",
                                "agentRole": agent_role,
                                "limit": limit,
                                "current": spent,
                            }),
                        },
                    )
                    await db.commit()

            await self._write_cache(lock_key, True, ttl)
            self._log.info("agent budget notification recorded", company_id=company_id, agent_role=agent_role)
        except Exception as exc:
            self._log.warning("agent budget notification failed", company_id=company_id, error=str(exc))

    async def record_agent_spend(
        self,
        company_id: str,
        agent_role: str,
        cost_usd: float,
        now_ms: int | None = None,
    ) -> None:
        """Add estimated spend to the agent-day counter, atomically per key:
        a short distributed lock serializes Redis writers; an in-process
        ``asyncio.Lock`` serializes the local fallback (single-service mode).
        """
        if not company_id or not agent_role:
            return
        try:
            cost = float(cost_usd)
        except (TypeError, ValueError):
            return
        if cost <= 0:
            return
        key, ttl = self._agent_day_key(company_id, agent_role, now_ms)

        async def _merge() -> None:
            current = await self._read_cache(key) or {}
            merged = {
                "cost": round(float(current.get("cost") or 0.0) + cost, 6),
                "requests": int(current.get("requests") or 0) + 1,
            }
            await self._write_cache(key, merged, ttl)

        redis = self._get_redis()
        if redis and redis.available:
            lock_key = f"{key}:lock"
            if await redis.acquire_lock(lock_key, ttl=5):
                try:
                    await _merge()
                finally:
                    await redis.release_lock(lock_key)
            else:
                self._log.warning("agent spend lock busy — sample dropped", key=key)
            return

        if self._agent_local_lock is None:
            self._agent_local_lock = asyncio.Lock()
        async with self._agent_local_lock:
            await _merge()

    def reset_for_tests(self) -> None:
        """Clear local cache (for testing)."""
        self._local_cache.clear()


budget_ledger = BudgetLedgerService()
