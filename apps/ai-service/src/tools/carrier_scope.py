"""Tenant shipping carrier capability scope — capability-driven tool gating.

Mirrors ``app_scope.py`` for shipping carriers: tools that rely on a specific
carrier API (e.g. Turbo support tickets, Turbo direct shipment conversations,
Turbo area/governorate lookup) are automatically hidden from the LLM schema
and refused at execution time for companies that do not have a carrier
supporting that capability.

When a new carrier adapter (e.g. Bosta or Mega tickets/areas) ships, add its
providerKey to the corresponding set in ``CAPABILITY_PROVIDERS`` — every agent
on the platform inherits it automatically with zero prompt changes.

Cached per company for 60 seconds. Lookup failures return ``None`` (fail-open
to avoid breaking live chats on transient DB hiccups).
"""

from __future__ import annotations

import time
from collections.abc import Iterable

import structlog

from src.tools.names import canonical_tool_name

logger = structlog.get_logger(__name__)

_CARRIER_TTL_SECONDS = 60.0

CARRIER_CAPABILITY_TICKETS = "carrier_tickets"
CARRIER_CAPABILITY_SHIPMENT_CHAT = "carrier_shipment_chat"
CARRIER_CAPABILITY_AREA_MAP = "carrier_area_map"
CARRIER_CAPABILITY_LIVE_TRACK = "carrier_live_track"

# Provider keys that currently implement each capability in the backend.
CAPABILITY_PROVIDERS: dict[str, frozenset[str]] = {
    CARRIER_CAPABILITY_TICKETS: frozenset({"TURBO"}),
    CARRIER_CAPABILITY_SHIPMENT_CHAT: frozenset({"TURBO"}),
    CARRIER_CAPABILITY_AREA_MAP: frozenset({"TURBO"}),
    CARRIER_CAPABILITY_LIVE_TRACK: frozenset(
        {"TURBO", "BOSTA", "MEGA", "QP_EXPRESS", "HASHTAG", "LG_EXPRESS"}
    ),
}

# Tools that require a specific carrier capability to function.
# Core multi-carrier tools (shipment_track, shipping_customer_answer,
# shipping_rates, shipping_companies_list, order_*, return_*) are NOT listed
# here and stay available for all stores regardless of carrier.
CARRIER_TOOL_CAPABILITY: dict[str, str] = {
    # Carrier support tickets (currently Turbo API)
    "shipping_ticket_list": CARRIER_CAPABILITY_TICKETS,
    "shipping_ticket_get": CARRIER_CAPABILITY_TICKETS,
    "shipping_ticket_create": CARRIER_CAPABILITY_TICKETS,
    "shipping_ticket_reply": CARRIER_CAPABILITY_TICKETS,
    "shipping_ticket_categories": CARRIER_CAPABILITY_TICKETS,
    "shipping_thread_list": CARRIER_CAPABILITY_TICKETS,
    "shipping_thread_get": CARRIER_CAPABILITY_TICKETS,
    "shipping_thread_reply": CARRIER_CAPABILITY_TICKETS,
    # Direct shipment courier/branch chat (currently Turbo API)
    "shipment_conversation_list": CARRIER_CAPABILITY_SHIPMENT_CHAT,
    "shipment_conversation_get": CARRIER_CAPABILITY_SHIPMENT_CHAT,
    "shipment_conversation_send": CARRIER_CAPABILITY_SHIPMENT_CHAT,
    # Carrier area/governorate live map (currently Turbo API)
    "search_area_by_text": CARRIER_CAPABILITY_AREA_MAP,
    "shipping_company_governorates": CARRIER_CAPABILITY_AREA_MAP,
    "shipping_company_areas": CARRIER_CAPABILITY_AREA_MAP,
}

# company_id -> (capabilities set, expiry)
_cache: dict[str, tuple[set[str], float]] = {}


def invalidate_company_carriers(company_id: str | None = None) -> None:
    """Drop the cached carrier capabilities for one company, or all companies."""
    if company_id:
        _cache.pop(str(company_id), None)
    else:
        _cache.clear()


def required_carrier_capability(tool_name: str | None) -> str | None:
    """Return the carrier capability required by ``tool_name``, or None if carrier-agnostic."""
    canonical = canonical_tool_name(tool_name).lower()
    if not canonical:
        return None
    return CARRIER_TOOL_CAPABILITY.get(canonical)


def capabilities_for_carriers(carriers: Iterable[str]) -> set[str]:
    """Derive supported capability flags from a company's active carrier provider keys."""
    normalized = {str(c or "").strip().upper() for c in carriers if str(c or "").strip()}
    caps: set[str] = set()
    for cap_name, supported_providers in CAPABILITY_PROVIDERS.items():
        if normalized & supported_providers:
            caps.add(cap_name)
    return caps


async def get_company_carrier_capabilities(company_id: str) -> set[str] | None:
    """Resolve active shipping carrier capabilities for a tenant from Postgres.

    Returns a set of capability names (possibly empty for manual/no-carrier stores),
    or ``None`` if the lookup could not run (fail-open).
    """
    if not company_id:
        return None

    now = time.monotonic()
    cached = _cache.get(company_id)
    if cached and cached[1] > now:
        return set(cached[0])

    try:
        from sqlalchemy import text
        import src.db.session as _db_mod

        session_factory = getattr(_db_mod, "async_session", None)
        if session_factory is None:
            return None

        carriers: set[str] = set()
        async with session_factory() as sess:
            comp_res = await sess.execute(
                text(
                    """
                    SELECT "turboEnabled", "turboApiKey", "turboMainClientCode",
                           "bostaEnabled", "bostaApiKey"
                    FROM public.companies
                    WHERE id = :cid
                    LIMIT 1
                    """
                ),
                {"cid": company_id},
            )
            comp = comp_res.first()
            if comp is not None:
                if (getattr(comp, "turboApiKey", None) or getattr(comp, "turboMainClientCode", None)) and getattr(
                    comp, "turboEnabled", True
                ) is not False:
                    carriers.add("TURBO")
                if getattr(comp, "bostaApiKey", None) and getattr(comp, "bostaEnabled", True) is not False:
                    carriers.add("BOSTA")

            sc_res = await sess.execute(
                text(
                    """
                    SELECT "providerKey", "integrationMode"
                    FROM public.shipping_companies
                    WHERE "companyId" = :cid AND "isActive" = true
                    """
                ),
                {"cid": company_id},
            )
            for row in sc_res.fetchall():
                pkey = str(getattr(row, "providerKey", None) or "").strip().upper()
                mode = str(getattr(row, "integrationMode", None) or "").strip().upper()
                if pkey and mode != "DEMO":
                    carriers.add(pkey)

        caps = capabilities_for_carriers(carriers)
        _cache[company_id] = (set(caps), now + _CARRIER_TTL_SECONDS)
        return caps
    except Exception as exc:
        logger.debug("company_carrier_capabilities_lookup_failed", company_id=company_id, error=str(exc))
        return None
