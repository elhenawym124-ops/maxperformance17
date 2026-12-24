from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal
from urllib.parse import urlparse

from agent_framework import FunctionTool
from pydantic import AfterValidator, BaseModel, Field

import src.db.session as _db_mod
from src.agents.compactor import DEFAULT_COMPACT_FIT_CHARS
from src.tools.definitions._helpers import _executed_result
from src.tools.repositories.competitor_repository import CompetitorRepository, identity_key


def fit_rows(rows: list[dict[str, Any]], max_chars: int = DEFAULT_COMPACT_FIT_CHARS) -> list[dict[str, Any]]:
    """The leading rows the model receives whole.

    Past this size the compactor strips every row after the third down to a few
    generic fields, which silently loses old, saved and own prices.
    """
    kept: list[dict[str, Any]] = []
    size = 0
    for row in rows:
        size += len(json.dumps(row, ensure_ascii=False, default=str)) + 2
        if size > max_chars:
            break
        kept.append(row)
    return kept


class CompetitorSearchInput(BaseModel):
    query: str = Field(default="", description="Name or URL to search for. Leave empty to list all tracked competitors")
    limit: int = Field(default=50, description="Maximum number of results")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorGetProductsInput(BaseModel):
    competitor_id: str | None = Field(
        default=None, description="The competitor ID. Omit to get the products of every tracked competitor in one call",
    )
    is_available: bool | None = Field(default=None, description="Filter by availability")
    limit: int = Field(default=20, description="Maximum number of products")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorPriceCompareInput(BaseModel):
    competitor_id: str = Field(description="Competitor ID to compare against")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorGetAdsInput(BaseModel):
    competitor_id: str | None = Field(default=None, description="Competitor ID or brand name to get ads for. Optional if query is provided.")
    query: str | None = Field(default=None, description="Search term for competitor ads (e.g. 'أحذية', 'كوتشي', brand name)")
    limit: int = Field(default=20, description="Maximum number of ads")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorGenerateReportInput(BaseModel):
    competitor_id: str = Field(description="Competitor ID to analyze")
    competitor_name: str | None = Field(
        default=None, description="Competitor name. Always pass it: the merchant sees it on the approval card",
    )
    report_type: Literal["weekly", "comprehensive"] = Field(default="weekly", description="Report type")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


def _web_url(value: str | None) -> str | None:
    """Saved URLs become links in the dashboard, so only http(s) is accepted."""
    url = (value or "").strip()
    if not url:
        return None
    if "://" not in url:
        url = f"https://{url}"
    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("Only http(s) URLs are allowed")
    _ = parts.port  # raises ValueError when malformed, e.g. "javascript:alert(1)"
    return url


WebUrl = Annotated[str | None, AfterValidator(_web_url)]


class CompetitorProductItem(BaseModel):
    name: str = Field(min_length=1, description="Product name as shown by the competitor")
    price: float = Field(gt=0, description="Current price")
    currency: Annotated[str, AfterValidator(str.upper)] = Field(
        min_length=3, max_length=3,
        description="ISO code of the currency the price is stated in: EGP, USD, SAR... Never guess it: ask the merchant when it is not stated",
    )
    billing: Literal["monthly", "yearly", "one_time"] | None = Field(
        default=None,
        description="What the price of a subscription, course or package covers: monthly, yearly, or one_time for all of it. "
        "Omit it when the page or the merchant does not say",
    )
    url: WebUrl = Field(default=None, description="The product's own page. Omit it when the page lists several products")
    sku: str | None = Field(default=None, description="Competitor SKU, if shown")


class CompetitorAdItem(BaseModel):
    text: str = Field(min_length=1, description="Ad text")
    headline: str | None = Field(default=None, description="Ad headline")
    platform: str = Field(default="facebook", description="facebook, instagram, tiktok, google...")
    destination_url: WebUrl = Field(default=None, description="Page the ad links to")


class CompetitorSaveInput(BaseModel):
    competitor_id: str | None = Field(default=None, description="ID of an already tracked competitor. Omit for a new one")
    name: str | None = Field(default=None, description="Competitor name. Always pass it: the merchant sees it on the approval card")
    url: WebUrl = Field(default=None, description="Competitor website. Stored only for a new competitor")
    description: str | None = Field(default=None, description="Short description. Stored only for a new competitor")
    products: list[CompetitorProductItem] = Field(
        default_factory=list, max_length=20,
        description="Products to save. A product that is already saved gets its price updated instead of a duplicate",
    )
    ads: list[CompetitorAdItem] = Field(default_factory=list, max_length=10, description="Ads to save")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorPriceChangesInput(BaseModel):
    competitor_id: str | None = Field(default=None, description="Limit to one competitor. Omit for all competitors")
    days: int = Field(default=30, ge=1, le=365, description="How many days back to look")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def competitor_search(input_data: CompetitorSearchInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"competitors": []}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = CompetitorRepository(sess)
        competitors = await repo.search_competitors(company_id, input_data.query, input_data.limit)
    for competitor in competitors:
        competitor["description"] = (competitor["description"] or "")[:150]
    shown = fit_rows(competitors)
    return {"competitors": shown, "hasMore": len(shown) < len(competitors) or len(competitors) == input_data.limit}


async def competitor_get_products(input_data: CompetitorGetProductsInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"products": []}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = CompetitorRepository(sess)
        if not input_data.competitor_id:
            products = await repo.get_all_products(company_id)
            shown = fit_rows(products)
            return {
                "competitorsWithProducts": len({p["competitorId"] for p in products}),
                "totalProducts": len(products),
                "products": shown,
                "hasMore": len(shown) < len(products),
            }
        products = await repo.get_competitor_products(input_data.competitor_id, input_data.limit, company_id=company_id)
    for product in products:
        product["description"] = (product.get("description") or "")[:150]
    shown = fit_rows(products)
    return {"products": shown, "hasMore": len(shown) < len(products) or len(products) == input_data.limit}


async def competitor_price_compare(input_data: CompetitorPriceCompareInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id or not input_data.competitor_id:
        return {"found": False, "error": "Missing params"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = CompetitorRepository(sess)
        result = await repo.get_price_comparison(company_id, input_data.competitor_id)
    rows = sorted(result.get("products") or [], key=lambda p: p["yourProduct"] is None)
    shown = fit_rows(rows)
    own = result.pop("yourUnmatchedProducts", None)
    if own is None:
        return result
    own_shown = fit_rows(own, 6000)
    return {
        **result, "products": shown, "hasMore": len(shown) < len(rows),
        "yourUnmatchedProducts": own_shown, "yourUnmatchedHasMore": len(own_shown) < len(own),
    }


async def competitor_get_ads(input_data: CompetitorGetAdsInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"ads": [], "error": "company_id is required"}

    sf = _db_mod.async_session
    if not sf:
        return {"ads": [], "error": "Database session unavailable"}

    async with sf() as sess:
        repo = CompetitorRepository(sess)

        # 1. Direct competitor_id query
        if input_data.competitor_id:
            ads = await repo.get_competitor_ads(input_data.competitor_id, input_data.limit, company_id=company_id)
            if ads:
                return {"success": True, "source": "competitor_database", "ads": ads}

            # If ID was not found, check if it's a competitor name
            matching = await repo.search_competitors(company_id, input_data.competitor_id, limit=3)
            if matching:
                ads = await repo.get_competitor_ads(matching[0]["id"], input_data.limit, company_id=company_id)
                if ads:
                    return {"success": True, "source": "competitor_database", "competitor": matching[0]["name"], "ads": ads}

        # 2. Search across tracked competitor ads by query
        query_text = input_data.query or input_data.competitor_id or ""
        ads = await repo.search_competitor_ads(company_id, query_text, input_data.limit)
        if ads:
            return {"success": True, "source": "competitor_database", "ads": ads}

        # 3. Domain-neutral empty state (never fabricate niche-specific data for unrelated verticals)
        return {
            "success": True,
            "source": "competitor_database",
            "competitors_tracked_count": 0,
            "ads": [],
            "status": "NO_TRACKED_COMPETITOR_ADS",
        }


async def competitor_generate_report(input_data: CompetitorGenerateReportInput) -> dict[str, Any]:
    """Create the report the merchant opens in the competitor reports page."""
    from src.tools.backend_client import get_backend_client

    company_id = input_data.company_id or ""
    if not company_id or not input_data.competitor_id:
        return {"success": False, "error": "Missing params"}

    async with _db_mod.async_session() as sess:
        competitor = await CompetitorRepository(sess).find_competitor(company_id, input_data.competitor_id)
    if not competitor:
        raise ValueError("المنافس غير موجود")  # a returned failure would be announced as a success

    response = await get_backend_client().request_capability(
        "POST", f"/api/v1/competitors/{competitor['id']}/reports/generate",
        json_body={"type": input_data.report_type, "companyId": company_id},
    )
    report = response["data"]
    items = json.loads(report["data"])["products"]
    prices: dict[str, list[float]] = {}
    for item in items:
        if item.get("price"):
            prices.setdefault(item.get("currency") or "EGP", []).append(float(item["price"]))
    ranges = [
        f"{min(p):g} {currency}" if min(p) == max(p) else f"من {min(p):g} إلى {max(p):g} {currency}"
        for currency, p in prices.items()
    ]
    insights = json.loads(report["insights"])
    # "message" is the only part of the result the merchant sees after approving.
    return {
        **_executed_result("COMPETITOR_REPORT_GENERATED", {"reportId": report["id"], "stats": insights}),
        "message": (
            f"{competitor['name']}: التقرير اتحفظ في صفحة تقارير المنافسين. "
            f"المنتجات {insights['totalProducts']}{' (' + '، '.join(ranges) + ')' if ranges else ''}، "
            f"الإعلانات {insights['totalAds']}، منتجات سعرها اتغيّر {insights['priceChangesCount']}"
        ),
    }


def _shared_urls(*groups: list[dict[str, Any]], home: str | None) -> set[str]:
    """Pages listing several products (or the competitor's own page): they identify none of them."""
    shared = {identity_key(home)}
    for group in groups:
        pages: dict[str, str] = {}
        for product in group:
            url, name = identity_key(product.get("url")), identity_key(product.get("name"))
            if pages.setdefault(url, name) != name:
                shared.add(url)
    return shared


def _same_product(a: dict[str, Any], b: dict[str, Any], shared_urls: set[str]) -> bool:
    """SKU or product page decides when both sides have one; otherwise the name does."""
    if a.get("billing") and b.get("billing") and a["billing"] != b["billing"] and float(a["price"] or 0) != float(b["price"] or 0):
        return False  # the monthly and yearly prices of one plan, not a price change
    for key in ("sku", "url", "name"):
        left, right = identity_key(a.get(key)), identity_key(b.get(key))
        if key == "url" and shared_urls & {left, right}:
            continue
        if left and right:
            return left == right
    return False


async def competitor_save(input_data: CompetitorSaveInput) -> dict[str, Any]:
    """Save a competitor with its products and ads. Runs only after merchant approval.

    Failures raise, so the approval is recorded as failed instead of executed.
    """
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    name = (input_data.name or "").strip()
    if not company_id:
        raise ValueError("company_id is required")
    if not input_data.competitor_id and not name:
        raise ValueError("اسم المنافس مطلوب")

    products: list[dict[str, Any]] = []
    ads: list[dict[str, Any]] = []
    async with _db_mod.async_session() as sess:
        repo = CompetitorRepository(sess)
        competitor = await repo.find_competitor(company_id, input_data.competitor_id, name, input_data.url)
        if competitor:
            products, ads = await repo.get_saved_items(company_id, competitor["id"])
    if input_data.competitor_id and not competitor:
        raise ValueError("المنافس غير موجود")

    async def call(method: str, path: str, body: dict[str, Any]) -> dict[str, Any]:
        response = await get_backend_client().request_capability(
            method, f"/api/v1/competitors{path}", json_body={**body, "companyId": company_id}
        )
        return response.get("data") or {}

    created = competitor is None
    if competitor is None:
        competitor = await call("POST", "", {
            "name": name, "url": input_data.url, "description": input_data.description,
        })
    base = f"/{competitor['id']}"

    counts = {"productsAdded": 0, "pricesUpdated": 0, "billingUpdated": 0, "unchanged": 0, "adsAdded": 0}
    failed: list[str] = []
    requested = [item.model_dump() for item in input_data.products]
    shared_urls = _shared_urls(products, requested, home=competitor.get("url") or input_data.url)
    for item, product in zip(input_data.products, requested):
        saved = next((p for p in products if _same_product(p, product, shared_urls)), None)
        try:
            if saved is None:
                body = {**product, "metadata": {"cycle": item.billing}} if item.billing else product
                products.append({**product, "id": (await call("POST", f"{base}/products", body)).get("id")})
                counts["productsAdded"] += 1
                continue
            same_price = float(saved["price"] or 0) == item.price and saved["currency"] == item.currency
            if same_price and item.billing in (None, saved["billing"]):
                counts["unchanged"] += 1
                continue
            await call("PUT", f"{base}/products/{saved['id']}/price", {
                "price": item.price, "currency": item.currency, "cycle": item.billing,
            })
            saved.update(price=item.price, currency=item.currency, billing=item.billing or saved["billing"])
            counts["billingUpdated" if same_price else "pricesUpdated"] += 1
        except BackendAPIError as exc:
            failed.append(f"{item.name}: {exc.message}")

    for ad in input_data.ads:
        if any(identity_key(a["copy"]) == identity_key(ad.text) for a in ads):
            counts["unchanged"] += 1
            continue
        try:
            await call("POST", f"{base}/ads", {
                "platform": ad.platform, "headline": ad.headline, "copy": ad.text,
                "destinationUrl": ad.destination_url,
            })
            ads.append({"copy": ad.text})
            counts["adsAdded"] += 1
        except BackendAPIError as exc:
            failed.append(f"{ad.headline or ad.text[:40]}: {exc.message}")

    if failed and not created and not any(counts.values()):
        raise RuntimeError("تعذر الحفظ: " + "، ".join(failed))

    parts = [
        "تمت إضافة المنافس" if created else "",
        f"{counts['productsAdded']} منتج جديد" if counts["productsAdded"] else "",
        f"{counts['pricesUpdated']} سعر اتحدّث" if counts["pricesUpdated"] else "",
        f"مدة السعر اتسجّلت لـ {counts['billingUpdated']}" if counts["billingUpdated"] else "",
        f"{counts['adsAdded']} إعلان جديد" if counts["adsAdded"] else "",
        f"{counts['unchanged']} موجود من غير تغيير" if counts["unchanged"] else "",
        f"{len(failed)} لم يُحفظ ({'، '.join(failed)})" if failed else "",
    ]
    return {
        "success": True,
        "status": "EXECUTED",
        "message": f"{competitor['name']}: " + ("، ".join(p for p in parts if p) or "موجود بالفعل"),
        "competitorId": competitor["id"],
        "created": created,
        **counts,
        "failed": failed,
    }


async def competitor_price_changes(input_data: CompetitorPriceChangesInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"changes": []}

    since = datetime.now(UTC).replace(tzinfo=None) - timedelta(days=input_data.days)
    async with _db_mod.async_session() as sess:
        changes = await CompetitorRepository(sess).get_price_changes(company_id, since, input_data.competitor_id)
    shown = fit_rows(changes)
    result: dict[str, Any] = {"days": input_data.days, "changes": shown, "hasMore": len(shown) < len(changes)}
    if not changes:
        result["message"] = "لا توجد تغييرات أسعار مسجلة في هذه الفترة. التغيير يظهر بعد حفظ سعر جديد لمنتج مسجل."
    return result


competitor_search_tool = FunctionTool(
    name="competitor_search",
    description="Search tracked competitors by name or URL, or list all of them when query is empty.",
    func=competitor_search,
    input_model=CompetitorSearchInput,
)

competitor_get_products_tool = FunctionTool(
    name="competitor_get_products",
    description="List a competitor's saved products, or every tracked competitor's products in one call when competitor_id is omitted. Use the single call for any report on all competitors. billing says what a price covers: monthly, yearly, or one_time for the whole course or package; without it the period was never recorded.",
    func=competitor_get_products,
    input_model=CompetitorGetProductsInput,
)

competitor_price_compare_tool = FunctionTool(
    name="competitor_price_compare",
    description="Compare a competitor's product prices with your own matching products. matchedBy=similar_name is a guess to confirm; yourProduct=null means no name matched, not that you do not offer it: check yourUnmatchedProducts first.",
    func=competitor_price_compare,
    input_model=CompetitorPriceCompareInput,
)

competitor_get_ads_tool = FunctionTool(
    name="competitor_get_ads",
    description="View a competitor's saved ads. Ads are not re-checked after saving: status is as of lastSeen, and seenOnce=true means how long the ad ran is unknown. Never call an ad a winner or still running from this data.",
    func=competitor_get_ads,
    input_model=CompetitorGetAdsInput,
)

competitor_generate_report_tool = FunctionTool(
    name="competitor_generate_report",
    description="Create a report about one competitor and save it in the competitor reports page. Needs the merchant's approval.",
    func=competitor_generate_report,
    input_model=CompetitorGenerateReportInput,
)

competitor_save_tool = FunctionTool(
    name="competitor_save",
    description="Save a competitor with its products and ads in one step, or update prices of saved products. Save only data the merchant gave you or you read on a cited page. REQUIRES MERCHANT APPROVAL.",
    func=competitor_save,
    input_model=CompetitorSaveInput,
)

competitor_price_changes_tool = FunctionTool(
    name="competitor_price_changes",
    description="List recorded competitor price increases and decreases over the last days, newest first.",
    func=competitor_price_changes,
    input_model=CompetitorPriceChangesInput,
)

__all_tools__ = [
    competitor_search_tool,
    competitor_get_products_tool,
    competitor_price_compare_tool,
    competitor_get_ads_tool,
    competitor_generate_report_tool,
    competitor_save_tool,
    competitor_price_changes_tool,
]
