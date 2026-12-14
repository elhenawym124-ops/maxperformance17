"""Per-key usage, cost ($), billing source, and balance tracking.

Persists real provider-reported cost/tokens (such as OpenCode's ``usage.cost``
and ``usage.opencode.billing_source``) into ``public.ai_keys.usage`` JSON and
``ai.ai_usage_events`` without adding any schema migrations.
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from typing import Any

import structlog

logger = structlog.get_logger(__name__)


def parse_key_usage(raw_usage: str | None) -> dict[str, Any]:
    data: dict[str, Any] = {}
    if raw_usage:
        try:
            parsed = json.loads(raw_usage)
            if isinstance(parsed, dict):
                data = parsed
        except Exception:
            data = {}

    requests = int(data.get("requests") or 0)
    input_tokens = int(data.get("input_tokens") or 0)
    output_tokens = int(data.get("output_tokens") or 0)
    cached_tokens = int(data.get("cached_tokens") or 0)
    total_tokens = int(data.get("total_tokens") or (input_tokens + output_tokens))
    total_cost_usd = round(float(data.get("total_cost_usd") or 0.0), 8)
    last_cost_usd = (
        round(float(data["last_cost_usd"]), 8)
        if isinstance(data.get("last_cost_usd"), (int, float))
        else None
    )
    initial_balance_usd = (
        round(float(data["initial_balance_usd"]), 4)
        if isinstance(data.get("initial_balance_usd"), (int, float))
        else None
    )
    remaining_balance_usd = (
        round(max(initial_balance_usd - total_cost_usd, 0.0), 6)
        if initial_balance_usd is not None
        else None
    )

    return {
        "requests": requests,
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": total_tokens,
        "cached_tokens": cached_tokens,
        "total_cost_usd": total_cost_usd,
        "last_cost_usd": last_cost_usd,
        "billing_source": data.get("billing_source"),
        "initial_balance_usd": initial_balance_usd,
        "remaining_balance_usd": remaining_balance_usd,
        "last_model": data.get("last_model"),
        "last_used_at": data.get("last_used_at"),
    }


def extract_usage_metrics(usage: dict[str, Any] | None) -> dict[str, Any]:
    u = usage if isinstance(usage, dict) else {}
    oc = u.get("opencode") if isinstance(u.get("opencode"), dict) else {}
    oc_tokens = oc.get("tokens") if isinstance(oc.get("tokens"), dict) else {}

    input_tokens = int(u.get("prompt_tokens") or u.get("input_tokens") or oc_tokens.get("input") or 0)
    output_tokens = int(u.get("completion_tokens") or u.get("output_tokens") or oc_tokens.get("output") or 0)
    total_tokens = int(u.get("total_tokens") or (input_tokens + output_tokens))
    cached_tokens = int(
        u.get("prompt_cache_hit_tokens")
        or (u.get("prompt_tokens_details") or {}).get("cached_tokens")
        or oc_tokens.get("cache_read")
        or 0
    )

    raw_cost = u.get("cost")
    if raw_cost is None and isinstance(oc.get("list_cost"), (int, float)):
        raw_cost = oc.get("list_cost")
    cost_usd = (
        round(float(raw_cost), 8)
        if isinstance(raw_cost, (int, float)) and not isinstance(raw_cost, bool) and raw_cost >= 0
        else None
    )
    billing_source = oc.get("billing_source") or u.get("billing_source")

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": total_tokens,
        "cached_tokens": cached_tokens,
        "cost_usd": cost_usd,
        "billing_source": str(billing_source) if billing_source else None,
    }


def merge_balance_settings(
    raw_usage: str | None,
    *,
    initial_balance_usd: float | None = None,
    reset_usage_cost: bool = False,
) -> str:
    try:
        data = json.loads(raw_usage) if raw_usage else {}
        if not isinstance(data, dict):
            data = {}
    except Exception:
        data = {}

    if initial_balance_usd is not None:
        data["initial_balance_usd"] = round(max(float(initial_balance_usd), 0.0), 4)
    if reset_usage_cost:
        data["total_cost_usd"] = 0.0
        data["requests"] = 0
        data["input_tokens"] = 0
        data["output_tokens"] = 0
        data["total_tokens"] = 0
        data["cached_tokens"] = 0
    return json.dumps(data)


async def record_key_usage_to_db(
    *,
    key_id: str | None,
    provider: str,
    model: str,
    usage: dict[str, Any] | None,
    latency_ms: int = 0,
    company_id: str | None = None,
) -> None:
    """Persist per-call cost/tokens onto ``public.ai_keys.usage`` + ``ai.ai_usage_events``."""
    if not key_id:
        return

    metrics = extract_usage_metrics(usage)
    now_iso = datetime.now(UTC).isoformat()

    try:
        from sqlalchemy import select
        from src.db.models.provider import AiKey
        from src.db.models.usage import AiUsageEvent
        from src.db.session import async_session

        if async_session is None:
            return

        async with async_session() as db:
            res = await db.execute(select(AiKey).where(AiKey.id == key_id))
            key_row = res.scalar_one_or_none()
            if key_row is not None:
                try:
                    data = json.loads(key_row.usage) if key_row.usage else {}
                    if not isinstance(data, dict):
                        data = {}
                except Exception:
                    data = {}

                data["requests"] = int(data.get("requests") or 0) + 1
                data["input_tokens"] = int(data.get("input_tokens") or 0) + metrics["input_tokens"]
                data["output_tokens"] = int(data.get("output_tokens") or 0) + metrics["output_tokens"]
                data["total_tokens"] = int(data.get("total_tokens") or 0) + metrics["total_tokens"]
                data["cached_tokens"] = int(data.get("cached_tokens") or 0) + metrics["cached_tokens"]
                if metrics["cost_usd"] is not None:
                    data["total_cost_usd"] = round(
                        float(data.get("total_cost_usd") or 0.0) + metrics["cost_usd"],
                        8,
                    )
                    data["last_cost_usd"] = metrics["cost_usd"]
                if metrics["billing_source"]:
                    data["billing_source"] = metrics["billing_source"]
                data["last_model"] = model
                data["last_used_at"] = now_iso

                key_row.usage = json.dumps(data)
                key_row.current_usage = int(key_row.current_usage or 0) + 1

            db.add(
                AiUsageEvent(
                    id=uuid.uuid4(),
                    request_id=f"llm_{uuid.uuid4().hex[:20]}",
                    provider=provider.upper(),
                    model=model,
                    key_source=f"db:{key_id}",
                    status="success",
                    error_code=None,
                    input_tokens=metrics["input_tokens"],
                    output_tokens=metrics["output_tokens"],
                    total_tokens=metrics["total_tokens"],
                    cost_usd=metrics["cost_usd"],
                    cost_source="provider" if metrics["cost_usd"] is not None else None,
                    latency_ms=max(int(latency_ms or 0), 0),
                    fallback_used=False,
                    fallback_reason=None,
                    company_id=company_id,
                    event_metadata={
                        "key_id": key_id,
                        "billing_source": metrics["billing_source"],
                        "cached_tokens": metrics["cached_tokens"],
                    },
                )
            )
            await db.commit()
    except Exception as exc:
        logger.warning("key_usage_persist_failed", key_id=key_id, error=str(exc)[:180])
