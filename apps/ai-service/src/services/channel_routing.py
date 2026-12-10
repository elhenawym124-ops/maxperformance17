"""Deterministic channel → agent routing (per account).

`ai.agent_channel_bindings` is the source of truth. The legacy
`ai.agents.channels` array is kept as a derived mirror so every existing read
path (orchestration fallback, admin read models, marketplace diff, agent
profile header) keeps working without a migration of its own.
"""
from __future__ import annotations

import uuid
from collections import defaultdict
from typing import Any, Iterable

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.models.agent import Agent as AgentModel
from src.db.models.agent_channel import AgentChannelBinding

logger = structlog.get_logger(__name__)

# Canonical channel keys. Anything unknown is stored lowercased as-is so a new
# channel (voice, storefront, a studio, …) never needs a code change to route.
CHANNEL_CANONICAL = {
    "whatsapp": "whatsapp",
    "wa": "whatsapp",
    "telegram": "telegram",
    "tg": "telegram",
    "messenger": "messenger",
    "facebook": "messenger",
    "facebook_messenger": "messenger",
    "facebook_messenger_dm": "messenger",
    "instagram": "instagram",
    "instagram_dm": "instagram",
    "web_chat": "web_chat",
    "webchat": "web_chat",
    "widget": "web_chat",
    "site": "web_chat",
    "dashboard": "dashboard",
    "chat": "dashboard",
    "merchant": "dashboard",
    "marketing_studio": "marketing_studio",
    "inventory_studio": "inventory_studio",
    "voice": "voice",
    "storefront": "storefront",
    "browser": "browser",
    "tiktok": "tiktok",
}

# A stored `messenger` binding must still answer a `facebook` runtime event.
CHANNEL_LOOKUP_VARIANTS = {"messenger": ("messenger", "facebook")}

ANY_ACCOUNT = "*"


def canonical_channel(channel: object) -> str:
    key = str(channel or "").strip().lower()
    return CHANNEL_CANONICAL.get(key, key)


def channel_lookup_variants(channel: object) -> tuple[str, ...]:
    canonical = canonical_channel(channel)
    return CHANNEL_LOOKUP_VARIANTS.get(canonical, (canonical,))


def normalize_account_id(account_id: object) -> str:
    value = str(account_id or "").strip()
    return value or ANY_ACCOUNT


def _normalized_channel_list(channels: Iterable[object] | None) -> list[str]:
    return [str(channel or "").strip().lower() for channel in (channels or []) if str(channel or "").strip()]


async def resolve_channel_binding(
    session: AsyncSession,
    *,
    company_id: str,
    channel: str,
    account_id: str | None = None,
) -> AgentChannelBinding | None:
    """Exact account binding first, then the channel-wide `*` binding.

    Returns None when nothing is bound (caller falls back to the legacy
    `ai.agents.channels` array) — never raises on a routing lookup.
    """
    if not company_id or not channel:
        return None

    variants = channel_lookup_variants(channel)
    account = normalize_account_id(account_id)
    attempts = [account] if account == ANY_ACCOUNT else [account, ANY_ACCOUNT]

    for candidate in attempts:
        try:
            stmt = (
                select(AgentChannelBinding)
                .join(AgentModel, AgentModel.id == AgentChannelBinding.agent_id)
                .where(
                    AgentChannelBinding.company_id == company_id,
                    AgentChannelBinding.channel.in_(variants),
                    AgentChannelBinding.account_id == candidate,
                    AgentChannelBinding.is_active.is_(True),
                    AgentModel.status == "ACTIVE",
                )
                .order_by(AgentChannelBinding.updated_at.desc())
                .limit(1)
            )
            row = (await session.execute(stmt)).scalar_one_or_none()
        except Exception:
            logger.warning("channel_binding_lookup_failed", company_id=company_id, channel=channel, exc_info=True)
            return None
        if row is not None:
            return row
    return None


async def list_company_bindings(session: AsyncSession, company_id: str) -> list[dict[str, Any]]:
    stmt = (
        select(AgentChannelBinding, AgentModel.name, AgentModel.status)
        .outerjoin(AgentModel, AgentModel.id == AgentChannelBinding.agent_id)
        .where(AgentChannelBinding.company_id == company_id)
        .order_by(AgentChannelBinding.channel.asc(), AgentChannelBinding.account_id.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [
        {
            "id": binding.id,
            "channel": binding.channel,
            "account_id": binding.account_id,
            "agent_id": binding.agent_id,
            "agent_name": agent_name,
            "agent_status": agent_status,
            "is_active": bool(binding.is_active),
            "settings": dict(binding.settings or {}),
            "updated_at": binding.updated_at.isoformat() if binding.updated_at else None,
        }
        for binding, agent_name, agent_status in rows
    ]


class BindingValidationError(ValueError):
    """Raised for a malformed / unauthorized bindings payload."""


def _validate_entries(entries: list[dict[str, Any]]) -> dict[tuple[str, str], dict[str, Any]]:
    normalized: dict[tuple[str, str], dict[str, Any]] = {}
    for raw in entries:
        channel = canonical_channel(raw.get("channel"))
        if not channel:
            raise BindingValidationError("كل ربط لازم يكون له قناة")
        account = normalize_account_id(raw.get("account_id"))
        agent_id = str(raw.get("agent_id") or "").strip()
        if not agent_id:
            raise BindingValidationError(f"القناة {channel} بدون وكيل")
        key = (channel, account)
        if key in normalized:
            raise BindingValidationError(f"تكرار في ربط القناة {channel} / {account}")
        settings = raw.get("settings")
        normalized[key] = {
            "channel": channel,
            "account_id": account,
            "agent_id": agent_id,
            "is_active": bool(raw.get("is_active", True)),
            "settings": settings if isinstance(settings, dict) else {},
        }
    return normalized


async def _mirror_agent_channels(
    session: AsyncSession,
    *,
    company_id: str,
    bindings: list[AgentChannelBinding],
) -> list[dict[str, str]]:
    """Reflect bindings back into `ai.agents.channels` (compat mirror).

    A channel owned by an active binding is removed from every other agent's
    array, so the old read paths can never pick a different agent than the
    binding does. Channels with no binding keep their legacy assignment.
    """
    agents = (
        await session.execute(
            select(AgentModel).where(
                AgentModel.company_id == company_id,
                AgentModel.status != "ARCHIVED",
            )
        )
    ).scalars().all()

    owned: dict[str, set[str]] = defaultdict(set)
    claimed: set[str] = set()
    for binding in bindings:
        if not binding.is_active:
            continue
        owned[binding.agent_id].add(binding.channel)
        claimed.add(binding.channel)

    released: list[dict[str, str]] = []
    for agent in agents:
        current = _normalized_channel_list(agent.channels)
        kept = [channel for channel in current if channel not in claimed]
        next_channels = list(kept)
        for channel in sorted(owned.get(agent.id, set())):
            if channel not in next_channels:
                next_channels.append(channel)

        dropped = [channel for channel in current if channel not in next_channels]
        if dropped:
            released.append({"agent_id": agent.id, "agent_name": agent.name, "channels": ",".join(dropped)})

        if sorted(set(current)) != sorted(set(next_channels)):
            agent.channels = next_channels
    return released


async def replace_company_bindings(
    session: AsyncSession,
    *,
    company_id: str,
    entries: list[dict[str, Any]],
    actor_id: str | None = None,
) -> dict[str, Any]:
    """Replace the whole binding set for a company atomically.

    Full-set replacement (not patch) keeps the UI trivially consistent: what
    the merchant sees is exactly what was written.
    """
    if not company_id:
        raise BindingValidationError("company_id مطلوب")

    if len(entries or []) > 200:
        raise BindingValidationError("عدد الربط أكبر من الحد المسموح")

    normalized = _validate_entries(list(entries or []))

    agent_ids = {entry["agent_id"] for entry in normalized.values()}
    if agent_ids:
        agents = (
            await session.execute(
                select(AgentModel).where(
                    AgentModel.company_id == company_id,
                    AgentModel.id.in_(agent_ids),
                )
            )
        ).scalars().all()
        found = {agent.id for agent in agents}
        missing = sorted(agent_ids - found)
        if missing:
            raise BindingValidationError(f"وكيل غير موجود في الشركة: {', '.join(missing)}")
        inactive = sorted(agent.id for agent in agents if agent.status != "ACTIVE")
        if inactive:
            raise BindingValidationError(f"وكيل غير نشط لا يمكن ربطه: {', '.join(inactive)}")

    existing = (
        await session.execute(
            select(AgentChannelBinding).where(AgentChannelBinding.company_id == company_id)
        )
    ).scalars().all()
    existing_by_key = {(binding.channel, binding.account_id): binding for binding in existing}

    created = 0
    updated = 0
    try:
        for key, binding in existing_by_key.items():
            if key not in normalized:
                await session.delete(binding)

        for key, entry in normalized.items():
            row = existing_by_key.get(key)
            if row is None:
                row = AgentChannelBinding(
                    id=f"acb_{uuid.uuid4().hex[:24]}",
                    company_id=company_id,
                    channel=entry["channel"],
                    account_id=entry["account_id"],
                    agent_id=entry["agent_id"],
                    is_active=entry["is_active"],
                    settings=entry["settings"],
                    created_by=actor_id,
                )
                session.add(row)
                created += 1
            else:
                if (
                    row.agent_id != entry["agent_id"]
                    or bool(row.is_active) != entry["is_active"]
                    or (row.settings or {}) != entry["settings"]
                ):
                    row.agent_id = entry["agent_id"]
                    row.is_active = entry["is_active"]
                    row.settings = entry["settings"]
                    updated += 1

        await session.flush()

        final_bindings = (
            await session.execute(
                select(AgentChannelBinding).where(AgentChannelBinding.company_id == company_id)
            )
        ).scalars().all()

        released = await _mirror_agent_channels(
            session, company_id=company_id, bindings=final_bindings
        )

        await session.commit()
    except Exception:
        await session.rollback()
        raise

    logger.info(
        "channel_bindings_replaced",
        company_id=company_id,
        created=created,
        updated=updated,
        deleted=len([key for key in existing_by_key if key not in normalized]),
        released_from=len(released),
    )
    return {
        "created": created,
        "updated": updated,
        "released": released,
        "bindings": await list_company_bindings(session, company_id),
    }
