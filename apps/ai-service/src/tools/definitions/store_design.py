"""Storefront design tools for the store-designer agent (`STORE_DESIGNER`).

All calls go through the permissioned per-company bridge identity
(``strict_capability_identity``) and only touch the storefront design draft or
an explicit publish/restore decision. The agent never writes live settings
directly.
"""

from __future__ import annotations

import json
from typing import Any, Literal
from urllib.parse import quote

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from src.tools.backend_client import (
    BackendAPIError,
    get_backend_client,
    strict_capability_identity,
)
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

BASE_PATH = "/api/v1/storefront-design"
# The tools' own inputs must accept unknown keys: the chat adds user_id and conversation_id to
# every call. Only the nested design objects, which nothing else fills, refuse a key they don't know.
PAGE_KEYS = ("home", "shop", "pdp", "cart")


def _require_company(company_id: str | None) -> str | None:
    cleaned = (company_id or "").strip()
    return cleaned or None


def _missing_company() -> dict[str, Any]:
    message = "معرف المتجر مفقود — حاول تاني."
    return {
        "success": False,
        "code": "COMPANY_ID_REQUIRED",
        "message": message,
        "error": message,
    }


def _full_url(path_or_url: str | None) -> str | None:
    """The repo's support/help links render full https://maxp.online URLs."""
    raw = str(path_or_url or "").strip()
    if not raw:
        return None
    if raw.startswith("http://") or raw.startswith("https://"):
        return raw
    return f"https://maxp.online/{raw.lstrip('/')}"


def _error_from_payload(payload: dict[str, Any], default_message: str) -> dict[str, Any]:
    code = str(payload.get("code") or payload.get("errorCode") or "REQUEST_FAILED")
    message = str(payload.get("message") or payload.get("error") or default_message)
    result: dict[str, Any] = {
        "success": False,
        "code": code,
        "message": message,
        "error": message,
    }
    errors = payload.get("errors")
    if errors:
        result["errors"] = errors
    for key in ("themeId", "updatedAt", "price", "currency", "field"):
        if payload.get(key) is not None:
            result[key] = payload[key]
    return result


def _error_result(exc: Exception, default_message: str) -> dict[str, Any]:
    if isinstance(exc, BackendAPIError):
        details = exc.details if isinstance(exc.details, dict) else {}
        payload = {
            "code": details.get("code") or exc.error_code,
            "message": details.get("message") or exc.message,
            "errors": details.get("errors"),
        }
        for key in ("themeId", "updatedAt", "price", "currency", "field"):
            if details.get(key) is not None:
                payload[key] = details.get(key)
        return _error_from_payload(payload, default_message)
    logger.error("store_design_request_failed", error=str(exc))
    return _error_from_payload({}, f"{default_message}: {exc}")


def _unwrap(res: Any, default_message: str) -> tuple[Any | None, dict[str, Any] | None]:
    if not isinstance(res, dict):
        return res, None
    if res.get("success") is False:
        return None, _error_from_payload(res, default_message)
    if "data" in res:
        return res.get("data"), None
    return res, None


async def _call(
    method: str,
    path: str,
    *,
    company_id: str,
    params: dict[str, Any] | None = None,
    json_body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    client = get_backend_client()
    with strict_capability_identity():
        if json_body is not None:
            body = {**json_body}
            body.setdefault("companyId", company_id)
            return await client.request_capability(method, path, json_body=body)
        query = {**(params or {}), "companyId": company_id}
        return await client.request_capability(method, path, params=query)


def _json_short(value: Any, limit: int = 220) -> str:
    if isinstance(value, (dict, list)):
        try:
            text = json.dumps(value, ensure_ascii=False, default=str)
        except Exception:
            text = str(value)
    else:
        text = str(value)
    if len(text) > limit:
        return text[: limit - 3].rstrip() + "..."
    return text


def _format_error(result: dict[str, Any], prefix: str) -> str:
    code = result.get("code")
    message = result.get("message") or result.get("error") or "حصلت مشكلة غير متوقعة."
    lines = [f"تعذر {prefix}: {message}"]
    if code:
        lines.append(f"الكود: {code}")
    if result.get("price") is not None:
        lines.append(f"السعر: {result['price']} {result.get('currency') or 'EGP'}")
    if result.get("updatedAt"):
        lines.append(f"آخر تحديث للمسودة: {result['updatedAt']}")
    if result.get("themeId"):
        lines.append(f"الثيم: {result['themeId']}")
    errors = result.get("errors")
    if isinstance(errors, list) and errors:
        lines.append("التفاصيل:")
        for item in errors:
            if isinstance(item, dict):
                field = item.get("field") or item.get("path")
                item_message = item.get("message") or _json_short(item)
                lines.append(f"- {field}: {item_message}" if field else f"- {item_message}")
            else:
                lines.append(f"- {item}")
    elif errors:
        lines.append(f"التفاصيل: {_json_short(errors)}")
    return "\n".join(lines)


# ── 1. Read current design ────────────────────────────────────────────────────
class StoreDesignReadInput(BaseModel):
    page: Literal["home", "shop", "pdp", "cart"] | None = Field(
        default=None, description="Optional single page to inspect; omit for all pages."
    )
    view: Literal["live", "draft"] = Field(
        default="live", description="Read the live store design or the saved draft."
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def store_design_read(input_data: StoreDesignReadInput) -> dict[str, Any]:
    """Read the current store design, sections, draft and recent revisions."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()

    params: dict[str, Any] = {"view": input_data.view}
    if input_data.page:
        params["page"] = input_data.page
    try:
        res = await _call("GET", BASE_PATH, company_id=company_id, params=params)
    except Exception as exc:
        return _error_result(exc, "قراءة تصميم المتجر")
    design, err = _unwrap(res, "تعذر قراءة تصميم المتجر.")
    if err:
        return err
    payload = dict(design) if isinstance(design, dict) else {}
    if _full_url(payload.get("previewPath")):
        payload["previewUrl"] = _full_url(payload.get("previewPath"))
    if _full_url(payload.get("editorPath")):
        payload["editorUrl"] = _full_url(payload.get("editorPath"))
    return {"success": True, "design": payload}


def _format_design_read(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "قراءة تصميم المتجر")
    design = result.get("design") or {}
    theme_name = design.get("themeName") or design.get("themeId") or "غير محدد"
    lines = [f"### تصميم المتجر: {theme_name}"]
    if design.get("themeId"):
        lines.append(f"- الثيم: {design['themeId']}")
    colors = design.get("colors")
    if isinstance(colors, dict) and colors:
        lines.append("- الألوان: " + "، ".join(f"{k}={v}" for k, v in colors.items()))
    for key, label in (("typography", "الخطوط"), ("shape", "الحواف والأزرار")):
        value = design.get(key)
        if value:
            lines.append(f"- {label}: {_json_short(value)}")
    if design.get("previewUrl"):
        lines.append(f"- رابط المعاينة المرئية: {design['previewUrl']}")
    if design.get("editorUrl"):
        lines.append(f"- رابط المحرر المرئي: {design['editorUrl']}")
    draft = design.get("draft")
    if isinstance(draft, dict):
        lines.append(
            f"- مسودة محفوظة: ثيم {draft.get('themeId')} — آخر تحديث {draft.get('updatedAt')} "
            f"({draft.get('source') or 'غير معروف'})"
        )
    else:
        lines.append("- لا توجد مسودة محفوظة حالياً.")
    pages = design.get("pages")
    if isinstance(pages, dict):
        # One page is read to edit it, so its texts must come whole.
        settings_limit = 3200 if len(pages) == 1 else 220
        for page_key, page_info in pages.items():
            if not isinstance(page_info, dict):
                continue
            source = page_info.get("source") or "theme"
            lines.append(f"\n**صفحة {page_key}** (المصدر: {source}):")
            sections = page_info.get("sections") or []
            if not isinstance(sections, list) or not sections:
                lines.append("- لا توجد أقسام.")
                continue
            for section in sections:
                if not isinstance(section, dict):
                    continue
                variant = section.get("variant")
                variant_ar = f" — نسخة: {variant}" if variant else ""
                lines.append(
                    f"- [{section.get('index')}] {section.get('type')} — "
                    f"{section.get('label') or section.get('type')}{variant_ar}"
                )
                if section.get("settings"):
                    lines.append(f"  الإعدادات: {_json_short(section['settings'], settings_limit)}")
    revisions = design.get("revisions") or []
    if isinstance(revisions, list) and revisions:
        lines.append("\n**آخر النسخ المحفوظة:**")
        for rev in revisions:
            if isinstance(rev, dict):
                lines.append(
                    f"- {rev.get('id')} — رقم {rev.get('revisionNumber')} — "
                    f"{rev.get('createdAt')} — {rev.get('note') or 'بدون ملاحظة'}"
                )
    return "\n".join(lines)


# ── 2. Theme marketplace search ───────────────────────────────────────────────
class StoreThemeSearchInput(BaseModel):
    query: str = Field(description="كلمة البحث عن الثيم (نشاط المتجر أو اسم الثيم).")
    free_only: bool = Field(default=False, description="اقصر النتائج على الثيمات المجانية فقط.")
    limit: int = Field(default=8, ge=1, le=15)
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def store_theme_search(input_data: StoreThemeSearchInput) -> dict[str, Any]:
    """Search available storefront themes, optionally free only."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    params: dict[str, Any] = {"query": input_data.query or "", "limit": input_data.limit}
    if input_data.free_only:
        params["free"] = "true"
    try:
        res = await _call("GET", f"{BASE_PATH}/themes", company_id=company_id, params=params)
    except Exception as exc:
        return _error_result(exc, "البحث في الثيمات")
    data, err = _unwrap(res, "تعذر البحث في الثيمات.")
    if err:
        return err
    if isinstance(data, dict):
        themes = data.get("themes") or data.get("items") or []
    else:
        themes = data if isinstance(data, list) else []
    for theme in themes:
        if isinstance(theme, dict) and _full_url(theme.get("previewPath")):
            theme["previewUrl"] = _full_url(theme.get("previewPath"))
    return {"success": True, "themes": themes}


def _format_theme_search(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "البحث في الثيمات")
    themes = result.get("themes") or []
    if not themes:
        return "مفيش ثيمات مطابقة لطريقة البحث دي."
    lines = ["### الثيمات المتاحة:"]
    for theme in themes:
        if not isinstance(theme, dict):
            continue
        status: list[str] = []
        if theme.get("isCurrent"):
            status.append("الحالي")
        if theme.get("isOwned"):
            status.append("مملوك")
        if theme.get("requiresPurchase"):
            price = theme.get("price")
            currency = theme.get("currency") or "EGP"
            status.append(f"مدفوع: {price} {currency}")
        else:
            status.append("مجاني")
        lines.append(
            f"- {theme.get('themeId') or theme.get('id')} — {theme.get('name') or 'بدون اسم'} "
            f"({'، '.join(status)})"
        )
        if theme.get("description"):
            lines.append(f"  {theme['description']}")
        if theme.get("colors"):
            lines.append(f"  الألوان: {_json_short(theme['colors'])}")
        if theme.get("previewUrl"):
            lines.append(f"  معاينة الديمو: {theme['previewUrl']}")
    return "\n".join(lines)


# ── 3. Section catalogue ──────────────────────────────────────────────────────
class StoreSectionCatalogInput(BaseModel):
    page: Literal["home", "shop", "pdp", "cart"] | None = Field(
        default=None, description="List the sections available for one page (default home)."
    )
    section_type: str | None = Field(
        default=None, description="Get variants and editable fields for one section type."
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def store_section_catalog(input_data: StoreSectionCatalogInput) -> dict[str, Any]:
    """List available storefront section types or inspect one section's variants and fields."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    params: dict[str, Any] = {}
    if input_data.section_type:
        params["type"] = input_data.section_type.strip()
    else:
        params["page"] = input_data.page or "home"
    try:
        res = await _call("GET", f"{BASE_PATH}/sections", company_id=company_id, params=params)
    except Exception as exc:
        return _error_result(exc, "قراءة كتالوج الأقسام")
    data, err = _unwrap(res, "تعذر قراءة كتالوج الأقسام.")
    if err:
        return err
    if isinstance(data, list):
        return {"success": True, "sections": data}
    if isinstance(data, dict) and "sections" in data and isinstance(data["sections"], list):
        return {"success": True, "sections": data["sections"]}
    return {"success": True, "section": data if isinstance(data, dict) else {}}


def _format_section_catalog(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "قراءة كتالوج الأقسام")
    if isinstance(result.get("section"), dict) and result["section"]:
        section = result["section"]
        lines = [f"### نوع القسم: {section.get('label') or section.get('type')}"]
        if section.get("note"):
            lines.append(f"- ملاحظة: {section['note']}")
        variants = section.get("variants") or []
        if variants:
            lines.append("- النسخ المتاحة: " + "، ".join(
                f"{v.get('value')} ({v.get('label')})" if isinstance(v, dict) else str(v)
                for v in variants
            ))
        fields = section.get("fields") or []
        if fields:
            lines.append("- الحقول القابلة للتعديل:")
            for field in fields:
                if not isinstance(field, dict):
                    continue
                extra = f" — الخيارات: {field.get('options')}" if field.get("options") else ""
                lines.append(
                    f"  - {field.get('key')}: {field.get('label') or field.get('type')}{extra}"
                )
        return "\n".join(lines)
    sections = result.get("sections") or []
    if not sections:
        return "مفيش أقسام متاحة للصفحة دي."
    lines = ["### الأقسام المتاحة:"]
    for section in sections:
        if isinstance(section, dict):
            lines.append(
                f"- {section.get('type')} — {section.get('label') or section.get('type')} "
                f"({section.get('variantCount', 0)} نسخة)"
            )
            if section.get("note"):
                lines.append(f"  {section['note']}")
    return "\n".join(lines)


# ── 4. Save draft ─────────────────────────────────────────────────────────────
class _DesignInput(BaseModel):
    """Takes the API's own key names, the ones store_design_read and its errors show."""

    model_config = ConfigDict(extra="forbid", alias_generator=to_camel, populate_by_name=True)


class StoreDesignColors(_DesignInput):
    primary: str | None = None
    primary_foreground: str | None = None
    secondary: str | None = None
    secondary_foreground: str | None = None
    accent: str | None = None
    accent_foreground: str | None = None
    background: str | None = None
    foreground: str | None = None
    muted: str | None = None
    muted_foreground: str | None = None
    border: str | None = None
    card: str | None = None
    card_foreground: str | None = None
    ring: str | None = None


class StoreDesignTypography(_DesignInput):
    heading_font: str | None = None
    body_font: str | None = None
    base_font_size: int | float | None = Field(default=None, ge=14, le=20)


class StoreDesignShape(_DesignInput):
    border_radius: int | str | None = None
    button_radius: int | str | None = None


class StoreDesignSectionOp(_DesignInput):
    op: Literal["update", "add", "remove", "move"]
    page: Literal["home", "shop", "pdp", "cart"]
    index: int | None = Field(
        default=None,
        ge=0,
        description=(
            "Section position as printed by store_design_read, starting at 0. Operations run in order, "
            "so an earlier add/remove/move shifts the later positions. For add: where to insert (omit = end)."
        ),
    )
    expect_type: str | None = Field(
        default=None, description="Current section type at index; required for update, remove and move."
    )
    variant: str | None = Field(default=None, description="Variant value from store_section_catalog.")
    settings: dict[str, Any] | None = Field(
        default=None,
        description=(
            "Only the settings to change, using field keys from store_section_catalog. Links start with / "
            "or https://. A list setting is replaced whole: read the page first and send every item."
        ),
    )
    type: str | None = Field(default=None, description="Section type to add (add only).")
    to_index: int | None = Field(default=None, ge=0, description="New position (move only).")


def _dump(model: _DesignInput) -> dict[str, Any]:
    return model.model_dump(exclude_none=True, by_alias=True)


class StoreDesignDraftSaveInput(BaseModel):
    theme_id: str | None = Field(default=None, description="Optional themeId to switch to.")
    colors: StoreDesignColors | None = Field(default=None, description="Colour overrides.")
    typography: StoreDesignTypography | None = Field(default=None, description="Font overrides.")
    shape: StoreDesignShape | None = Field(default=None, description="Radius overrides.")
    section_ops: list[StoreDesignSectionOp] | None = Field(
        default=None, description="Ordered section operations (max 20), applied in sequence."
    )
    on_existing_draft: Literal["continue", "replace"] | None = Field(
        default=None,
        description=(
            "Only after the merchant chose: continue builds on the saved draft, replace starts again from "
            "the live store and drops the saved draft."
        ),
    )
    dry_run: bool = Field(default=False, description="Validate and preview changes without saving.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def store_design_draft_save(input_data: StoreDesignDraftSaveInput) -> dict[str, Any]:
    """Save storefront colour/typography/shape/section changes to the design draft (or preview with dry_run)."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()

    body: dict[str, Any] = {"companyId": company_id}
    if input_data.theme_id and input_data.theme_id.strip():
        body["themeId"] = input_data.theme_id.strip()
    if input_data.colors is not None:
        colors = _dump(input_data.colors)
        if colors:
            body["colors"] = colors
    if input_data.typography is not None:
        typography = _dump(input_data.typography)
        if typography:
            body["typography"] = typography
    if input_data.shape is not None:
        shape = _dump(input_data.shape)
        if shape:
            body["shape"] = shape
    if input_data.section_ops is not None:
        body["sectionOps"] = [_dump(op) for op in input_data.section_ops]
    if input_data.on_existing_draft:
        body["onExistingDraft"] = input_data.on_existing_draft
    if input_data.dry_run:
        body["dryRun"] = True

    try:
        res = await _call("PUT", f"{BASE_PATH}/draft", company_id=company_id, json_body=body)
    except Exception as exc:
        return _error_result(exc, "حفظ مسودة تصميم المتجر")
    data, err = _unwrap(res, "تعذر حفظ مسودة تصميم المتجر.")
    if err:
        return err
    result = dict(data) if isinstance(data, dict) else {}
    result["success"] = True
    result["dryRun"] = bool(input_data.dry_run)
    editor_url = _full_url(result.get("editorPath"))
    if editor_url:
        result["editorUrl"] = editor_url
    preview_url = _full_url(result.get("previewPath"))
    if preview_url:
        result["previewUrl"] = preview_url
    return result


def _format_draft_save(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "حفظ مسودة تصميم المتجر")
    dry_run = bool(result.get("dryRun"))
    lines = ["### معاينة تصميم المتجر (بدون حفظ)" if dry_run else "### حفظ مسودة تصميم المتجر"]
    draft = result.get("draft")
    if isinstance(draft, dict) and draft:
        updated = draft.get("updatedAt")
        updated_label = f"آخر تحديث {updated}" if updated else "لسه ما اتحفظتش"
        prefix = "المسودة المقترحة" if dry_run else "المسودة"
        lines.append(f"- {prefix}: {draft.get('themeId')} — {updated_label}")
    changes = result.get("changes") or []
    if isinstance(changes, list) and changes:
        lines.append("- التغييرات (قبل → بعد):")
        for change in changes:
            if not isinstance(change, dict):
                continue
            label = change.get("label") or "تغيير"
            before = _json_short(change.get("before"), 90)
            after = _json_short(change.get("after"), 90)
            lines.append(f"  - {label}: {before} → {after}")
    warnings = result.get("warnings") or []
    if isinstance(warnings, list) and warnings:
        lines.append("- ملاحظات:")
        for warning in warnings:
            lines.append(f"  - {_json_short(warning)}")
    elif isinstance(warnings, str) and warnings:
        lines.append(f"- ملاحظات: {warnings}")
    if result.get("requiresPurchase"):
        price = result.get("price")
        price_line = f" بسعر {price}" if price is not None else ""
        lines.append(
            f"- الثيم المختار مدفوع{price_line} — التاجر يشتريه من المحرر، وإحنا مش بنشتري الثيمات."
        )
    editor_url = result.get("editorUrl") or _full_url(result.get("editorPath"))
    if editor_url:
        lines.append(f"- رابط المحرر المرئي: {editor_url}")
    preview_url = result.get("previewUrl") or _full_url(result.get("previewPath"))
    if preview_url:
        lines.append(f"- رابط المعاينة المرئية المباشرة: {preview_url}")
    if dry_run:
        lines.append("- دي معاينة بدون حفظ؛ راجع التغييرات على الموبايل، وبعدها احفظ المسودة.")
    else:
        lines.append("- التاجر يراجع المسودة على الموبايل قبل النشر، والنشر بيتم بعد موافقته.")
    return "\n".join(lines)


# ── 5. Discard draft ──────────────────────────────────────────────────────────
class StoreDesignDraftDiscardInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def store_design_draft_discard(
    input_data: StoreDesignDraftDiscardInput,
) -> dict[str, Any]:
    """Discard the agent's own saved storefront design draft."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    try:
        res = await _call("DELETE", f"{BASE_PATH}/draft", company_id=company_id)
    except Exception as exc:
        return _error_result(exc, "إلغاء مسودة التصميم")
    data, err = _unwrap(res, "تعذر إلغاء مسودة التصميم.")
    if err:
        return err
    result = dict(data) if isinstance(data, dict) else {}
    result["success"] = True
    result["discarded"] = True
    return result


def _format_draft_discard(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "إلغاء مسودة التصميم")
    return "تم إلغاء المسودة. المتجر الحالي زي ما هو."


# ── 6. Publish draft ──────────────────────────────────────────────────────────
class StoreDesignPublishInput(BaseModel):
    draft_updated_at: str = Field(
        description="قيمة updatedAt للمسودة من آخر قراءة أو حفظ."
    )
    summary: str = Field(
        min_length=5,
        max_length=300,
        description="سطر أو سطرين بالعربي للتاجر: إيه اللي هيتغير في متجره. بيظهر له في طلب الموافقة.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def store_design_publish(input_data: StoreDesignPublishInput) -> dict[str, Any]:
    """Publish the saved design draft to the live store after merchant approval."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    draft_updated_at = (input_data.draft_updated_at or "").strip()
    if not draft_updated_at:
        return _error_from_payload(
            {"code": "DRAFT_UPDATED_AT_REQUIRED"},
            "وقت تحديث المسودة مطلوب عشان نتأكد إنها لسه هي نفسها.",
        )
    try:
        res = await _call(
            "POST",
            f"{BASE_PATH}/draft/publish",
            company_id=company_id,
            json_body={"companyId": company_id, "draftUpdatedAt": draft_updated_at},
        )
    except Exception as exc:
        return _error_result(exc, "نشر تصميم المتجر")
    data, err = _unwrap(res, "تعذر نشر تصميم المتجر.")
    if err:
        return err
    result = dict(data) if isinstance(data, dict) else {}
    result["success"] = True
    return result


def _format_publish(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "نشر تصميم المتجر")
    lines = ["### تم نشر تصميم المتجر"]
    if result.get("themeId"):
        lines.append(f"- الثيم المنشور: {result['themeId']}")
    if result.get("previousRevisionId"):
        lines.append(
            f"- النسخة السابقة محفوظة برقم: {result['previousRevisionId']} "
            "(تقدر ترجعها لو التاجر طلب)."
        )
    return "\n".join(lines)


# ── 7. Restore a previous revision ────────────────────────────────────────────
class StoreDesignRestoreInput(BaseModel):
    revision_id: str = Field(description="معرف النسخة المحفوظة المطلوب الرجوع ليها.")
    summary: str = Field(
        min_length=5,
        max_length=300,
        description="سطر بالعربي للتاجر: هنرجع لأنهي نسخة وتاريخها. بيظهر له في طلب الموافقة.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def store_design_restore(input_data: StoreDesignRestoreInput) -> dict[str, Any]:
    """Restore a previous storefront design revision (undo a publish) after approval."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    revision_id = (input_data.revision_id or "").strip()
    if not revision_id:
        return _error_from_payload({}, "معرف النسخة مطلوب.")
    path = f"/api/v1/storefront-settings/revisions/{quote(revision_id, safe='')}/restore"
    try:
        res = await _call(
            "POST",
            path,
            company_id=company_id,
            json_body={"companyId": company_id},
        )
    except Exception as exc:
        return _error_result(exc, "استرجاع نسخة تصميم سابقة")
    if isinstance(res, dict) and res.get("success") is False:
        return _error_from_payload(res, "تعذر استرجاع نسخة تصميم سابقة.")
    result: dict[str, Any] = {
        "success": True,
        "message": "المتجر رجع للتصميم المحفوظ.",
        "revisionId": revision_id,
    }
    if isinstance(res, dict) and res.get("revision"):
        result["revision"] = res["revision"]
    return result


def _format_restore(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "استرجاع نسخة تصميم سابقة")
    return result.get("message") or "المتجر رجع للتصميم المحفوظ."


# ── FunctionTool instances ────────────────────────────────────────────────────
store_design_read_tool = FunctionTool(
    name="store_design_read",
    description=(
        "اقرأ تصميم المتجر الحالي أو المسودة: الثيم، الألوان، الخطوط، الحواف، أقسام الصفحات "
        "(home, shop, pdp, cart)، وآخر النسخ المحفوظة."
    ),
    func=store_design_read,
    input_model=StoreDesignReadInput,
    format_result=_format_design_read,
    facts=ToolFacts("شكل المتجر الحالي", "read", unlockable=True),
)

store_theme_search_tool = FunctionTool(
    name="store_theme_search",
    description=(
        "ابحث في ثيمات المتجر المتاحة لنشاط المتجر، مع فلتر الثيمات المجانية والحد الأقصى للنتائج. "
        "الثيمات المدفوعة تحتاج شراء من التاجر من المحرر."
    ),
    func=store_theme_search,
    input_model=StoreThemeSearchInput,
    format_result=_format_theme_search,
    facts=ToolFacts("البحث في القوالب", "read", unlockable=True),
)

store_section_catalog_tool = FunctionTool(
    name="store_section_catalog",
    description=(
        "اعرف أنواع الأقسام المتاحة لصفحة معينة، أو تفاصيل نسخ وحقول نوع قسم محدد "
        "قبل أي تعديل أو إضافة أقسام للمسودة."
    ),
    func=store_section_catalog,
    input_model=StoreSectionCatalogInput,
    format_result=_format_section_catalog,
    facts=ToolFacts("أقسام المتجر المتاحة", "read", unlockable=True),
)

store_design_draft_save_tool = FunctionTool(
    name="store_design_draft_save",
    description=(
        "احفظ اتجاه تصميم المتجر في المسودة: تغيير الثيم، الألوان، الخطوط، الحواف، أو تعديل/إضافة/"
        "حذف/ترتيب أقسام الصفحات. لا يغيّر المتجر المنشور أبداً؛ استخدم dry_run للمعاينة بدون حفظ."
    ),
    func=store_design_draft_save,
    input_model=StoreDesignDraftSaveInput,
    format_result=_format_draft_save,
    # Visitors never see a draft.
    facts=ToolFacts("حفظ مسودة التصميم", "direct"),
)

store_design_draft_discard_tool = FunctionTool(
    name="store_design_draft_discard",
    description=(
        "ألغِ مسودة التصميم التي أنشأها الوكيل فقط. مسودة التاجر الخاصة لا تتلغى من هنا."
    ),
    func=store_design_draft_discard,
    input_model=StoreDesignDraftDiscardInput,
    format_result=_format_draft_discard,
    facts=ToolFacts("إلغاء مسودة التصميم", "direct"),
)

store_design_publish_tool = FunctionTool(
    name="store_design_publish",
    description=(
        "انشر مسودة التصميم على المتجر الحقيقي بعد موافقة التاجر، باستخدام وقت تحديث المسودة "
        "اللي رجع من آخر قراءة أو حفظ. محتاج موافقة التاجر دايماً."
    ),
    func=store_design_publish,
    input_model=StoreDesignPublishInput,
    format_result=_format_publish,
    # Changes the live store.
    facts=ToolFacts("نشر التصميم على المتجر", "approval"),
)

store_design_restore_tool = FunctionTool(
    name="store_design_restore",
    description=(
        "ارجع المتجر لنسخة تصميم محفوظة سابقة (مثلاً للتراجع عن نشر). محتاج موافقة التاجر دايماً."
    ),
    func=store_design_restore,
    input_model=StoreDesignRestoreInput,
    format_result=_format_restore,
    # Changes the live store.
    facts=ToolFacts("الرجوع لتصميم سابق", "approval"),
)

__all_tools__ = [
    store_design_read_tool,
    store_theme_search_tool,
    store_section_catalog_tool,
    store_design_draft_save_tool,
    store_design_draft_discard_tool,
    store_design_publish_tool,
    store_design_restore_tool,
]
