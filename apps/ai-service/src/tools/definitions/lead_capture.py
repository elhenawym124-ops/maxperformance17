from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.facts import ToolFacts

# Live-chat lead capture: a free, reversible CRM write (attach the number the
# customer just typed). It must execute immediately — routing it through the
# merchant approval queue would leave the conversation without a number, which
# is exactly the failure this tool exists to fix.


class CustomerUpsertByPhoneInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    phone: str = Field(..., description="رقم موبايل العميل/ولي الأمر اللي بعته في المحادثة (مصري أو دولي)")
    name: str = Field(default="", description="اسم العميل لو معروف من المحادثة (اختياري — الافتراضي من بروفايل القناة)")
    child_name: str = Field(default="", description="اسم الطفل/البطل لو ذكره (اختياري — بيتخزن كمسودة ليد)")
    child_age: int | None = Field(default=None, description="سن الطفل بالأرقام لو ذكره (اختياري)")
    demo_day_id: str = Field(default="", description="معرّف الديمو داي المستهدف من education_info (اختياري)")
    conversation_id: str = Field(default="", description="معرّف المحادثة (auto-injected)")


def _missing_demo_day_fields(payload: dict[str, Any]) -> list[str]:
    missing: list[str] = []
    if not str(payload.get("childName") or "").strip():
        missing.append("child_name")
    try:
        age = int(payload.get("childAge") or 0)
    except (TypeError, ValueError):
        age = 0
    if age <= 0:
        missing.append("child_age")
    if not str(payload.get("demoDayId") or "").strip():
        missing.append("demo_day_id")
    return missing


async def customer_upsert_by_phone(input_data: CustomerUpsertByPhoneInput) -> dict[str, Any]:
    """Save the customer's phone on their CRM record immediately.

    Call this the moment the customer sends a mobile number, BEFORE the rest of
    the data is complete: the number becomes the customer's phone (one customer
    per number) and the remaining slots (child name/age, demo day) stay as a
    draft until they are filled. Then ask for the next missing slot only.
    """
    company_id = (input_data.company_id or "").strip()
    phone = "".join(ch for ch in str(input_data.phone or "") if ch.isdigit() or ch == "+").strip()
    if not company_id:
        return {"success": False, "error": "no company_id"}
    if not phone:
        return {"success": False, "error": "محتاج رقم الموبايل اللي العميل بعته"}

    payload: dict[str, Any] = {"phone": phone}
    if str(input_data.name or "").strip():
        payload["name"] = str(input_data.name).strip()
    if str(input_data.child_name or "").strip():
        payload["childName"] = str(input_data.child_name).strip()
    if input_data.child_age:
        payload["childAge"] = int(input_data.child_age)
    if str(input_data.demo_day_id or "").strip():
        payload["demoDayId"] = str(input_data.demo_day_id).strip()
    if str(input_data.conversation_id or "").strip():
        payload["conversationId"] = str(input_data.conversation_id).strip()

    client = get_backend_client()
    try:
        result = await client.upsert_customer_by_phone(company_id, payload)
    except BackendAPIError as exc:
        return {"success": False, "error": exc.message, "error_code": exc.error_code}
    except Exception as exc:  # network / timeout
        return {"success": False, "error": "تعذر تسجيل الرقم، حاول تاني"}

    data = result.get("data") or {}
    if not result.get("success") or not data.get("customerId"):
        return {"success": False, "error": result.get("error") or "تعذر تسجيل الرقم"}

    saved = data.get("saved") or {}
    conflict = data.get("conflict")
    next_missing = data.get("nextMissingDemoDay")
    if not isinstance(next_missing, list):
        next_missing = _missing_demo_day_fields(payload)

    if conflict:
        note = "الرقم ده مسجل بالفعل على عميل تاني — محتاج مراجعة الفريق قبل أي حفظ."
    elif saved.get("phone"):
        note = "الرقم اتسجل على العميل. كمّلي باقي البيانات (اسم البطل وسنه) وسيبي الحجز للأداة."
    else:
        note = "الرقم موجود بالفعل على العميل — مفيش حاجة اتغيرت."

    # Only education centers have this list; "skipped" means the company has none.
    follow_up = data.get("followUp")
    if follow_up in ("created", "open_request"):
        note += " العميل في قايمة متابعة الفريق وهيتواصلوا معاه."
    elif follow_up == "failed":
        note += " العميل لسه مش في قايمة المتابعة — ممنوع توعده بمكالمة، استخدمي escalate_to_human."

    return {
        "success": True,
        "follow_up": follow_up,
        "customer_id": data.get("customerId"),
        "created": bool(data.get("created")),
        "phone": data.get("phone"),
        "already_had_phone": bool(data.get("alreadyHadPhone")),
        "conflict": conflict,
        "saved": {
            "phone": bool(saved.get("phone")),
            "child_name": bool(saved.get("childName")),
            "child_age": bool(saved.get("childAge")),
        },
        "next_missing": next_missing,
        "note": note,
    }


customer_upsert_by_phone_tool = FunctionTool(
    name="customer_upsert_by_phone",
    description=(
        "يسجل رقم موبايل العميل على ملفه في الـ CRM فورًا (عميل واحد لكل رقم) ويحفظ اسم/سن الطفل كمسودة، "
        "بدون ما يستنى باقي البيانات. لازم تتنادى أول ما العميل يبعت رقم، وبعدها اسألي عن أول حقل ناقص فقط. "
        "في مراكز التعليم بتدخّل العميل قايمة متابعة الفريق تلقائيًا؛ ناديها تاني بنفس الرقم أول ما تعرفي اسم الطفل أو سنه."
    ),
    func=customer_upsert_by_phone,
    input_model=CustomerUpsertByPhoneInput,
    # The customer just typed the number: a reversible backfill, and waiting would leave the lead without a phone.
    facts=ToolFacts("حفظ رقم العميل", "direct"),
)

__all_tools__ = [customer_upsert_by_phone_tool]
