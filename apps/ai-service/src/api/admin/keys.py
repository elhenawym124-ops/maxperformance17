from __future__ import annotations

import asyncio
import time as _time
from datetime import UTC, datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import String, cast, delete, func, select, case
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.admin.schemas import (
    AiKeyCreate,
    AiKeyModelSummary,
    AiKeyRead,
    AiKeyStatusUpdate,
    AiKeyTestResult,
    AiKeyUpdate,
    DashboardStats,
    GlobalConfigRead,
    GlobalConfigUpdate,
    KeyQuotaAlertItem,
    KeyQuotaAlertsResponse,
    KeyUsageSummary,
    LogEntry,
    LogListResponse,
    ProviderModelCatalogItem,
    ProviderModelsRequest,
    ProviderModelsResponse,
    ProviderPriorityUpdate,
    ProviderRead,
)
from src.db.models import (
    AiKey,
    AiModelConfig,
    GlobalAiConfig,
    Provider,
    ProviderLog,
)
from src.db.session import get_session
from src.api.admin.auth import verify_admin_jwt
from src.llm.client import OPENAI_COMPAT_PROVIDERS, LLMClient
from src.llm.key_resolver import invalidate_key_cache
from src.llm.key_usage_tracker import (
    clear_rate_limit_marker,
    merge_balance_settings,
    merge_test_result,
    parse_key_usage,
    validate_provider_base_url,
)
from src.llm.provider_models_catalog import fetch_provider_models

logger = structlog.get_logger(__name__)
router = APIRouter()


SessionDep = Annotated[AsyncSession, Depends(get_session)]


def _generate_key_id() -> str:
    import secrets

    return f"aikey_{secrets.token_urlsafe(16)}"


def _mask_key(api_key: str) -> str:
    if not api_key:
        return ""
    if len(api_key) <= 8:
        return "*" * len(api_key)
    return f"{api_key[:4]}{'*' * (len(api_key) - 8)}{api_key[-4:]}"


def _to_read(
    key: AiKey,
    models: list[AiModelConfig] | None = None,
) -> AiKeyRead:
    model_items = [
        AiKeyModelSummary(
            id=m.id,
            model_name=m.model_name,
            is_enabled=m.is_enabled,
            priority=m.priority,
        )
        for m in (models or [])
    ]
    parsed_usage = parse_key_usage(getattr(key, "usage", None))
    tested_at = key.last_tested_at
    if tested_at is None and parsed_usage.get("last_tested_at"):
        try:
            tested_at = datetime.fromisoformat(str(parsed_usage["last_tested_at"]).replace("Z", "+00:00"))
        except Exception:
            tested_at = None
    test_status = key.last_test_status or parsed_usage.get("last_test_status")
    return AiKeyRead(
        id=key.id,
        name=key.name,
        provider=key.provider,
        base_url=key.base_url,
        is_active=key.is_active,
        key_type=key.key_type,
        company_id=key.company_id,
        max_requests_per_day=key.max_requests_per_day,
        current_usage=key.current_usage,
        priority=key.priority,
        last_used_at=key.last_used_at,
        last_tested_at=tested_at,
        last_test_status=test_status,
        created_at=key.created_at,
        updated_at=key.updated_at,
        api_key_masked=_mask_key(key.api_key),
        models=model_items,
        usage_summary=KeyUsageSummary(**parsed_usage),
    )


async def _load_key_models(
    session: AsyncSession,
    key_ids: list[str],
) -> dict[str, list[AiModelConfig]]:
    if not key_ids:
        return {}
    res = await session.execute(
        select(AiModelConfig)
        .where(AiModelConfig.key_id.in_(key_ids))
        .order_by(AiModelConfig.priority.asc(), AiModelConfig.created_at.asc())
    )
    grouped: dict[str, list[AiModelConfig]] = {}
    for row in res.scalars().all():
        grouped.setdefault(row.key_id, []).append(row)
    return grouped


def _dedupe_models(models: list[str]) -> list[str]:
    seen: set[str] = set()
    clean: list[str] = []
    for raw in models:
        m = raw.strip()
        if m and m not in seen:
            seen.add(m)
            clean.append(m)
    return clean


@router.get("/providers", response_model=list[ProviderRead])
async def list_providers(
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> list[ProviderRead]:
    result = await session.execute(
        select(Provider).where(Provider.is_active.is_(True)).order_by(Provider.name)
    )
    providers = [ProviderRead.model_validate(p) for p in result.scalars().all()]
    if not any(p.name == "OPENCODE" for p in providers):
        providers.append(
            ProviderRead(
                name="OPENCODE",
                display_name="OpenCode Console",
                adapter_type="openai_compat",
                base_url="https://opencode.ai/inference/openai/v1",
                default_model="deepseek-v4.1-flash",
                is_active=True,
            )
        )
        providers.sort(key=lambda p: p.name)
    return providers


@router.get("/providers/{provider_name}/models", response_model=ProviderModelsResponse)
async def list_provider_models_get(
    provider_name: str,
    session: SessionDep,
    key_id: str | None = None,
    force_refresh: bool = False,
    admin: dict | None = Depends(verify_admin_jwt),
) -> ProviderModelsResponse:
    return await _fetch_models_response(
        provider_name,
        session=session,
        key_id=key_id,
        force_refresh=force_refresh,
    )


@router.post("/providers/{provider_name}/models", response_model=ProviderModelsResponse)
async def list_provider_models_post(
    provider_name: str,
    payload: ProviderModelsRequest,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> ProviderModelsResponse:
    return await _fetch_models_response(
        provider_name,
        session=session,
        api_key=payload.api_key,
        base_url=payload.base_url,
        key_id=payload.key_id,
        force_refresh=payload.force_refresh,
    )


async def _fetch_models_response(
    provider_name: str,
    *,
    session: AsyncSession,
    api_key: str | None = None,
    base_url: str | None = None,
    key_id: str | None = None,
    force_refresh: bool = False,
) -> ProviderModelsResponse:
    prov = provider_name.strip().upper()
    resolved_key = (api_key or "").strip() or None
    resolved_base = (base_url or "").strip() or None

    if not resolved_key and key_id:
        key_row = await session.get(AiKey, key_id)
        if key_row:
            resolved_key = key_row.api_key
            resolved_base = resolved_base or key_row.base_url

    if not resolved_base:
        provider_row = await session.get(Provider, prov)
        if provider_row and provider_row.base_url:
            resolved_base = provider_row.base_url

    if not resolved_key and prov not in {"OPENCODE", "OPENROUTER"}:
        res = await session.execute(
            select(AiKey)
            .where(cast(AiKey.provider, String) == prov, AiKey.is_active.is_(True))
            .order_by(AiKey.priority.asc())
            .limit(1)
        )
        existing = res.scalar_one_or_none()
        if existing:
            resolved_key = existing.api_key
            resolved_base = resolved_base or existing.base_url

    data = await fetch_provider_models(
        prov,
        api_key=resolved_key,
        base_url=resolved_base,
        force_refresh=force_refresh,
    )
    return ProviderModelsResponse(
        provider=data["provider"],
        source=data["source"],
        models=[ProviderModelCatalogItem(**m) for m in data["models"]],
    )


@router.get("/keys", response_model=list[AiKeyRead])
async def list_keys(
    session: SessionDep,
    provider: str | None = None,
    company_id: str | None = None,
    is_active: bool | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    admin: dict | None = Depends(verify_admin_jwt),
) -> list[AiKeyRead]:
    stmt = select(AiKey).order_by(AiKey.provider, AiKey.priority, AiKey.created_at)
    if provider:
        stmt = stmt.where(cast(AiKey.provider, String) == provider)
    if company_id:
        stmt = stmt.where(AiKey.company_id == company_id)
    if is_active is not None:
        stmt = stmt.where(AiKey.is_active == is_active)
    stmt = stmt.limit(limit)
    result = await session.execute(stmt)
    keys = list(result.scalars().all())
    models_by_key = await _load_key_models(session, [k.id for k in keys])
    return [_to_read(k, models_by_key.get(k.id, [])) for k in keys]


@router.post("/keys", response_model=AiKeyRead, status_code=status.HTTP_201_CREATED)
async def create_key(
    payload: AiKeyCreate,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> AiKeyRead:
    provider_name = payload.provider.strip().upper()
    provider = await session.get(Provider, provider_name)
    if not provider and provider_name == "OPENCODE":
        provider = Provider(
            name="OPENCODE",
            display_name="OpenCode Console",
            adapter_type="openai_compat",
            base_url="https://opencode.ai/inference/openai/v1",
            default_model="deepseek-v4.1-flash",
            is_active=True,
            config={"authType": "bearer", "healthEndpoint": "https://opencode.ai/inference/v1/models"},
        )
        session.add(provider)
        await session.flush()
    if not provider:
        raise HTTPException(status_code=400, detail=f"Unknown provider: {payload.provider}")

    if payload.key_type == "COMPANY" and not payload.company_id:
        raise HTTPException(
            status_code=400,
            detail="company_id is required when key_type is COMPANY",
        )

    try:
        validated_base_url = await asyncio.to_thread(validate_provider_base_url, payload.base_url, provider_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    initial_usage_json = merge_balance_settings(
        "{}",
        initial_balance_usd=payload.initial_balance_usd,
    )
    key = AiKey(
        id=payload.id or _generate_key_id(),
        name=payload.name,
        provider=provider_name,
        api_key=payload.api_key,
        base_url=validated_base_url or provider.base_url,
        key_type=payload.key_type,
        company_id=payload.company_id,
        max_requests_per_day=payload.max_requests_per_day,
        priority=payload.priority,
        is_active=payload.is_active,
        usage=initial_usage_json,
    )
    session.add(key)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"Key name '{payload.name}' already exists for provider '{provider_name}'",
        ) from exc
    await session.refresh(key)

    created_models: list[AiModelConfig] = []
    if payload.models:
        for i, model_name in enumerate(_dedupe_models(payload.models)):
            row = AiModelConfig(
                id=f"{key.id}_model_{i}",
                key_id=key.id,
                model_name=model_name,
                is_enabled=True,
                priority=i + 1,
            )
            session.add(row)
            created_models.append(row)
        await session.commit()

    session.add(
        ProviderLog(
            provider=key.provider,
            key_id=key.id,
            action="key.created",
            status="ok",
        )
    )
    await session.commit()
    invalidate_key_cache(key.provider)

    logger.info("ai_key_created", key_id=str(key.id), provider=key.provider, name=key.name)
    return _to_read(key, created_models)


@router.get("/keys/alerts", response_model=KeyQuotaAlertsResponse)
async def list_key_alerts(
    session: SessionDep,
    include_read: bool = False,
    limit: int = Query(default=20, ge=1, le=100),
    admin: dict | None = Depends(verify_admin_jwt),
) -> KeyQuotaAlertsResponse:
    import json as _json
    from sqlalchemy import text as _t

    where_read = "" if include_read else 'AND "isRead" = false'
    items: list[KeyQuotaAlertItem] = []
    try:
        res = await session.execute(
            _t(
                f'SELECT id, severity, title, message, metadata, "isRead", "createdAt" '
                f'FROM public.ai_notifications '
                f"WHERE type = 'ai_key_quota' {where_read} "
                f'ORDER BY "createdAt" DESC LIMIT :lim'
            ),
            {"lim": limit},
        )
        for row in res.mappings().all():
            meta_raw = row["metadata"]
            meta: dict = {}
            if isinstance(meta_raw, dict):
                meta = meta_raw
            elif isinstance(meta_raw, str) and meta_raw:
                try:
                    parsed = _json.loads(meta_raw)
                    if isinstance(parsed, dict):
                        meta = parsed
                except Exception:
                    meta = {}
            created = row["createdAt"]
            created_iso = created.isoformat() if hasattr(created, "isoformat") else (str(created) if created else None)
            items.append(
                KeyQuotaAlertItem(
                    id=str(row["id"]),
                    severity=str(row["severity"] or "medium"),
                    title=str(row["title"] or ""),
                    message=str(row["message"] or ""),
                    metadata=meta,
                    is_read=bool(row["isRead"]),
                    created_at=created_iso,
                )
            )
    except Exception as exc:
        logger.warning("list_key_alerts_failed", error=str(exc)[:160])

    # Compute live key health counts
    keys_res = await session.execute(select(AiKey).where(AiKey.is_active.is_(True)))
    rate_limited = 0
    healthy_oc = 0
    for k in keys_res.scalars().all():
        u = parse_key_usage(getattr(k, "usage", None))
        is_rl = bool(u.get("rate_limit_retry_after_s"))
        if is_rl:
            rate_limited += 1
        elif str(k.provider).upper() == "OPENCODE":
            healthy_oc += 1

    unread_count = sum(1 for it in items if not it.is_read)
    return KeyQuotaAlertsResponse(
        items=items,
        unread_count=unread_count,
        rate_limited_keys=rate_limited,
        healthy_opencode_keys=healthy_oc,
    )


@router.post("/keys/alerts/{alert_id}/read")
async def mark_key_alert_read(
    alert_id: str,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> dict[str, bool]:
    from sqlalchemy import text as _t

    await session.execute(
        _t(
            'UPDATE public.ai_notifications '
            'SET "isRead" = true, "readAt" = NOW(), "updatedAt" = NOW() '
            "WHERE id = :aid AND type = 'ai_key_quota'"
        ),
        {"aid": alert_id},
    )
    await session.commit()
    return {"ok": True}


@router.get("/keys/{key_id}", response_model=AiKeyRead)
async def get_key(
    key_id: str,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> AiKeyRead:
    key = await session.get(AiKey, key_id)
    if not key:
        raise HTTPException(status_code=404, detail="Key not found")
    models_map = await _load_key_models(session, [key.id])
    return _to_read(key, models_map.get(key.id, []))


@router.patch("/keys/{key_id}", response_model=AiKeyRead)
async def update_key(
    key_id: str,
    payload: AiKeyUpdate,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> AiKeyRead:
    key = await session.get(AiKey, key_id)
    if not key:
        raise HTTPException(status_code=404, detail="Key not found")

    data = payload.model_dump(exclude_unset=True)
    if "base_url" in data:
        try:
            data["base_url"] = await asyncio.to_thread(validate_provider_base_url, data["base_url"], key.provider)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    models_update = data.pop("models", None)
    initial_balance_usd = data.pop("initial_balance_usd", None)
    reset_usage_cost = bool(data.pop("reset_usage_cost", False))
    should_clear_cooldown = bool(
        reset_usage_cost or "api_key" in data or "base_url" in data or data.get("is_active") is True
    )
    for field, value in data.items():
        setattr(key, field, value)
    if initial_balance_usd is not None or reset_usage_cost:
        key.usage = merge_balance_settings(
            key.usage,
            initial_balance_usd=initial_balance_usd,
            reset_usage_cost=reset_usage_cost,
        )
    if "api_key" in data or "base_url" in data:
        key.usage = clear_rate_limit_marker(key.usage)
    key.updated_at = datetime.now()

    if models_update is not None:
        await session.execute(delete(AiModelConfig).where(AiModelConfig.key_id == key.id))
        for i, model_name in enumerate(_dedupe_models(models_update)):
            session.add(
                AiModelConfig(
                    id=f"{key.id}_model_{i}",
                    key_id=key.id,
                    model_name=model_name,
                    is_enabled=True,
                    priority=i + 1,
                )
            )

    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="Name conflict for this provider") from exc
    await session.refresh(key)

    session.add(
        ProviderLog(
            provider=key.provider,
            key_id=key.id,
            action="key.updated",
            status="ok",
        )
    )
    await session.commit()
    invalidate_key_cache(key.provider)
    if should_clear_cooldown:
        try:
            from src.llm.model_manager import model_manager
            model_manager._cooldowns.pop(key.id, None)
            model_manager._error_counts.pop(key.id, None)
        except Exception:
            pass

    models_map = await _load_key_models(session, [key.id])
    logger.info("ai_key_updated", key_id=str(key.id), fields=list(data.keys()))
    return _to_read(key, models_map.get(key.id, []))


@router.delete("/keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_key(
    key_id: str,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> None:
    key = await session.get(AiKey, key_id)
    if not key:
        raise HTTPException(status_code=404, detail="Key not found")
    provider = key.provider
    await session.delete(key)
    await session.commit()
    invalidate_key_cache(provider)
    logger.info("ai_key_deleted", key_id=str(key_id), provider=provider)


@router.patch("/keys/{key_id}/status", response_model=AiKeyRead)
async def set_key_status(
    key_id: str,
    payload: AiKeyStatusUpdate,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> AiKeyRead:
    key = await session.get(AiKey, key_id)
    if not key:
        raise HTTPException(status_code=404, detail="Key not found")
    key.is_active = payload.is_active
    key.updated_at = datetime.now()
    await session.commit()
    await session.refresh(key)
    invalidate_key_cache(key.provider)
    if payload.is_active:
        try:
            from src.llm.model_manager import model_manager
            model_manager._cooldowns.pop(key.id, None)
            model_manager._error_counts.pop(key.id, None)
        except Exception:
            pass
    models_map = await _load_key_models(session, [key.id])
    return _to_read(key, models_map.get(key.id, []))


@router.post("/keys/{key_id}/test", response_model=AiKeyTestResult)
async def test_key(
    key_id: str,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> AiKeyTestResult:
    key = await session.get(AiKey, key_id)
    if not key:
        raise HTTPException(status_code=404, detail="Key not found")

    provider = await session.get(Provider, key.provider)
    models_map = await _load_key_models(session, [key.id])
    enabled_models = [m.model_name for m in models_map.get(key.id, []) if m.is_enabled]
    target_model = enabled_models[0] if enabled_models else (provider.default_model if provider else None)
    target_base = key.base_url or (provider.base_url if provider else None)

    started = _time.perf_counter()
    status_label = "error"
    error_msg: str | None = None
    reply_text: str | None = None
    used_model: str | None = target_model
    latency: int | None = None
    try:
        safe_base = await asyncio.to_thread(validate_provider_base_url, target_base, key.provider)
        client = _build_test_client(
            key.provider,
            key.api_key,
            target_model,
            base_url=safe_base,
            key_id=key.id,
        )
        used_model = client.model
        response = await asyncio.wait_for(
            client.generate([{"role": "user", "content": "Reply with OK"}], max_tokens=64),
            timeout=20.0,
        )
        latency = int((_time.perf_counter() - started) * 1000)
        used_model = response.model or client.model
        reply_text = str(response.text or "").strip()
        if not reply_text and getattr(response, "reasoning_content", None):
            reply_text = f"[reasoning] {str(response.reasoning_content).strip()[:200]}"
        status_label = "ok"
    except Exception as exc:
        latency = int((_time.perf_counter() - started) * 1000)
        error_msg = str(exc)[:500]

    tested_dt = datetime.now(UTC)
    key.last_tested_at = tested_dt
    key.last_test_status = status_label
    key.usage = merge_test_result(key.usage, status=status_label, tested_at_iso=tested_dt.isoformat())
    await session.commit()

    session.add(
        ProviderLog(
            provider=key.provider,
            key_id=key.id,
            action="key.test",
            status=status_label,
            model=used_model,
            latency_ms=latency,
            error=error_msg,
        )
    )
    await session.commit()

    return AiKeyTestResult(
        id=key.id,
        status="ok" if status_label == "ok" else "error",
        ok=status_label == "ok",
        model=used_model,
        reply=reply_text,
        latency_ms=latency,
        error=error_msg,
        tested_at=tested_dt,
    )


@router.post("/provider-priority", response_model=GlobalConfigRead)
async def set_provider_priority(
    payload: ProviderPriorityUpdate,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> GlobalConfigRead:
    result = await session.execute(select(GlobalAiConfig).limit(1))
    config = result.scalar_one_or_none()
    if not config:
        config = GlobalAiConfig(
            default_provider=payload.providers[0] if payload.providers else None,
            provider_priority=payload.providers,
        )
        session.add(config)
    else:
        config.provider_priority = payload.providers
        if payload.providers:
            config.default_provider = payload.providers[0]
        config.updated_at = datetime.now()
    await session.commit()
    await session.refresh(config)
    try:
        from src.llm.model_manager import model_manager
        model_manager._clear_all_caches()
    except Exception:
        pass
    return GlobalConfigRead.model_validate(config)


@router.get("/config", response_model=GlobalConfigRead)
async def get_global_config(
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> GlobalConfigRead:
    result = await session.execute(select(GlobalAiConfig).limit(1))
    config = result.scalar_one_or_none()
    if not config:
        config = GlobalAiConfig(provider_priority=[])
        session.add(config)
        await session.commit()
        await session.refresh(config)
    return GlobalConfigRead.model_validate(config)


@router.patch("/config", response_model=GlobalConfigRead)
async def update_global_config(
    payload: GlobalConfigUpdate,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> GlobalConfigRead:
    result = await session.execute(select(GlobalAiConfig).limit(1))
    config = result.scalar_one_or_none()
    if not config:
        config = GlobalAiConfig(provider_priority=[])
        session.add(config)

    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(config, field, value)
    config.updated_at = datetime.now()
    await session.commit()
    await session.refresh(config)
    return GlobalConfigRead.model_validate(config)


@router.get("/dashboard", response_model=DashboardStats)
async def get_dashboard(
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> DashboardStats:
    from datetime import datetime, timedelta

    keys_result = await session.execute(select(AiKey))
    keys = list(keys_result.scalars().all())

    total = len(keys)
    active = sum(1 for k in keys if k.is_active)

    by_provider: dict[str, int] = {}
    by_company: dict[str, int] = {}
    for k in keys:
        by_provider[k.provider] = by_provider.get(k.provider, 0) + 1
        if k.company_id:
            by_company[k.company_id] = by_company.get(k.company_id, 0) + 1

    today_start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    today_naive = today_start.replace(tzinfo=None)
    cutoff = datetime.now(UTC) - timedelta(hours=24)
    cutoff_naive = cutoff.replace(tzinfo=None)

    from sqlalchemy import case, text as _t
    ai_agg = (
        await session.execute(
            select(
                func.count(case((ProviderLog.created_at >= today_start, 1))).label("req_today"),
                func.count(
                    case(
                        (
                            (ProviderLog.created_at >= today_start)
                            & ProviderLog.status.in_(("error", "failed")),
                            1,
                        )
                    )
                ).label("fail_today"),
                func.count(case((ProviderLog.created_at >= cutoff, 1))).label("rec_total"),
                func.count(
                    case(
                        (
                            (ProviderLog.created_at >= cutoff)
                            & ProviderLog.status.in_(("ok", "success")),
                            1,
                        )
                    )
                ).label("rec_ok"),
            )
        )
    ).mappings().one()
    requests_today = int(ai_agg["req_today"] or 0)
    failures_today = int(ai_agg["fail_today"] or 0)
    recent_total = int(ai_agg["rec_total"] or 0)
    recent_ok = int(ai_agg["rec_ok"] or 0)

    try:
        pub_agg = (
            await session.execute(
                _t(
                    """
                    SELECT
                      COUNT(*) FILTER (WHERE "createdAt" >= :today) AS req_today,
                      COUNT(*) FILTER (WHERE "createdAt" >= :today AND status IN ('failed', 'error')) AS fail_today,
                      COUNT(*) FILTER (WHERE "createdAt" >= :cutoff) AS rec_total,
                      COUNT(*) FILTER (WHERE "createdAt" >= :cutoff AND status IN ('ok', 'success')) AS rec_ok
                    FROM public.ai_provider_logs
                    """
                ),
                {"today": today_naive, "cutoff": cutoff_naive},
            )
        ).mappings().one()
        requests_today += int(pub_agg["req_today"] or 0)
        failures_today += int(pub_agg["fail_today"] or 0)
        recent_total += int(pub_agg["rec_total"] or 0)
        recent_ok += int(pub_agg["rec_ok"] or 0)
    except Exception as pub_exc:
        logger.warning("dashboard_public_logs_agg_failed", error=str(pub_exc)[:140])

    success_rate = round(recent_ok / recent_total * 100, 2) if recent_total else 100.0

    return DashboardStats(
        total_keys=total,
        active_keys=active,
        keys_by_provider=by_provider,
        keys_by_company=by_company,
        requests_today=requests_today,
        failures_today=failures_today,
        last_24h_success_rate=success_rate,
    )


@router.get("/logs", response_model=LogListResponse)
async def list_logs(
    session: SessionDep,
    provider: str | None = None,
    key_id: str | None = None,
    status: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    admin: dict | None = Depends(verify_admin_jwt),
) -> LogListResponse:
    # 1. ORM stats query
    orm_stats_stmt = select(
        func.count(ProviderLog.id).label("total"),
        func.sum(case((ProviderLog.status.in_(["success", "ok"]), 1), else_=0)).label("success"),
        func.sum(case((ProviderLog.status.in_(["failed", "error"]), 1), else_=0)).label("failed"),
        func.sum(ProviderLog.latency_ms).label("total_latency"),
        func.count(ProviderLog.latency_ms).label("latency_count")
    )
    if provider:
        orm_stats_stmt = orm_stats_stmt.where(ProviderLog.provider == provider)
    if key_id:
        orm_stats_stmt = orm_stats_stmt.where(ProviderLog.key_id == key_id)
    if status:
        if status == "success":
            orm_stats_stmt = orm_stats_stmt.where(ProviderLog.status.in_(["success", "ok"]))
        elif status == "failed":
            orm_stats_stmt = orm_stats_stmt.where(ProviderLog.status.in_(["failed", "error"]))
        else:
            orm_stats_stmt = orm_stats_stmt.where(ProviderLog.status == status)

    orm_stats_res = (await session.execute(orm_stats_stmt)).one()
    orm_total = orm_stats_res.total or 0
    orm_success = orm_stats_res.success or 0
    orm_failed = orm_stats_res.failed or 0
    orm_tot_latency = orm_stats_res.total_latency or 0
    orm_lat_count = orm_stats_res.latency_count or 0

    # 2. Public (Raw SQL) stats query
    clause, p = _build_public_filters(provider, key_id, status)
    pub_total = 0
    pub_success = 0
    pub_failed = 0
    pub_tot_latency = 0
    pub_lat_count = 0

    from sqlalchemy import text as _t
    try:
        pub_stats_res = await session.execute(_t(f"""
            SELECT COUNT(*) AS total,
                   SUM(CASE WHEN status IN ('success', 'ok') THEN 1 ELSE 0 END) AS success,
                   SUM(CASE WHEN status IN ('failed', 'error') THEN 1 ELSE 0 END) AS failed,
                   SUM("latencyMs") AS total_latency,
                   COUNT("latencyMs") AS latency_count
            FROM public.ai_provider_logs
            WHERE {clause}
        """), p)
        pub_stats = pub_stats_res.mappings().one()
        pub_total = pub_stats["total"] or 0
        pub_success = pub_stats["success"] or 0
        pub_failed = pub_stats["failed"] or 0
        pub_tot_latency = pub_stats["total_latency"] or 0
        pub_lat_count = pub_stats["latency_count"] or 0
    except Exception as _pub_stats_exc:
        logger.warning("public_stats_query_failed", error=str(_pub_stats_exc))

    total = orm_total + pub_total
    success_count = orm_success + pub_success
    failed_count = orm_failed + pub_failed
    
    tot_latency = orm_tot_latency + pub_tot_latency
    lat_count = orm_lat_count + pub_lat_count
    avg_latency = round(tot_latency / lat_count) if lat_count > 0 else 0

    # 3. Fetch records
    fetch_limit = offset + limit
    stmt = select(ProviderLog).order_by(ProviderLog.created_at.desc(), ProviderLog.id.desc())
    if provider:
        stmt = stmt.where(ProviderLog.provider == provider)
    if key_id:
        stmt = stmt.where(ProviderLog.key_id == key_id)
    if status:
        if status == "success":
            stmt = stmt.where(ProviderLog.status.in_(["success", "ok"]))
        elif status == "failed":
            stmt = stmt.where(ProviderLog.status.in_(["failed", "error"]))
        else:
            stmt = stmt.where(ProviderLog.status == status)

    stmt = stmt.limit(fetch_limit)
    result = await session.execute(stmt)
    rows = [LogEntry.model_validate(r) for r in result.scalars().all()]

    try:
        pp = {**p, "lim": fetch_limit}
        pub = await session.execute(_t(f"""
            SELECT id, provider, "keyId" AS key_id, action, status,
                   model, "latencyMs" AS latency_ms,
                    COALESCE(CAST(COALESCE(metadata, '{{}}') AS jsonb)->>'error', NULLIF(COALESCE(message, ''), '')) AS error,
                   CAST(COALESCE(metadata, '{{}}') AS jsonb)->>'response' AS response,
                   "companyId" AS company_id, "createdAt" AS created_at
            FROM public.ai_provider_logs
            WHERE {clause}
            ORDER BY "createdAt" DESC, id DESC LIMIT :lim
        """), pp)
        rows.extend(LogEntry.model_validate(r) for r in pub.mappings().all())
    except Exception as _pub_exc:
        logger.warning("public_logs_query_failed", error=str(_pub_exc))

    # Move sorting and slicing outside try-except so they ALWAYS execute!
    rows.sort(key=lambda r: r.created_at.replace(tzinfo=None) if r.created_at.tzinfo else r.created_at, reverse=True)
    rows = rows[offset:offset + limit]

    return LogListResponse(
        items=rows,
        total=total,
        success_count=success_count,
        failed_count=failed_count,
        avg_latency=avg_latency
    )


def _build_public_filters(
    provider: str | None,
    key_id: str | None,
    status: str | None,
) -> tuple[str, dict]:
    clause = []
    params: dict = {}
    if provider:
        clause.append("provider = :provider")
        params["provider"] = provider
    if key_id:
        clause.append('"keyId" = :key_id')
        params["key_id"] = key_id
    if status:
        if status == "success":
            clause.append("status IN ('success', 'ok')")
        elif status == "failed":
            clause.append("status IN ('failed', 'error')")
        else:
            clause.append("status = :status")
            params["status"] = status
    return " AND ".join(clause) if clause else "TRUE", params



_DEFAULT_TEST_MODELS: dict[str, str] = {
    "GOOGLE": "gemini-2.5-flash",
    "OLLAMA": "llama3.2",
    "GROQ": "openai/gpt-oss-120b",
    "OPENAI": "gpt-4o-mini",
    "DEEPSEEK": "deepseek-v4-flash",
    "ANTHROPIC": "claude-sonnet-4-20250514",
    "CEREBRAS": "qwen-3-235b-a22b-instruct-2507",
    "MISTRAL": "mistral-large-latest",
    "SAMBANOVA": "DeepSeek-V3.1",
    "OPENROUTER": "openrouter/auto",
    "NVIDIA": "openai/gpt-oss-120b",
    "HUGGINGFACE": "mistralai/Mistral-7B-Instruct-v0.3",
    "GITHUB": "gpt-4o",
    "OPENCODE": "deepseek-v4.1-flash",
}


def _build_test_client(
    provider_type: str,
    api_key: str,
    model: str | None = None,
    base_url: str | None = None,
    key_id: str | None = None,
) -> LLMClient:
    ptype = provider_type.upper()
    resolved_base = None if ptype == "GOOGLE" else (base_url or OPENAI_COMPAT_PROVIDERS.get(ptype))
    resolved_model = model or _DEFAULT_TEST_MODELS.get(ptype, "gpt-4o-mini")
    return LLMClient(
        provider=ptype,
        model=resolved_model,
        api_key=api_key,
        base_url=resolved_base,
        key_id=key_id,
    )


class KeyTestRequest(BaseModel):
    provider: str
    api_key: str
    model: str | None = None
    base_url: str | None = None
    messages: list[dict] | None = None
    prompt: str | None = None
    timeout_ms: int | None = None


class KeyTestResponse(BaseModel):
    success: bool
    latency_ms: float
    model: str
    error: str | None = None
    reply: str | None = None


@router.post("/test", response_model=KeyTestResponse)
async def test_key_raw(
    body: KeyTestRequest,
    admin: dict | None = Depends(verify_admin_jwt),
) -> KeyTestResponse:
    """Test a raw provider API key by sending a simple completion request. Used by super admin dashboard."""
    try:
        safe_base = await asyncio.to_thread(validate_provider_base_url, body.base_url, body.provider)
        client = _build_test_client(body.provider, body.api_key, body.model, base_url=safe_base)
    except ValueError as exc:
        return KeyTestResponse(success=False, latency_ms=0, model="", error=str(exc))

    if body.messages:
        prompt_messages = body.messages
        max_tokens = 512
    elif body.prompt:
        prompt_messages = [{"role": "user", "content": body.prompt}]
        max_tokens = 512
    else:
        prompt_messages = [{"role": "user", "content": "Reply with OK"}]
        max_tokens = 64

    started = _time.perf_counter()
    try:
        response = await client.generate(prompt_messages, max_tokens=max_tokens)
        latency_ms = round((_time.perf_counter() - started) * 1000, 2)
        used_model = response.model or client.model
        reply_text = str(response.text or "").strip()
        if not reply_text and getattr(response, "reasoning_content", None):
            reply_text = f"[reasoning] {str(response.reasoning_content).strip()[:200]}"
        logger.info(
            "raw_key_test_ok",
            provider=body.provider.upper(),
            model=used_model,
            latency_ms=latency_ms,
        )
        return KeyTestResponse(success=True, latency_ms=latency_ms, model=used_model, reply=reply_text)
    except Exception as exc:
        latency_ms = round((_time.perf_counter() - started) * 1000, 2)
        error_msg = str(exc)[:500]
        logger.warning(
            "raw_key_test_failed",
            provider=body.provider.upper(),
            error=error_msg,
            latency_ms=latency_ms,
        )
        return KeyTestResponse(success=False, latency_ms=latency_ms, model=client.model, error=error_msg, reply=None)


class KeyHealthRequest(BaseModel):
    keys: list[dict]


@router.post("/health", response_model=list[KeyTestResponse])
async def health_check_keys(
    body: KeyHealthRequest,
    admin: dict | None = Depends(verify_admin_jwt),
) -> list[KeyTestResponse]:
    """Batch health check for multiple raw API keys."""

    async def _test_one(entry: dict) -> KeyTestResponse:
        provider_type = str(entry.get("provider", "")).strip()
        api_key = str(entry.get("api_key", "")).strip()
        model = str(entry.get("model", "")).strip() or None
        if not provider_type or not api_key:
            return KeyTestResponse(success=False, latency_ms=0, model="", error="provider and api_key are required")
        try:
            client = _build_test_client(provider_type, api_key, model)
        except ValueError as exc:
            return KeyTestResponse(success=False, latency_ms=0, model="", error=str(exc))

        started = _time.perf_counter()
        try:
            response = await client.generate([{"role": "user", "content": "Hi"}], max_tokens=5)
            latency_ms = round((_time.perf_counter() - started) * 1000, 2)
            used_model = response.model or client.model
            return KeyTestResponse(success=True, latency_ms=latency_ms, model=used_model)
        except Exception as exc:
            latency_ms = round((_time.perf_counter() - started) * 1000, 2)
            error_msg = str(exc)[:500]
            return KeyTestResponse(success=False, latency_ms=latency_ms, model=client.model, error=error_msg)

    return list(await asyncio.gather(*[_test_one(entry) for entry in body.keys]))
