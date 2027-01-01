from __future__ import annotations

import asyncio
import base64
import ipaddress
import logging
import socket
import time
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import urlparse

import httpx
from agent_framework import FunctionTool
from pydantic import BaseModel, Field
from src.tools import product_tools
from src.tools.definitions._helpers import _executed_result, _write_result, period_start_date as _period_start_date
from src.tools.vector_product_search import vector_product_search
from src.tools.facts import ToolFacts

_STOREFRONT_BASE_CACHE: dict[str, tuple[float, str]] = {}
_STOREFRONT_CACHE_TTL_SEC = 600.0


async def _resolve_storefront_base_url(company_id: str) -> str:
    if not company_id:
        return ""
    now = time.monotonic()
    cached = _STOREFRONT_BASE_CACHE.get(company_id)
    if cached and cached[0] > now:
        return cached[1]
    base = ""
    try:
        from sqlalchemy import text
        import src.db.session as _db_mod

        if _db_mod.async_session is not None:
            async with _db_mod.async_session() as sess:
                row = (
                    await sess.execute(
                        text('SELECT "customDomain", slug FROM public.companies WHERE id = :cid LIMIT 1'),
                        {"cid": company_id},
                    )
                ).mappings().first()
                if row:
                    custom = str(row.get("customDomain") or "").strip().rstrip("/")
                    slug = str(row.get("slug") or "").strip()
                    if custom:
                        base = custom if custom.startswith(("http://", "https://")) else f"https://{custom}"
                    elif slug:
                        base = f"https://{slug}.maxp.online"
    except Exception:
        base = ""
    _STOREFRONT_BASE_CACHE[company_id] = (now + _STOREFRONT_CACHE_TTL_SEC, base)
    return base


async def _attach_storefront_urls(company_id: str, products: list[dict[str, Any]] | None) -> None:
    if not company_id or not products:
        return
    base = await _resolve_storefront_base_url(company_id)
    if not base:
        return
    for item in products:
        if not isinstance(item, dict) or item.get("productUrl"):
            continue
        ident = str(item.get("slug") or item.get("id") or "").strip()
        if ident:
            item["productUrl"] = f"{base}/product/{ident}"


def _is_public_image_url(url: str) -> bool:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False
    hostname = parsed.hostname.strip().lower()
    if hostname in {"localhost", "localhost.localdomain"}:
        return False
    try:
        ip = ipaddress.ip_address(hostname)
    except ValueError:
        return True
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


async def _host_resolves_to_public_ips(hostname: str) -> bool:
    try:
        infos = await asyncio.to_thread(
            socket.getaddrinfo,
            hostname,
            None,
            type=socket.SOCK_STREAM,
        )
    except OSError:
        return False

    addresses = {info[4][0] for info in infos}
    if not addresses:
        return False
    for address in addresses:
        try:
            ip = ipaddress.ip_address(address)
        except ValueError:
            return False
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            return False
    return True


async def _download_image_url(url: str, max_bytes: int = 5 * 1024 * 1024) -> tuple[bytes, str] | None:
    raw = str(url or "").strip()
    if not raw:
        return None

    # Support inline data:image/...;base64,... URLs directly
    if raw.lower().startswith("data:image/") and ";base64," in raw:
        header, _, b64_payload = raw.partition(",")
        mime = header[5:].split(";", 1)[0].strip().lower() or "image/jpeg"
        try:
            decoded = base64.b64decode(b64_payload, validate=True)
        except (ValueError, TypeError):
            return None
        if not decoded or len(decoded) > max_bytes:
            return None
        return decoded, mime

    # Resolve internal /uploads/... paths (from chat attachment persistence) via trusted backend URL
    trusted_internal = False
    if raw.startswith("/uploads/") or raw.startswith("uploads/"):
        from src.config import get_settings
        base = (get_settings().maxp_api_url or "").rstrip("/")
        if not base:
            return None
        raw = f"{base}/{raw.lstrip('/')}"
        trusted_internal = True
    else:
        try:
            from src.config import get_settings
            base = (get_settings().maxp_api_url or "").rstrip("/")
            if base and raw.startswith(base + "/uploads/"):
                trusted_internal = True
        except Exception:
            pass

    if not trusted_internal and not _is_public_image_url(raw):
        return None

    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=False, trust_env=False) as client:
            current_url = raw
            for _ in range(3):
                parsed = urlparse(current_url)
                if not parsed.hostname:
                    return None
                if not trusted_internal and not await _host_resolves_to_public_ips(parsed.hostname):
                    return None
                async with client.stream("GET", current_url, headers={"Accept": "image/*"}) as response:
                    if 300 <= response.status_code < 400:
                        redirect_url = response.headers.get("location")
                        if not redirect_url:
                            return None
                        current_url = str(httpx.URL(current_url).join(redirect_url))
                        trusted_internal = False
                        if not _is_public_image_url(current_url):
                            return None
                        continue
                    response.raise_for_status()
                    content_type = response.headers.get("content-type", "").split(";", 1)[0].strip()
                    if not content_type.startswith("image/"):
                        return None
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        body.extend(chunk)
                        if len(body) > max_bytes:
                            return None
                    return bytes(body), content_type
    except httpx.HTTPError:
        return None
    return None


class ProductSearchInput(BaseModel):
    query: str = Field(default="", description="Product name, SKU, or keyword to search for. Leave empty or set list_all=true to browse the full catalog.")
    list_all: bool = Field(default=False, description="Set to true to return ALL available products without filtering. Use when the customer asks to see all products or the full catalog.")
    limit: int = Field(default=5, description="Maximum number of results. Default 5. Use 20+ when list_all is true.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    use_vector: bool = Field(default=True, description="Enable semantic/vector search fallback when text search returns no results")
    image_bytes: str | None = Field(default=None, description="Optional base64-encoded product image for visual product matching.")
    image_url: str | None = Field(default=None, description="Optional product image URL for visual matching (supports public https:// URLs, /uploads/... chat image paths, or data:image/... URLs).")
    mime_type: str | None = Field(default=None, description="MIME type for image_bytes, e.g. image/jpeg or image/png.")
    product_size: str | None = Field(default=None, description="Optional requested size to filter by.")
    product_color: str | None = Field(default=None, description="Optional requested color to filter by.")
    conversation_id: str | None = Field(default=None, description="Optional conversation ID for memory context.")
    references_previous_product: bool | None = Field(default=None, description="True only when the model-classified turn refers to the previous shown product.")
    resend_images: bool = Field(
        default=False,
        description="Set True when the customer explicitly asks to see or re-send product photos so the reply hook attaches them even if sent earlier.",
    )


class ProductVariantInput(BaseModel):
    name: str = Field(description="Variant name e.g. 'أبيض / 38' or 'Black / XL'")
    type: str = Field(default="combined", description="Variant dimension type (color, size, combined)")
    sku: str | None = Field(default=None, description="Optional unique SKU for this specific variant")
    price: float | None = Field(default=None, description="Variant price if different from base product price")
    compare_price: float | None = Field(default=None, description="Variant compare-at price")
    cost: float | None = Field(default=None, description="Cost price")
    stock: int = Field(default=0, description="Stock for this specific variant")
    min_stock: int | None = Field(default=None, description="Optional minimum stock floor for this variant")
    images: list[str] | None = Field(default=None, description="Image URLs for this variant")


class ProductUpdateInput(BaseModel):
    product_id: str = Field(description="Product CUID, SKU, or exact/partial name to update")
    name: str | None = Field(default=None, description="Updated product name")
    price: float | None = Field(default=None, description="Updated selling price")
    compare_price: float | None = Field(default=None, description="Updated compare-at price")
    cost: float | None = Field(default=None, description="Updated unit cost")
    sku: str | None = Field(default=None, description="Updated SKU")
    stock: int | None = Field(default=None, description="Updated total stock quantity")
    description: str | None = Field(default=None, description="Updated product description")
    category_id: str | None = Field(default=None, description="Optional category ID")
    category_name: str | None = Field(default=None, description="Optional category name")
    images: list[str] | None = Field(default=None, description="Replace full list of product image URLs (supports /uploads/... or https://... or data:image/...)")
    add_images: list[str] | None = Field(default=None, description="Append new product image URLs without removing existing images")
    tags: list[str] | None = Field(default=None, description="Updated tags")
    variants: list[ProductVariantInput] | None = Field(default=None, description="Optional variants to add or update (matched by SKU or name)")
    is_active: bool | None = Field(default=None, description="Whether product is active/published")
    status: str | None = Field(default=None, description="Workflow status: 'PUBLISHED' or 'DRAFT'")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def _normalize_product_images(company_id: str, images: list[str] | None) -> list[str] | None:
    if images is None:
        return None
    normalized: list[str] = []
    client = None
    for raw in images:
        val = str(raw or "").strip()
        if not val:
            continue
        if val.startswith("data:image/"):
            try:
                if client is None:
                    from src.tools.backend_client import get_backend_client
                    client = get_backend_client()
                up = await client.upload_product_image(company_id, data_url=val)
                if isinstance(up, dict) and up.get("url"):
                    normalized.append(str(up["url"]))
                    continue
            except Exception as exc:
                logging.warning("upload_product_image_failed: %s", str(exc))
                continue
        normalized.append(val)
    return normalized


class ProductCreateInput(BaseModel):
    name: str = Field(description="Product name")
    price: float = Field(description="Product price")
    compare_price: float | None = Field(default=None, description="Compare at price before discount")
    cost: float | None = Field(default=None, description="Cost price")
    sku: str | None = Field(default=None, description="Optional SKU")
    stock: int = Field(default=0, description="Initial stock quantity (or 0 if variants specify individual stocks)")
    description: str | None = Field(default=None, description="Product description")
    category_id: str | None = Field(default=None, description="Optional category ID")
    category_name: str | None = Field(default=None, description="Optional category name to match")
    images: list[str] | None = Field(default=None, description="List of product image URLs")
    tags: list[str] | None = Field(default=None, description="List of search/filter tags")
    variants: list[ProductVariantInput] | None = Field(default=None, description="Optional list of variants (sizes, colors, stocks)")
    is_active: bool = Field(default=True, description="Whether the product is active/published in store")
    status: str = Field(default="PUBLISHED", description="Workflow status: 'PUBLISHED' or 'DRAFT'")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")



class ProductLowStockInput(BaseModel):
    threshold: int = Field(default=5, description="Stock threshold for low-stock alert")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ProductTopSellingInput(BaseModel):
    limit: int = Field(default=10, description="Number of top-selling products")
    period: str = Field(default="month", description="Period: today, week, month, all")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ProductUpdatePriceInput(BaseModel):
    product_id: str = Field(description="Product CUID (e.g. cmu5iix000...). MUST be a valid CUID obtained from product_search, NOT the product name.")
    new_price: float = Field(description="New price")
    reason: str | None = Field(default=None, description="Reason for price change")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ProductPerformanceInput(BaseModel):
    product_id: str = Field(description="Product ID to get performance for")
    period: str = Field(default="month", description="Period: week, month")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CategoryListInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    limit: int = Field(default=50, description="Maximum products to scan for category discovery")


async def product_search(input_data: ProductSearchInput) -> dict[str, Any]:
    query = "" if input_data.list_all else (input_data.query or "")
    limit = max(input_data.limit, 50) if input_data.list_all else min(input_data.limit, 20)
    decoded_image: bytes | None = None
    image_mime_type = input_data.mime_type
    logging.warning("[PS_DEBUG] company_id=%s query=%s list_all=%s limit=%s", input_data.company_id, query, input_data.list_all, limit)
    if input_data.use_vector and not input_data.list_all:
        if input_data.image_bytes:
            try:
                decoded_image = base64.b64decode(input_data.image_bytes, validate=True)
            except (ValueError, TypeError):
                decoded_image = None
        if not decoded_image and input_data.image_url:
            downloaded = await _download_image_url(input_data.image_url)
            if downloaded:
                decoded_image, downloaded_mime_type = downloaded
                image_mime_type = image_mime_type or downloaded_mime_type
        if decoded_image:
            vec_results = await vector_product_search(
                company_id=input_data.company_id or "",
                query=query,
                limit=limit,
                image_bytes=decoded_image,
                mime_type=image_mime_type,
            )
            vec_results = await product_tools.enrich_vector_results(
                input_data.company_id or "", vec_results
            )
            if vec_results or not query.strip():
                await _attach_storefront_urls(input_data.company_id or "", vec_results)
                return {"results": vec_results, "count": len(vec_results), "listAll": False, "searchType": "image_semantic"}

    result = await product_tools.search_products(
        input_data.company_id or "",
        query,
        limit=limit or 20,
        use_vector=input_data.use_vector,
        product_size=input_data.product_size,
        product_color=input_data.product_color,
        conversation_id=input_data.conversation_id,
        references_previous_product=input_data.references_previous_product,
    )
    products = result.get("products", [])
    logging.warning("[PS_DEBUG] search_products returned %d products, result keys=%s", len(products), list(result.keys()))

    # Only return full catalog if explicitly requested via list_all or if query was empty
    if not products and (input_data.list_all or not query.strip()):
        catalog = await product_tools.search_products(
            input_data.company_id or "", "", limit=50, use_vector=False,
        )
        cat_products = catalog.get("products", [])
        if cat_products:
            await _attach_storefront_urls(input_data.company_id or "", cat_products)
            res = {"results": cat_products, "count": catalog.get("count", len(cat_products)), "listAll": True, "searchType": "catalog", "_source_name": "product_search (public.products)"}
            if input_data.resend_images:
                res["force_resend"] = True
            return res

    await _attach_storefront_urls(input_data.company_id or "", products)
    res = {"results": products, "count": result.get("count", 0), "listAll": input_data.list_all, "searchType": "text", "_source_name": "product_search (public.products)"}
    if input_data.resend_images:
        res["force_resend"] = True
    return res


async def product_create(input_data: ProductCreateInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    normalized_images = await _normalize_product_images(company_id, input_data.images)
    variants_payload: list[dict[str, Any]] = []
    for v in (input_data.variants or []):
        vd = v.model_dump()
        if vd.get("images"):
            vd["images"] = await _normalize_product_images(company_id, vd["images"])
        variants_payload.append(vd)

    payload = {
        "name": input_data.name,
        "price": input_data.price,
        "compare_price": input_data.compare_price,
        "cost": input_data.cost,
        "sku": input_data.sku,
        "stock": input_data.stock,
        "description": input_data.description,
        "category_id": input_data.category_id,
        "category_name": input_data.category_name,
        "images": normalized_images,
        "tags": input_data.tags,
        "variants": variants_payload,
        "is_active": False if (input_data.status or "").upper() == "DRAFT" else input_data.is_active,
        "status": (input_data.status or "PUBLISHED").upper(),
    }

    from src.tools.repositories.product_repository import ProductRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = ProductRepository(sess)
        result = await repo.create_product_with_variants(company_id, payload)

    if result.get("success"):
        try:
            from src.tools.repositories.audit_repository import log_agent_audit_event
            await log_agent_audit_event(
                company_id=company_id,
                action="PRODUCT_CREATED",
                description=f"تم إنشاء المنتج «{result.get('name')}» (SKU: {result.get('sku')}، السعر: {result.get('price')} ج.م، المخزون: {result.get('stock')})",
                category="CATALOG",
                severity="MEDIUM",
                metadata={
                    "tool": "product_create",
                    "productId": result.get("productId"),
                    "sku": result.get("sku"),
                    "price": result.get("price"),
                    "cost": result.get("cost"),
                    "stock": result.get("stock"),
                    "variantsCount": result.get("variantsCount"),
                    "imagesCount": len(result.get("images") or []),
                },
            )
        except Exception:
            pass

    return _executed_result("PRODUCT_CREATED", result)


async def product_update(input_data: ProductUpdateInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id or not input_data.product_id:
        return {"success": False, "error": "Missing company_id or product_id"}

    updates: dict[str, Any] = {}
    for field in ("name", "price", "compare_price", "cost", "sku", "stock", "description", "category_id", "category_name", "tags", "is_active", "status"):
        val = getattr(input_data, field)
        if val is not None:
            updates[field] = val
    if input_data.images is not None:
        updates["images"] = await _normalize_product_images(company_id, input_data.images)
    if input_data.add_images is not None:
        updates["add_images"] = await _normalize_product_images(company_id, input_data.add_images)
    if input_data.variants is not None:
        v_list = []
        for v in input_data.variants:
            vd = v.model_dump()
            if vd.get("images"):
                vd["images"] = await _normalize_product_images(company_id, vd["images"])
            v_list.append(vd)
        updates["variants"] = v_list

    from src.tools.repositories.product_repository import ProductRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    async with _db_mod.async_session() as sess:
        repo = ProductRepository(sess)
        result = await repo.update_product_with_variants(input_data.product_id, company_id, updates)

    if result.get("success"):
        try:
            from src.tools.repositories.audit_repository import log_agent_audit_event
            await log_agent_audit_event(
                company_id=company_id,
                action="PRODUCT_UPDATED",
                description=f"تم تحديث المنتج «{result.get('name')}» (السعر: {result.get('price')} ج.م، المخزون: {result.get('stock')})",
                category="CATALOG",
                severity="MEDIUM",
                metadata={
                    "tool": "product_update",
                    "productId": result.get("productId"),
                    "price": result.get("price"),
                    "cost": result.get("cost"),
                    "stock": result.get("stock"),
                    "imagesCount": len(result.get("images") or []),
                    "variantsUpdated": len(result.get("variantsUpdated") or []),
                },
            )
        except Exception:
            pass

    return _executed_result("PRODUCT_UPDATED", result)




async def product_low_stock(input_data: ProductLowStockInput) -> dict[str, Any]:
    result = await product_tools.low_stock_products(
        input_data.company_id or "", threshold=input_data.threshold
    )
    return {"products": result.get("products", [])}


async def product_top_selling(input_data: ProductTopSellingInput) -> dict[str, Any]:
    return await product_tools.top_selling_products(
        input_data.company_id or "", period=input_data.period, limit=input_data.limit
    )


async def _resolve_product_cuid(company_id: str, identifier: str) -> str | None:
    if not identifier or not company_id:
        return None
    clean = str(identifier).strip()
    import re
    if re.match(r"^c[a-z0-9]{20,}$", clean):
        return clean
    try:
        from src.tools.repositories.product_search_repository import ProductSearchRepository
        import src.db.session as _db_mod
        async with _db_mod.async_session() as sess:
            repo = ProductSearchRepository(sess)
            matches = await repo.search_products(company_id=company_id, query=clean, limit=1)
            if matches and matches[0].get("id"):
                return str(matches[0]["id"])
    except Exception as e:
        logging.warning("resolve_product_cuid_failed: %s", str(e))
    return None


async def product_update_price(input_data: ProductUpdatePriceInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    product_id = input_data.product_id
    if not company_id or not product_id:
        return {"success": False, "error": "Missing company_id or product_id"}

    resolved_id = await _resolve_product_cuid(company_id, product_id)
    if resolved_id:
        product_id = resolved_id

    from src.tools.repositories.product_repository import ProductRepository
    import src.db.session as _db_mod
    async with _db_mod.async_session() as sess:
        repo = ProductRepository(sess)
        res = await repo.update_product_price(product_id, company_id, input_data.new_price)
    if isinstance(res, dict) and res.get("success"):
        try:
            from src.tools.repositories.audit_repository import log_agent_audit_event
            await log_agent_audit_event(
                company_id=company_id,
                action="PRODUCT_PRICE_UPDATED",
                description=f"تم تحديث سعر المنتج «{res.get('name')}» إلى {res.get('newPrice')} ج.م",
                category="CATALOG",
                severity="MEDIUM",
                metadata={
                    "tool": "product_update_price",
                    "productId": product_id,
                    "newPrice": res.get("newPrice"),
                    "reason": input_data.reason,
                },
            )
        except Exception:
            pass
    return res


async def product_performance(input_data: ProductPerformanceInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    product_id = input_data.product_id
    period = input_data.period or "month"
    start_date = _period_start_date(period)
    end_date = datetime.utcnow()

    if not company_id or not product_id:
        return {"found": False, "error": "Missing company_id or product_id"}

    from src.tools.repositories.product_repository import ProductRepository

    import src.db.session as _db_mod
    sf = _db_mod.async_session
    async with sf() as sess:
        repo = ProductRepository(sess)
        product_info = await repo.get_product(product_id, company_id)

        if not product_info:
            return {"found": False, "error": "Product not found"}

        views = await repo.count_visits(product_id, company_id, start_date, end_date)
        add_to_carts = await repo.count_conversion_events(product_id, company_id, "add_to_cart", start_date, end_date)
        purchases = await repo.count_conversion_events(product_id, company_id, "purchase", start_date, end_date)
        sales = await repo.get_sales_aggregate(product_id, company_id, start_date, end_date)

    view_to_cart = round(add_to_carts / views * 100, 2) if views > 0 else 0.0
    cart_to_purchase = round(purchases / add_to_carts * 100, 2) if add_to_carts > 0 else 0.0
    overall_conversion = round(purchases / views * 100, 2) if views > 0 else 0.0

    return {
        "productId": product_info["id"],
        "productName": product_info["name"],
        "price": str(product_info.get("price", 0)),
        "period": period,
        "views": views,
        "addToCarts": add_to_carts,
        "purchases": purchases,
        "conversionRates": {
            "viewToCart": view_to_cart,
            "cartToPurchase": cart_to_purchase,
            "overall": overall_conversion,
        },
        "salesMetrics": {
            "quantitySold": sales["qty_sold"],
            "revenue": str(sales["revenue"]),
        },
    }


async def category_list(input_data: CategoryListInput) -> dict[str, Any]:
    if not input_data.company_id:
        return {"found": False, "count": 0, "categories": [], "error": "Missing company_id"}
    return await product_tools.list_categories(
        company_id=input_data.company_id,
        limit=input_data.limit,
    )


def _format_product_search(result: dict) -> str:
    products = result.get("results") or result.get("products") or result.get("items") or []
    if not isinstance(products, list) or not products:
        if not result.get("found", True):
            return "لم أعثر على منتجات مطابقة."
        return ""
    names = []
    for p in products[:5]:
        name = p.get("productName") or p.get("name") or ""
        price = p.get("price")
        if isinstance(price, dict):
            price = price.get("amount", "")
        compare_price = p.get("comparePrice")
        offers_summary = p.get("offersSummary")
        has_discount = False
        try:
            if price and compare_price and float(compare_price) > float(price):
                has_discount = True
        except (TypeError, ValueError):
            pass

        if has_discount:
            price_part = f"سعر القطعة {price} ج.م بدل {compare_price} ج.م"
        elif price:
            price_part = f"{price} ج.م"
        else:
            price_part = ""

        entry = f"{name}{f' ({price_part})' if price_part else ''}"
        if offers_summary:
            entry += f" [{offers_summary}]"
        names.append(entry)
    result_str = ", ".join(filter(None, names))
    if len(products) > 5:
        result_str += "..."
    return result_str


product_search_tool = FunctionTool(
    name="product_search",
    description="Search for products by name, SKU, or keyword. Use this FIRST when customer asks about products, asks for product photos/links (set resend_images=true when customer explicitly asks to see or re-send photos), wants to see what's available, or asks for recommendations — never guess or invent products from memory. Set list_all=true to browse the full catalog. Returns products with prices, comparePrice (original price before discount), discountSummary, quantityOffers / offersSummary (2-piece and 3-piece bundle offers), stock, variants, available sizes, available colors, productUrl, and category info. Use inventory.check for detailed per-variant availability.",
    func=product_search,
    input_model=ProductSearchInput,
    format_result=_format_product_search,
    facts=ToolFacts("بحث المنتجات", "read", basic=True),
)

def _format_product_create(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    if not res.get("success"):
        return f"تعذر إنشاء المنتج: {res.get('error', 'خطأ غير معروف')}"
    var_count = res.get("variantsCount", 0)
    msg = f"تم إنشاء المنتج '{res.get('name')}' بنجاح (السعر: {res.get('price')} ج.م، كود الصنف: {res.get('sku')}، إجمالي المخزون: {res.get('stock')})."
    if var_count > 0:
        msg += f" تم إضافة {var_count} متغير (مقاسات/ألوان) للمنتج."
    return msg


product_create_tool = FunctionTool(
    name="product_create",
    description="Create a new product in the catalog with images, cost, price, and optional variants (colors, sizes, stocks). REQUIRES MERCHANT APPROVAL.",
    func=product_create,
    input_model=ProductCreateInput,
    format_result=_format_product_create,
    facts=ToolFacts("إضافة منتج", "approval"),
)


def _format_product_update(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    if not res.get("success"):
        return f"تعذر تحديث المنتج: {res.get('error', 'خطأ غير معروف')}"
    msg = f"تم تحديث المنتج «{res.get('name')}» بنجاح (السعر: {res.get('price')} ج.م، المخزون: {res.get('stock')}، الصور: {len(res.get('images') or [])})."
    v_upd = res.get("variantsUpdated") or []
    if v_upd:
        msg += f" تم تحديث/إضافة {len(v_upd)} متغير (مقاسات/ألوان)."
    return msg


product_update_tool = FunctionTool(
    name="product_update",
    description="Update an existing catalog product (name, price, compare_price, cost, description, images/add_images, status, or add/update variants with sizes, colors, stocks). REQUIRES MERCHANT APPROVAL.",
    func=product_update,
    input_model=ProductUpdateInput,
    format_result=_format_product_update,
    facts=ToolFacts("تعديل منتج في الكتالوج", "approval", only=("staff",)),
)

product_low_stock_tool = FunctionTool(
    name="product_low_stock",
    description="Find products with low stock levels below a threshold.",
    func=product_low_stock,
    input_model=ProductLowStockInput,
    facts=ToolFacts("منتجات قاربت على النفاد", "read", unlockable=True),
)

product_top_selling_tool = FunctionTool(
    name="product_top_selling",
    description="Find top-selling products for a given period.",
    func=product_top_selling,
    input_model=ProductTopSellingInput,
    facts=ToolFacts("الأكثر مبيعاً", "read", unlockable=True),
)

product_update_price_tool = FunctionTool(
    name="product_update_price",
    description="Update the price of a product. REQUIRES MERCHANT APPROVAL.",
    func=product_update_price,
    input_model=ProductUpdatePriceInput,
    facts=ToolFacts("تعديل سعر منتج", "approval"),
)

product_performance_tool = FunctionTool(
    name="product_performance",
    description="Get sales performance metrics for a specific product.",
    func=product_performance,
    input_model=ProductPerformanceInput,
    facts=ToolFacts("أداء المنتجات", "read", unlockable=True),
)

category_list_tool = FunctionTool(
    name="category_list",
    description="List all available product categories with their product counts and sample products.",
    func=category_list,
    input_model=CategoryListInput,
    facts=ToolFacts("تصنيفات المتجر", "read", basic=True),
)


class ProductReadConversionInput(BaseModel):
    product_id: str = Field(
        description="Product CUID, SKU, or exact/partial product name to inspect its per-product conversion settings (Advanced tab & Quantity Offers tab)."
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ProductQuantityTierInput(BaseModel):
    quantity: int = Field(description="Minimum quantity for this tier (e.g. 2 or 3)")
    discount_percent: float | None = Field(
        default=None,
        description="Discount percentage for this quantity tier (e.g. 10 for 10%, 15 for 15%)",
    )
    unit_price: float | None = Field(
        default=None,
        description="Optional explicit unit price per item in this tier if discount_percent is not used",
    )
    label: str | None = Field(default=None, description="Optional Arabic display label for the tier")
    enable_free_shipping: bool | None = Field(
        default=None,
        description="Optional flag to grant free shipping when the customer selects this quantity tier",
    )


class ProductConfigureConversionInput(BaseModel):
    product_id: str = Field(
        description="Target product CUID, SKU, or product name to configure conversion/advanced settings for. Pass 'all' or 'الكل' when clearing quantity offers across all products in the store."
    )
    cross_sell_products: list[str] | None = Field(
        default=None,
        description="Optional list of complementary product IDs, SKUs, or names to link as Cross-Sell / Bought Together (منتجات مكملة / يُشترى معًا) in the product's Advanced tab.",
    )
    upsell_products: list[str] | None = Field(
        default=None,
        description="Optional list of higher-tier product IDs, SKUs, or names to link as Upsell (منتجات الترقية) in the product's Advanced tab.",
    )
    related_products: list[str] | None = Field(
        default=None,
        description="Optional list of similar product IDs, SKUs, or names to link as Related Products (المنتجات المشابهة) in the product's Advanced tab.",
    )
    quantity_tiers: list[ProductQuantityTierInput] | None = Field(
        default=None,
        description="Optional list of per-product quantity discount tiers (شرائح عروض الكمية في تبويب عروض الكميات), e.g. [{'quantity': 2, 'discount_percent': 10}, {'quantity': 3, 'discount_percent': 15}]. Pass [] or set clear_quantity_offers=True to remove all quantity offers.",
    )
    clear_quantity_offers: bool | None = Field(
        default=None,
        description="Set to True to completely clear/remove/delete all quantity discount tiers and bundle offers from this product (or from all products if product_id='all').",
    )
    clear_compare_prices: bool | None = Field(
        default=None,
        description="Set to True to completely clear/remove/reset compare-at strikethrough discount prices (سعر الشطب قبل الخصم وشارات الخصم المئوية) from this product (or across all products in the store if product_id='all').",
    )
    show_fake_stock: bool | None = Field(
        default=None,
        description="Optional toggle for the per-product urgency fake stock counter (عداد وهمي) in the Advanced tab.",
    )
    exclude_from_free_shipping: bool | None = Field(
        default=None,
        description="Optional toggle to exclude this specific product from free shipping in the Advanced tab.",
    )
    enable_checkout_form: bool | None = Field(
        default=None,
        description="Optional toggle to enable direct checkout form on this specific product page in the Advanced tab.",
    )
    compare_price: float | None = Field(
        default=None,
        description="Optional compare-at strike price (سعر الشطب قبل الخصم) for this product.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def product_read_conversion(input_data: ProductReadConversionInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id or not input_data.product_id:
        return {"found": False, "error": "معرف المتجر أو المنتج مفقود"}

    from src.tools.repositories.product_repository import ProductRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    async with _db_mod.async_session() as sess:
        repo = ProductRepository(sess)
        return await repo.get_product_conversion_settings(input_data.product_id, company_id)


async def product_configure_conversion(input_data: ProductConfigureConversionInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id or not input_data.product_id:
        return {"success": False, "error": "معرف المتجر أو المنتج مفقود"}

    updates: dict[str, Any] = {}
    if input_data.cross_sell_products is not None:
        updates["cross_sell_products"] = input_data.cross_sell_products
    if input_data.upsell_products is not None:
        updates["upsell_products"] = input_data.upsell_products
    if input_data.related_products is not None:
        updates["related_products"] = input_data.related_products
    if input_data.quantity_tiers is not None:
        updates["quantity_tiers"] = [t.model_dump() for t in input_data.quantity_tiers]
    if input_data.clear_quantity_offers is not None:
        updates["clear_quantity_offers"] = input_data.clear_quantity_offers
    if input_data.clear_compare_prices is not None:
        updates["clear_compare_prices"] = input_data.clear_compare_prices
    if input_data.show_fake_stock is not None:
        updates["show_fake_stock"] = input_data.show_fake_stock
    if input_data.exclude_from_free_shipping is not None:
        updates["exclude_from_free_shipping"] = input_data.exclude_from_free_shipping
    if input_data.enable_checkout_form is not None:
        updates["enable_checkout_form"] = input_data.enable_checkout_form
    if input_data.compare_price is not None:
        updates["compare_price"] = input_data.compare_price


    from src.tools.repositories.product_repository import ProductRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    async with _db_mod.async_session() as sess:
        repo = ProductRepository(sess)
        return await repo.update_product_conversion_settings(input_data.product_id, company_id, updates)


def _format_product_read_conversion(result: dict[str, Any]) -> str:
    if not result.get("found"):
        return f"تعذر قراءة إعدادات المنتج: {result.get('error', 'المنتج غير موجود')}"
    adv = result.get("advancedTabSettings") or {}
    qty_tab = result.get("quantityOffersTabSettings") or {}
    cross = ", ".join(f"{p['name']} ({p['price']} ج.م)" for p in (adv.get("crossSellProducts") or [])) or "غير محدد"
    upsell = ", ".join(f"{p['name']} ({p['price']} ج.م)" for p in (adv.get("upsellProducts") or [])) or "غير محدد"
    related = ", ".join(f"{p['name']} ({p['price']} ج.م)" for p in (adv.get("relatedProducts") or [])) or "غير محدد"
    offers = qty_tab.get("quantityOffers") or []
    offers_str = (
        " · ".join(f"{o.get('quantity')} قطع بسعر قطعة {o.get('unitPrice')} ج.م" for o in offers)
        if offers
        else "لا توجد شرائح مخصصة"
    )
    return (
        f"إعدادات المنتج «{result.get('name')}» (SKU: {result.get('sku')} — السعر: {result.get('price')} ج.م):\n"
        f"- تبويب «متقدم» (/products/{result.get('productId')}/edit):\n"
        f"  • منتجات مكملة / يُشترى معًا (Cross-Sell): {cross}\n"
        f"  • منتجات الترقية (Upsell): {upsell}\n"
        f"  • المنتجات المشابهة (Related): {related}\n"
        f"  • عداد وهمي: {'مفعّل' if adv.get('showFakeStock') else 'متوقف'}\n"
        f"  • فورم الشيك أوت المباشر: {'مفعّل' if adv.get('enableCheckoutForm') else 'متوقف'}\n"
        f"- تبويب «عروض الكميات»:\n"
        f"  • الشرائح: {offers_str}"
    )


def _format_product_configure_conversion(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return f"تعذر تحديث إعدادات التحويل للمنتج: {result.get('error', 'خطأ غير معروف')}"
    return result.get("message", "تم تحديث إعدادات التحويل للمنتج بنجاح.")


product_read_conversion_tool = FunctionTool(
    name="product_read_conversion",
    description=(
        "Read a single product's conversion & advanced settings from its 'متقدم' (Advanced) tab and 'عروض الكميات' (Quantity Offers) tab: "
        "linked Cross-Sell / Bought Together products, Upsell products, Related products, quantity discount tiers, fake stock counter, "
        "direct checkout form toggle, and free-shipping exclusion. Use whenever the merchant asks about conversion/upsell/cross-sell/bundle settings for a specific product."
    ),
    func=product_read_conversion,
    input_model=ProductReadConversionInput,
    format_result=_format_product_read_conversion,
    facts=ToolFacts("قراءة عروض المنتج", "read", basic=True),
)

product_configure_conversion_tool = FunctionTool(
    name="product_configure_conversion",
    description=(
        "Configure or clear per-product conversion, bundle, cross-sell, upsell, related products, quantity discount tiers (شرائح عروض الكميات), "
        "compare-at strikethrough discount prices (سعر الشطب وشارة الخصم), fake stock urgency counter, or checkout settings for a single specific product "
        "(or pass product_id='all' with clear_quantity_offers=True and/or clear_compare_prices=True to clear offers and discount badges across all products in the store). "
        "Use clear_quantity_offers=True and/or clear_compare_prices=True whenever the merchant asks to remove/delete/cancel offers or discounts on a product or all products ('عايز اشيل عروض', 'احذف العروض', 'شيل سعر الشطب'). "
        "Requires merchant approval."
    ),
    func=product_configure_conversion,
    input_model=ProductConfigureConversionInput,
    format_result=_format_product_configure_conversion,
    facts=ToolFacts("ضبط عروض المنتج", "approval", only=("staff",)),
)


class ProductFindAlternativesInput(BaseModel):
    product_name: str | None = Field(
        default=None,
        description="Name of the out-of-stock or rejected product to find close alternatives for",
    )
    size: str | None = Field(
        default=None,
        description="Required size (e.g. '41', '39', 'L') — only products with live stock in this size are returned",
    )
    color: str | None = Field(
        default=None,
        description="Optional preferred color (e.g. 'أسود', 'أبيض', 'بيج')",
    )
    category: str | None = Field(default=None, description="Optional category name filter")
    min_price: float | None = Field(default=None, description="Optional minimum price")
    max_price: float | None = Field(default=None, description="Optional maximum price")
    limit: int = Field(default=4, ge=1, le=8, description="Number of alternatives to return")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def product_find_alternatives(input_data: ProductFindAlternativesInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"found": False, "products": [], "count": 0, "error": "Missing company_id"}

    from src.tools.repositories.product_search_repository import ProductSearchRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    async with _db_mod.async_session() as sess:
        repo = ProductSearchRepository(sess)
        res = await repo.find_available_alternatives(
            company_id,
            product_name=input_data.product_name,
            size=input_data.size,
            color=input_data.color,
            category=input_data.category,
            min_price=input_data.min_price,
            max_price=input_data.max_price,
            limit=input_data.limit,
        )
    await _attach_storefront_urls(company_id, res.get("products") or [])
    return res


def _format_product_find_alternatives(result: dict[str, Any]) -> str:
    products = result.get("products") or []
    if not products:
        size_hint = f" بمقاس {result.get('requestedSize')}" if result.get("requestedSize") else ""
        return f"لا توجد بدائل متوفرة حالياً في المخزون{size_hint}."
    lines = [f"البدائل المتوفرة حالياً ({len(products)}):"]
    for p in products:
        variants_str = ", ".join(
            f"{v.get('name')} ({v.get('stock')} متاح)"
            for v in (p.get("matchingVariants") or [])[:4]
        )
        lines.append(
            f"- {p.get('name')} — {p.get('price')} ج.م"
            + (f" | المتاح: {variants_str}" if variants_str else "")
        )
    return "\n".join(lines)


product_find_alternatives_tool = FunctionTool(
    name="product_find_alternatives",
    description=(
        "Find in-stock alternative products in the same category and closest price range that have "
        "a specific size and/or color available right now. Use immediately whenever a customer's "
        "requested size/color is sold out or they want a different style."
    ),
    func=product_find_alternatives,
    input_model=ProductFindAlternativesInput,
    format_result=_format_product_find_alternatives,
    facts=ToolFacts("منتجات بديلة", "read", unlockable=True),
)


__all_tools__ = [
    product_search_tool,
    product_create_tool,
    product_update_tool,
    product_low_stock_tool,
    product_top_selling_tool,
    product_update_price_tool,
    product_performance_tool,
    category_list_tool,
    product_read_conversion_tool,
    product_configure_conversion_tool,
    product_find_alternatives_tool,
]
