from __future__ import annotations

from typing import Any, Literal

from agent_framework import FunctionTool
from pydantic import BaseModel, Field, model_validator
from src.tools.facts import ToolFacts


class CustomerChatHistoryInput(BaseModel):
    phone: str | None = Field(
        default=None,
        description="Customer phone number (e.g. '01223506237' or '+201223506237')",
    )
    order_number: str | None = Field(
        default=None,
        description="Order number or tracking code (e.g. 'ORD-417662-747') to resolve the customer and order notifications",
    )
    customer_id: str | None = Field(
        default=None,
        description="Optional Customer ID",
    )
    channel: Literal["ALL", "WHATSAPP", "MESSENGER"] = Field(
        default="ALL",
        description="Filter channel: 'ALL' (WhatsApp + Messenger), 'WHATSAPP', or 'MESSENGER'",
    )
    limit: int = Field(
        default=40,
        ge=1,
        le=100,
        description="Maximum number of messages per channel to return (1-100)",
    )
    company_id: str | None = Field(
        default=None,
        description="Tenant ID (auto-injected)",
    )

    @model_validator(mode="before")
    @classmethod
    def _aliases(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if "orderNumber" in data and "order_number" not in data:
                data["order_number"] = data["orderNumber"]
            if "customerId" in data and "customer_id" not in data:
                data["customer_id"] = data["customerId"]
        return data


async def customer_chat_history(input_data: CustomerChatHistoryInput) -> dict[str, Any]:
    """Read a customer's chronological WhatsApp and Facebook Messenger conversation history
    along with automated WhatsApp notification logs for an order or phone number."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    if not any([input_data.phone, input_data.order_number, input_data.customer_id]):
        return {
            "success": False,
            "error": "MISSING_TARGET",
            "message": "يرجى تمرير رقم هاتف العميل أو رقم الطلب لقراءة المحادثات.",
        }

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        return await client.get_customer_chat_history(
            company_id=company_id,
            phone=input_data.phone,
            order_number=input_data.order_number,
            customer_id=input_data.customer_id,
            channel=input_data.channel,
            limit=input_data.limit,
        )
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc),
            "message": f"تعذر جلب محادثات العميل: {exc}",
        }


def _format_customer_chat_history(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return result.get("message") or f"تعذر قراءة محادثات العميل: {result.get('error', 'خطأ غير معروف')}"

    if not result.get("found"):
        return result.get("message") or "لا توجد رسائل واتساب أو ماسنجر مسجلة لهذا العميل/الطلب."

    counts = result.get("counts") or {}
    cust = result.get("customer") or {}
    order = result.get("order") or {}
    lines = [
        f"سجل محادثات العميل: {cust.get('name') or 'غير مسمى'} ({cust.get('phone') or 'بدون رقم'})"
        + (f" — طلب #{order.get('orderNumber')}" if order.get("orderNumber") else ""),
        f"عدد الرسائل — واتساب: {counts.get('whatsapp', 0)} | ماسنجر/فيسبوك: {counts.get('messenger', 0)} | إشعارات واتساب الآلية: {counts.get('notifications', 0)}",
    ]

    timeline = result.get("timeline") or []
    if timeline:
        lines.append("أحدث الرسائل:")
        for msg in timeline[-15:]:
            ts = str(msg.get("timestamp") or "")[:16].replace("T", " ")
            ch = msg.get("channel") or "CHAT"
            sender = msg.get("sender") or ("العميل" if msg.get("isFromCustomer") else "المتجر")
            body = str(msg.get("content") or "").strip().replace("\n", " ")[:180]
            lines.append(f"• [{ts}] [{ch}] {sender}: {body}")

    logs = result.get("notificationLogs") or []
    if logs:
        lines.append("إشعارات الواتساب المرسلة:")
        for lg in logs[:5]:
            ts = str(lg.get("timestamp") or "")[:16].replace("T", " ")
            lines.append(f"• [{ts}] {lg.get('eventType')} ({lg.get('status')})")

    return "\n".join(lines)


customer_chat_history_tool = FunctionTool(
    name="customer_chat_history",
    description=(
        "Read a customer's chronological WhatsApp and Facebook Messenger chat messages and "
        "WhatsApp notification logs by phone number, order number, or customer ID. "
        "Internal merchant/admin review tool only."
    ),
    func=customer_chat_history,
    input_model=CustomerChatHistoryInput,
    format_result=_format_customer_chat_history,
    facts=ToolFacts("سجل محادثات العميل", "read", only=("staff",), unlockable=True),
)

__all_tools__ = [
    customer_chat_history_tool,
]
