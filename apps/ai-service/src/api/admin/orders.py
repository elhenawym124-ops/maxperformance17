from __future__ import annotations

import asyncio
import json
import re
from typing import Any

import structlog
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from src.context.multimodal import (
    _extract_raw_media,
    _transcribe_or_parse_via_gemini,
    image_attachment_to_openai_part,
)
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
  "order_status": "confirmed_or_active" | "conditional_cancel" | "waitlist_or_preorder" | "cancelled" | "inquiry_only",
  "status_note": "ملخص قصير جداً بالعربية للتاجر يوضح حالة الطلب في الشات",
  "customer_name": "الاسم الحقيقي للعميل أو فارغ",
  "customer_phone": "رقم الموبايل المصري 11 رقم يبدأ بـ 01 أو فارغ",
  "product_id": "معرّف المنتج الأول المطابق من الكتالوج أو null",
  "product_name": "اسم المنتج الأول المطابق من الكتالوج أو وصفه المختصر من الشات",
  "product_color": "اللون فقط أو فارغ",
  "product_size": "المقاس فقط (مثل 3XL أو 39) أو فارغ",
  "product_price": 0,
  "shipping_cost": null,
  "stated_total": null,
  "quantity": 1,
  "items": [
    {
      "product_id": "معرّف المنتج من الكتالوج أو null",
      "product_name": "اسم المنتج",
      "product_color": "اللون أو فارغ",
      "product_size": "المقاس أو فارغ",
      "product_price": 0,
      "quantity": 1
    }
  ],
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
4. "waitlist_or_preorder" (has_order = true): مهم جداً! إذا أخبرت الصفحة العميل أن المنتج أو اللون/المقاس المطلوب **خلص أو غير متوفر حالياً**، وطلبت منه إرسال بياناته لحجزه عند التوفر أو إبلاغه قبل الشحن (مثل «خلص حالياً ابعتي بياناتك نبعته أول ما يتوفر» أو «بلغني قبلها»)، فصنّفه "waitlist_or_preorder" (وليس confirmed_or_active!) حتى لو ردت الصفحة برسالة تلقائية «تم حجز الأوردر»، ووضّح بوضوح في status_note أن المنتج/اللون غير متوفر حالياً وأنه حجز انتظار!
5. "confirmed_or_active" (has_order = true): إذا أرسل العميل بيانات حجز (موبايل/عنوان) لمنتج متاح أو أكدت الصفحة شحن/تجهيز الطلب أو كان العميل يتابع أوردر مؤكد تفاصيله موجودة في الشات.
6. مطابقة المنتج من الكتالوج: طابق بين اسم/نوع المنتج في الشات (أو الصور/الفويسات المرفقة) وبين **السعر** في قائمة المنتجات المرفقة! مثال: إذا قال الشات «سوت بـ 550» وكان في الكتالوج «سوت ريب شتوي قطعتين (550 ج.م)» و«طقم بالتة + سوت 3 قطع (850 ج.م)»، اختر المنتج الذي يتطابق سعره ونوعه مع الشات. إذا لم يطابق أي منتج بوضوح، اجعل product_id = null واكتب وصفاً مختصراً من الشات/الصورة في product_name.
7. product_price و shipping_cost و stated_total وتعدد المنتجات (items):
   - إذا طلب العميل منتجاً واحداً (قطعة أو عدة قطع من نفس المنتج)، ضعه في الحقول الرئيسية وكذلك كعنصر واحد في items.
   - إذا طلب العميل منتجين مختلفين أو أكثر في نفس الأوردر (مثلاً سوت بـ 550 + بنطلون بـ 385)، أدرج كل منتج كعنصر مستقل داخل items[] مع سعر القطعة الواحدة والكمية الخاصة به، وضع المنتج الأول في الحقول الرئيسية.
   - product_price: سعر القطعة الواحدة فقط (وليس الإجمالي لعدة قطع، وبدون مصاريف الشحن إن ذُكر الشحن منفصلاً).
   - shipping_cost: مصاريف الشحن إن ذُكرت (وإلا null).
   - stated_total: الإجمالي النهائي المذكور في الشات أو في صورة الفاتورة/الملخص (إن وُجد، وإلا null).
8. quantity وحساب الإجمالي و«مقاسين للاختيار»:
   - احسب quantity بدقة من عدد القطع المدفوعة فعلياً (مثل «قطعتين»، «عرض 2 قطعة»، «2 بني و2 اسود») وتحقّق دائماً من المعادلة: مجموع (product_price × quantity) + shipping_cost ≈ stated_total!
   - مثال مهم جداً: إذا كان سعر القطعة 745 والشحن 70 والإجمالي المكتوب 1560 وكتب «2 بني و2 اسود وطلب مقاسين للاختيار»، فالحساب (1560 - 70) ÷ 745 = 2 إذاً quantity = 2 وproduct_price = 745 وshipping_cost = 70 وstated_total = 1560، واذكر في status_note تفاصيل المقاسات الإضافية للاختيار.
   - في العروض المجمّعة (مثلاً قطعتين بـ 1000 بدلاً من 550 للقطعة): اجعل quantity = 2 وproduct_price = 500 (سعر القطعة بعد العرض).
9. customer_address: نظّفه تماماً! استخرج العنوان الجغرافي فقط (الشارع/العمارة/الكمبوند/المنطقة) واحذف منه الاسم والموبايل واللون والمقاس.
10. booking_evidence: اختر الرسالة أو الرسالتين اللتين فيهما تفاصيل الحجز الفعلية (الاسم/العنوان/المنتج/السعر/تأكيد الصفحة)، وليس رسائل الشكوى اللاحقة.
11. الصور المرفقة (Vision) والرسائل الصوتية المفرّغة:
   - إذا وُجدت صور مرفقة مرقّمة (صورة #1، صورة #2...) فافحصها بدقة لاستخراج نوع المنتج/اللون/الموديل أو أي نصوص/أرقام داخل سكرين شوت (فاتورة، ملخص أوردر، بوليصة شحن، إيصال تحويل، أو بيانات حجز مكتوبة).
   - إذا وُجدت رسائل صوتية مفرّغة `[رسالة صوتية مفرّغة]` فاعتمد ما فيها من عنوان أو موبايل أو تأكيد/إلغاء كجزء أصيل من المحادثة.
   - مجرد إرسال العميل لصورة منتج للاستفسار بدون بيانات حجز لا يُعد طلباً (يبقى inquiry_only).
12. إذا ذُكر أكثر من طلب منفصل في أوقات مختلفة في المحادثة، استخرج أحدث طلب فعّال فقط.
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
    image_indices: list[int] = Field(default_factory=list)
    audio_indices: list[int] = Field(default_factory=list)


class LegacyChatImageInput(BaseModel):
    index: int = Field(..., ge=1)
    sender: str = Field(default="customer")
    created_at: str | None = Field(default=None)
    data_url: str | None = Field(default=None)
    url: str | None = Field(default=None)
    mime_type: str | None = Field(default=None)


class LegacyChatAudioInput(BaseModel):
    index: int = Field(..., ge=1)
    sender: str = Field(default="customer")
    created_at: str | None = Field(default=None)
    data_url: str | None = Field(default=None)
    url: str | None = Field(default=None)
    mime_type: str | None = Field(default=None)
    transcript: str | None = Field(default=None)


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
    images: list[LegacyChatImageInput] = Field(default_factory=list)
    audios: list[LegacyChatAudioInput] = Field(default_factory=list)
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


async def _transcribe_legacy_audios(
    audios: list[LegacyChatAudioInput],
) -> dict[int, str]:
    """Transcribe up to 2 voice notes via Gemini so addresses/phones spoken in audio are captured."""
    if not audios:
        return {}

    async def _one(audio: LegacyChatAudioInput) -> tuple[int, str | None]:
        if audio.transcript and audio.transcript.strip():
            return audio.index, audio.transcript.strip()[:500]
        att: dict[str, Any] = {"type": "audio"}
        if audio.data_url:
            att["data_url"] = audio.data_url
        elif audio.url:
            att["url"] = audio.url
        else:
            return audio.index, None
        if audio.mime_type:
            att["mime_type"] = audio.mime_type
        media = _extract_raw_media(att, audio.mime_type or "audio/ogg")
        if not media:
            return audio.index, None
        mime, b64 = media
        try:
            text = await _transcribe_or_parse_via_gemini(
                mime,
                b64,
                "فرّغ هذه الرسالة الصوتية حرفياً بنفس اللهجة (عربي مصري/عربي/إنجليزي) بدقة، مع كتابة أي أرقام موبايل أو أسعار أو عناوين بوضوح وبدون أي مقدمات.",
            )
            return audio.index, (text.strip()[:500] if text else None)
        except Exception as exc:
            logger.warning("legacy_order_audio_transcribe_failed", index=audio.index, error=str(exc)[:120])
            return audio.index, None

    results = await asyncio.gather(*(_one(a) for a in audios[:2]), return_exceptions=True)
    transcripts: dict[int, str] = {}
    for res in results:
        if isinstance(res, tuple) and len(res) == 2 and res[1]:
            transcripts[int(res[0])] = str(res[1])
    return transcripts


def _build_legacy_extraction_user_prompt(
    body: LegacyOrderExtractRequest,
    audio_transcripts: dict[int, str] | None = None,
) -> str:
    audio_map = audio_transcripts or {}
    product_lines: list[str] = []
    for p in body.products[:80]:
        if not p.name:
            continue
        price_str = f"{p.price:g} ج.م" if p.price is not None else "غير محدد"
        product_lines.append(f"- id={p.id} | الاسم: {p.name} | السعر: {price_str}")

    catalog_block = "\n".join(product_lines) if product_lines else "لا توجد منتجات مسجلة في الكتالوج."

    msg_lines: list[str] = []
    for m in body.messages[-60:]:
        role_label = "العميل" if str(m.sender).lower() == "customer" else "الصفحة"
        ts = (m.created_at or "")[:19]
        raw_content = (m.content or "").strip()
        # Strip inline |IMAGE_URL|... or |AUDIO_URL|... suffix if present while keeping human text
        caption = re.sub(r"\s*\|(?:IMAGE|AUDIO|VIDEO|FILE)_URL\|\S+", "", raw_content, flags=re.IGNORECASE).strip()
        is_raw_media_url = (
            caption.startswith("/api/v1/proxy-image")
            or caption.startswith("/uploads/chat-media/")
            or (caption.startswith("http") and m.type.upper() in {"IMAGE", "AUDIO", "FILE"})
            or caption in {"📷 صورة", "صورة", "📎 ملف"}
        )

        tags: list[str] = []
        if m.image_indices:
            if len(m.image_indices) == 1:
                tags.append(f"[صورة #{m.image_indices[0]} مرفقة — افحص الصورة المرفقة]")
            else:
                nums = "، ".join(f"#{i}" for i in m.image_indices)
                tags.append(f"[صور مرفقة: {nums} — افحص الصور المرفقة]")

        if m.audio_indices:
            for a_idx in m.audio_indices:
                tr = audio_map.get(a_idx)
                if tr:
                    tags.append(f"[رسالة صوتية #{a_idx} مفرّغة]: {tr}")
                else:
                    tags.append(f"[رسالة صوتية #{a_idx}]")

        tag_str = " ".join(tags)

        if is_raw_media_url or not caption:
            if tag_str:
                display = tag_str
            elif raw_content:
                display = "[مرفق/ملصق]"
            else:
                continue
        else:
            display = caption[:400]
            if tag_str:
                display = f"{display} {tag_str}"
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


def _build_legacy_extraction_user_content(
    body: LegacyOrderExtractRequest,
    audio_transcripts: dict[int, str] | None = None,
) -> tuple[str, str | list[dict[str, Any]], int]:
    """Build both plain text prompt and multimodal user content when images are present."""
    text_prompt = _build_legacy_extraction_user_prompt(body, audio_transcripts=audio_transcripts)
    if not body.images:
        return text_prompt, text_prompt, 0

    image_parts: list[dict[str, Any]] = []
    attached_count = 0
    for img in body.images[:4]:
        att: dict[str, Any] = {"type": "image"}
        if img.data_url:
            att["data_url"] = img.data_url
        elif img.url:
            att["url"] = img.url
        else:
            continue
        if img.mime_type:
            att["mime_type"] = img.mime_type

        part = image_attachment_to_openai_part(att)
        if not part:
            continue

        role_label = "العميل" if str(img.sender).lower() == "customer" else "الصفحة"
        ts = (img.created_at or "")[:19]
        header = f"صورة #{img.index} (من {role_label}" + (f" | {ts}" if ts else "") + "):"
        image_parts.append({"type": "text", "text": header})
        image_parts.append(part)
        attached_count += 1

    if attached_count == 0:
        return text_prompt, text_prompt, 0

    multimodal_content: list[dict[str, Any]] = [{"type": "text", "text": text_prompt}, *image_parts]
    return text_prompt, multimodal_content, attached_count


def _reconcile_quantity_and_pricing(
    *,
    quantity: int,
    product_price: float,
    shipping_cost: float | None,
    stated_total: float | None,
    matched_product_price: float | None,
) -> tuple[int, float]:
    """Reconcile unit price vs quantity against stated_total and catalog price."""
    qty = max(1, min(int(quantity or 1), 50))
    unit_price = max(0.0, float(product_price or 0.0))

    # Case A: Under-counted quantity (e.g. "طلب مقاسين للاختيار" with total 1560 = 2 * 745 + 70)
    if qty == 1 and unit_price > 0 and stated_total is not None and stated_total > unit_price:
        candidate_subtotals: list[float] = []
        if shipping_cost is not None and stated_total > shipping_cost:
            candidate_subtotals.append(stated_total - shipping_cost)
        candidate_subtotals.append(stated_total)
        for subtotal in candidate_subtotals:
            ratio = subtotal / unit_price
            rounded_qty = round(ratio)
            if 2 <= rounded_qty <= 20 and abs(ratio - rounded_qty) <= 0.03:
                qty = int(rounded_qty)
                break

    # Case B: Guard against double-charging if unit_price accidentally holds subtotal or total
    if qty >= 2 and unit_price > 0:
        if matched_product_price and matched_product_price > 0:
            expected_subtotal = float(matched_product_price) * qty
            expected_with_ship = expected_subtotal + (shipping_cost or 0.0)
            if abs(unit_price - expected_subtotal) <= 5.0 or (
                shipping_cost and abs(unit_price - expected_with_ship) <= 5.0
            ):
                unit_price = float(matched_product_price)
        elif stated_total is not None and abs(unit_price - stated_total) <= 2.0:
            net = stated_total - (shipping_cost or 0.0)
            if net > 0:
                unit_price = round(net / qty, 2)

    return qty, unit_price


def _normalize_legacy_extraction_result(
    parsed: dict[str, Any],
    body: LegacyOrderExtractRequest,
    *,
    images_analyzed: int = 0,
    audios_analyzed: int = 0,
) -> dict[str, Any]:
    raw_status = str(parsed.get("order_status") or "inquiry_only").strip().lower()
    valid_statuses = {
        "confirmed_or_active",
        "conditional_cancel",
        "waitlist_or_preorder",
        "cancelled",
        "inquiry_only",
    }
    if raw_status not in valid_statuses:
        raw_status = "confirmed_or_active" if parsed.get("has_order") else "inquiry_only"

    actionable_statuses = {"confirmed_or_active", "conditional_cancel", "waitlist_or_preorder"}
    has_order = bool(parsed.get("has_order")) and raw_status in actionable_statuses
    status_note = str(parsed.get("status_note") or "").strip()[:260]

    if not has_order:
        return {
            "has_order": False,
            "order_status": raw_status,
            "status_note": status_note,
            "images_analyzed": images_analyzed,
            "audios_analyzed": audios_analyzed,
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

    stated_total: float | None = None
    try:
        raw_total = parsed.get("stated_total")
        if raw_total is not None and str(raw_total).strip() != "":
            val = float(raw_total)
            if 0 < val <= 1_000_000:
                stated_total = val
    except (TypeError, ValueError):
        stated_total = None

    try:
        quantity = max(1, min(int(parsed.get("quantity") or 1), 50))
    except (TypeError, ValueError):
        quantity = 1

    # Normalize optional multi-item array (e.g. customer ordered 2 distinct products in one chat)
    raw_items = parsed.get("items")
    normalized_items: list[dict[str, Any]] = []
    if isinstance(raw_items, list):
        for entry in raw_items[:10]:
            if not isinstance(entry, dict):
                continue
            item_pid = entry.get("product_id")
            item_matched = catalog_by_id.get(str(item_pid)) if item_pid else None
            item_name = str(entry.get("product_name") or "").strip()
            if item_matched and not item_name:
                item_name = item_matched.name
            if not item_name:
                continue
            try:
                raw_ip = entry.get("product_price")
                item_price = float(raw_ip) if raw_ip is not None and str(raw_ip).strip() != "" else 0.0
                if item_price < 0:
                    item_price = 0.0
            except (TypeError, ValueError):
                item_price = 0.0
            if item_price == 0.0 and item_matched and item_matched.price:
                item_price = float(item_matched.price)
            try:
                item_qty = max(1, min(int(entry.get("quantity") or 1), 50))
            except (TypeError, ValueError):
                item_qty = 1
            normalized_items.append({
                "productId": item_matched.id if item_matched else None,
                "productName": item_name,
                "productColor": str(entry.get("product_color") or "").strip(),
                "productSize": str(entry.get("product_size") or "").strip(),
                "productPrice": item_price,
                "quantity": item_qty,
            })

    # Reconcile single-item quantity vs stated_total (only when not a multi-product order)
    if len(normalized_items) <= 1:
        quantity, product_price = _reconcile_quantity_and_pricing(
            quantity=quantity,
            product_price=product_price,
            shipping_cost=shipping_cost,
            stated_total=stated_total,
            matched_product_price=float(matched_product.price) if matched_product and matched_product.price else None,
        )
        if len(normalized_items) == 1:
            normalized_items[0]["quantity"] = quantity
            normalized_items[0]["productPrice"] = product_price
        else:
            normalized_items = [{
                "productId": matched_product.id if matched_product else None,
                "productName": product_name,
                "productColor": str(parsed.get("product_color") or "").strip(),
                "productSize": str(parsed.get("product_size") or "").strip(),
                "productPrice": product_price,
                "quantity": quantity,
            }]
    else:
        # Multi-product order: align top-level summary fields with primary item for backward compatibility
        first_item = normalized_items[0]
        if not parsed.get("product_name"):
            product_name = first_item["productName"]
        if product_price == 0.0:
            product_price = first_item["productPrice"]
        quantity = first_item["quantity"]
        if not matched_product and first_item["productId"]:
            matched_product = catalog_by_id.get(first_item["productId"])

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
        "items": normalized_items,
        "city": str(parsed.get("city") or "").strip(),
        "customerAddress": str(parsed.get("customer_address") or "").strip()[:240],
        "confidence": round(confidence, 2),
        "orderStatus": raw_status,
        "statusNote": status_note,
        "extractionSource": "ai",
        "imagesAnalyzed": images_analyzed,
        "audiosAnalyzed": audios_analyzed,
        "hasPreConnectionHistory": bool(body.has_pre_connection_history),
        "evidenceSnippets": evidence_snippets,
    }

    return {
        "has_order": True,
        "order_status": raw_status,
        "status_note": status_note,
        "images_analyzed": images_analyzed,
        "audios_analyzed": audios_analyzed,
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
                "images_analyzed": 0,
                "audios_analyzed": 0,
                "suggestion": None,
            },
        }

    audio_transcripts = await _transcribe_legacy_audios(body.audios)
    audios_analyzed = len(audio_transcripts)

    text_prompt, user_content, attached_images_count = _build_legacy_extraction_user_content(
        body,
        audio_transcripts=audio_transcripts,
    )
    has_vision = attached_images_count > 0

    # Build ordered attempt plan: (provider, model, content, images_count_for_attempt)
    attempts: list[tuple[str, str, str | list[dict[str, Any]], int]] = []
    if body.provider and body.model:
        attempts.append((body.provider, body.model, user_content, attached_images_count))

    if has_vision:
        # Vision-first: Gemini 2.5 Flash excels at Arabic OCR + product/receipt images
        for prov, mdl in [
            ("GOOGLE", "gemini-2.5-flash"),
            ("DEEPSEEK", "deepseek-flash"),
        ]:
            if not any(a[0] == prov and a[1] == mdl and a[3] > 0 for a in attempts):
                attempts.append((prov, mdl, user_content, attached_images_count))
        # Graceful text-only fallback if multimodal providers fail
        for prov, mdl in [
            ("GOOGLE", "gemini-2.5-flash"),
            ("DEEPSEEK", "deepseek-flash"),
            ("GROQ", "openai/gpt-oss-120b"),
            ("OLLAMA", "gemma4:31b-cloud"),
        ]:
            attempts.append((prov, mdl, text_prompt, 0))
    else:
        for prov, mdl in [
            ("GOOGLE", "gemini-2.5-flash"),
            ("DEEPSEEK", "deepseek-flash"),
            ("GROQ", "openai/gpt-oss-120b"),
            ("OLLAMA", "gemma4:31b-cloud"),
        ]:
            if not any(a[0] == prov and a[1] == mdl for a in attempts):
                attempts.append((prov, mdl, text_prompt, 0))

    parsed: dict[str, Any] | None = None
    used_model = ""
    used_images_count = 0
    last_error: Exception | str | None = None

    for prov, mdl, content_payload, img_cnt in attempts:
        try:
            client = await build_provider_client_async(
                provider_type=prov,
                model=mdl,
                company_id=body.company_id,
            )
            response = await client.get_response(
                [
                    {"role": "system", "content": _LEGACY_ORDER_SYSTEM_PROMPT},
                    {"role": "user", "content": content_payload},
                ],
                {"temperature": 0.1, "max_tokens": 2400, "tools_enabled": False},
            )
            raw_text = str(getattr(response, "text", "") or "").strip()
            if not raw_text:
                last_error = f"{prov}:{mdl} returned empty text"
                continue
            candidate = _extract_json_object(raw_text)
            if not candidate:
                last_error = f"{prov}:{mdl} returned unparseable/truncated JSON"
                logger.warning(
                    "legacy_order_extract_parse_retry",
                    provider=prov,
                    model=mdl,
                    has_vision=img_cnt > 0,
                    company_id=body.company_id,
                    conversation_id=body.conversation_id,
                    preview=raw_text[:200],
                )
                continue
            parsed = candidate
            used_model = f"{prov}:{mdl}"
            used_images_count = img_cnt
            break
        except Exception as exc:
            last_error = exc
            logger.warning(
                "legacy_order_extract_provider_failed",
                provider=prov,
                model=mdl,
                has_vision=img_cnt > 0,
                company_id=body.company_id,
                error=str(exc)[:160],
            )
            continue

    if not parsed:
        raise HTTPException(
            status_code=502,
            detail=f"AI legacy order extraction failed across all providers: {last_error}",
        )

    normalized = _normalize_legacy_extraction_result(
        parsed,
        body,
        images_analyzed=used_images_count,
        audios_analyzed=audios_analyzed,
    )
    logger.info(
        "legacy_order_extract_ok",
        company_id=body.company_id,
        conversation_id=body.conversation_id,
        model=used_model,
        images_analyzed=used_images_count,
        audios_analyzed=audios_analyzed,
        has_order=normalized["has_order"],
        order_status=normalized["order_status"],
    )
    return {
        "success": True,
        "extraction_source": "ai",
        "model": used_model,
        "images_analyzed": used_images_count,
        "audios_analyzed": audios_analyzed,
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
