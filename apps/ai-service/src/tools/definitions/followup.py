from __future__ import annotations

from typing import Any

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

MIN_DELAY_MINUTES = 5
MAX_DELAY_MINUTES = 1440  # 24h — beyond that the backend requires an approved template

# Backend errorCode -> customer-safe Arabic message. The model must never
# promise a follow-up the backend refused to schedule.
_ERROR_MESSAGES_AR: dict[str, str] = {
    "CAP_EXCEEDED": (
        "الرقم ده عنده متابعة مجدولة بالفعل أو وصل للحد الأقصى من المتابعات — "
        "مينفعش أجدول واحدة تانية دلوقتي."
    ),
    "TEMPLATE_REQUIRED": (
        "المتابعة بعد ٢٤ ساعة من آخر رسالة للعميل محتاجة قالب معتمد من واتساب — "
        "مش متاح دلوقتي."
    ),
    "NO_SESSION": "مفيش جلسة واتساب متصلة للمتجر — مش هقدر أبعت المتابعة.",
    "INVALID_DELAY": "المدة المطلوبة غير صحيحة — لازم تكون بين ٥ دقايق و٢٤ ساعة.",
    "PAST_DUE": "وقت المتابعة المطلوب فات — لازم يكون في المستقبل.",
    "NOT_WHATSAPP": "الرقم ده مش مسجل على واتساب — مش هقدر أبعت عليه.",
    "INVALID_PHONE": (
        "محتاج بيانات العميل (رقمه أو معرّفه) عشان أقدر أجدول المتابعة — "
        "لو مش موجودة في المحادثة اطلبها من العميل."
    ),
    "INVALID_MESSAGE": "نص رسالة المتابعة غير صالح.",
    "INVALID_COMPANY": "معرف الشركة غير صالح.",
    "AGENT_FOLLOWUP_DISABLED": (
        "المتابعات المجدولة متوقفة لهذا الوكيل من إعدادات المتجر — "
        "مش هقدر أجدول متابعة، اطلب من العميل يرجع لنا في أي وقت."
    ),
}
_DEFAULT_ERROR_AR = "تعذر جدولة المتابعة."


class ScheduleFollowupInput(BaseModel):
    phone: str | None = Field(
        default=None,
        description=(
            "Customer WhatsApp phone number (digits). Usually auto-injected from the "
            "conversation session — omit it unless the customer gives a different number."
        ),
    )
    customer_id: str | None = Field(
        default=None,
        description=(
            "Customer record ID, auto-injected from the conversation context when omitted. "
            "The backend resolves the phone from it."
        ),
    )
    user_id: str | None = Field(
        default=None,
        description="Customer/user ID (auto-injected from the conversation context)",
    )
    message: str = Field(..., description="The follow-up message text to send to the customer")
    delay_minutes: int = Field(
        default=60,
        ge=MIN_DELAY_MINUTES,
        le=MAX_DELAY_MINUTES,
        description="Minutes from now until the follow-up is sent (5..1440)",
    )
    reason: str | None = Field(
        default=None,
        description="Why the follow-up was requested (customer asked / agreed time / open conversation)",
    )
    template_name: str | None = Field(
        default=None,
        description="Approved WhatsApp template name when the follow-up falls outside the 24h window",
    )
    agent_id: str | None = Field(
        default=None,
        description="Agent ID that scheduled the follow-up (auto-injected from the agent profile)",
    )
    agent_slug: str | None = Field(
        default=None,
        description="Agent template slug (auto-injected from the agent profile)",
    )
    conversation_id: str | None = Field(
        default=None,
        description="Source conversation/thread ID (auto-injected from the conversation context)",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


def _arabic_error(error_code: str | None, fallback: str = "") -> str:
    return _ERROR_MESSAGES_AR.get(
        str(error_code or "").strip().upper(),
        fallback or _DEFAULT_ERROR_AR,
    )


async def schedule_followup(
    input_data: ScheduleFollowupInput | dict[str, Any] | None = None,
    **kwargs: Any,
) -> dict[str, Any]:
    """Schedule a delayed WhatsApp follow-up for the current customer."""
    if isinstance(input_data, ScheduleFollowupInput):
        data = input_data
    else:
        raw = input_data if isinstance(input_data, dict) else kwargs
        data = ScheduleFollowupInput(**raw)

    company_id = (data.company_id or "").strip()
    phone = (data.phone or "").strip()
    customer_id = (data.customer_id or data.user_id or "").strip()
    message = (data.message or "").strip()

    if not company_id:
        return {"status": "error", "message": "معرف الشركة غير متوفر"}
    if not phone and not customer_id:
        # Both are normally auto-injected by the pipeline; only a truly
        # context-less call lands here — ask instead of promising.
        return {
            "status": "error",
            "errorCode": "INVALID_PHONE",
            "message": _arabic_error("INVALID_PHONE"),
        }
    if not message:
        return {"status": "error", "message": "نص رسالة المتابعة مطلوب"}

    delay = int(data.delay_minutes or 0)
    if delay < MIN_DELAY_MINUTES or delay > MAX_DELAY_MINUTES:
        return {
            "status": "error",
            "errorCode": "INVALID_DELAY",
            "message": _arabic_error("INVALID_DELAY"),
        }

    payload: dict[str, Any] = {
        "message": message[:1000],
        "delayMinutes": delay,
    }
    if phone:
        payload["phone"] = phone
    if customer_id:
        payload["customerId"] = customer_id
    if data.reason:
        payload["reason"] = data.reason
    if data.template_name:
        payload["templateName"] = data.template_name
    if data.agent_id:
        payload["agentId"] = data.agent_id
    if data.agent_slug:
        payload["agentSlug"] = data.agent_slug
    if data.conversation_id:
        payload["conversationId"] = data.conversation_id

    try:
        result = await get_backend_client().schedule_whatsapp_followup(company_id, payload)
    except BackendAPIError as exc:
        logger.warning(
            "schedule_followup_backend_error",
            company_id=company_id,
            error_code=exc.error_code,
            error=exc.message[:200],
        )
        return {
            "status": "error",
            "errorCode": exc.error_code or "",
            "message": _arabic_error(exc.error_code, exc.message),
        }
    except Exception as exc:
        logger.error("schedule_followup_failed", company_id=company_id, error=str(exc)[:200])
        return {"status": "error", "message": _DEFAULT_ERROR_AR}

    if not isinstance(result, dict) or result.get("success") is False:
        error_code = str((result or {}).get("errorCode") or "")
        logger.warning(
            "schedule_followup_refused",
            company_id=company_id,
            error_code=error_code,
            error=str((result or {}).get("error") or "")[:200],
        )
        fallback = str((result or {}).get("error") or "")
        return {
            "status": "error",
            "errorCode": error_code,
            "message": _arabic_error(error_code, fallback),
        }

    followup_id = str(result.get("followupId") or "")
    if not followup_id:
        logger.warning("schedule_followup_unexpected_response", result=str(result)[:300])
        return {"status": "error", "message": _DEFAULT_ERROR_AR}

    # approve/suggest policy modes: the row exists but nothing will be sent until the
    # merchant approves, so this is NOT a kept promise (the honesty gate must strip it).
    if result.get("pendingApproval"):
        return {
            "status": "awaiting_approval",
            "followupId": followup_id,
            "scheduledAt": str(result.get("scheduledAt") or ""),
            "delayMinutes": delay,
            "approvalMode": str(result.get("approvalMode") or ""),
            "message": (
                "المتابعة اتعرضت على المسؤول للموافقة — متقولش للعميل إنها اتجدولت، "
                "واطلب منه يرجع لنا في أي وقت."
            ),
        }

    return {
        "status": "success",
        "followupId": followup_id,
        "scheduledAt": str(result.get("scheduledAt") or ""),
        "delayMinutes": delay,
        "message": f"تم جدولة متابعة للعميل بعد {delay} دقيقة.",
    }


def _format_schedule_followup(result: dict[str, Any]) -> str:
    if result.get("status") == "awaiting_approval":
        return (
            "المتابعة جاهزة ومستنية موافقة المسؤول — مفيش رسالة هتتبعت للعميل قبل الموافقة. "
            "قول للعميل الحقيقة وما توعدوش بإرسال، واطلب منه يرجع لنا في أي وقت."
        )
    if result.get("status") != "success":
        return f"تعذر جدولة المتابعة: {result.get('message') or _DEFAULT_ERROR_AR}"
    return (
        f"تم جدولة متابعة للعميل بعد {result.get('delayMinutes')} دقيقة."
        f"\nموعد الإرسال: {result.get('scheduledAt')}"
        "\nمتوعدش العميل بوقت زيادة على اللي اتحدد، ومتذكرش أي تفاصيل داخلية."
    )


schedule_followup_tool = FunctionTool(
    name="schedule_followup",
    description=(
        "Schedule ONE WhatsApp follow-up message to the current customer after a delay of "
        "5..1440 minutes. Use ONLY when the customer explicitly asks to be contacted later, "
        "agrees on a specific time, or an open conversation genuinely needs a follow-up. "
        "Never use for marketing broadcasts or bulk messages. The per-agent policy may cap the "
        "delay or route the request for merchant approval (result status 'awaiting_approval' = "
        "not scheduled yet). On errorCode (CAP_EXCEEDED / TEMPLATE_REQUIRED / NO_SESSION / "
        "INVALID_DELAY / INVALID_PHONE / INVALID_MESSAGE / AGENT_FOLLOWUP_DISABLED / "
        "INVALID_COMPANY) tell the customer the truth and do NOT promise a follow-up."
    ),
    func=schedule_followup,
    input_model=ScheduleFollowupInput,
    format_result=_format_schedule_followup,
    # The customer asked to be contacted later; one conversation, never a broadcast.
    facts=ToolFacts("جدولة متابعة", "direct"),
)

__all_tools__ = [schedule_followup_tool]
