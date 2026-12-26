from __future__ import annotations

import json
import re
from typing import Any

import structlog
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from src.llm.agent_client_factory import build_provider_client_async
from src.workers.agent_worker import enqueue_agent_task

logger = structlog.get_logger(__name__)
router = APIRouter()

_ARABIC_DIGITS_MAP = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

_LEGACY_ORDER_SYSTEM_PROMPT = """أنت محلل طلبات خبير لمتاجر التجارة الإلكترونية في مصر (لهجة مصرية عامية وفصحى).
مهمتك قراءة محادثة عميل على فيسبوك ماسنجر بترتيبها الزمني وتحديد بدقة:
هل يوجد فيها طلب/أوردر فعلي (قديم أو مؤكد في الشات) لم يُسجّل في النظام بعد، أم لا؟

أرجع JSON فقط (بدون أي نص خارج الـ JSON وبدون Markdown fences) بهذا الهيكل بالضبط:
{
  "has_order": true | false,
  "order_status": "confirmed_or_active" | "conditional_cancel" | "cancelled" | "inquiry_only",
  "status_note": "ملخص قصير جداً بالعربية للتاجر يوضح حالة الطلب في الشات",
  "customer_name": "الاسم الحقيقي للعميل أو فارغ",
  "customer_phone": "رقم الموبايل المصري 11 رقم يبدأ بـ 01 أو فارغ",
  "product_id": "معرّف المنتج المطابق من الكتالوج أو null",
  "product_name": "اسم المنتج المطابق من الكتالوج أو وصفه المختصر من الشات",
  "product_color": "اللون فقط أو فارغ",
  "product_size": "المقاس فقط (مثل 3XL أو 39) أو فارغ",
  "product_price": 0,
  "shipping_cost": null,
  "quantity": 1,
  "city": "المحافظة المصرية (مثل القاهرة، الجيزة، الإسكندرية، الشرقية) أو فارغ",
  "customer_address": "العنوان التفصيلي النظيف فقط (بدون اسم العميل وبدون رقم الهاتف وبدون اسم المنتج أو المقاس أو السعر)",
  "confidence": 0.0,
  "booking_evidence": [
    {"sender": "customer" | "page", "text": "الرسالة التي تحتوي تفاصيل الحجز أو التأكيد الفعلية (وليست رسالة الشكوى)"}
  ]
}

قواعد صارمة جداً:
1. "inquiry_only" (has_order = false): إذا سأل العميل عن السعر أو المقاس أو اللون فقط، أو أرسلت الصفحة نموذج «لتأكيد الأوردر ابعت الاسم والعنوان» ولم يرد العميل ببيانات الحجز.
2. "cancelled" (has_order = false): إذا طلب العميل إلغاء الطلب صراحةً ونهائياً (مثل «الغي الاوردر وشكرا» وردت الصفحة «تمام»).
3. "conditional_cancel" (has_order = true): إذا كان هناك طلب مؤكد أو مشحون بالفعل، ثم حذّر العميل بشكل مشروط فقط (مثل «لو مجاش السبت الغيه» أو «لو مفيش منتج نلغي») ولم تؤكد الصفحة الإلغاء النهائي. هنا has_order = true مع توضيح التحذير في status_note حتى يراجعه التاجر.
4. "confirmed_or_active" (has_order = true): إذا أرسل العميل بيانات حجز (موبايل/عنوان) أو أكدت الصفحة حجز/شحن الطلب أو كان العميل يتابع أوردر مؤكد تفاصيله موجودة في الشات.
5. مطابقة المنتج من الكتالوج: طابق بين اسم/نوع المنتج في الشات وبين **السعر** في قائمة المنتجات المرفقة! مثال: إذا قال الشات «سوت بـ 550» وكان في الكتالوج «سوت ريب شتوي قطعتين (550 ج.م)» و«طقم بالتة + سوت 3 قطع (850 ج.م)»، اختر المنتج الذي يتطابق سعره ونوعه مع الشات. إذا لم يطابق أي منتج بوضوح، اجعل product_id = null واكتب وصفاً مختصراً من الشات في product_name.
6. product_price: سعر القطعة/المنتج فقط (بدون مصاريف الشحن إن ذُكر الشحن منفصلاً)، وضع مصاريف الشحن في shipping_cost.
7. customer_address: نظّفه تماماً! استخرج العنوان الجغرافي فقط (الشارع/العمارة/الكمبوند/المنطقة) واحذف منه الاسم والموبايل واللون والمقاس.
8. booking_evidence: اختر الرسالة أو الرسالتين اللتين فيهما تفاصيل الحجز الفعلية (الاسم/العنوان/المنتج/السعر/تأكيد الصفحة)، وليس رسائل الشكوى اللاحقة.
9. إذا ذُكر أكثر من طلب في المحادثة، استخرج أحدث طلب فعّال فقط.
"""


class OrderCreatedRequest(BaseModel):
    company_id: str = Field(..., min_length=1)
    order_number: str = Field(..., min_length=1)
    customer_phone: str | None = Field(default=None)
    customer_name: str | None = Field(default=None)
    address_text: str | None = Field(default=None)
    governorate: str | None = Field(default=None)
    city: str | None = Field(default=None)
    source: str | None = Field(default="storefront")


class LegacyChatMessageInput(BaseModel):
    sender: str = Field(default="customer")
    content: str = Field(default="")
    type: str = Field(default="TEXT")
    created_at: str | None = Field(default=None)


class LegacyCatalogProductInput(BaseModel):
    id: str = Field(default="")
    name: str = Field(default="")
    price: float | None = Field(default=None)


class LegacyOrderExtractRequest(BaseModel):
    company_id: str = Field(..., min_length=1)
    conversation_id: str = Field(..., min_length=1)
    customer_name: str | None = Field(default=None)
    customer_phone: str | None = Field(default=None)
    has_pre_connection_history: bool = Field(default=False)
    page_connected_at: str | None = Field(default=None)
    messages: list[LegacyChatMessageInput] = Field(default_factory=list)
    products: list[LegacyCatalogProductInput] = Field(default_factory=list)
    provider: str | None = Field(default=None)
    model: str | None = Field(default=None)


def _normalize_egypt_phone(raw: Any) -> str:
    if not raw:
        return ""
    digits = re.sub(r"\D", "", str(raw).translate(_ARABIC_DIGITS_MAP))
    if digits.startswith("0020"):
        digits = "0" + digits[4:]
    elif digits.startswith("20") and len(digits) == 12:
        digits = "0" + digits[2:]
    elif len(digits) == 10 and digits.startswith("1"):
        digits = "0" + digits
    return digits if re.fullmatch(r"01[0125]\d{8}", digits) else str(raw).strip()


def _extract_json_object(text: str) -> dict[str, Any] | None:
    if not text:
        return None
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    match = re.search(r"\{[\s\S]*\}", cleaned)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    return None


def _build_legacy_extraction_user_prompt(body: LegacyOrderExtractRequest) -> str:
    product_lines: list[str] = []
    for p in body.products[:80]:
        if not p.name:
            continue
        price_str = f"{p.price:g} ج.م" if p.price is not None else "غير محدد"
        product_lines.append(f"- id={p.id} | الاسم: {p.name} | السعر: {price_str}")

    catalog_block = "\n".join(product_lines) if product_lines else "لا توجد منتجات مسجلة في الكتالوج."

    msg_lines: list[str] = []
    for m in body.messages[-50:]:
        role_label = "العميل" if str(m.sender).lower() == "customer" else "الصفحة"
        ts = (m.created_at or "")[:19]
        raw_content = (m.content or "").strip()
        if not raw_content:
            continue
        if raw_content.startswith("/api/v1/proxy-image") or (
            raw_content.startswith("http") and m.type.upper() == "IMAGE"
        ):
            display = "[صورة مرفقة]"
        else:
            display = raw_content[:400]
        msg_lines.append(f"[{role_label} | {ts}]: {display}")

    transcript = "\n".join(msg_lines)

    meta_lines = [
        f"اسم العميل المسجل: {body.customer_name or 'غير معروف'}",
        f"هاتف العميل المسجل: {body.customer_phone or 'غير مسجل'}",
        f"تاريخ ربط الصفحة بالمنصة: {body.page_connected_at or 'غير محدد'}",
        f"له رسائل قبل ربط الصفحة: {'نعم' if body.has_pre_connection_history else 'لا'}",
    ]

    return (
        "بيانات السياق:\n"
        + "\n".join(meta_lines)
        + "\n\nكتالوج منتجات المتجر:\n"
        + catalog_block
        + "\n\nسجل المحادثة (بالترتيب الزمني من الأقدم للأحدث):\n"
        + transcript
    )


def _normalize_legacy_extraction_result(
    parsed: dict[str, Any],
    body: LegacyOrderExtractRequest,
) -> dict[str, Any]:
    raw_status = str(parsed.get("order_status") or "inquiry_only").strip().lower()
    if raw_status not in {"confirmed_or_active", "conditional_cancel", "cancelled", "inquiry_only"}:
        raw_status = "confirmed_or_active" if parsed.get("has_order") else "inquiry_only"

    has_order = bool(parsed.get("has_order")) and raw_status in {"confirmed_or_active", "conditional_cancel"}
    status_note = str(parsed.get("status_note") or "").strip()[:240]

    if not has_order:
        return {
            "has_order": False,
            "order_status": raw_status,
            "status_note": status_note,
            "suggestion": None,
        }

    # Validate product_id against actual catalog products
    catalog_by_id = {p.id: p for p in body.products if p.id}
    raw_product_id = parsed.get("product_id")
    matched_product = catalog_by_id.get(str(raw_product_id)) if raw_product_id else None

    product_name = str(parsed.get("product_name") or "").strip()
    if matched_product and not product_name:
        product_name = matched_product.name
    if not product_name:
        product_name = "طلب من المحادثة القديمة"

    try:
        raw_price = parsed.get("product_price")
        product_price = float(raw_price) if raw_price is not None and str(raw_price).strip() != "" else 0.0
        if product_price < 0:
            product_price = 0.0
    except (TypeError, ValueError):
        product_price = 0.0

    if product_price == 0.0 and matched_product and matched_product.price:
        product_price = float(matched_product.price)

    shipping_cost: float | None = None
    try:
        raw_ship = parsed.get("shipping_cost")
        if raw_ship is not None and str(raw_ship).strip() != "":
            val = float(raw_ship)
            if 0 <= val <= 2000:
                shipping_cost = val
    except (TypeError, ValueError):
        shipping_cost = None

    try:
        quantity = max(1, min(int(parsed.get("quantity") or 1), 50))
    except (TypeError, ValueError):
        quantity = 1

    try:
        confidence = max(0.0, min(float(parsed.get("confidence") or 0.8), 1.0))
    except (TypeError, ValueError):
        confidence = 0.8

    customer_phone = _normalize_egypt_phone(parsed.get("customer_phone") or body.customer_phone or "")
    customer_name = str(parsed.get("customer_name") or body.customer_name or "").strip()

    raw_evidence = parsed.get("booking_evidence") or []
    evidence_snippets: list[dict[str, Any]] = []
    if isinstance(raw_evidence, list):
        for item in raw_evidence[:3]:
            if isinstance(item, dict) and item.get("text"):
                sender = "customer" if str(item.get("sender") or "").lower() == "customer" else "page"
                evidence_snippets.append({
                    "sender": sender,
                    "text": str(item["text"]).strip()[:180],
                    "createdAt": item.get("created_at") or item.get("createdAt") or None,
                })

    suggestion: dict[str, Any] = {
        "customerName": customer_name,
        "customerPhone": customer_phone,
        "productName": product_name,
        "productId": matched_product.id if matched_product else None,
        "productColor": str(parsed.get("product_color") or "").strip(),
        "productSize": str(parsed.get("product_size") or "").strip(),
        "productPrice": product_price,
        "shippingCost": shipping_cost,
        "quantity": quantity,
        "city": str(parsed.get("city") or "").strip(),
        "customerAddress": str(parsed.get("customer_address") or "").strip()[:240],
        "confidence": round(confidence, 2),
        "orderStatus": raw_status,
        "statusNote": status_note,
        "extractionSource": "ai",
        "hasPreConnectionHistory": bool(body.has_pre_connection_history),
        "evidenceSnippets": evidence_snippets,
    }

    return {
        "has_order": True,
        "order_status": raw_status,
        "status_note": status_note,
        "suggestion": suggestion,
    }


@router.post("/orders/extract-legacy")
async def extract_legacy_order_from_chat(body: LegacyOrderExtractRequest) -> dict[str, Any]:
    """AI-powered extraction of unregistered/legacy orders from Facebook Messenger chat logs."""
    if not body.messages:
        return {
            "success": True,
            "extraction_source": "ai",
            "data": {
                "has_order": False,
                "order_status": "inquiry_only",
                "status_note": "",
                "suggestion": None,
            },
        }

    user_prompt = _build_legacy_extraction_user_prompt(body)

    providers_to_try: list[tuple[str, str]] = []
    if body.provider and body.model:
        providers_to_try.append((body.provider, body.model))

    defaults = [
        ("DEEPSEEK", "deepseek-flash"),
        ("GOOGLE", "gemini-2.5-flash"),
        ("GROQ", "openai/gpt-oss-120b"),
        ("OLLAMA", "gemma4:31b-cloud"),
    ]
    for prov, mdl in defaults:
        if (prov, mdl) not in providers_to_try:
            providers_to_try.append((prov, mdl))

    response = None
    used_model = ""
    last_error: Exception | None = None

    for prov, mdl in providers_to_try:
        try:
            client = await build_provider_client_async(
                provider_type=prov,
                model=mdl,
                company_id=body.company_id,
            )
            response = await client.get_response(
                [
                    {"role": "system", "content": _LEGACY_ORDER_SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt},
                ],
                {"temperature": 0.1, "max_tokens": 900, "tools_enabled": False},
            )
            if response and getattr(response, "text", None):
                used_model = f"{prov}:{mdl}"
                break
        except Exception as exc:
            last_error = exc
            logger.warning(
                "legacy_order_extract_provider_failed",
                provider=prov,
                model=mdl,
                company_id=body.company_id,
                error=str(exc)[:160],
            )
            continue

    if not response or not getattr(response, "text", None):
        raise HTTPException(
            status_code=502,
            detail=f"AI legacy order extraction failed across all providers: {last_error}",
        )

    parsed = _extract_json_object(str(response.text))
    if not parsed:
        logger.warning(
            "legacy_order_extract_parse_failed",
            company_id=body.company_id,
            conversation_id=body.conversation_id,
            preview=str(response.text)[:200],
        )
        raise HTTPException(status_code=502, detail="Failed to parse AI extraction JSON response")

    normalized = _normalize_legacy_extraction_result(parsed, body)
    logger.info(
        "legacy_order_extract_ok",
        company_id=body.company_id,
        conversation_id=body.conversation_id,
        model=used_model,
        has_order=normalized["has_order"],
        order_status=normalized["order_status"],
    )
    return {
        "success": True,
        "extraction_source": "ai",
        "model": used_model,
        "data": normalized,
    }


@router.post("/orders/created")
async def order_created(body: OrderCreatedRequest) -> dict[str, Any]:
    """Trigger the order-confirmation agent to resolve the order's delivery area.

    Called by the Node backend right after an order is created. The agent
    searches the shipping company's area map with search_area_by_text and, if
    the area is unclear, reaches out to the customer on WhatsApp to confirm.
    """
    if not body.company_id or not body.order_number:
        raise HTTPException(status_code=400, detail="company_id and order_number are required")

    job_id = await enqueue_agent_task(
        task_type="order.created",
        payload={
            "company_id": body.company_id,
            "order_number": body.order_number,
            "customer_phone": body.customer_phone,
            "customer_name": body.customer_name,
            "address_text": body.address_text,
            "governorate": body.governorate,
            "city": body.city,
            "source": body.source or "storefront",
        },
        priority=1,
    )
    logger.info(
        "order_created_triggered",
        company_id=body.company_id,
        order_number=body.order_number,
        job_id=job_id,
    )
    return {"success": True, "job_id": job_id}
