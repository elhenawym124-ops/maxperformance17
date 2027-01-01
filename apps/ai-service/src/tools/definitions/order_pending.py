"""order_create_pending — register a chat order as PENDING for merchant review.

Why a separate tool (merchant request 2026-12-14, Ahmed Gad): the two older
creation tools are lax by design — ``order_create_draft`` tells the agent to
call it "even if you don't have all details" and ``order_create_confirmed``
lets the name and address be empty — so both are forbidden on the support
template and chat orders landed on the merchant as manual work. This is the
strict path: complete data or a clear rejection, PENDING only, a duplicate
guard, and an activity-log row carrying the agent and the conversation.
"""

from __future__ import annotations

import json
from typing import Any

import structlog
from agent_framework import FunctionInvocationContext, FunctionTool
from pydantic import BaseModel, Field, field_validator

import src.db.session as _db_mod
from src.tools.repositories.order_repository import (
    AR_DIGIT_TABLE,
    OrderRepository,
    normalize_egyptian_mobile,
)
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

STATUS = "PENDING"
STATUS_LABEL = "قيد الانتظار"
MAX_ITEMS = 20

_REQUIRED: tuple[tuple[str, str], ...] = (
    ("customer_name", "اسم العميل"),
    ("customer_phone", "رقم الموبايل"),
    ("governorate", "المحافظة"),
    ("address", "العنوان أو المنطقة"),
)
_ITEM_REQUIRED: tuple[tuple[str, str], ...] = (
    ("product_name", "اسم المنتج"),
    ("variant", "اللون/النوع"),
    ("quantity", "الكمية"),
)


class PendingOrderItem(BaseModel):
    # Fields are optional at the schema level on purpose: the tool validates
    # them itself so a rejection names the missing data in Arabic instead of
    # surfacing a raw pydantic error.
    product_name: str | None = Field(
        default=None,
        description="اسم المنتج حرفيًا زي ما رجع من product_search",
    )
    variant: str | None = Field(
        default=None,
        description="اللون / النوع / المقاس اللي العميل اختاره بالظبط (لو المنتج بنوع واحد اكتب نوعه)",
    )
    quantity: int | None = Field(
        default=None,
        description="الكمية بالوحدة اللي المتجر بيبيع بيها (كرتونة / قطعة / متر) — رقم صحيح 1 أو أكتر",
    )
    unit_price: float | None = Field(
        default=None,
        description="سعر الوحدة اللي اتقال للعميل — لو سايبه فاضي بيتساب من سعر المنتج في المتجر",
    )

    @field_validator("quantity", mode="before")
    @classmethod
    def _coerce_quantity(cls, value: Any) -> Any:
        # Arabic-Indic digits arrive as strings; anything unparsable becomes None
        # so the tool reports it as a missing quantity.
        if isinstance(value, str):
            digits = value.translate(AR_DIGIT_TABLE).strip()
            return int(digits) if digits.isdigit() else None
        return value

    @field_validator("unit_price", mode="before")
    @classmethod
    def _coerce_unit_price(cls, value: Any) -> Any:
        if isinstance(value, str):
            try:
                return float(value.translate(AR_DIGIT_TABLE).strip())
            except ValueError:
                return None
        return value


class OrderCreatePendingInput(BaseModel):
    customer_name: str | None = Field(default=None, description="اسم العميل كامل — إلزامي")
    customer_phone: str | None = Field(
        default=None,
        description="موبايل مصري 11 رقم (010 / 011 / 012 / 015) — إلزامي؛ بيقبل الأرقام العربية و +20",
    )
    governorate: str | None = Field(default=None, description="المحافظة — إلزامي")
    address: str | None = Field(
        default=None,
        description="العنوان بالتفصيل أو اسم المنطقة — إلزامي",
    )
    city: str | None = Field(default=None, description="المدينة / المنطقة لو منفصلة عن العنوان — اختياري")
    items: list[PendingOrderItem] | None = Field(
        default=None,
        description="الأصناف — إلزامي، صنف واحد على الأقل، وكل صنف: المنتج + اللون/النوع + الكمية",
    )
    notes: str | None = Field(default=None, description="ملاحظات العميل على الطلب — اختياري")
    conversation_id: str | None = Field(default=None, description="Conversation reference (auto-injected)")
    agent_id: str | None = Field(default=None, description="Verified running agent id (auto-injected)")
    agent_name: str | None = Field(default=None, description="Verified running agent name (auto-injected)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @field_validator("items", mode="before")
    @classmethod
    def _coerce_items(cls, value: Any) -> Any:
        # The model sometimes sends one object (or a JSON string) instead of a list.
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except json.JSONDecodeError:
                return None
        if isinstance(value, dict):
            return [value]
        return value


def _clean(value: Any) -> str:
    return " ".join(str(value or "").split())


def _thread_id(ctx: FunctionInvocationContext | None) -> str | None:
    """Conversation fallback for the SDK runtime, which does not inject it."""
    state = getattr(getattr(ctx, "session", None), "state", None)
    if not isinstance(state, dict):
        return None
    return str(((state.get("maxp_context") or {}).get("thread_id")) or "").strip() or None


def _rejected(error_code: str, missing_fields: list[str], problems: str) -> dict[str, Any]:
    message = (
        f"الأوردر اترفض ومتسجلش — ناقص: {problems}. "
        "اطلب البيانات دي من العميل في سطر واحد، ومتسجلش الأوردر غير لما تكتمل. "
        "ممنوع تقول للعميل إن الطلب اتسجل."
    )
    return {
        "success": False,
        "errorCode": error_code,
        "missingFields": missing_fields,
        "error": message,
        "message": message,
    }


def _items(input_data: OrderCreatePendingInput) -> list[dict[str, Any]]:
    return [
        {
            "product_name": _clean(raw.product_name),
            "variant": _clean(raw.variant),
            "quantity": raw.quantity,
            "unit_price": raw.unit_price,
        }
        for raw in input_data.items or []
    ]


def refuse_incomplete(input_data: OrderCreatePendingInput, thread_id: str | None = None) -> dict[str, Any] | None:
    """Why this order cannot be registered, or None. Looks at the call only, so a preview asks it too."""
    if not input_data.company_id:
        message = "بيانات المتجر غير متاحة — تعذّر تسجيل الأوردر."
        return {"success": False, "errorCode": "MISSING_COMPANY", "error": message, "message": message}

    missing_fields: list[str] = []
    for key, _ in _REQUIRED:
        if not _clean(getattr(input_data, key)):
            missing_fields.append(key)

    if input_data.customer_phone and not normalize_egyptian_mobile(input_data.customer_phone):
        missing_fields.append("customer_phone")

    if not (input_data.conversation_id or thread_id or "").strip():
        missing_fields.append("conversation_id")

    items = _items(input_data)
    if not items:
        missing_fields.append("items")
    if len(items) > MAX_ITEMS:
        # Never trim silently: a shortened basket is a wrong order.
        message = f"الطلب فيه {len(items)} صنف والحد الأقصى {MAX_ITEMS} — اتسجلش. قسّم الطلب بأصناف أقل."
        return {"success": False, "errorCode": "TOO_MANY_ITEMS", "error": message, "message": message}
    for idx, item in enumerate(items):
        for key, _ in _ITEM_REQUIRED:
            value = item[key]
            if value is None or (isinstance(value, str) and not value) or (key == "quantity" and value < 1):
                missing_fields.append(f"items[{idx}].{key}")

    if missing_fields:
        return _rejected(
            "MISSING_FIELDS", missing_fields, _describe(missing_fields, phone_blank=not _clean(input_data.customer_phone)),
        )
    return None


async def order_create_pending(
    input_data: OrderCreatePendingInput, ctx: FunctionInvocationContext | None = None,
) -> dict[str, Any]:
    refusal = refuse_incomplete(input_data, _thread_id(ctx))
    if refusal:
        return refusal
    company_id = input_data.company_id or ""
    conversation_id = (input_data.conversation_id or _thread_id(ctx) or "").strip()

    # Who is running comes from verified runtime context, never from the model:
    # the chat pipeline injects it (the task scope is invisible inside the
    # workflow executor), the SDK runtime falls back to the scope + ctx metadata.
    from src.pipeline.agent_scope import current_agent_id

    agent_id = input_data.agent_id or current_agent_id() or ""
    metadata = getattr(ctx, "metadata", None)
    agent_name = input_data.agent_name or (
        metadata.get("agent_name") if isinstance(metadata, dict) else None
    )

    sf = _db_mod.async_session
    async with sf() as sess:
        result = await OrderRepository(sess).create_pending_order(
            company_id,
            customer_name=_clean(input_data.customer_name),
            customer_phone=normalize_egyptian_mobile(input_data.customer_phone) or "",
            governorate=_clean(input_data.governorate),
            address=_clean(input_data.address),
            city=_clean(input_data.city) or None,
            items=_items(input_data),
            notes=_clean(input_data.notes) or None,
            conversation_id=conversation_id,
            agent_id=agent_id or None,
            agent_name=agent_name,
        )

    if result.get("created"):
        result["action"] = "ORDER_CREATED_PENDING"
        result["statusLabel"] = STATUS_LABEL
        result["message"] = (
            f"الأوردر اتسجل برقم {result['orderNumber']} وحالته «{STATUS_LABEL}». "
            "قول للعميل الرقم وإن الطلب متسجل ومستني تأكيد المتجر — متقولش إنه مؤكد."
        )
        # Notify the merchant team (in-app / WhatsApp / Telegram per tenant
        # opt-in alert settings). Notification errors never fail the order.
        try:
            from src.tools.backend_client import get_backend_client

            await get_backend_client().notify_new_order(
                company_id=company_id,
                order_number=str(result["orderNumber"]),
                source="conversation",
            )
        except Exception as notify_exc:  # noqa: BLE001
            logger.warning(
                "order_create_pending_notify_failed",
                order_number=result.get("orderNumber"),
                error=str(notify_exc)[:200],
            )
    return result


def _describe(missing_fields: list[str], *, phone_blank: bool) -> str:
    labels = dict(_REQUIRED)
    item_labels = dict(_ITEM_REQUIRED)
    parts: list[str] = []
    for field in missing_fields:
        if field == "customer_phone":
            parts.append(
                "رقم الموبايل" if phone_blank
                else "رقم موبايل مصري صحيح (11 رقم يبدأ بـ 010 / 011 / 012 / 015)"
            )
        elif field in labels:
            parts.append(labels[field])
        elif field == "items":
            parts.append("الأصناف (المنتج + اللون/النوع + الكمية)")
        elif field == "conversation_id":
            parts.append("رقم المحادثة")
        elif field.startswith("items["):
            idx, _, key = field[len("items["):].partition("].")
            parts.append(f"الصنف {int(idx) + 1}: {item_labels.get(key, key)}")
    return "، ".join(dict.fromkeys(parts))


order_create_pending_tool = FunctionTool(
    name="order_create_pending",
    description=(
        "Register a NEW order from the conversation as PENDING (قيد الانتظار) for merchant review. "
        "Use when the customer says they want to buy (عايز أطلب / أكد / عايز 3 كراتين …). "
        "The order is ALWAYS saved PENDING: you can never confirm it and must never tell the customer it is confirmed. "
        "Before calling, you MUST have from the customer — ask in ONE short message for whatever is missing, never guess or invent: "
        "customer_name, customer_phone (Egyptian mobile), governorate, address, and for every item product_name + variant (اللون/النوع) + quantity. "
        "Incomplete calls are rejected with the missing fields. "
        "If the same phone + same items was registered recently, the result returns duplicate=true with the existing orderNumber — "
        "tell the customer that number instead of creating another. "
        "On success read orderNumber from the result and tell the customer; never make up an order number."
    ),
    func=order_create_pending,
    input_model=OrderCreatePendingInput,
    # The PENDING status is the merchant's gate: waiting here would leave the customer without an order number.
    facts=ToolFacts("تسجيل طلب قيد الانتظار", "direct", refuses=refuse_incomplete),
)

__all_tools__ = [order_create_pending_tool]
