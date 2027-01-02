"""Channel listing tools for the channel-listing agent (`CHANNEL_LISTER`).

All calls go through the permissioned per-company bridge identity
(``strict_capability_identity``). Drafts stay reversible until the merchant
approves ``channel_listing_publish``.
"""

from __future__ import annotations

import json
from typing import Annotated, Any, Literal
from urllib.parse import quote

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field, model_validator

from src.tools.backend_client import (
    BackendAPIError,
    get_backend_client,
    strict_capability_identity,
)
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

BASE_PATH = "/api/v1/marketplace-hub/listings"
Platform = Literal["amazon", "noon", "jumia"]
Country = Literal["EGY", "KSA", "UAE"]
ListingStatus = Literal["DRAFT", "READY", "PUBLISHING", "IN_REVIEW", "LIVE", "REJECTED", "FAILED"]

_DRAFT_FIELD_MAP: tuple[tuple[str, str], ...] = (
    ("platform", "platform"),
    ("country", "country"),
    ("product_id", "productId"),
    ("variant_id", "variantId"),
    ("category", "category"),
    ("brand", "brand"),
    ("title_en", "titleEn"),
    ("title_ar", "titleAr"),
    ("description_en", "descriptionEn"),
    ("description_ar", "descriptionAr"),
    ("bullets_en", "bulletsEn"),
    ("bullets_ar", "bulletsAr"),
    ("attributes", "attributes"),
    ("price", "price"),
    ("stock", "stock"),
    ("barcode", "barcode"),
    ("barcode_exempt", "barcodeExempt"),
    ("accept_loss", "acceptLoss"),
    ("warehouse_code", "warehouseCode"),
)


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


def _error_from_payload(payload: dict[str, Any], default_message: str) -> dict[str, Any]:
    code = str(payload.get("code") or payload.get("errorCode") or "REQUEST_FAILED")
    message = str(payload.get("message") or payload.get("error") or default_message)
    result: dict[str, Any] = {
        "success": False,
        "code": code,
        "message": message,
        "error": message,
    }
    for key in (
        "errors",
        "listingId",
        "id",
        "updatedAt",
        "status",
        "draftUpdatedAt",
        "skipped",
        "warnings",
        "exported",
        "fileName",
        "url",
    ):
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
        for key in (
            "listingId",
            "id",
            "updatedAt",
            "status",
            "draftUpdatedAt",
            "skipped",
            "warnings",
            "exported",
            "fileName",
            "url",
        ):
            if details.get(key) is not None:
                payload[key] = details.get(key)
        return _error_from_payload(payload, default_message)
    logger.error("channel_listing_request_failed", error=str(exc))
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


def _listing_path(listing_id: str, suffix: str = "") -> str:
    return f"{BASE_PATH}/{quote(listing_id, safe='')}{suffix}"


def _require_listing_id(listing_id: str | None) -> tuple[str | None, dict[str, Any] | None]:
    cleaned = (listing_id or "").strip()
    if not cleaned:
        return None, _error_from_payload(
            {"code": "LISTING_ID_REQUIRED"},
            "معرف الإعلان مطلوب.",
        )
    return cleaned, None


def _json_full(value: Any) -> str:
    if isinstance(value, (dict, list)):
        try:
            return json.dumps(value, ensure_ascii=False, default=str)
        except Exception:
            return str(value)
    return str(value)


def _format_error(result: dict[str, Any], prefix: str) -> str:
    code = result.get("code")
    message = result.get("message") or result.get("error") or "حصلت مشكلة غير متوقعة."
    lines = [f"تعذر {prefix}: {message}"]
    if code:
        lines.append(f"الكود: {code}")
    if result.get("id") or result.get("listingId"):
        lines.append(f"معرف الإعلان: {result.get('id') or result.get('listingId')}")
    if result.get("status"):
        lines.append(f"الحالة: {result['status']}")
    if result.get("updatedAt"):
        lines.append(f"آخر تحديث: {result['updatedAt']}")
    errors = result.get("errors")
    if isinstance(errors, list) and errors:
        lines.append("التفاصيل:")
        for item in errors:
            if isinstance(item, dict):
                field = item.get("field") or item.get("path")
                item_message = item.get("message")
                if item_message is None:
                    item_message = _json_full(item)
                lines.append(f"- {field}: {item_message}" if field else f"- {item_message}")
            else:
                lines.append(f"- {item}")
    elif errors:
        lines.append(f"التفاصيل: {_json_full(errors)}")
    return "\n".join(lines)


def _format_blockers(items: Any) -> list[str]:
    if not isinstance(items, list) or not items:
        return []
    lines = ["- العوائق:"]
    for item in items:
        if isinstance(item, dict):
            field = item.get("field")
            message = item.get("message")
            if message is None:
                message = _json_full(item)
            lines.append(f"  - {field}: {message}" if field else f"  - {message}")
        else:
            lines.append(f"  - {item}")
    return lines


def _format_warnings(items: Any) -> list[str]:
    if not isinstance(items, list) or not items:
        return []
    lines = ["- التحذيرات:"]
    for item in items:
        if isinstance(item, dict):
            field = item.get("field")
            message = item.get("message")
            if message is None:
                message = _json_full(item)
            lines.append(f"  - {field}: {message}" if field else f"  - {message}")
        else:
            lines.append(f"  - {item}")
    return lines


def _format_pricing(pricing: Any) -> str | None:
    if not isinstance(pricing, dict) or not pricing:
        return None
    currency = pricing.get("currency") or "EGP"
    parts: list[str] = []
    if pricing.get("price") is not None:
        parts.append(f"السعر {pricing['price']} {currency}")
    if pricing.get("breakEven") is not None:
        parts.append(f"التعادل {pricing['breakEven']} {currency}")
    if pricing.get("estimatedNet") is not None:
        parts.append(f"الصافي المتوقع {pricing['estimatedNet']} {currency}")
    if not parts:
        return f"- التسعير (تقديري): {_json_full(pricing)}"
    return "- التسعير (تقديري — رقم تقديري مش نهائي): " + " · ".join(parts)


def _format_listing(listing: dict[str, Any]) -> list[str]:
    title = (
        listing.get("productName")
        or (listing.get("draft") or {}).get("titleEn")
        or listing.get("sku")
        or listing.get("id")
        or "إعلان"
    )
    lines = [f"### المنتج: {title}"]
    if listing.get("id"):
        lines.append(f"- المعرف: {listing['id']}")
    platform = listing.get("platform")
    country = listing.get("country")
    if platform or country:
        lines.append(f"- المنصة: {platform or '-'} — {country or '-'}")
    if listing.get("productId"):
        lines.append(f"- معرف المنتج: {listing['productId']}")
    if listing.get("variantId"):
        lines.append(f"- معرف النسخة: {listing['variantId']}")
    if listing.get("sku"):
        lines.append(f"- SKU: {listing['sku']}")
    if listing.get("status"):
        lines.append(f"- الحالة: {listing['status']}")
    if listing.get("updatedAt"):
        lines.append(f"- آخر تحديث: {listing['updatedAt']}")
    if listing.get("publishedAt"):
        lines.append(f"- تاريخ النشر: {listing['publishedAt']}")
    if listing.get("stockHeld"):
        lines.append("- المخزون: محجوز على 0 لحد ما مراجعة المنصة تخلص")
    if listing.get("readyToOpen"):
        lines.append("- المراجعة خلصت: اعرض على التاجر فتح البيع بالكمية والسعر")
    isolated_items: list[dict[str, Any]] = []
    raw_isolated_images = listing.get("isolatedImages")
    if isinstance(raw_isolated_images, list):
        isolated_items = [item for item in raw_isolated_images if isinstance(item, dict) and item]
    old_isolated = listing.get("isolatedImage")
    if not isolated_items and isinstance(old_isolated, dict) and old_isolated:
        isolated_items = [old_isolated]
    if isolated_items:
        used = [
            item for item in isolated_items if str(item.get("status") or "").upper() == "APPROVED"
        ]
        pending = [
            item for item in isolated_items if str(item.get("status") or "").upper() == "PENDING"
        ]
        if used:
            lines.append(f"- الصور المعزولة: {len(used)} مستخدمة في الإعلان")
            for item in used:
                if item.get("url"):
                    lines.append(f"  - {item['url']}")
        if pending:
            lines.append(
                f"- الصور المعزولة: {len(pending)} مستنية موافقة التاجر ومش مستخدمة"
            )
    draft = listing.get("draft")
    if isinstance(draft, dict) and draft:
        for key, label in (
            ("category", "التصنيف"),
            ("brand", "الماركة"),
            ("titleEn", "العنوان الإنجليزي"),
            ("titleAr", "العنوان العربي"),
            ("barcode", "الباركود"),
            ("price", "السعر"),
            ("stock", "المخزون"),
            ("warehouseCode", "كود المخزن"),
        ):
            if draft.get(key) not in (None, ""):
                lines.append(f"- {label}: {draft[key]}")
        if draft.get("attributes"):
            lines.append(f"- الخصائص: {_json_full(draft['attributes'])}")
        if draft.get("barcodeExempt"):
            lines.append("- إعفاء الباركود: التاجر قال إنه عنده إعفاء من أمازون")
        if draft.get("acceptLoss"):
            lines.append("- البيع بخسارة: مقبول من التاجر")
    pricing_line = _format_pricing(listing.get("pricing"))
    if pricing_line:
        lines.append(pricing_line)
    lines.extend(_format_blockers(listing.get("blockers")))
    lines.extend(_format_warnings(listing.get("warnings")))
    remote = listing.get("remote")
    if isinstance(remote, dict) and remote:
        remote_status = remote.get("status")
        if remote_status:
            lines.append(f"- حالة المنصة: {remote_status}")
        messages = remote.get("messages")
        if isinstance(messages, list) and messages:
            lines.append("- رسائل المنصة:")
            for message in messages:
                lines.append(f"  - {message if not isinstance(message, (dict, list)) else _json_full(message)}")
    return lines


def _format_listing_payload(result: dict[str, Any], prefix: str) -> str:
    if not result.get("success"):
        return _format_error(result, prefix)
    listing = result.get("listing") if isinstance(result.get("listing"), dict) else result
    return "\n".join(_format_listing(listing))


# ── 1. Products check ─────────────────────────────────────────────────────────
class ChannelProductsCheckInput(BaseModel):
    platform: Platform = Field(description="المنصة: amazon أو noon أو jumia.")
    country: Country = Field(description="الدولة: EGY أو KSA أو UAE (جوميا مصر فقط).")
    search: str | None = Field(default=None, description="بحث بالاسم أو الـ SKU (اختياري).")
    limit: int = Field(default=20, ge=1, le=50, description="عدد المنتجات (1-50).")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_products_check(input_data: ChannelProductsCheckInput) -> dict[str, Any]:
    """Check products ready for a sales channel and what is missing for each."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    params: dict[str, Any] = {
        "platform": input_data.platform,
        "country": input_data.country,
        "limit": input_data.limit,
    }
    if input_data.search and input_data.search.strip():
        params["search"] = input_data.search.strip()
    try:
        res = await _call("GET", f"{BASE_PATH}/products", company_id=company_id, params=params)
    except Exception as exc:
        return _error_result(exc, "فحص المنتجات المتاحة للنشر")
    data, err = _unwrap(res, "تعذر فحص المنتجات المتاحة للنشر.")
    if err:
        return err
    if isinstance(data, dict):
        products = data.get("products") or []
        connection = data.get("connection") if isinstance(data.get("connection"), dict) else None
    else:
        products = data if isinstance(data, list) else []
        connection = None
    total = data.get("total") if isinstance(data, dict) else None
    out: dict[str, Any] = {"success": True, "products": products, "total": total}
    if connection is not None:
        out["connection"] = connection
    return out


def _format_connection_summary(conn: dict[str, Any], *, heading: bool = True) -> list[str]:
    platform = str(conn.get("platform") or "—")
    country = str(conn.get("country") or "—")
    status = str(conn.get("status") or "DISCONNECTED")
    store_name = conn.get("storeName")
    account_label = conn.get("accountLabel")
    seller_id = conn.get("sellerId")
    project_code = conn.get("projectCode")
    store_url = conn.get("storeUrl")
    auth_mode = conn.get("authMode")
    last_sync = conn.get("lastSyncAt")

    lines = [f"### الحساب المرتبط ({platform} — {country}):"] if heading else [f"- {platform} ({country}):"]
    lines.append(f"- الحالة: {status}")
    display_name = store_name or account_label
    if display_name:
        lines.append(f"- اسم المتجر/الحساب: {display_name}")
    elif status == "CONNECTED":
        lines.append("- اسم المتجر/الحساب: غير مسجّل في بيانات الربط (يمكن تسميته من صفحة ربط المنصات في OmniSeller)")
    if seller_id:
        lines.append(f"- معرّف البائع (Seller ID): {seller_id}")
    if project_code:
        lines.append(f"- كود المشروع: {project_code}")
    if store_url:
        lines.append(f"- رابط المتجر: {store_url}")
    if auth_mode:
        lines.append(f"- طريقة الربط: {auth_mode}")
    if last_sync:
        lines.append(f"- آخر مزامنة: {last_sync}")
    return lines


def _format_products_check(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "فحص المنتجات المتاحة للنشر")
    lines: list[str] = []
    connection = result.get("connection")
    if isinstance(connection, dict) and connection:
        lines.extend(_format_connection_summary(connection, heading=True))
    products = result.get("products") or []
    if not products:
        lines.append("مفيش منتجات مطابقة للبحث ده.")
        return "\n".join(lines)
    lines.append("### المنتجات المتاحة:")
    total = result.get("total")
    if isinstance(total, int) and total > len(products):
        lines.append(
            f"- المعروض {len(products)} من {total} منتج. قول للتاجر العددين، "
            "وللوصول لمنتج مش ظاهر استخدم search."
        )
    for product in products:
        if not isinstance(product, dict):
            continue
        lines.append(
            f"- {product.get('productId')} — {product.get('name') or 'بدون اسم'} "
            f"(SKU: {product.get('sku') or '—'})"
        )
        facts: list[str] = []
        for key, label in (
            ("barcode", "الباركود"),
            ("price", "السعر"),
            ("cost", "التكلفة"),
            ("stock", "المخزون"),
            ("imageCount", "الصور"),
            ("nameEn", "الاسم الإنجليزي"),
        ):
            if product.get(key) not in (None, ""):
                facts.append(f"{label}: {product[key]}")
        if facts:
            lines.append("  " + " · ".join(facts))
        variants = product.get("variants")
        if isinstance(variants, list) and variants:
            lines.append("  - النسخ:")
            for variant in variants:
                if isinstance(variant, dict):
                    lines.append(
                        f"    - {variant.get('variantId') or '—'} — {variant.get('name') or '—'} "
                        f"(SKU: {variant.get('sku') or '—'} · باركود: {variant.get('barcode') or '—'} · "
                        f"سعر: {variant.get('price')} · مخزون: {variant.get('stock')})"
                    )
        missing = product.get("missing")
        if isinstance(missing, list) and missing:
            lines.append("  - ناقص:")
            for item in missing:
                if isinstance(item, dict):
                    lines.append(
                        f"    - {item.get('field')}: {item.get('message')}"
                        if item.get("field")
                        else f"    - {item.get('message')}"
                    )
                else:
                    lines.append(f"    - {item}")
        listing = product.get("listing")
        if isinstance(listing, dict) and listing:
            lines.append(
                f"  - الإعلان الحالي: {listing.get('id') or '—'} — الحالة: {listing.get('status') or '—'}"
            )
        else:
            lines.append("  - الإعلان الحالي: لسه مش موجود على المنصة")
    return "\n".join(lines)


# ── 2. Category search ────────────────────────────────────────────────────────
class ChannelCategorySearchInput(BaseModel):
    platform: Platform = Field(description="المنصة: amazon أو noon أو jumia.")
    country: Country = Field(description="الدولة: EGY أو KSA أو UAE (جوميا مصر فقط).")
    query: str | None = Field(default=None, description="كلمة البحث في التصنيفات (اختياري).")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_category_search(input_data: ChannelCategorySearchInput) -> dict[str, Any]:
    """Search the platform's listing categories."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    params: dict[str, Any] = {
        "platform": input_data.platform,
        "country": input_data.country,
    }
    if input_data.query and input_data.query.strip():
        params["query"] = input_data.query.strip()
    try:
        res = await _call("GET", f"{BASE_PATH}/categories", company_id=company_id, params=params)
    except Exception as exc:
        return _error_result(exc, "البحث في تصنيفات المنصة")
    data, err = _unwrap(res, "تعذر البحث في تصنيفات المنصة.")
    if err:
        return err
    if isinstance(data, dict):
        categories = data.get("categories") or []
    else:
        categories = data if isinstance(data, list) else []
    return {"success": True, "categories": categories}


def _format_category_search(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "البحث في تصنيفات المنصة")
    categories = result.get("categories") or []
    if not categories:
        return "مفيش تصنيفات مطابقة للبحث ده."
    lines = ["### التصنيفات المتاحة:"]
    for category in categories:
        if isinstance(category, dict):
            lines.append(f"- {category.get('code')} — {category.get('name') or 'بدون اسم'}")
        else:
            lines.append(f"- {category}")
    return "\n".join(lines)


# ── 3. Category fields ────────────────────────────────────────────────────────
class ChannelCategoryFieldsInput(BaseModel):
    platform: Platform = Field(description="المنصة: amazon أو noon أو jumia.")
    country: Country = Field(description="الدولة: EGY أو KSA أو UAE (جوميا مصر فقط).")
    category: str = Field(description="كود التصنيف من channel_category_search.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_category_fields(input_data: ChannelCategoryFieldsInput) -> dict[str, Any]:
    """Read the required and optional fields for a category."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    params: dict[str, Any] = {
        "platform": input_data.platform,
        "country": input_data.country,
        "category": input_data.category,
    }
    try:
        res = await _call("GET", f"{BASE_PATH}/category-fields", company_id=company_id, params=params)
    except Exception as exc:
        return _error_result(exc, "قراءة حقول التصنيف")
    data, err = _unwrap(res, "تعذر قراءة حقول التصنيف.")
    if err:
        return err
    payload = data if isinstance(data, dict) else {}
    return {
        "success": True,
        "category": payload.get("category") or input_data.category,
        "fields": payload.get("fields") or [],
    }


def _format_category_fields(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "قراءة حقول التصنيف")
    lines = [f"### حقول التصنيف: {result.get('category') or '—'}"]
    fields = result.get("fields") or []
    if not fields:
        return "\n".join(lines + ["- مفيش حقول مطلوبة للتصنيف ده."])
    for field in fields:
        if not isinstance(field, dict):
            continue
        required = "مطلوب" if field.get("required") else "اختياري"
        label = field.get("label")
        label_part = f" — {label}" if label else ""
        lines.append(
            f"- {field.get('key')} ({field.get('type') or '—'}، {required}){label_part}"
        )
        if "options" in field and field.get("options") is not None:
            options = field.get("options")
            if isinstance(options, list):
                rendered = []
                for option in options:
                    rendered.append(
                        _json_full(option) if isinstance(option, (dict, list)) else str(option)
                    )
                lines.append("  الخيارات: " + "، ".join(rendered))
            else:
                lines.append(f"  الخيارات: {_json_full(options)}")
        if field.get("unitOptions"):
            lines.append(f"  الوحدات: {_json_full(field['unitOptions'])}")
        if field.get("parts"):
            lines.append(f"  الأجزاء: {_json_full(field['parts'])}")
        if field.get("localizable") or field.get("multiple") or field.get("maxLength"):
            notes = []
            if field.get("localizable"):
                notes.append("عربي وإنجليزي")
            if field.get("multiple"):
                notes.append("أكتر من قيمة")
            if field.get("maxLength"):
                notes.append(f"حد أقصى {field['maxLength']} حرف")
            lines.append("  " + "، ".join(notes))
        if field.get("optionsTruncated"):
            lines.append("  (الخيارات مقطوعة — راجع القائمة الكاملة على المنصة)")
    return "\n".join(lines)


# ── 4. Read listing(s) ────────────────────────────────────────────────────────
class ChannelListingReadInput(BaseModel):
    listing_id: str | None = Field(default=None, description="معرف الإعلان لقراءة إعلان واحد.")
    platform: Platform | None = Field(default=None, description="فلترة قائمة الإعلانات بالمنصة.")
    country: Country | None = Field(default=None, description="فلترة قائمة الإعلانات بالدولة.")
    status: ListingStatus | None = Field(default=None, description="فلترة قائمة الإعلانات بالحالة.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_listing_read(input_data: ChannelListingReadInput) -> dict[str, Any]:
    """Read one listing by id or list listings filtered by platform/country/status."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    listing_id = (input_data.listing_id or "").strip()
    if listing_id:
        try:
            res = await _call(
                "GET",
                _listing_path(listing_id),
                company_id=company_id,
            )
        except Exception as exc:
            return _error_result(exc, "قراءة الإعلان")
        data, err = _unwrap(res, "تعذر قراءة الإعلان.")
        if err:
            return err
        return {"success": True, "listing": data if isinstance(data, dict) else {}}
    params: dict[str, Any] = {}
    if input_data.platform:
        params["platform"] = input_data.platform
    if input_data.country:
        params["country"] = input_data.country
    if input_data.status:
        params["status"] = input_data.status
    try:
        res = await _call("GET", BASE_PATH, company_id=company_id, params=params or None)
    except Exception as exc:
        return _error_result(exc, "قراءة الإعلانات")
    data, err = _unwrap(res, "تعذر قراءة الإعلانات.")
    if err:
        return err
    if isinstance(data, dict):
        listings = data.get("listings") or []
        connections = data.get("connections") if isinstance(data.get("connections"), list) else None
    else:
        listings = data if isinstance(data, list) else []
        connections = None
    out: dict[str, Any] = {"success": True, "listings": listings}
    if connections is not None:
        out["connections"] = connections
    return out


def _format_listing_read(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "قراءة الإعلان")
    if isinstance(result.get("listing"), dict):
        return "\n".join(_format_listing(result["listing"]))
    lines: list[str] = []
    connections = result.get("connections") or []
    if isinstance(connections, list) and connections:
        lines.append("### حسابات القنوات المرتبطة:")
        for conn in connections:
            if isinstance(conn, dict):
                lines.extend(_format_connection_summary(conn, heading=False))
    listings = result.get("listings") or []
    if not listings:
        lines.append("مفيش إعلانات على المنصة بالفلاتر دي.")
        return "\n".join(lines)
    lines.append("### الإعلانات:")
    for listing in listings:
        if not isinstance(listing, dict):
            continue
        lines.append(
            f"- {listing.get('id') or '—'} — {listing.get('productName') or listing.get('productId') or '—'} "
            f"— {listing.get('platform') or '—'}/{listing.get('country') or '—'} "
            f"— الحالة: {listing.get('status') or '—'} — آخر تحديث: {listing.get('updatedAt') or '—'}"
        )
    return "\n".join(lines)


# ── 5. Save draft ─────────────────────────────────────────────────────────────
class ChannelListingDraftSaveInput(BaseModel):
    platform: Platform | None = Field(default=None, description="المنصة: amazon أو noon أو jumia.")
    country: Country | None = Field(default=None, description="الدولة: EGY أو KSA أو UAE.")
    product_id: str | None = Field(default=None, description="معرف المنتج في متجر MaxP.")
    variant_id: str | None = Field(default=None, description="معرف نسخة المنتج (اختياري).")
    category: str | None = Field(default=None, description="كود التصنيف على المنصة.")
    brand: str | None = Field(default=None, description="الماركة (Generic فقط لو التاجر قال مفيش ماركة).")
    title_en: str | None = Field(default=None, description="العنوان بالإنجليزي.")
    title_ar: str | None = Field(default=None, description="العنوان بالعربي لو المنصة بتقبله.")
    description_en: str | None = Field(default=None, description="الوصف بالإنجليزي.")
    description_ar: str | None = Field(default=None, description="الوصف بالعربي لو المنصة بتقبله.")
    bullets_en: list[str] | None = Field(default=None, description="نقاط البيع بالإنجليزي.")
    bullets_ar: list[str] | None = Field(default=None, description="نقاط البيع بالعربي لو المنصة بتقبله.")
    attributes: dict[str, Any] | None = Field(default=None, description="قيم حقول التصنيف الإضافية.")
    price: float | None = Field(default=None, ge=0, description="سعر البيع على المنصة.")
    stock: int | None = Field(default=None, ge=0, description="الكمية المتاحة.")
    barcode: str | None = Field(default=None, description="الباركود الحقيقي للمنتج.")
    barcode_exempt: bool | None = Field(
        default=None,
        description="اعفاء الباركود لأمازون فقط لو التاجر قال عنده اعفاء من أمازون.",
    )
    accept_loss: bool | None = Field(
        default=None,
        description="قبول البيع بخسارة فقط لو التاجر قال صراحة إنه موافق.",
    )
    warehouse_code: str | None = Field(default=None, description="كود المخزن على المنصة (نون).")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_listing_draft_save(input_data: ChannelListingDraftSaveInput) -> dict[str, Any]:
    """Save a listing draft (partial update allowed: only sent keys change)."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    given = input_data.model_dump(exclude_unset=True, exclude_none=True)
    given.pop("company_id", None)
    body = {
        camel: given[snake]
        for snake, camel in _DRAFT_FIELD_MAP
        if snake in given
    }
    try:
        res = await _call("PUT", f"{BASE_PATH}/draft", company_id=company_id, json_body=body)
    except Exception as exc:
        return _error_result(exc, "حفظ مسودة الإعلان")
    data, err = _unwrap(res, "تعذر حفظ مسودة الإعلان.")
    if err:
        return err
    return {"success": True, "listing": data if isinstance(data, dict) else {}}


def _format_draft_save(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "حفظ مسودة الإعلان")
    listing = result.get("listing") if isinstance(result.get("listing"), dict) else result
    return "\n".join(["### حفظ مسودة الإعلان"] + _format_listing(listing))


# ── 6. Validate listing ───────────────────────────────────────────────────────
class ChannelListingValidateInput(BaseModel):
    listing_id: str = Field(description="معرف الإعلان.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_listing_validate(input_data: ChannelListingValidateInput) -> dict[str, Any]:
    """Validate a listing draft and refresh its blockers/warnings (never publishes)."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    listing_id, error = _require_listing_id(input_data.listing_id)
    if error:
        return error
    assert listing_id is not None
    try:
        res = await _call(
            "POST",
            _listing_path(listing_id, "/validate"),
            company_id=company_id,
            json_body={},
        )
    except Exception as exc:
        return _error_result(exc, "التحقق من الإعلان")
    data, err = _unwrap(res, "تعذر التحقق من الإعلان.")
    if err:
        return err
    return {"success": True, "listing": data if isinstance(data, dict) else {}}


def _format_validate(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "التحقق من الإعلان")
    listing = result.get("listing") if isinstance(result.get("listing"), dict) else result
    return "\n".join(["### التحقق من الإعلان"] + _format_listing(listing))


# ── 7. Refresh listing status ─────────────────────────────────────────────────
class ChannelListingStatusRefreshInput(BaseModel):
    listing_id: str = Field(description="معرف الإعلان.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_listing_status_refresh(
    input_data: ChannelListingStatusRefreshInput,
) -> dict[str, Any]:
    """Ask the platform for the listing's current status."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    listing_id, error = _require_listing_id(input_data.listing_id)
    if error:
        return error
    assert listing_id is not None
    try:
        res = await _call(
            "POST",
            _listing_path(listing_id, "/refresh"),
            company_id=company_id,
            json_body={},
        )
    except Exception as exc:
        return _error_result(exc, "تحديث حالة الإعلان")
    data, err = _unwrap(res, "تعذر تحديث حالة الإعلان.")
    if err:
        return err
    return {"success": True, "listing": data if isinstance(data, dict) else {}}


def _format_status_refresh(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "تحديث حالة الإعلان")
    listing = result.get("listing") if isinstance(result.get("listing"), dict) else result
    return "\n".join(["### تحديث حالة الإعلان"] + _format_listing(listing))


# ── 8. Delete draft ───────────────────────────────────────────────────────────
class ChannelListingDraftDeleteInput(BaseModel):
    listing_id: str = Field(description="معرف الإعلان.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_listing_draft_delete(
    input_data: ChannelListingDraftDeleteInput,
) -> dict[str, Any]:
    """Delete a never-published listing draft."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    listing_id, error = _require_listing_id(input_data.listing_id)
    if error:
        return error
    assert listing_id is not None
    try:
        res = await _call(
            "DELETE",
            _listing_path(listing_id),
            company_id=company_id,
        )
    except Exception as exc:
        return _error_result(exc, "حذف مسودة الإعلان")
    data, err = _unwrap(res, "تعذر حذف مسودة الإعلان.")
    if err:
        return err
    payload = dict(data) if isinstance(data, dict) else {}
    payload["success"] = True
    payload["deleted"] = bool(payload.get("deleted", True))
    payload["listingId"] = listing_id
    return payload


def _format_draft_delete(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "حذف مسودة الإعلان")
    listing_id = result.get("listingId") or ""
    suffix = f" ({listing_id})" if listing_id else ""
    return f"تم حذف مسودة الإعلان{suffix}. مفيش حاجة اتنشرت على المنصة."


# ── 9. Publish listing ────────────────────────────────────────────────────────
class ChannelListingPublishInput(BaseModel):
    listing_id: str = Field(description="معرف الإعلان المطلوب نشره.")
    draft_updated_at: str = Field(
        description="قيمة updatedAt للمسودة من آخر قراءة أو حفظ أو تحقق."
    )
    price: float = Field(
        gt=0,
        description="السعر اللي التاجر هيوافق عليه. لازم يساوي سعر المسودة، وإلا النشر يترفض.",
    )
    summary: str = Field(
        min_length=5,
        max_length=300,
        description=(
            "سطر أو سطرين بالعربي للتاجر: المنتج، المنصة، الدولة، السعر، وأي خسارة مقبولة. "
            "بيظهر له في طلب الموافقة."
        ),
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_listing_publish(input_data: ChannelListingPublishInput) -> dict[str, Any]:
    """Publish a listing draft to the sales channel after merchant approval."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    listing_id, error = _require_listing_id(input_data.listing_id)
    if error:
        return error
    assert listing_id is not None
    draft_updated_at = (input_data.draft_updated_at or "").strip()
    if not draft_updated_at:
        return _error_from_payload(
            {"code": "DRAFT_UPDATED_AT_REQUIRED"},
            "وقت تحديث المسودة مطلوب عشان نتأكد إنها لسه هي نفسها.",
        )
    try:
        res = await _call(
            "POST",
            _listing_path(listing_id, "/publish"),
            company_id=company_id,
            json_body={"draftUpdatedAt": draft_updated_at, "price": input_data.price, "holdStock": True},
        )
    except Exception as exc:
        return _error_result(exc, "نشر الإعلان على المنصة")
    data, err = _unwrap(res, "تعذر نشر الإعلان على المنصة.")
    if err:
        return err
    return {"success": True, "listing": data if isinstance(data, dict) else {}}


def _format_publish(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "نشر الإعلان على المنصة")
    listing = result.get("listing") if isinstance(result.get("listing"), dict) else result
    lines = ["### إرسال الإعلان للمنصة"] + _format_listing(listing)
    if listing.get("stockHeld"):
        lines.append(
            "- ملاحظة: الإعلان اتبعت بكمية 0 ومش معروض للبيع لحد ما مراجعة المنصة تخلص، "
            "وبعدها بنفتح البيع بـ channel_listing_offer_update."
        )
    status = str(listing.get("status") or "").upper()
    if status == "IN_REVIEW":
        lines.append("- ملاحظة: المنتج تحت المراجعة عند المنصة، مش منشور للبيع لحد ما الحالة تبقى LIVE.")
    elif status != "LIVE":
        lines.append("- ملاحظة: المنتج ما اتنشرش. راجع العوائق ورسائل المنصة.")
    return "\n".join(lines)


# ── 10. Update listing offer ──────────────────────────────────────────────────
class ChannelListingOfferUpdateInput(BaseModel):
    listing_id: str = Field(description="معرف الإعلان المطلوب تحديث سعره أو كميته.")
    draft_updated_at: str = Field(
        description="قيمة updatedAt للإعلان من آخر قراءة أو حفظ أو تحقق."
    )
    price: float | None = Field(
        default=None,
        gt=0,
        description="السعر الجديد على منصة البيع (اختياري لو التاجر طلب تعديل السعر).",
    )
    stock: int | None = Field(
        default=None,
        ge=0,
        description="الكمية الجديدة المتاحة على منصة البيع (اختياري لو التاجر طلب تعديل الكمية).",
    )
    allow_unreviewed: bool = Field(
        default=False,
        description=(
            "اقبل التعديل حتى لو مراجعة المنصة لسه ما خلصتش — استخدمه فقط لو التاجر قال "
            "صراحة إنه راجع الإعلان بنفسه في حساب البائع بتاعه."
        ),
    )
    summary: str = Field(
        min_length=5,
        max_length=300,
        description=(
            "سطر أو سطرين بالعربي للتاجر: المنتج، المنصة، الدولة، السعر أو الكمية القديمة والجديدة. "
            "بيظهر له في طلب الموافقة."
        ),
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="after")
    def _require_price_or_stock(self) -> "ChannelListingOfferUpdateInput":
        if self.price is None and self.stock is None:
            raise ValueError("لازم تحدد سعر جديد أو كمية جديدة (أو الاتنين).")
        return self


async def channel_listing_offer_update(
    input_data: ChannelListingOfferUpdateInput,
) -> dict[str, Any]:
    """Update a listing's price and/or stock on the sales channel after merchant approval."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    listing_id, error = _require_listing_id(input_data.listing_id)
    if error:
        return error
    assert listing_id is not None
    draft_updated_at = (input_data.draft_updated_at or "").strip()
    if not draft_updated_at:
        return _error_from_payload(
            {"code": "DRAFT_UPDATED_AT_REQUIRED"},
            "وقت تحديث الإعلان مطلوب عشان نتأكد إنه لسه هو نفسه.",
        )
    body: dict[str, Any] = {"draftUpdatedAt": draft_updated_at}
    if input_data.price is not None:
        body["price"] = input_data.price
    if input_data.stock is not None:
        body["stock"] = input_data.stock
    if input_data.allow_unreviewed:
        body["allowUnreviewed"] = True
    try:
        res = await _call(
            "POST",
            _listing_path(listing_id, "/offer"),
            company_id=company_id,
            json_body=body,
        )
    except Exception as exc:
        return _error_result(exc, "تحديث السعر والمخزون على منصة البيع")
    data, err = _unwrap(res, "تعذر تحديث السعر والمخزون على منصة البيع.")
    if err:
        return err
    return {"success": True, "listing": data if isinstance(data, dict) else {}}


def _format_offer_update(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "تحديث السعر والمخزون على منصة البيع")
    listing = result.get("listing") if isinstance(result.get("listing"), dict) else result
    return "\n".join(["### تحديث السعر والمخزون على منصة البيع"] + _format_listing(listing))


# ── 11. Isolate product image ─────────────────────────────────────────────────
class ChannelListingImageIsolateInput(BaseModel):
    listing_id: str = Field(description="معرف الإعلان.")
    image_numbers: list[Annotated[int, Field(ge=1)]] | None = Field(
        default=None,
        min_length=1,
        max_length=4,
        description="أرقام الصور اللي هتتعزل (من 1، لحد 4 أرقام؛ لو مفيش، الصورة الرئيسية رقم 1).",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_listing_image_isolate(
    input_data: ChannelListingImageIsolateInput,
) -> dict[str, Any]:
    """Isolate any product photo's background on white (preview only, not used yet)."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    listing_id, error = _require_listing_id(input_data.listing_id)
    if error:
        return error
    assert listing_id is not None
    numbers: list[int] = []
    for number in input_data.image_numbers or [1]:
        if number not in numbers:
            numbers.append(number)

    images: list[dict[str, Any]] = []
    failed: list[dict[str, Any]] = []
    not_done: list[int] = []
    image_count: int | None = None
    first_error: dict[str, Any] | None = None

    for index, number in enumerate(numbers):
        if image_count is not None and number > image_count:
            continue
        try:
            res = await _call(
                "POST",
                _listing_path(listing_id, "/image-isolation"),
                company_id=company_id,
                json_body={"imageNumber": number},
            )
        except Exception as exc:
            err = _error_result(exc, "عزل خلفية صورة المنتج")
        else:
            data, err = _unwrap(res, "تعذر عزل خلفية صورة المنتج.")
            if not err:
                isolation = (
                    data.get("isolation") if isinstance(data, dict) else None
                )
                if isinstance(isolation, dict) and isolation:
                    images.append(isolation)
                    if image_count is None and isinstance(isolation.get("imageCount"), int):
                        image_count = isolation["imageCount"]
                    continue
                err = _error_from_payload({}, "تعذر عزل خلفية صورة المنتج.")
        if first_error is None:
            first_error = err
        code = str(err.get("code") or "")
        message = str(err.get("message") or err.get("error") or "")
        failed.append({"imageNumber": number, "code": code, "message": message})
        if code in ("IMAGE_NOT_SUITABLE", "IMAGE_DOWNLOAD_FAILED", "IMAGE_NUMBER_INVALID"):
            continue
        not_done = [
            item
            for item in numbers[index:]
            if image_count is None or item <= image_count
        ]
        break

    if not images:
        return {**(first_error or {}), "failed": failed, "not_done": not_done}
    return {
        "success": True,
        "images": images,
        "imageCount": image_count,
        "failed": failed,
        "not_done": not_done,
    }


def _format_image_isolate(result: dict[str, Any]) -> str:
    if not result.get("success"):
        error = _format_error(result, "عزل خلفية صورة المنتج")
        others = (result.get("failed") or [])[1:]
        return "\n".join(
            [error, *(f"- الصورة {item['imageNumber']}: {item['message']} ({item['code']})" for item in others)]
        )
    images = [item for item in (result.get("images") or []) if isinstance(item, dict)]
    image_count = result.get("imageCount")
    lines = [
        "### عزل خلفية صورة المنتج",
        "- دي معاينة بس، الصورة المعزولة مش مستخدمة في الإعلان لحد ما التاجر يوافق عليها.",
    ]
    requested: set[int] = set()
    for image in images:
        number = image.get("imageNumber")
        if isinstance(number, int):
            requested.add(number)
        if isinstance(number, int) and isinstance(image_count, int):
            lines.append(f"### الصورة {number} من {image_count}")
        elif isinstance(number, int):
            lines.append(f"### الصورة {number}")
        else:
            lines.append("### صورة")
        if str(image.get("status") or "").upper() == "APPROVED":
            lines.append("- الصورة دي مستخدمة بالفعل في الإعلان")
        source_url = str(image.get("sourceUrl") or "")
        url = str(image.get("url") or "")
        if source_url:
            lines.append(f"![الصورة الأصلية]({source_url})")
        if url:
            lines.append(f"![بعد العزل]({url})")
            lines.append(f"- رابط الصورة بعد العزل: {url}")
        notes = image.get("notes")
        if isinstance(notes, list) and notes:
            lines.append("- ملاحظات:")
            for note in notes:
                lines.append(f"  - {note}")
    failed = [item for item in (result.get("failed") or []) if isinstance(item, dict)]
    if failed:
        lines.append("- صور ما اتعزلتش:")
        for item in failed:
            number = item.get("imageNumber")
            if isinstance(number, int):
                requested.add(number)
            code = item.get("code")
            reason = item.get("message") or code or ""
            suffix = f" ({code})" if code else ""
            lines.append(f"  - الصورة {number}: {reason}{suffix}")
    not_done = [item for item in (result.get("not_done") or []) if isinstance(item, int)]
    if not_done:
        requested.update(not_done)
        lines.append("- صور لسه ما اتعملتش: " + "، ".join(str(item) for item in not_done))
    if isinstance(image_count, int):
        remaining = [item for item in range(1, image_count + 1) if item not in requested]
        if remaining:
            lines.append(
                "- فيه صور تانية في الإعلان لسه ما اتعزلتش: "
                + "، ".join(str(item) for item in remaining)
                + " — اعزلها لو التاجر عايز."
            )
    return "\n".join(lines)


class ChannelListingImageUseInput(BaseModel):
    listing_id: str = Field(description="معرف الإعلان.")
    urls: list[str] = Field(
        min_length=1,
        max_length=10,
        description="روابط الصور المعزولة اللي التاجر شافها ووافق عليها (من 1 لـ 10).",
    )
    summary: str = Field(
        min_length=5,
        max_length=300,
        description=(
            "سطر أو سطرين بالعربي للتاجر: المنتج والمنصة وعدد الصور المعزولة اللي هتستخدم. "
            "بيظهر له في طلب الموافقة."
        ),
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def channel_listing_image_use(
    input_data: ChannelListingImageUseInput,
) -> dict[str, Any]:
    """Use isolated photos in place of their originals after merchant approval."""
    company_id = _require_company(input_data.company_id)
    if not company_id:
        return _missing_company()
    listing_id, error = _require_listing_id(input_data.listing_id)
    if error:
        return error
    assert listing_id is not None
    urls = [(item or "").strip() for item in input_data.urls]
    if not urls or any(not item for item in urls):
        return _error_from_payload(
            {"code": "IMAGE_URL_REQUIRED"},
            "روابط الصور المعزولة مطلوبة.",
        )
    try:
        res = await _call(
            "POST",
            _listing_path(listing_id, "/image-isolation/decision"),
            company_id=company_id,
            json_body={"use": True, "urls": urls},
        )
    except Exception as exc:
        return _error_result(exc, "استخدام الصورة المعزولة في الإعلان")
    data, err = _unwrap(res, "تعذر استخدام الصورة المعزولة في الإعلان.")
    if err:
        return err
    return {"success": True, "listing": data if isinstance(data, dict) else {}}


def _format_image_use(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return _format_error(result, "استخدام الصورة المعزولة في الإعلان")
    listing = result.get("listing") if isinstance(result.get("listing"), dict) else result
    return "\n".join(["### استخدام الصورة المعزولة في الإعلان"] + _format_listing(listing))


# ── FunctionTool instances ────────────────────────────────────────────────────
channel_products_check_tool = FunctionTool(
    name="channel_products_check",
    description=(
        "افحص منتجات المتجر الجاهزة للنشر على منصة بيع (أمازون/نون/جوميا) ودولة محددة، "
        "واعرف حالة وبيانات حساب البائع المرتبط (اسم المتجر/الحساب، Seller ID، الحالة) والناقص لكل منتج."
    ),
    func=channel_products_check,
    input_model=ChannelProductsCheckInput,
    format_result=_format_products_check,
    facts=ToolFacts("فحص منتجات المتجر للنشر", "read", unlockable=True),
)

channel_category_search_tool = FunctionTool(
    name="channel_category_search",
    description="ابحث في تصنيفات منصة البيع (أمازون/نون/جوميا) لكود التصنيف المناسب للمنتج.",
    func=channel_category_search,
    input_model=ChannelCategorySearchInput,
    format_result=_format_category_search,
    facts=ToolFacts("البحث في تصنيفات منصة البيع", "read", unlockable=True),
)

channel_category_fields_tool = FunctionTool(
    name="channel_category_fields",
    description=(
        "اقرأ الحقول المطلوبة والاختيارية لتصنيف على المنصة (المفتاح، النوع، مطلوب؟، الخيارات) "
        "قبل تجهيز الإعلان."
    ),
    func=channel_category_fields,
    input_model=ChannelCategoryFieldsInput,
    format_result=_format_category_fields,
    facts=ToolFacts("حقول تصنيف منصة البيع", "read", unlockable=True),
)

channel_listing_read_tool = FunctionTool(
    name="channel_listing_read",
    description=(
        "اقرأ إعلان واحد بمعرف الإعلان، أو اعرض إعلانات المتجر على المنصات مع الفلترة "
        "بالمنصة والدولة والحالة."
    ),
    func=channel_listing_read,
    input_model=ChannelListingReadInput,
    format_result=_format_listing_read,
    facts=ToolFacts("قراءة إعلان على منصة البيع", "read", unlockable=True),
)

channel_listing_draft_save_tool = FunctionTool(
    name="channel_listing_draft_save",
    description=(
        "احفظ مسودة إعلان لمنتج على منصة البيع (أمازون/نون/جوميا). تقدر تعدّل حقول محددة بس "
        "الباقي يفضل زي ما هو. لا ينشر حاجة على المنصة."
    ),
    func=channel_listing_draft_save,
    input_model=ChannelListingDraftSaveInput,
    format_result=_format_draft_save,
    # A draft never reaches the platform.
    facts=ToolFacts("حفظ مسودة الإعلان", "direct"),
)

channel_listing_validate_tool = FunctionTool(
    name="channel_listing_validate",
    description=(
        "تحقق من مسودة الإعلان وحدّث العوائق والتحذيرات (وعلى أمازون يجرب التحقق المبدئي). "
        "لا ينشر الإعلان أبداً."
    ),
    func=channel_listing_validate,
    input_model=ChannelListingValidateInput,
    format_result=_format_validate,
    facts=ToolFacts("التحقق من مسودة الإعلان", "direct"),
)

channel_listing_status_refresh_tool = FunctionTool(
    name="channel_listing_status_refresh",
    description="اسأل منصة البيع عن حالة الإعلان الحالية (تحت المراجعة، مباشر، مرفوض...).",
    func=channel_listing_status_refresh,
    input_model=ChannelListingStatusRefreshInput,
    format_result=_format_status_refresh,
    facts=ToolFacts("تحديث حالة الإعلان", "direct"),
)

channel_listing_draft_delete_tool = FunctionTool(
    name="channel_listing_draft_delete",
    description="احذف مسودة إعلان لسه ما اتنشرتش أبداً على المنصة.",
    func=channel_listing_draft_delete,
    input_model=ChannelListingDraftDeleteInput,
    format_result=_format_draft_delete,
    facts=ToolFacts("حذف مسودة الإعلان", "direct"),
)

channel_listing_publish_tool = FunctionTool(
    name="channel_listing_publish",
    description=(
        "انشر مسودة الإعلان على منصة البيع بعد موافقة التاجر الصريحة، باستخدام وقت تحديث "
        "المسودة اللي رجع من آخر قراءة أو حفظ أو تحقق. الإعلان بيتبعت بكمية 0 (مش معروض للبيع) "
        "لحد ما مراجعة المنصة تخلص، وبعدها بنفتح البيع بالكمية والسعر بـ channel_listing_offer_update. "
        "محتاج موافقة التاجر دايماً."
    ),
    func=channel_listing_publish,
    input_model=ChannelListingPublishInput,
    format_result=_format_publish,
    # Goes live on Amazon, noon or Jumia.
    facts=ToolFacts("نشر المنتج على منصة البيع", "approval"),
)

channel_listing_offer_update_tool = FunctionTool(
    name="channel_listing_offer_update",
    description=(
        "عدّل سعر أو كمية الإعلان على منصة البيع بعد موافقة التاجر الصريحة، باستخدام وقت تحديث "
        "الإعلان اللي رجع من آخر قراءة أو حفظ أو تحقق. ابعت السعر أو الكمية أو الاتنين. "
        "محتاج موافقة التاجر دايماً."
    ),
    func=channel_listing_offer_update,
    input_model=ChannelListingOfferUpdateInput,
    format_result=_format_offer_update,
    facts=ToolFacts("تحديث السعر والمخزون على منصة البيع", "approval"),
)

channel_listing_image_isolate_tool = FunctionTool(
    name="channel_listing_image_isolate",
    description=(
        "اعزل خلفية صور المنتج على أبيض للإعلان (معاينة بس، مش مستخدمة لحد ما التاجر يوافق). "
        "image_numbers: أرقام الصور من 1، لحد 4 صور في الاستدعاء (لو مفيش، الصورة الرئيسية 1)، "
        "وكرر الاستدعاء لباقي الصور — «كل الصور» معناها كلهم على دفعات 4. "
        "الصورة الرئيسية بس هي اللي لازم تكون على خلفية بيضا؛ صور الاستخدام والمقاسات والتفاصيل غالباً أحسن تسيبها زي ما هي. "
        "اعرض على التاجر كل زوج صور بصور markdown زي ما رجعت من الأداة. صورة مرفوضة مش بتوقف الباقي. "
        "محتاج listing_id، ولو مفيش احفظ مسودة بـ channel_listing_draft_save الأول. "
        "مسودة بالمنصة والدولة والمنتج بس كفاية: مش محتاج حساب مربوط ولا باركود ولا تصنيف ولا عنوان. "
        "الصورة الأصلية في المتجر ما بتتغيرش، وكل صورة معزولة بتحل محل أصلها في نفس مكانها."
    ),
    func=channel_listing_image_isolate,
    input_model=ChannelListingImageIsolateInput,
    format_result=_format_image_isolate,
    facts=ToolFacts("عزل خلفية صورة المنتج", "direct"),
)

channel_listing_image_use_tool = FunctionTool(
    name="channel_listing_image_use",
    description=(
        "استخدم الصور المعزولة في مكان صورها الأصلية بعد ما التاجر يشوفها ويوافق عليها — "
        "ابعت كل الصور اللي وافق عليها في استدعاء واحد (1-10 في urls). محتاج موافقة التاجر دايماً."
    ),
    func=channel_listing_image_use,
    input_model=ChannelListingImageUseInput,
    format_result=_format_image_use,
    facts=ToolFacts("استخدام الصورة المعزولة في الإعلان", "approval"),
)

__all_tools__ = [
    channel_products_check_tool,
    channel_category_search_tool,
    channel_category_fields_tool,
    channel_listing_read_tool,
    channel_listing_draft_save_tool,
    channel_listing_validate_tool,
    channel_listing_status_refresh_tool,
    channel_listing_draft_delete_tool,
    channel_listing_publish_tool,
    channel_listing_offer_update_tool,
    channel_listing_image_isolate_tool,
    channel_listing_image_use_tool,
]
