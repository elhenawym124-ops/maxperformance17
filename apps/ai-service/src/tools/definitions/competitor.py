from __future__ import annotations

import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal
from urllib.parse import urlparse

from agent_framework import FunctionTool
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import text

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


class CompetitorAutoDiscoverInput(BaseModel):
    category: str | None = Field(default=None, description="Optional industry/category hint (e.g. 'academy', 'fashion', 'dental', 'software')")
    query: str | None = Field(default=None, description="Specific local/niche discovery query (e.g. 'أكاديمية برمجة أطفال الإسكندرية')")
    location: str | None = Field(default=None, description="City or country for local discovery (e.g. 'الإسكندرية', 'مصر')")
    max_results: int = Field(default=5, ge=1, le=15, description="Maximum number of competitor candidates to return")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorAdLibrarySearchInput(BaseModel):
    search_terms: str | None = Field(default=None, description="Brand name or keyword to search in Meta Ad Library")
    page_ids: list[str] | None = Field(default=None, max_length=10, description="Up to 10 Facebook Page IDs to check live ads for")
    countries: list[str] = Field(default_factory=lambda: ["EG"], description="ISO country codes, e.g. ['EG'] or ['EG', 'SA']")
    ad_active_status: Literal["ACTIVE", "INACTIVE", "ALL"] = Field(default="ACTIVE", description="Filter by live status in Meta Ad Library")
    limit: int = Field(default=15, ge=1, le=50, description="Maximum number of ads to return")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorScheduleTrackingInput(BaseModel):
    schedule_type: Literal["DAILY", "INTERVAL"] = Field(default="DAILY", description="DAILY at target_time or INTERVAL every N minutes")
    target_time: str | None = Field(default="09:00", description="HH:MM (24h) for DAILY runs, e.g. '09:00'")
    interval_minutes: int = Field(default=1440, ge=60, le=1440, description="Interval in minutes when schedule_type is INTERVAL")
    timezone_name: str = Field(default="Africa/Cairo", description="IANA timezone name (default Africa/Cairo)")
    prompt_instruction: str | None = Field(default=None, description="Custom routine instructions for the scheduled competitor run")
    enabled: bool = Field(default=True, description="Whether the schedule is active")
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


def _domain_of(url: str | None) -> str:
    if not url:
        return ""
    host = (urlparse(url if "://" in url else f"https://{url}").hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def _alnum_key(text_val: str | None) -> str:
    return re.sub(r"[^a-z0-9\u0600-\u06ff]+", "", (text_val or "").lower())


_DISCOVERY_BLOCKED_DOMAINS = {
    "wikipedia.org",
    "ar.wikipedia.org",
    "en.wikipedia.org",
    "youtube.com",
    "youtu.be",
    "tiktok.com",
    "pinterest.com",
    "linkedin.com",
    "wuzzuf.net",
    "yellowpages.com.eg",
    "alexschools.info",
    "elmenus.com",
}


def _strip_markdown(text_val: str) -> str:
    cleaned = re.sub(r"\*\*|__|~~|`", "", text_val or "")
    cleaned = re.sub(r"^\s*(?:[\*\-•–—]+|\d+[\.\)])\s*", "", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def _clean_discovered_name(title: str, dom: str, snippet: str) -> str:
    """Turn a bare hostname title (e.g. megaminds-academy.com) into a readable business name."""
    t = _strip_markdown(title)
    t_low = t.lower()
    if t and not re.match(r"^[a-z0-9-]+(\.[a-z0-9-]+)+$", t_low):
        return t[:120]
    clean_snip = _strip_markdown(snippet)
    # Only split on spaced dashes (not in-word hyphens like Al-Zaki), colons, pipes, Arabic commas, or verbs
    m = re.match(
        r"^([^\.—–:\|،]{4,60}?)(?:\s+[-—–]\s+|\s*[:\|،]|\s+(?:is|offers|provides|in|for|هي|تقدم|تعد|في)\b)",
        clean_snip,
    )
    if m:
        candidate = m.group(1).strip(" \"'«»()*•-–—:")
        if 4 <= len(candidate) <= 60:
            return candidate
    stem = (dom or t_low).split(".")[0]
    pretty = re.sub(r"[-_]+", " ", stem).strip().title()
    return (pretty or t or dom)[:120]


def _meta_ad_library_web_url(search_terms: str, page_ids: list[str], countries: list[str], active_status: str) -> str:
    country = (countries[0] if countries else "EG").upper()
    active_map = {"ACTIVE": "active", "INACTIVE": "inactive", "ALL": "all"}
    active_q = active_map.get((active_status or "ALL").upper(), "all")
    params: dict[str, str] = {
        "active_status": active_q,
        "ad_type": "all",
        "country": country,
    }
    if page_ids:
        params["view_all_page_id"] = page_ids[0]
    elif search_terms:
        params["q"] = search_terms
    from urllib.parse import urlencode
    return f"https://www.facebook.com/ads/library/?{urlencode(params)}"


async def competitor_auto_discover(input_data: CompetitorAutoDiscoverInput) -> dict[str, Any]:
    """Discover untracked competitors via live web search tailored to the company's niche, with backend catalog fallback."""
    from src.tools.backend_client import BackendAPIError, get_backend_client
    from src.tools.definitions.web import WebSearchInput, web_search

    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required", "competitors": []}

    existing_names: set[str] = set()
    existing_keys: set[str] = set()
    existing_domains: set[str] = set()
    company_name = ""
    company_key = ""
    sample_products: list[str] = []
    if _db_mod.async_session is not None:
        try:
            async with _db_mod.async_session() as sess:
                tracked = await CompetitorRepository(sess).search_competitors(company_id, "", limit=100)
                for item in tracked:
                    nm = str(item.get("name") or "").strip().lower()
                    if nm:
                        existing_names.add(nm)
                        k = _alnum_key(nm)
                        if len(k) >= 3:
                            existing_keys.add(k)
                    dom = _domain_of(item.get("url"))
                    if dom:
                        existing_domains.add(dom)
                        stem_k = _alnum_key(dom.split(".")[0])
                        if len(stem_k) >= 3:
                            existing_keys.add(stem_k)
                comp_row = (await sess.execute(text('SELECT name FROM companies WHERE id = :cid LIMIT 1'), {"cid": company_id})).first()
                if comp_row and comp_row[0]:
                    company_name = str(comp_row[0]).strip().lower()
                    company_key = _alnum_key(company_name)
                prod_rows = (await sess.execute(
                    text('SELECT name FROM products WHERE "companyId" = :cid AND "isActive" = TRUE LIMIT 5'),
                    {"cid": company_id},
                )).fetchall()
                sample_products = [str(r[0]).strip() for r in prod_rows if r and r[0]]
        except Exception:
            pass

    # 1. Live web discovery tailored to niche + location (excludes tracked competitors, own company & directories)
    live_candidates: list[dict[str, Any]] = []
    search_parts = [
        (input_data.query or "").strip(),
        (input_data.category or "").strip() if not input_data.query else "",
        " ".join(sample_products[:2]) if not input_data.query else "",
        (input_data.location or "").strip(),
    ]
    live_query = " ".join(p for p in search_parts if p).strip()
    if live_query:
        try:
            search_res = await web_search(WebSearchInput(query=live_query, limit=min(10, input_data.max_results * 2), company_id=company_id))
            if search_res.get("success") and not str(search_res.get("provider") or "").startswith("Wikipedia"):
                seen_domains: set[str] = set()
                for row in search_res.get("results") or []:
                    link = str(row.get("link") or "").strip()
                    title = str(row.get("title") or "").strip()
                    snippet = str(row.get("snippet") or "").strip()
                    dom = _domain_of(link)
                    # Defense-in-depth if a grounding redirect URL ever slips through unresolved
                    if dom == "vertexaisearch.cloud.google.com":
                        dom_from_title = _domain_of(title)
                        if dom_from_title and "." in dom_from_title:
                            dom = dom_from_title
                            link = f"https://{dom}"
                    if not title or not link:
                        continue
                    if any(dom == b or dom.endswith("." + b) for b in _DISCOVERY_BLOCKED_DOMAINS):
                        continue
                    if dom and (dom in existing_domains or dom in seen_domains):
                        continue
                    t_low = title.lower()
                    s_low = snippet.lower()
                    dom_stem_key = _alnum_key(dom.split(".")[0]) if dom else ""
                    t_key = _alnum_key(title)
                    # Never suggest the merchant's own company or a directory snippet about it
                    if company_key and len(company_key) >= 3:
                        if (
                            company_key in t_key
                            or (dom_stem_key and company_key in dom_stem_key)
                            or company_key in _alnum_key(snippet)
                        ):
                            continue
                    # Exclude already-tracked competitors by name, domain stem, or title match
                    if any(ex and (ex in t_low or t_low in ex) for ex in existing_names):
                        continue
                    if any(
                        ek and (
                            (t_key and (ek in t_key or t_key in ek))
                            or (dom_stem_key and (ek == dom_stem_key or ek in dom_stem_key))
                        )
                        for ek in existing_keys
                    ):
                        continue
                    if dom:
                        seen_domains.add(dom)
                    live_candidates.append({
                        "suggestedName": _clean_discovered_name(title, dom, snippet),
                        "url": link,
                        "domain": dom,
                        "source": row.get("source") or "Live Web Discovery",
                        "reason": _strip_markdown(snippet)[:240],
                    })
                    if len(live_candidates) >= input_data.max_results:
                        break
        except Exception:
            pass

    if live_candidates:
        shown = fit_rows(live_candidates[: input_data.max_results])
        return {
            "success": True,
            "source": "live_web_discovery",
            "query": live_query,
            "count": len(shown),
            "competitors": shown,
        }

    # 2. Fallback to backend curated specialty catalog
    params: dict[str, Any] = {"companyId": company_id, "maxResults": input_data.max_results}
    if input_data.category:
        params["category"] = input_data.category.strip()

    try:
        response = await get_backend_client().request_capability(
            "GET", "/api/v1/competitors/auto-discover", params=params
        )
    except BackendAPIError as exc:
        return {"success": False, "error": exc.message, "competitors": []}

    raw = response.get("data")
    if isinstance(raw, dict):
        candidates = raw.get("discovered") or []
        industry = raw.get("industrySpecialty") or response.get("industry")
        suggestion = raw.get("suggestion")
    elif isinstance(raw, list):
        candidates = raw
        industry = response.get("industry")
        suggestion = None
    else:
        candidates = response.get("competitors") or []
        industry = response.get("industry")
        suggestion = None

    shown = fit_rows(candidates[: input_data.max_results])
    result: dict[str, Any] = {
        "success": True,
        "source": "curated_catalog_fallback",
        "count": len(shown),
        "competitors": shown,
        "industry": industry,
    }
    if suggestion:
        result["suggestion"] = suggestion
    return result


async def competitor_ad_library_search(input_data: CompetitorAdLibrarySearchInput) -> dict[str, Any]:
    """Query live Meta Ad Library (/ads_archive) via the platform's official Graph API v25.0 endpoint."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required", "ads": []}

    search_terms = (input_data.search_terms or "").strip()
    page_ids = [str(p).strip() for p in (input_data.page_ids or []) if str(p).strip()][:10]
    if not search_terms and not page_ids:
        return {"success": False, "error": "search_terms or page_ids is required", "ads": []}

    countries_norm = [c.upper() for c in (input_data.countries or ["EG"])]
    params: dict[str, Any] = {
        "companyId": company_id,
        "ad_active_status": input_data.ad_active_status,
        "countries": ",".join(countries_norm),
        "limit": input_data.limit,
    }
    if search_terms:
        params["search_terms"] = search_terms
    if page_ids:
        params["search_page_ids"] = ",".join(page_ids)

    ad_library_web_url = _meta_ad_library_web_url(search_terms, page_ids, countries_norm, input_data.ad_active_status)
    verified_at = datetime.now(UTC).isoformat()

    async def _lookup_saved_ads() -> list[dict[str, Any]]:
        if not _db_mod.async_session or not search_terms:
            return []
        try:
            async with _db_mod.async_session() as sess:
                return await CompetitorRepository(sess).search_competitor_ads(company_id, search_terms, limit=min(5, input_data.limit))
        except Exception:
            return []

    try:
        response = await get_backend_client().request_capability(
            "GET", "/api/v1/facebook-ads/ad-library/search", params=params
        )
    except BackendAPIError as exc:
        msg_str = str(exc.message or "")
        msg_low = msg_str.lower()
        if exc.status_code == 401 or "access token" in msg_low:
            saved_ads = await _lookup_saved_ads()
            return {
                "success": True,
                "source": "meta_ad_library_live",
                "status": "META_ADS_TOKEN_REQUIRED",
                "message": "حساب إعلانات فيسبوك غير مربوط حالياً. للبحث الحي في مكتبة إعلانات Meta، اربط حساب إعلانات فيسبوك من صفحة الإعلانات في لوحة التحكم، أو افتح رابط مكتبة الإعلانات المباشر أدناه.",
                "adLibraryWebUrl": ad_library_web_url,
                "ads": [],
                "savedAds": saved_ads,
                "savedAdsCount": len(saved_ads),
                "lastVerifiedAt": verified_at,
            }
        if any(tok in msg_low for tok in ("permission for this action", "ad library", "not authorized", "oauth", "access denied")):
            saved_ads = await _lookup_saved_ads()
            return {
                "success": True,
                "source": "meta_ad_library_live",
                "status": "META_AD_LIBRARY_PERMISSION_REQUIRED",
                "metaError": msg_str,
                "message": (
                    "تطبيق فيسبوك المربوط لا يملك بعد صلاحية Meta Ad Library API (/ads_archive) — "
                    "تتطلب Meta توثيق الهوية وتفعيل Ad Library API على التطبيق من https://www.facebook.com/ads/library/api "
                    "(صلاحية ads_read العادية لا تكفي). يمكنك فتح إعلانات المنافس مباشرة عبر الرابط في adLibraryWebUrl."
                ),
                "adLibraryWebUrl": ad_library_web_url,
                "ads": [],
                "savedAds": saved_ads,
                "savedAdsCount": len(saved_ads),
                "lastVerifiedAt": verified_at,
            }
        return {
            "success": False,
            "error": msg_str or "META_AD_LIBRARY_ERROR",
            "message": f"تعذر الاستعلام من مكتبة إعلانات Meta: {msg_str}",
            "adLibraryWebUrl": ad_library_web_url,
            "ads": [],
            "lastVerifiedAt": verified_at,
        }
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc) or "META_AD_LIBRARY_ERROR",
            "message": f"تعذر الاتصال بمكتبة إعلانات Meta حالياً: {str(exc)[:180]}",
            "adLibraryWebUrl": ad_library_web_url,
            "ads": [],
            "lastVerifiedAt": verified_at,
        }

    raw_ads = response.get("data") or []
    ads = []
    for ad in raw_ads[: input_data.limit]:
        bodies = ad.get("ad_creative_bodies") or []
        titles = ad.get("ad_creative_link_titles") or []
        stop_time = ad.get("ad_delivery_stop_time")
        ads.append({
            "adId": ad.get("id"),
            "pageId": ad.get("page_id"),
            "pageName": ad.get("page_name"),
            "headline": titles[0] if titles else "",
            "copy": (bodies[0] if bodies else "")[:400],
            "snapshotUrl": ad.get("ad_snapshot_url"),
            "platforms": ad.get("publisher_platforms") or [],
            "startedAt": ad.get("ad_delivery_start_time"),
            "stoppedAt": stop_time,
            "isActive": stop_time is None,
            "lastVerifiedAt": verified_at,
        })
    shown = fit_rows(ads)
    return {
        "success": True,
        "source": "meta_ad_library_live",
        "lastVerifiedAt": verified_at,
        "count": len(shown),
        "hasMore": len(shown) < len(ads),
        "ads": shown,
    }


_COMPETITOR_DEFAULT_TRACKING_INSTRUCTION = (
    "مهمة يومية تلقائية — متابعة واكتشاف المنافسين: "
    "1) استدعِ competitor_search ثم competitor_read_store لكل منافس مسجل له رابط لرصد تغيّر الأسعار والمنتجات الجديدة والمختفية، "
    "2) ابحث بـ web_search عن منافسين جدد في السوق المحلي واستبعد المسجلين، "
    "3) راجع competitor_price_changes وcompetitor_get_ads، "
    "4) اعرض ملخص التغييرات، وأي حفظ أو تحديث أسعار يكون عبر competitor_save بموافقة التاجر فقط."
)


def _serialize_competitor_schedule(row: Any) -> dict[str, Any]:
    mapping = getattr(row, "_mapping", None)
    data = dict(mapping) if mapping is not None else dict(row)
    nxt = data.get("nextRunAt")
    if hasattr(nxt, "isoformat"):
        data["nextRunAt"] = nxt.isoformat()
    return data


async def competitor_schedule_tracking(input_data: CompetitorScheduleTrackingInput) -> dict[str, Any]:
    """Create or update the recurring COMPETITOR tracking schedule in ai_agent_schedules."""
    company_id = input_data.company_id or ""
    if not company_id:
        raise ValueError("company_id is required")

    sf = _db_mod.async_session
    if not sf:
        raise RuntimeError("Database session unavailable")

    sched_type = (input_data.schedule_type or "DAILY").upper()
    tz_name = (input_data.timezone_name or "Africa/Cairo").strip() or "Africa/Cairo"
    target_time = (input_data.target_time or "09:00").strip() if sched_type == "DAILY" else None
    if sched_type == "DAILY" and (not target_time or not re.match(r"^([01]\d|2[0-3]):([0-5]\d)$", target_time)):
        raise ValueError("الوقت اليومي يجب أن يكون بصيغة HH:MM مثل 09:00")
    interval_min = max(60, min(1440, int(input_data.interval_minutes or 1440)))

    from src.tools.definitions.growth_retention import _compute_next_run_utc

    next_run_at = _compute_next_run_utc(sched_type, interval_min, target_time, tz_name)
    instruction = (input_data.prompt_instruction or "").strip()[:1500] or _COMPETITOR_DEFAULT_TRACKING_INSTRUCTION
    context_json = json.dumps(
        {
            "source": "competitor_schedule_tracking",
            "instruction": instruction,
            "channel": "dashboard",
        },
        ensure_ascii=False,
    )

    async with sf() as session:
        agent_row = (
            await session.execute(
                text("""
                    SELECT id FROM ai.agents
                    WHERE company_id = :cid AND role = 'COMPETITOR' AND status = 'ACTIVE'
                    ORDER BY created_at DESC
                    LIMIT 1
                """),
                {"cid": company_id},
            )
        ).first()
        target_agent_id = str(agent_row[0]) if agent_row else ""
        if not target_agent_id:
            raise ValueError("لا يوجد وكيل محلل منافسين مفعّل للشركة حالياً")

        new_id = f"comp_sched_{uuid.uuid4().hex[:16]}"
        ins = await session.execute(
            text("""
                INSERT INTO ai_agent_schedules (
                    id, "companyId", "agentId", "taskType", "scheduleType",
                    "targetTime", "intervalMinutes", timezone, enabled,
                    "nextRunAt", context, "createdBy", "createdAt", "updatedAt"
                ) VALUES (
                    :id, :cid, :agent_id, 'COMPETITOR', :sched_type,
                    :target_time, :interval_min, :tz_name, :enabled,
                    :next_run, CAST(:ctx AS jsonb), 'competitor_agent', NOW(), NOW()
                )
                ON CONFLICT ("companyId", "agentId", "taskType") DO UPDATE SET
                    "scheduleType" = EXCLUDED."scheduleType",
                    "targetTime" = EXCLUDED."targetTime",
                    "intervalMinutes" = EXCLUDED."intervalMinutes",
                    timezone = EXCLUDED.timezone,
                    enabled = EXCLUDED.enabled,
                    "nextRunAt" = EXCLUDED."nextRunAt",
                    context = EXCLUDED.context,
                    "updatedAt" = NOW()
                RETURNING id, "agentId", "taskType", "scheduleType", "targetTime",
                          "intervalMinutes", timezone, enabled, "nextRunAt"
            """),
            {
                "id": new_id,
                "cid": company_id,
                "agent_id": target_agent_id,
                "sched_type": sched_type,
                "target_time": target_time,
                "interval_min": interval_min,
                "tz_name": tz_name,
                "enabled": bool(input_data.enabled),
                "next_run": next_run_at,
                "ctx": context_json,
            },
        )
        row = ins.mappings().first()
        await session.commit()
        sched = _serialize_competitor_schedule(row)

    when = (
        f"يومياً الساعة {sched.get('targetTime') or '09:00'} بتوقيت {sched.get('timezone') or 'Africa/Cairo'}"
        if sched.get("scheduleType") == "DAILY"
        else f"كل {sched.get('intervalMinutes') or 1440} دقيقة"
    )
    status_ar = "مفعّلة" if sched.get("enabled", True) else "موقوفة"
    return {
        "success": True,
        "status": "EXECUTED",
        "action": "UPSERT",
        "schedule": sched,
        "message": f"تم ضبط المتابعة الدورية للمنافسين ({when}) — الحالة: {status_ar}. ستظهر النتائج تلقائياً في شاشة المهام المجدولة.",
    }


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

competitor_auto_discover_tool = FunctionTool(
    name="competitor_auto_discover",
    description="Discover untracked competitor candidates matching the company's industry specialty.",
    func=competitor_auto_discover,
    input_model=CompetitorAutoDiscoverInput,
)

competitor_ad_library_search_tool = FunctionTool(
    name="competitor_ad_library_search",
    description=(
        "Search live competitor ads via the official Meta Ad Library API (Graph API v25.0) using a brand keyword "
        "or Facebook Page IDs. Returns live active/stopped status, start/stop dates, snapshot URL, and lastVerifiedAt. "
        "Requires the merchant's Facebook Ads account to be connected."
    ),
    func=competitor_ad_library_search,
    input_model=CompetitorAdLibrarySearchInput,
)

competitor_schedule_tracking_tool = FunctionTool(
    name="competitor_schedule_tracking",
    description=(
        "Create or update a recurring scheduled competitor monitoring routine (DAILY at HH:MM Africa/Cairo "
        "or INTERVAL every N minutes) in ai_agent_schedules. Runs automatically via the scheduler worker. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=competitor_schedule_tracking,
    input_model=CompetitorScheduleTrackingInput,
)

__all_tools__ = [
    competitor_search_tool,
    competitor_get_products_tool,
    competitor_price_compare_tool,
    competitor_get_ads_tool,
    competitor_generate_report_tool,
    competitor_save_tool,
    competitor_price_changes_tool,
    competitor_auto_discover_tool,
    competitor_ad_library_search_tool,
    competitor_schedule_tracking_tool,
]
