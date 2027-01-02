"""Amazon template file tools for the channel-listing agent (`CHANNEL_LISTER`).

The raw Excel file comes from the current chat turn's attachment context; its
bytes are only sent to the backend and never logged or returned to the model.
"""

from __future__ import annotations

import base64
from typing import Any
from urllib.parse import quote

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.context.multimodal import excel_attachments
from src.tools.definitions.channel_listing import (
    BASE_PATH,
    Country,
    _call,
    _error_from_payload,
    _error_result,
    _format_category_fields,
    _format_error,
    _format_warnings,
    _json_full,
    _missing_company,
    _require_company,
    _unwrap,
)
from src.tools.facts import ToolFacts


def _base_name(name: str | None) -> str:
    return str(name or "").replace("\\", "/").rsplit("/", 1)[-1].strip()


def _pick_excel(file_name: str | None):
    files = excel_attachments.get()
    if not files:
        message = "مفيش ملف Excel مرفق في الرسالة دي. اطلب من التاجر يبعت ملف القالب."
        return None, _error_from_payload({"code": "TEMPLATE_FILE_MISSING", "message": message}, message)
    requested = _base_name(file_name)
    if requested:
        wanted = requested.casefold()
        for item in files:
            if _base_name(item.name).casefold() == wanted:
                return item, None
        names = "، ".join(item.name for item in files)
        message = f"مفيش ملف Excel بالاسم ده في الرسالة. الملفات الموجودة: {names}"
        return None, _error_from_payload({"code": "TEMPLATE_FILE_MISSING", "message": message}, message)
    if len(files) > 1:
        names = "، ".join(item.name for item in files)
        message = f"فيه أكتر من ملف Excel في الرسالة ({names}). حدد اسم الملف بـ file_name."
        return None, _error_from_payload({"code": "TEMPLATE_FILE_MISSING", "message": message}, message)
    return files[0], None


def _template_path(template_id: str, suffix: str = "") -> str:
    return f"{BASE_PATH}/templates/{quote(template_id, safe='')}{suffix}"


# ── 1. Save uploaded template ──────────────────────────────────────────────────
class ChannelTemplateSaveInput(BaseModel):
    file_name: str | None = Field(
        default=None,
        description="اسم ملف Excel المرفق (اختياري لو فيه ملف واحد، ومطلوب لو فيه أكتر من ملف).",
    )
    country: Country | None = Field(default=None, description="الدولة: EGY أو KSA أو UAE.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_template_save(input_data: ChannelTemplateSaveInput) -> dict[str, Any]:
    """Save the Excel template attached in the current chat turn."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    picked, error = _pick_excel(input_data.file_name)
    if error:
        return error
    assert picked is not None
    body: dict[str, Any] = {
        "fileName": picked.name,
        "contentBase64": base64.b64encode(picked.data).decode("ascii"),
    }
    if input_data.country:
        body["country"] = input_data.country
    try:
        res = await _call("POST", f"{BASE_PATH}/templates", company_id=company_id, json_body=body)
    except Exception as exc:
        return _error_result(exc, "حفظ قالب أمازون")
    data, err = _unwrap(res, "تعذر حفظ قالب أمازون.")
    if err:
        return err
    return {"success": True, "template": data if isinstance(data, dict) else {}}


def _format_template_save(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "حفظ قالب أمازون")
    template = result.get("template") if isinstance(result.get("template"), dict) else {}
    lines = ["### حفظ قالب أمازون"]
    for key, label in (
        ("id", "معرف القالب"),
        ("fileName", "اسم الملف"),
        ("country", "الدولة"),
        ("columnCount", "عدد الأعمدة"),
        ("requiredCount", "عدد الحقول المطلوبة"),
        ("uploadedAt", "تاريخ الرفع"),
    ):
        if template.get(key) not in (None, ""):
            lines.append(f"- {label}: {template[key]}")
    product_types = template.get("productTypes")
    if isinstance(product_types, list) and product_types:
        lines.append("- أنواع المنتجات: " + "، ".join(str(item) for item in product_types))
    if template.get("id"):
        lines.append(
            f"- استخدم المعرف {template['id']} في channel_template_read و channel_template_export."
        )
    return "\n".join(lines)


# ── 2. Read templates / template fields ────────────────────────────────────────
class ChannelTemplateReadInput(BaseModel):
    template_id: str | None = Field(
        default=None,
        description="معرف القالب لقراءة حقوله (اختياري — من غيره يعرض القوالب المحفوظة).",
    )
    country: Country | None = Field(default=None, description="فلترة القوالب بالدولة.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_template_read(input_data: ChannelTemplateReadInput) -> dict[str, Any]:
    """List saved Amazon templates or read one template's fields."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    template_id = (input_data.template_id or "").strip()
    try:
        if template_id:
            res = await _call(
                "GET",
                _template_path(template_id, "/fields"),
                company_id=company_id,
            )
        else:
            params = {"country": input_data.country} if input_data.country else None
            res = await _call(
                "GET",
                f"{BASE_PATH}/templates",
                company_id=company_id,
                params=params,
            )
    except Exception as exc:
        return _error_result(exc, "قراءة قوالب أمازون")
    data, err = _unwrap(res, "تعذر قراءة قوالب أمازون.")
    if err:
        return err
    if template_id:
        payload = data if isinstance(data, dict) else {}
        auto_filled = payload.get("autoFilled")
        return {
            "success": True,
            "category": payload.get("category") or "",
            "productTypes": payload.get("productTypes") or [],
            "fields": payload.get("fields") or [],
            "autoFilled": auto_filled if isinstance(auto_filled, list) else [],
        }
    templates = data.get("templates") if isinstance(data, dict) else data
    return {"success": True, "templates": templates if isinstance(templates, list) else []}


def _format_template_read(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "قراءة قوالب أمازون")
    if isinstance(result.get("templates"), list):
        templates = result["templates"]
        if not templates:
            return "مفيش قوالب أمازون محفوظة بالفلاتر دي."
        lines = ["### قوالب أمازون:"]
        for template in templates:
            if not isinstance(template, dict):
                continue
            lines.append(
                f"- {template.get('id') or '—'} — {template.get('fileName') or 'بدون اسم'} "
                f"— {template.get('country') or '—'} "
                f"— {template.get('columnCount', '—')} عمود "
                f"({template.get('requiredCount', 0)} مطلوب)"
            )
            product_types = template.get("productTypes")
            if isinstance(product_types, list) and product_types:
                lines.append("  أنواع المنتجات: " + "، ".join(str(item) for item in product_types))
            if template.get("uploadedAt"):
                lines.append(f"  تاريخ الرفع: {template['uploadedAt']}")
        return "\n".join(lines)
    lines = _format_category_fields(result).splitlines()
    product_types = result.get("productTypes")
    if isinstance(product_types, list) and product_types:
        lines.insert(1, "- أنواع المنتجات: " + "، ".join(str(item) for item in product_types))
    auto_filled = result.get("autoFilled")
    labels: list[str] = []
    if isinstance(auto_filled, list):
        for item in auto_filled:
            if not isinstance(item, dict):
                continue
            label = item.get("label") or item.get("key")
            if label not in (None, ""):
                labels.append(str(label))
    if labels:
        if not result.get("fields") and lines and lines[-1] == "- مفيش حقول مطلوبة للتصنيف ده.":
            lines[-1] = "- مفيش حقول تانية محتاجة إجابة."
        lines.append(
            "- مطلوبة وبتتملي تلقائي من بيانات المنتج والمسودة (ما تسألش عنها كحقول): "
            + "، ".join(labels)
        )
    return "\n".join(lines)


# ── 3. Export listings as template file ────────────────────────────────────────
class ChannelTemplateExportInput(BaseModel):
    template_id: str = Field(description="معرف القالب من channel_template_save أو channel_template_read.")
    listing_ids: list[str] = Field(
        min_length=1,
        max_length=100,
        description="معرفات الإعلانات المطلوب تصديرها (من 1 لـ 100).",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_template_export(input_data: ChannelTemplateExportInput) -> dict[str, Any]:
    """Build a downloadable Excel template for selected listings (never publishes anything)."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    template_id = (input_data.template_id or "").strip()
    if not template_id:
        return _error_from_payload(
            {"code": "TEMPLATE_ID_REQUIRED", "message": "معرف القالب مطلوب."},
            "معرف القالب مطلوب.",
        )
    listing_ids = [str(item).strip() for item in input_data.listing_ids if str(item).strip()]
    if not listing_ids:
        return _error_from_payload(
            {"code": "LISTING_IDS_REQUIRED", "message": "لازم تحدد إعلان واحد على الأقل."},
            "لازم تحدد إعلان واحد على الأقل.",
        )
    try:
        res = await _call(
            "POST",
            _template_path(template_id, "/export"),
            company_id=company_id,
            json_body={"listingIds": listing_ids},
        )
    except Exception as exc:
        return _error_result(exc, "تصدير الإعلانات كملف قالب أمازون")
    data, err = _unwrap(res, "تعذر تصدير الإعلانات كملف قالب أمازون.")
    if err:
        return err
    return {"success": True, "export": data if isinstance(data, dict) else {}}


def _format_skipped(items: Any) -> list[str]:
    if not isinstance(items, list) or not items:
        return []
    lines = ["- الإعلانات اللي مش دخلت الملف:"]
    for item in items:
        if not isinstance(item, dict):
            lines.append(f"  - {item}")
            continue
        lines.append(f"  - {item.get('listingId') or '—'} — {item.get('name') or 'بدون اسم'}")
        blockers = item.get("blockers")
        if isinstance(blockers, list):
            for blocker in blockers:
                if isinstance(blocker, dict):
                    field = blocker.get("field") or blocker.get("path")
                    message = blocker.get("message")
                    if message is None:
                        message = _json_full(blocker)
                    lines.append(
                        f"    - العائق: {field}: {message}" if field else f"    - العائق: {message}"
                    )
                else:
                    lines.append(f"    - العائق: {blocker}")
    return lines


def _format_template_export(result: dict[str, Any]) -> str:
    if not result.get("success"):
        lines = _format_error(result, "تصدير الإعلانات كملف قالب أمازون").splitlines()
        lines.extend(_format_skipped(result.get("skipped")))
        lines.extend(_format_warnings(result.get("warnings")))
        return "\n".join(lines)
    payload = result.get("export") if isinstance(result.get("export"), dict) else {}
    lines = [f"### ملف قالب أمازون: {payload.get('fileName') or '—'}"]
    if payload.get("url"):
        lines.append(f"- رابط التحميل: {payload['url']}")
    exported = payload.get("exported") or []
    if isinstance(exported, list) and exported:
        lines.append(f"- الإعلانات اللي دخلت الملف ({len(exported)}):")
        for item in exported:
            if not isinstance(item, dict):
                continue
            lines.append(
                f"  - {item.get('listingId') or '—'} — {item.get('name') or 'بدون اسم'} "
                f"(SKU: {item.get('sku') or '—'} · السعر: {item.get('price')} "
                f"{item.get('currency') or ''} · الكمية: {item.get('stock')})"
            )
    else:
        lines.append("- مفيش إعلانات دخلت الملف.")
    lines.extend(_format_skipped(payload.get("skipped")))
    lines.extend(_format_warnings(payload.get("warnings")))
    lines.append(
        "- ملاحظة: الملف ده لسه مش منشور على أمازون، ومش هيتنشر غير لما التاجر يرفعه بنفسه في Seller Central."
    )
    lines.append(
        "- أول ما التاجر يرفع الملف في Seller Central، المنتجات هتبيع بالكمية المكتوبة في الملف."
    )
    return "\n".join(lines)


# ── FunctionTool instances ────────────────────────────────────────────────────
channel_template_save_tool = FunctionTool(
    name="channel_template_save",
    description=(
        "احفظ ملف Excel (قالب أمازون) اللي التاجر بعته في الرسالة الحالية على المتجر. "
        "لو فيه أكتر من ملف Excel استخدم file_name لتحديد الملف."
    ),
    func=channel_template_save,
    input_model=ChannelTemplateSaveInput,
    format_result=_format_template_save,
    facts=ToolFacts("حفظ قالب أمازون", "direct"),
)

channel_template_read_tool = FunctionTool(
    name="channel_template_read",
    description=(
        "اعرض قوالب أمازون المحفوظة، أو اقرأ حقول قالب بمعرف القالب (productTypes والحقول المطلوبة "
        "والاختيارية والخيارات)."
    ),
    func=channel_template_read,
    input_model=ChannelTemplateReadInput,
    format_result=_format_template_read,
    facts=ToolFacts("قراءة قوالب أمازون", "read", unlockable=True),
)

channel_template_export_tool = FunctionTool(
    name="channel_template_export",
    description=(
        "صدّر إعلانات مختارة (من 1 لـ 100) كملف قالب أمازون جاهز للتحميل والرفع في Seller Central، "
        "وبيوضح الإعلانات اللي مستبعدة وسبب الاستبعاد. مش بينشر حاجة على أمازون."
    ),
    func=channel_template_export,
    input_model=ChannelTemplateExportInput,
    format_result=_format_template_export,
    facts=ToolFacts("تصدير الإعلانات كملف قالب أمازون", "direct"),
)

__all_tools__ = [
    channel_template_save_tool,
    channel_template_read_tool,
    channel_template_export_tool,
]
