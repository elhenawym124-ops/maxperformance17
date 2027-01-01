"""Per-key usage, cost ($), OpenCode Go allowance/reset tracking, and proactive alerts.

Persists real provider-reported cost/tokens/allowance/rate-limit windows into
``public.ai_keys.usage`` JSON and ``ai.ai_usage_events`` (zero schema migrations),
and emits deduplicated quota warnings before keys exhaust.
"""

from __future__ import annotations

import ipaddress
import json
import os
import socket
import time
import uuid
from contextvars import ContextVar
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlparse

import httpx
import structlog

logger = structlog.get_logger(__name__)

_ALERT_DEDUPE_SECONDS = 1800.0
_alert_last_sent: dict[str, float] = {}
current_agent_id: ContextVar[str | None] = ContextVar("current_agent_id", default=None)

_WINDOW_AR: dict[str, str] = {
    "5h": "حد الـ 5 ساعات",
    "5-hour": "حد الـ 5 ساعات",
    "weekly": "الحد الأسبوعي",
    "monthly": "الحد الشهري",
    "balance": "نفاد الرصيد",
    "subscription": "انتهاء الاشتراك",
    "forbidden": "رفض الصلاحية (403)",
}


def validate_provider_base_url(base_url: str | None, provider: str) -> str | None:
    """Validate and normalize a provider Base URL, blocking SSRF to internal/metadata IPs."""
    raw = (base_url or "").strip()
    if not raw:
        return None
    parsed = urlparse(raw)
    prov = (provider or "").strip().upper()
    allowed_schemes = ("https", "http") if prov == "OLLAMA" else ("https",)
    if parsed.scheme.lower() not in allowed_schemes or not parsed.hostname:
        raise ValueError(f"Unsupported or invalid base_url scheme for provider '{prov}'")

    host = parsed.hostname.strip().lower()
    if host in ("metadata.google.internal", "metadata"):
        raise ValueError("Internal metadata hosts are not allowed in base_url")

    def _is_forbidden_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
        if ip_obj.is_link_local or ip_obj.is_multicast or ip_obj.is_unspecified:
            return True
        if prov == "OLLAMA":
            return False
        return ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_reserved

    try:
        ip_lit = ipaddress.ip_address(host)
    except ValueError:
        ip_lit = None

    if ip_lit is not None:
        if _is_forbidden_ip(ip_lit):
            raise ValueError(f"Forbidden internal/private IP in base_url: {host}")
    else:
        if prov != "OLLAMA" and host in ("localhost", "localhost.localdomain"):
            raise ValueError("Localhost base_url is not allowed for cloud providers")
        try:
            infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
            for info in infos:
                addr = info[4][0].split("%", 1)[0]
                if _is_forbidden_ip(ipaddress.ip_address(addr)):
                    raise ValueError(f"base_url host resolves to forbidden internal IP: {addr}")
        except socket.gaierror:
            # Allow offline unit tests with synthetic hostnames when DNS is unavailable
            pass

    return raw.rstrip("/")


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
    total_allowance_usd = round(float(data.get("total_allowance_usd") or 0.0), 8)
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

    resets_at_raw = data.get("rate_limit_resets_at")
    rate_limit_active = False
    retry_after_s: int | None = None
    if isinstance(resets_at_raw, str) and resets_at_raw:
        try:
            dt = datetime.fromisoformat(resets_at_raw.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=UTC)
            delta = (dt - datetime.now(UTC)).total_seconds()
            if delta > 0:
                rate_limit_active = True
                retry_after_s = int(delta)
        except Exception:
            pass

    return {
        "requests": requests,
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": total_tokens,
        "cached_tokens": cached_tokens,
        "total_cost_usd": total_cost_usd,
        "total_allowance_usd": total_allowance_usd,
        "last_cost_usd": last_cost_usd,
        "billing_source": data.get("billing_source"),
        "initial_balance_usd": initial_balance_usd,
        "remaining_balance_usd": remaining_balance_usd,
        "last_model": data.get("last_model"),
        "last_used_at": data.get("last_used_at"),
        "last_tested_at": data.get("last_tested_at"),
        "last_test_status": data.get("last_test_status"),
        "rate_limit_window": data.get("rate_limit_window") if rate_limit_active else None,
        "rate_limit_resets_at": resets_at_raw if rate_limit_active else None,
        "rate_limit_retry_after_s": retry_after_s,
        "rate_limit_message": data.get("rate_limit_message") if rate_limit_active else None,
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
    raw_allowance = oc.get("allowance")
    allowance_usd = (
        round(float(raw_allowance), 8)
        if isinstance(raw_allowance, (int, float)) and not isinstance(raw_allowance, bool) and raw_allowance >= 0
        else None
    )
    billing_source = oc.get("billing_source") or u.get("billing_source")

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": total_tokens,
        "cached_tokens": cached_tokens,
        "cost_usd": cost_usd,
        "allowance_usd": allowance_usd,
        "billing_source": str(billing_source) if billing_source else None,
    }


def parse_provider_rate_limit(exc: Exception) -> dict[str, Any] | None:
    """Extract window (5h/weekly/monthly), retry_after_s, and message from API errors."""
    status_code = getattr(exc, "status_code", None)
    resp = getattr(exc, "response", None)
    body = getattr(exc, "body", None)

    if status_code is None and resp is not None:
        status_code = getattr(resp, "status_code", None)
    if status_code not in (429, 402, 403):
        err_s = str(exc)
        low_s = err_s.lower()
        if "429" in err_s or "GoUsageLimitError" in err_s:
            status_code = 429
        elif "402" in err_s or "insufficient balance" in low_s or "payment required" in low_s:
            status_code = 402
        elif "403" in err_s and (
            "subscription" in low_s
            or "permission_error" in low_s
            or "forbidden" in low_s
            or "ended" in low_s
        ):
            status_code = 403
        else:
            return None

    retry_after_s: int | None = None
    if resp is not None and hasattr(resp, "headers"):
        raw_ra = resp.headers.get("retry-after") or resp.headers.get("Retry-After")
        if raw_ra:
            try:
                retry_after_s = max(int(float(raw_ra)), 1)
            except ValueError:
                retry_after_s = None

    if body is None and resp is not None:
        try:
            body = resp.json()
        except Exception:
            body = None

    limit_window: str | None = None
    message = str(exc)[:300]
    meta_reason = ""
    if isinstance(body, dict):
        meta = body.get("metadata") if isinstance(body.get("metadata"), dict) else {}
        err_obj = body.get("error") if isinstance(body.get("error"), dict) else {}
        if meta.get("limitName"):
            limit_window = str(meta["limitName"]).strip().lower()
        if meta.get("reason"):
            meta_reason = str(meta["reason"]).strip().lower()
        if err_obj.get("message"):
            message = str(err_obj["message"])[:300]

    if not limit_window:
        low = message.lower()
        if "monthly" in low:
            limit_window = "monthly"
        elif "weekly" in low:
            limit_window = "weekly"
        elif "5h" in low or "5-hour" in low or "5 hour" in low:
            limit_window = "5h"
        elif status_code == 402:
            limit_window = "balance"
        elif status_code == 403:
            limit_window = (
                "subscription"
                if ("subscription" in low or meta_reason == "ended" or "ended" in low)
                else "forbidden"
            )

    if retry_after_s is None:
        if status_code == 403:
            retry_after_s = 3600
        elif status_code == 402:
            retry_after_s = 600
        else:
            retry_after_s = 300

    resets_at = (datetime.now(UTC) + timedelta(seconds=retry_after_s)).isoformat()
    return {
        "status_code": status_code,
        "limit_window": limit_window,
        "retry_after_s": retry_after_s,
        "resets_at": resets_at,
        "message": message,
    }


def clear_rate_limit_marker(raw_usage: str | None) -> str:
    """Remove persisted rate-limit markers from ``AiKey.usage`` JSON."""
    try:
        data = json.loads(raw_usage) if raw_usage else {}
        if not isinstance(data, dict):
            data = {}
    except Exception:
        data = {}
    data.pop("rate_limit_window", None)
    data.pop("rate_limit_resets_at", None)
    data.pop("rate_limit_message", None)
    return json.dumps(data)


def merge_test_result(
    raw_usage: str | None,
    *,
    status: str,
    tested_at_iso: str,
) -> str:
    """Persist ``last_tested_at`` and ``last_test_status`` inside ``AiKey.usage`` JSON."""
    try:
        data = json.loads(raw_usage) if raw_usage else {}
        if not isinstance(data, dict):
            data = {}
    except Exception:
        data = {}
    data["last_tested_at"] = tested_at_iso
    data["last_test_status"] = status
    return json.dumps(data)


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
        data["total_allowance_usd"] = 0.0
        data["requests"] = 0
        data["input_tokens"] = 0
        data["output_tokens"] = 0
        data["total_tokens"] = 0
        data["cached_tokens"] = 0
        data.pop("rate_limit_window", None)
        data.pop("rate_limit_resets_at", None)
        data.pop("rate_limit_message", None)
    return json.dumps(data)


async def emit_quota_alert(
    *,
    dedupe_key: str,
    severity: str,
    title: str,
    message: str,
    metadata: dict[str, Any] | None = None,
) -> None:
    """Emit a deduplicated proactive alert to ``public.ai_notifications`` + optional Telegram."""
    deduped = False
    try:
        from src.services.redis_client import redis_client
        if not redis_client.available:
            await redis_client.connect()
        if redis_client.available and redis_client._client is not None:
            ok_nx = await redis_client._client.set(
                f"mm:alert:{dedupe_key}", "1", nx=True, ex=int(_ALERT_DEDUPE_SECONDS)
            )
            if not ok_nx:
                return
            deduped = True
    except Exception:
        deduped = False

    if not deduped:
        now = time.monotonic()
        if now - _alert_last_sent.get(dedupe_key, 0.0) < _ALERT_DEDUPE_SECONDS:
            return
        _alert_last_sent[dedupe_key] = now

    try:
        from sqlalchemy import text
        from src.db.session import async_session

        if async_session is not None:
            notif_id = f"ain_{uuid.uuid4().hex[:20]}"
            async with async_session() as db:
                await db.execute(
                    text(
                        'INSERT INTO public.ai_notifications '
                        '(id, "companyId", type, severity, title, message, metadata, "isRead", "createdAt", "updatedAt") '
                        'VALUES (:id, :cid, :type, :sev, :title, :msg, :meta, false, NOW(), NOW())'
                    ),
                    {
                        "id": notif_id,
                        "cid": "CENTRAL",
                        "type": "ai_key_quota",
                        "sev": severity,
                        "title": title[:200],
                        "msg": message[:1000],
                        "meta": json.dumps(metadata or {}, ensure_ascii=False),
                    },
                )
                await db.commit()
    except Exception as exc:
        logger.warning("quota_alert_db_failed", error=str(exc)[:160])

    # Optional Telegram push if configured in env
    tg_token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    tg_chat = (os.environ.get("TELEGRAM_ADMIN_CHAT_ID") or "").strip()
    if tg_token and tg_chat:
        try:
            async with httpx.AsyncClient(timeout=6.0, trust_env=False) as client:
                await client.post(
                    f"https://api.telegram.org/bot{tg_token}/sendMessage",
                    json={"chat_id": tg_chat, "text": f"⚠️ {title}\n{message}"},
                )
        except Exception as exc:
            logger.warning("quota_alert_telegram_failed", error=str(exc)[:120])


async def record_key_rate_limit_to_db(
    *,
    key_id: str | None,
    provider: str,
    info: dict[str, Any],
) -> None:
    """Persist exact rate-limit window + reset timestamp on ``AiKey.usage`` and emit alert."""
    if not key_id:
        return
    key_name = key_id
    remaining_healthy = 0
    try:
        from sqlalchemy import String, cast, select
        from src.db.models.provider import AiKey
        from src.db.session import async_session

        if async_session is None:
            return

        async with async_session() as db:
            res = await db.execute(select(AiKey).where(AiKey.id == key_id).with_for_update())
            key_row = res.scalar_one_or_none()
            if key_row is not None:
                key_name = key_row.name
                try:
                    data = json.loads(key_row.usage) if key_row.usage else {}
                    if not isinstance(data, dict):
                        data = {}
                except Exception:
                    data = {}
                data["rate_limit_window"] = info.get("limit_window")
                data["rate_limit_resets_at"] = info.get("resets_at")
                data["rate_limit_message"] = info.get("message")
                key_row.usage = json.dumps(data)
                await db.commit()

            all_res = await db.execute(
                select(AiKey).where(
                    cast(AiKey.provider, String) == provider.upper(),
                    AiKey.is_active.is_(True),
                )
            )
            for other in all_res.scalars().all():
                if other.id == key_id:
                    continue
                parsed_other = parse_key_usage(other.usage)
                if not parsed_other.get("rate_limit_resets_at"):
                    remaining_healthy += 1
    except Exception as exc:
        logger.warning("key_rate_limit_persist_failed", key_id=key_id, error=str(exc)[:160])

    win = str(info.get("limit_window") or "limit")
    win_ar = _WINDOW_AR.get(win, win)
    ra_s = int(info.get("retry_after_s") or 0)
    if ra_s >= 86400:
        eta = f"{round(ra_s / 86400, 1)} يوم"
    elif ra_s >= 3600:
        eta = f"{round(ra_s / 3600, 1)} ساعة"
    else:
        eta = f"{max(1, ra_s // 60)} دقيقة"

    severity = "high" if remaining_healthy == 0 else ("medium" if remaining_healthy == 1 else "low")
    await emit_quota_alert(
        dedupe_key=f"rl:{key_id}:{win}",
        severity=severity,
        title=f"مفتاح {key_name} ({provider}) وصل لـ {win_ar}",
        message=(
            f"يتجدد تلقائياً بعد {eta} ({info.get('resets_at')}). "
            f"المفاتيح الشغالة المتبقية لـ {provider}: {remaining_healthy}."
            + (" تم التبديل للـ Failover التلقائي." if remaining_healthy == 0 else "")
        ),
        metadata={
            "key_id": key_id,
            "key_name": key_name,
            "provider": provider,
            "limit_window": win,
            "resets_at": info.get("resets_at"),
            "remaining_healthy_keys": remaining_healthy,
        },
    )


async def record_key_failure_to_db(
    *,
    key_id: str | None,
    provider: str,
    model: str,
    error_code: str,
    latency_ms: int = 0,
    company_id: str | None = None,
    agent_id: str | None = None,
) -> None:
    """Record a failed provider call in ``ai.ai_usage_events`` so metrics reflect real error rates."""
    if not key_id:
        return
    eff_agent_id = agent_id or current_agent_id.get()
    meta: dict[str, Any] = {"key_id": key_id}
    if eff_agent_id:
        meta["agent_id"] = str(eff_agent_id)
    try:
        from src.db.models.usage import AiUsageEvent
        from src.db.session import async_session

        if async_session is None:
            return
        async with async_session() as db:
            db.add(
                AiUsageEvent(
                    id=uuid.uuid4(),
                    request_id=f"llm_{uuid.uuid4().hex[:20]}",
                    provider=provider.upper(),
                    model=model,
                    key_source=f"db:{key_id}",
                    status="failed",
                    error_code=str(error_code)[:40],
                    input_tokens=0,
                    output_tokens=0,
                    total_tokens=0,
                    cost_usd=None,
                    cost_source=None,
                    latency_ms=max(int(latency_ms or 0), 0),
                    fallback_used=False,
                    fallback_reason=None,
                    company_id=company_id,
                    agent_id=str(eff_agent_id)[:128] if eff_agent_id else None,
                    event_metadata=meta,
                )
            )
            await db.commit()
    except Exception as exc:
        logger.warning("key_failure_event_persist_failed", key_id=key_id, error=str(exc)[:160])


async def record_key_usage_to_db(
    *,
    key_id: str | None,
    provider: str,
    model: str,
    usage: dict[str, Any] | None,
    latency_ms: int = 0,
    company_id: str | None = None,
    agent_id: str | None = None,
) -> None:
    """Persist per-call cost/tokens/allowance onto ``public.ai_keys.usage`` + ``ai.ai_usage_events``."""
    if not key_id:
        return

    eff_agent_id = agent_id or current_agent_id.get()
    metrics = extract_usage_metrics(usage)
    now_iso = datetime.now(UTC).isoformat()
    key_name = key_id
    alert_payload: dict[str, Any] | None = None
    limit_reached = 0

    try:
        from sqlalchemy import select
        from src.db.models.provider import AiKey
        from src.db.models.usage import AiUsageEvent
        from src.db.session import async_session

        if async_session is None:
            return

        async with async_session() as db:
            res = await db.execute(select(AiKey).where(AiKey.id == key_id).with_for_update())
            key_row = res.scalar_one_or_none()
            if key_row is not None:
                key_name = key_row.name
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
                if metrics["allowance_usd"] is not None:
                    data["total_allowance_usd"] = round(
                        float(data.get("total_allowance_usd") or 0.0) + metrics["allowance_usd"],
                        8,
                    )
                if metrics["billing_source"]:
                    data["billing_source"] = metrics["billing_source"]
                # Successful call clears any expired rate-limit marker
                data.pop("rate_limit_window", None)
                data.pop("rate_limit_resets_at", None)
                data.pop("rate_limit_message", None)
                data["last_model"] = model
                data["last_used_at"] = now_iso

                key_row.usage = json.dumps(data)
                key_row.current_usage = int(key_row.current_usage or 0) + 1
                limit = int(key_row.max_requests_per_day or 0)
                # Exactly at the limit, so the notice goes out once a day.
                limit_reached = limit if limit > 0 and key_row.current_usage == limit else 0

                # Proactive 80% budget warning if initial_balance_usd is configured
                init_bal = data.get("initial_balance_usd")
                if isinstance(init_bal, (int, float)) and init_bal > 0:
                    spent = float(data.get("total_cost_usd") or 0.0) + float(data.get("total_allowance_usd") or 0.0)
                    pct = (spent / float(init_bal)) * 100.0
                    if pct >= 80.0:
                        alert_payload = {
                            "pct": round(pct, 1),
                            "spent": round(spent, 4),
                            "limit": float(init_bal),
                        }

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
                    agent_id=str(eff_agent_id)[:128] if eff_agent_id else None,
                    event_metadata={
                        "key_id": key_id,
                        "billing_source": metrics["billing_source"],
                        "allowance_usd": metrics["allowance_usd"],
                        "cached_tokens": metrics["cached_tokens"],
                        **({"agent_id": str(eff_agent_id)} if eff_agent_id else {}),
                    },
                )
            )
            await db.commit()
    except Exception as exc:
        logger.warning("key_usage_persist_failed", key_id=key_id, error=str(exc)[:180])

    if limit_reached:
        await emit_quota_alert(
            dedupe_key=f"daylimit:{key_id}",
            severity="medium",
            title=f"المفتاح {key_name} وصل لحده اليومي",
            message=f"نفّذ {limit_reached} طلب النهارده. الوكلاء هيستخدموا المفاتيح التانية، ومش هيرجعوا له قبل بكرة إلا لو مفيش غيره.",
            metadata={"key_id": key_id, "key_name": key_name, "provider": provider, "limit": limit_reached},
        )

    if alert_payload is not None:
        await emit_quota_alert(
            dedupe_key=f"budget80:{key_id}",
            severity="high" if alert_payload["pct"] >= 95 else "medium",
            title=f"تنبيه اقتراب نفاد رصيد المفتاح {key_name} ({alert_payload['pct']}%)",
            message=f"تم استهلاك ${alert_payload['spent']} من أصل ${alert_payload['limit']} على مزوّد {provider}.",
            metadata={"key_id": key_id, "key_name": key_name, "provider": provider, **alert_payload},
        )
