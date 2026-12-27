"""Super Admin Agent Routing Inspector & Quick Switcher.

Resolves every platform agent template and active company agent against the
current ``ai_keys`` / ``ai_model_configs`` + ``provider_priority`` table so
Super Admins can see which provider & API key each agent actually uses and
switch models directly (e.g. moving agents onto OpenCode).
"""

from __future__ import annotations

from typing import Annotated, Literal

import structlog
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.agents.loader import apply_admin_edits
from src.api.admin.auth import verify_admin_jwt
from src.db.models.agent import Agent, AgentTemplate
from src.db.models.provider import AiKey, AiModelConfig, GlobalAiConfig
from src.db.session import get_session
from src.llm.key_usage_tracker import parse_key_usage
from src.llm.model_manager import DEFAULT_PROVIDER_PRIORITY, SUPPORTED_PROVIDER_ORDER, model_manager

logger = structlog.get_logger(__name__)
router = APIRouter()

SessionDep = Annotated[AsyncSession, Depends(get_session)]


class AgentRoutingEntry(BaseModel):
    kind: Literal["template", "agent"]
    id: str
    slug: str | None = None
    name: str
    role: str
    company_id: str | None = None
    is_active: bool
    configured_model: str
    fallback_model: str | None = None
    resolved_provider: str | None = None
    resolved_key_id: str | None = None
    resolved_key_name: str | None = None
    resolved_model: str | None = None
    status: Literal["ok", "missing_key"]


class AvailableRoutingModel(BaseModel):
    model_name: str
    provider: str
    key_id: str
    key_name: str


class AgentRoutingResponse(BaseModel):
    provider_priority: list[str]
    available_models: list[AvailableRoutingModel]
    items: list[AgentRoutingEntry]


class AgentRoutingSwitchItem(BaseModel):
    kind: Literal["template", "agent"]
    id: str


class AgentRoutingUpdateRequest(BaseModel):
    targets: list[AgentRoutingSwitchItem] = Field(..., min_length=1)
    model: str = Field(..., min_length=1, max_length=200)
    fallback_model: str | None = None


def _model_candidates(model_name: str, provider_type: str) -> list[str]:
    candidates = [model_name]
    if model_name in ("deepseek-flash", "deepseek-v4-flash"):
        candidates = ["deepseek-flash", "deepseek-v4-flash"]
    elif "deepseek" in model_name.lower() and provider_type == "DEEPSEEK":
        candidates = [model_name, "deepseek-flash", "deepseek-v4-flash"]
    elif "gemma" in model_name.lower():
        candidates = [
            model_name,
            "gemma-4-31b-it",
            "gemma-4-27b-it",
            "gemma4:31b-cloud",
            "gemma-4-26b-a4b-it",
            "gemma4",
        ]
    return candidates


def _resolve_order(global_priority: list[str] | None) -> list[str]:
    ordered: list[str] = []
    seen: set[str] = set()
    for src in (global_priority or [], DEFAULT_PROVIDER_PRIORITY, SUPPORTED_PROVIDER_ORDER):
        for p in src:
            up = str(p).strip().upper()
            if up and up not in seen and up in SUPPORTED_PROVIDER_ORDER:
                seen.add(up)
                ordered.append(up)
    return ordered


def _resolve_target(
    model_name: str,
    *,
    priority_order: list[str],
    active_keys: list[tuple[AiKey, list[str]]],
    pinned_key_id: str | None = None,
    company_id: str | None = None,
) -> tuple[AiKey | None, str | None]:
    if not model_name:
        return None, None

    is_ds_flash = model_name in ("deepseek-flash", "deepseek-v4-flash", "deepseek-v4.1-flash")
    oc_idx = priority_order.index("OPENCODE") if "OPENCODE" in priority_order else 999
    ds_idx = priority_order.index("DEEPSEEK") if "DEEPSEEK" in priority_order else 999
    oc_leads = oc_idx < ds_idx

    healthy_keys: list[tuple[AiKey, list[str]]] = []
    cooled_keys: list[tuple[AiKey, list[str]]] = []
    for k, km in active_keys:
        if parse_key_usage(getattr(k, "usage", None)).get("rate_limit_retry_after_s"):
            cooled_keys.append((k, km))
        else:
            healthy_keys.append((k, km))

    for pool in (healthy_keys, cooled_keys):
        if not pool:
            continue
        for pass_idx in (0, 1):
            for prov in priority_order:
                if pass_idx == 0:
                    if is_ds_flash and prov == "OPENCODE" and (model_name == "deepseek-v4.1-flash" or oc_leads):
                        candidates = ["deepseek-v4.1-flash", "deepseek-flash", "deepseek-v4-flash"]
                    elif is_ds_flash and prov == "DEEPSEEK" and (model_name != "deepseek-v4.1-flash" and not oc_leads):
                        candidates = ["deepseek-v4-flash", "deepseek-flash"]
                    else:
                        candidates = [model_name]
                else:
                    if is_ds_flash and prov == "OPENCODE":
                        candidates = ["deepseek-v4.1-flash", "deepseek-flash", "deepseek-v4-flash"]
                    elif is_ds_flash and prov == "DEEPSEEK":
                        candidates = ["deepseek-v4-flash", "deepseek-flash"]
                    else:
                        candidates = _model_candidates(model_name, prov)
                        if candidates == [model_name]:
                            continue

                for key, key_models in pool:
                    if str(key.provider).upper() != prov:
                        continue
                    # Enforce tenant isolation parity with runtime ModelManager:
                    # COMPANY keys belong only to their owning company, never templates or other tenants.
                    key_type = str(getattr(key, "key_type", "CENTRAL") or "CENTRAL").upper()
                    key_cid = getattr(key, "company_id", None)
                    if key_type != "CENTRAL" or key_cid:
                        if not company_id or key_cid != company_id:
                            continue
                    if pinned_key_id and key.id != pinned_key_id:
                        continue
                    for target_m in candidates:
                        if target_m in key_models:
                            return key, target_m
    return None, None


@router.get("/agent-routing", response_model=AgentRoutingResponse)
async def get_agent_routing(
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> AgentRoutingResponse:
    cfg_res = await session.execute(select(GlobalAiConfig).limit(1))
    global_cfg = cfg_res.scalar_one_or_none()
    priority_order = _resolve_order(global_cfg.provider_priority if global_cfg else None)

    keys_res = await session.execute(
        select(AiKey)
        .where(AiKey.is_active.is_(True))
        .order_by(AiKey.priority.asc(), AiKey.created_at.asc())
    )
    keys = list(keys_res.scalars().all())

    models_res = await session.execute(
        select(AiModelConfig)
        .where(AiModelConfig.is_enabled.is_(True))
        .order_by(AiModelConfig.priority.asc(), AiModelConfig.created_at.asc())
    )
    models_by_key: dict[str, list[str]] = {}
    for row in models_res.scalars().all():
        models_by_key.setdefault(row.key_id, []).append(row.model_name)

    active_keys: list[tuple[AiKey, list[str]]] = [
        (k, models_by_key.get(k.id, [])) for k in keys
    ]

    available_models: list[AvailableRoutingModel] = []
    seen_pairs: set[tuple[str, str]] = set()
    for key, kmodels in active_keys:
        if str(getattr(key, "key_type", "CENTRAL") or "CENTRAL").upper() != "CENTRAL" or getattr(key, "company_id", None):
            continue
        for m in kmodels:
            pair = (str(key.provider).upper(), m)
            if pair in seen_pairs:
                continue
            seen_pairs.add(pair)
            available_models.append(
                AvailableRoutingModel(
                    model_name=m,
                    provider=str(key.provider).upper(),
                    key_id=key.id,
                    key_name=key.name,
                )
            )

    items: list[AgentRoutingEntry] = []

    tpl_res = await session.execute(
        select(AgentTemplate).order_by(AgentTemplate.is_active.desc(), AgentTemplate.name.asc())
    )
    templates = list(tpl_res.scalars().all())
    tpl_default_map: dict[str, str] = {}
    for tpl in templates:
        mp = tpl.model_policy or {}
        configured = str(mp.get("default") or "deepseek-flash")
        tpl_default_map[tpl.slug] = configured
        fb_raw = mp.get("fallback")
        fb = ", ".join(fb_raw) if isinstance(fb_raw, list) else (str(fb_raw) if fb_raw else None)
        matched_key, matched_model = _resolve_target(
            configured,
            priority_order=priority_order,
            active_keys=active_keys,
        )
        items.append(
            AgentRoutingEntry(
                kind="template",
                id=tpl.slug,
                slug=tpl.slug,
                name=tpl.name,
                role=tpl.role,
                company_id=None,
                is_active=bool(tpl.is_active),
                configured_model=configured,
                fallback_model=fb,
                resolved_provider=str(matched_key.provider).upper() if matched_key else None,
                resolved_key_id=matched_key.id if matched_key else None,
                resolved_key_name=matched_key.name if matched_key else None,
                resolved_model=matched_model,
                status="ok" if matched_key else "missing_key",
            )
        )

    agents_res = await session.execute(
        select(Agent)
        .where(Agent.status != "ARCHIVED")
        .order_by(Agent.status.asc(), Agent.name.asc())
        .limit(2000)
    )
    for ag in agents_res.scalars().all():
        mp = ag.model_policy or {}
        cfg = ag.config or {}
        configured = str(
            mp.get("default")
            or ag.model
            or (tpl_default_map.get(ag.template_slug or "") if ag.template_slug else None)
            or "deepseek-flash"
        )
        fb_raw = mp.get("fallback")
        fb = ", ".join(fb_raw) if isinstance(fb_raw, list) else (str(fb_raw) if fb_raw else None)
        pinned_key = cfg.get("key_id") or cfg.get("keyId")
        matched_key, matched_model = _resolve_target(
            configured,
            priority_order=priority_order,
            active_keys=active_keys,
            pinned_key_id=str(pinned_key) if pinned_key else None,
            company_id=ag.company_id,
        )
        items.append(
            AgentRoutingEntry(
                kind="agent",
                id=ag.id,
                slug=ag.template_slug,
                name=ag.name,
                role=ag.role,
                company_id=ag.company_id,
                is_active=str(ag.status).upper() == "ACTIVE",
                configured_model=configured,
                fallback_model=fb,
                resolved_provider=str(matched_key.provider).upper() if matched_key else None,
                resolved_key_id=matched_key.id if matched_key else None,
                resolved_key_name=matched_key.name if matched_key else None,
                resolved_model=matched_model,
                status="ok" if matched_key else "missing_key",
            )
        )

    return AgentRoutingResponse(
        provider_priority=priority_order,
        available_models=available_models,
        items=items,
    )


@router.patch("/agent-routing")
async def update_agent_routing(
    payload: AgentRoutingUpdateRequest,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> dict[str, int | str]:
    target_model = payload.model.strip()
    updated = 0
    for target in payload.targets:
        if target.kind == "template":
            tpl = await session.get(AgentTemplate, target.id)
            if not tpl:
                continue
            mp = dict(tpl.model_policy or {})
            mp["default"] = target_model
            if payload.fallback_model is not None:
                mp["fallback"] = payload.fallback_model.strip() or None
            apply_admin_edits(tpl, {"model_policy": mp})
            updated += 1
        elif target.kind == "agent":
            ag = await session.get(Agent, target.id)
            if not ag:
                continue
            mp = dict(ag.model_policy or {})
            mp["default"] = target_model
            if payload.fallback_model is not None:
                mp["fallback"] = payload.fallback_model.strip() or None
            ag.model_policy = mp
            ag.model = target_model
            updated += 1

    if updated == 0:
        raise HTTPException(status_code=404, detail="No matching templates or agents found")

    await session.commit()
    model_manager._clear_all_caches()
    logger.info("agent_routing_updated", updated=updated, model=target_model)
    return {"updated": updated, "model": target_model}
