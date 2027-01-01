"""Pluggable active-order context provider for commerce/operations agents.

Emits structured JSON inside ``<active_order>...</active_order>`` so the core
runtime stays domain- and language-agnostic while preserving the static system
prompt prefix for provider KV caching.
"""

from __future__ import annotations

import json
import re
from typing import Any

import structlog

from src.context.public_comment import answers_in_public

logger = structlog.get_logger(__name__)

CUSTOMER_CHANNELS = {
    "chat",
    "facebook",
    "facebook_messenger",
    "messenger",
    "whatsapp",
    "telegram",
}

_CUID_RE = re.compile(r"^c[a-z0-9]{20,}$")
_EG_PHONE_RE = re.compile(r"(?<!\d)(?:\+?20|0020)?0?1[0125]\d{8}(?!\d)")
# Arabic-Indic (U+0660..) and Persian (U+06F0..) digits to ASCII.
_ARABIC_DIGITS_MAP = {base + digit: str(digit) for base in (0x0660, 0x06F0) for digit in range(10)}


def _normalize_eg_phone_match(raw: str) -> str:
    digits = re.sub(r"\D", "", raw.translate(_ARABIC_DIGITS_MAP))
    if digits.startswith("0020"):
        digits = "0" + digits[4:]
    elif digits.startswith("20") and len(digits) == 12:
        digits = "0" + digits[2:]
    elif len(digits) == 10 and digits.startswith("1"):
        digits = "0" + digits
    return digits


def looks_like_cuid(value: str | None) -> bool:
    """Validate CUID format before querying relational ID columns."""
    return bool(value and _CUID_RE.match(str(value)))


async def resolve_order_identifiers(ctx: Any) -> dict[str, str | None]:
    """Resolve conversation, customer, and phone identifiers for order lookup."""
    out: dict[str, str | None] = {"conv": None, "cust": None, "phone": None}
    try:
        if looks_like_cuid(getattr(ctx, "conversation_id", None)):
            out["conv"] = str(ctx.conversation_id)
        if looks_like_cuid(getattr(ctx, "customer_id", None)):
            out["cust"] = str(ctx.customer_id)

        external_mem = getattr(ctx, "external_memory_context", None) or {}
        if isinstance(external_mem, dict) and external_mem.get("extractedPhone"):
            candidate = _normalize_eg_phone_match(str(external_mem["extractedPhone"]))
            if candidate:
                out["phone"] = candidate

        import src.db.session as _db_mod
        from sqlalchemy import text as _text

        if _db_mod.async_session is not None and looks_like_cuid(getattr(ctx, "conversation_id", None)):
            async with _db_mod.async_session() as sess:
                row = (
                    await sess.execute(
                        _text(
                            'SELECT conv."customerId" AS cust, c.phone AS phone '
                            "FROM public.conversations conv "
                            'LEFT JOIN public.customers c ON c.id = conv."customerId" '
                            "WHERE conv.id = :cid LIMIT 1"
                        ),
                        {"cid": ctx.conversation_id},
                    )
                ).mappings().first()
                if row:
                    if row["cust"]:
                        out["cust"] = str(row["cust"])
                    if row["phone"] and str(row["phone"]).strip():
                        out["phone"] = str(row["phone"]).strip()

                if not out["phone"]:
                    msgs = (
                        await sess.execute(
                            _text(
                                "SELECT m.content FROM public.messages m "
                                'WHERE m."conversationId" = :cid AND m."isFromCustomer" = true '
                                'ORDER BY m."createdAt" DESC LIMIT 40'
                            ),
                            {"cid": ctx.conversation_id},
                        )
                    ).scalars().all()
                    for content in msgs:
                        normalized_text = str(content or "").translate(_ARABIC_DIGITS_MAP)
                        match = _EG_PHONE_RE.search(normalized_text)
                        if match:
                            out["phone"] = _normalize_eg_phone_match(match.group(0))
                            break
    except Exception as exc:
        logger.debug("order_identifier_resolve_failed", error=str(exc))
    return out


def _normalize_delivery_address(governorate: Any, city: Any, raw_address: Any) -> str:
    addr = str(raw_address or "").strip()
    if addr.startswith("{"):
        try:
            addr_obj = json.loads(addr)
            if isinstance(addr_obj, dict):
                addr_vals: list[str] = []
                for k, v in addr_obj.items():
                    v_str = str(v).strip()
                    if isinstance(v, str) and v_str and k not in {"city", "governorate"} and v_str not in addr_vals:
                        addr_vals.append(v_str)
                addr = ", ".join(addr_vals)
        except Exception:
            pass
    parts: list[str] = []
    for p in (governorate, city, addr):
        p_str = str(p or "").strip()
        if p_str and p_str not in parts:
            parts.append(p_str)
    return ", ".join(parts)


async def build_active_order_block(
    ctx: Any,
    *,
    identifier_resolver: Any | None = None,
) -> str:
    """Return a compact structured ``<active_order>`` JSON block for dynamic tail injection."""
    try:
        channel = str(getattr(ctx, "channel", "") or "").lower()
        if channel not in CUSTOMER_CHANNELS or answers_in_public(ctx):
            return ""

        resolver = identifier_resolver or resolve_order_identifiers
        ids = await resolver(ctx)
        if not any(ids.values()):
            return ""

        import src.db.session as _db_mod
        from sqlalchemy import text as _text

        if _db_mod.async_session is None:
            return ""

        async with _db_mod.async_session() as sess:
            order = (
                await sess.execute(
                    _text(
                        'SELECT o."orderNumber", o.status::text AS status, '
                        'o."paymentMethod"::text AS payment_method, o."paymentStatus"::text AS payment_status, '
                        "o.total::float8 AS total, o.currency, "
                        'coalesce(o."customerAddress", o."shippingAddress", \'\') AS address, '
                        "coalesce(o.governorate, '') AS governorate, coalesce(o.city, '') AS city, "
                        "to_char(o.\"createdAt\", 'YYYY-MM-DD') AS created_at "
                        "FROM public.orders o "
                        'WHERE o."companyId" = :cid AND ('
                        '(CAST(:conv AS text) IS NOT NULL AND o."conversationId" = CAST(:conv AS text)) OR '
                        '(CAST(:cust AS text) IS NOT NULL AND o."customerId" = CAST(:cust AS text)) OR '
                        '(CAST(:phone AS text) IS NOT NULL AND o."customerPhone" = CAST(:phone AS text))'
                        ") "
                        'AND ('
                        '  (o."createdAt" > now() - interval \'30 days\' '
                        "   AND o.status NOT IN ('DELIVERED','CANCELLED','DUPLICATE_ORDER','REFUNDED',"
                        "   'RETURNED','PARTIALLY_RETURNED','EXCHANGED','PARTIALLY_REFUNDED')) "
                        "  OR (o.status = 'DELIVERED' AND o.\"createdAt\" > now() - interval '14 days')"
                        ') '
                        "ORDER BY CASE WHEN o.status = 'DELIVERED' THEN 1 ELSE 0 END, "
                        'CASE WHEN :conv IS NOT NULL AND o."conversationId" = :conv THEN 0 ELSE 1 END, '
                        'o."createdAt" DESC LIMIT 1'
                    ),
                    {"cid": ctx.company_id, "conv": ids["conv"], "cust": ids["cust"], "phone": ids["phone"]},
                )
            ).mappings().first()
            if not order:
                return ""

            items = (
                await sess.execute(
                    _text(
                        'SELECT coalesce("productName", \'\') AS name, coalesce("productSize", \'\') AS size, '
                        'coalesce("productColor", \'\') AS color, quantity '
                        'FROM public.order_items WHERE "orderId" = ('
                        'SELECT id FROM public.orders WHERE "orderNumber" = :num LIMIT 1) LIMIT 3'
                    ),
                    {"num": order["orderNumber"]},
                )
            ).mappings().all()

        structured_items = []
        for it in items:
            entry: dict[str, Any] = {"name": it["name"] or "item", "quantity": it["quantity"]}
            if it["size"]:
                entry["size"] = it["size"]
            if it["color"]:
                entry["color"] = it["color"]
            structured_items.append(entry)

        payload: dict[str, Any] = {
            "orderNumber": order["orderNumber"],
            "status": order["status"],
            "paymentMethod": order["payment_method"],
            "paymentStatus": order["payment_status"],
            "total": order["total"],
            "currency": order["currency"],
            "createdAt": order["created_at"],
            "directive": "Use these confirmed order facts directly; do not re-ask the customer for them unless they request a change.",
        }
        if structured_items:
            payload["items"] = structured_items
        delivery_address = _normalize_delivery_address(order["governorate"], order["city"], order["address"])
        if delivery_address:
            payload["deliveryAddress"] = delivery_address

        return f"<active_order>\n{json.dumps(payload, ensure_ascii=False)}\n</active_order>"
    except Exception as exc:
        logger.warning("active_order_block_failed", error=str(exc))
        return ""
