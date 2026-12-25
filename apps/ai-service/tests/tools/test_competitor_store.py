"""Reading a competitor's store: catalog formats, safety gates, saved-price status, result size.

No network: the transport (`_fetch_static`) and the DNS resolver are replaced.
"""
from __future__ import annotations

import json
import socket
import urllib.error
from types import SimpleNamespace

import pytest
from pydantic import ValidationError
from sqlalchemy import text

from src.agents.base import BaseAgent
from src.agents.compactor import ToolResultCompactor
from src.pipeline.stages.skills_pipeline import _max_rounds
from src.tools.definitions import competitor_store as store
from src.tools.definitions.competitor_store import CompetitorReadStoreInput, competitor_read_store
from src.web import core
from src.web import policy as web_policy
from tests.tools.test_competitor_tools import (
    db,  # noqa: F401  (autouse: the same tenants and products)
)


@pytest.fixture(autouse=True)
def site(monkeypatch):
    """Responses by URL (query string ignored unless registered with it); anything else is a 404."""
    core.reset_fetch_cache()
    web_policy.reset_web_limits()
    pages: dict[str, object] = {}
    requested: list[str] = []

    def fetch(url, timeout=8.0):
        if url.endswith("/robots.txt"):
            return 200, {}, str(pages.get("robots", "User-agent: *\nAllow: /"))
        requested.append(url)
        page = pages.get(url, pages.get(url.split("?")[0]))
        if isinstance(page, Exception):
            raise page
        if page is None:
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)
        if isinstance(page, tuple):
            return page
        return 200, {}, page if isinstance(page, str) else json.dumps(page)

    async def policy(company_id=None, session=None):
        return pages.get("policy") or web_policy.WebPolicy()

    async def no_audit(*args, **kwargs):
        return None

    monkeypatch.setattr(core, "_fetch_static", fetch)
    monkeypatch.setattr(core, "load_web_policy", policy)
    monkeypatch.setattr(store, "_log_audit_call", no_audit)
    monkeypatch.setattr(
        socket, "getaddrinfo",
        lambda host, port, *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", port or 443))],
    )
    return SimpleNamespace(pages=pages, requested=requested)


def shopify_row(n: int, price: str = "100.00", **extra) -> dict:
    return {"title": f"Bag {n}", "handle": f"bag-{n}", "variants": [{"price": price, "sku": f"S{n}", "available": True}], **extra}


async def read(**kwargs) -> dict:
    return await competitor_read_store(CompetitorReadStoreInput(company_id="mine", **kwargs))


async def test_shopify_catalog(site):
    sold_out = {"title": "Old &amp; Gone", "handle": "old", "variants": [{"price": "50.00", "sku": "", "available": False}]}
    site.pages["https://shop.com/products.json"] = {"products": [shopify_row(1, "1499.50"), sold_out, shopify_row(3, "0.00")]}
    site.pages["https://shop.com/meta.json"] = {"currency": "EGP"}
    result = await read(url="shop.com")
    assert (result["source"], result["hasMore"], result["untrusted"]) == ("shopify", False, True)
    assert result["products"] == [
        {"name": "Bag 1", "price": 1499.5, "currency": "EGP", "url": "https://shop.com/products/bag-1", "sku": "S1", "isAvailable": True},
        {"name": "Old & Gone", "price": 50.0, "currency": "EGP", "url": "https://shop.com/products/old", "sku": None, "isAvailable": False},
    ]


async def test_shopify_currency_is_left_empty_when_the_store_does_not_state_it(site):
    site.pages["https://shop.com/products.json"] = {"products": [shopify_row(1)]}
    assert (await read(url="https://shop.com"))["products"][0]["currency"] is None


async def test_shopify_reads_further_pages_until_the_query_is_satisfied(site):
    first = [shopify_row(n) for n in range(50)]
    site.pages["https://shop.com/products.json?limit=50&page=1"] = {"products": first}
    site.pages["https://shop.com/products.json?limit=50&page=2"] = {"products": [{**shopify_row(99), "title": "Red Wallet"}]}
    result = await read(url="https://shop.com", query="wallet")
    assert [p["name"] for p in result["products"]] == ["Red Wallet"]


async def test_woocommerce_price_uses_the_stores_minor_unit(site):
    site.pages["https://woo.com/wp-json/wc/store/v1/products"] = [{
        "name": "شنطة", "permalink": "https://woo.com/product/%d8%b4%d9%86%d8%b7%d8%a9/", "sku": "W1", "is_in_stock": True,
        "prices": {"price": "35000", "currency_code": "EGP", "currency_minor_unit": 2},
    }]
    result = await read(url="https://woo.com")
    assert result["source"] == "woocommerce"
    assert result["products"] == [
        {"name": "شنطة", "price": 350.0, "currency": "EGP", "url": "https://woo.com/product/شنطة/", "sku": "W1", "isAvailable": True}
    ]


async def test_a_specific_page_is_read_from_its_own_product_data(site):
    offer = {"@type": "Offer", "price": "99.00", "priceCurrency": "EGP", "availability": "http://schema.org/OutOfStock"}
    data = {"@graph": [{"@type": "Product", "name": "Mini Bag", "url": "/mini.html", "offers": offer}]}
    site.pages["https://market.com/bags/"] = f'<script type="application/ld+json">{json.dumps(data)}</script>'
    result = await read(url="https://market.com/bags/")
    assert result["source"] == "page"
    assert result["products"] == [
        {"name": "Mini Bag", "price": 99.0, "currency": "EGP", "url": "https://market.com/mini.html", "sku": None, "isAvailable": False}
    ]


@pytest.mark.parametrize("strange", ["<html>no data</html>", {"products": ["a", "b"]}, {"products": [{"title": "x", "variants": {"a": 1}}]}])
async def test_unknown_formats_fail_clearly(site, strange):
    site.pages["https://odd.com/products.json"] = strange
    site.pages["https://odd.com"] = "<html>nothing here</html>"
    result = await read(url="https://odd.com")
    assert (result["success"], result["error"]) == (False, "NO_PRODUCT_DATA")
    assert "products" not in result


async def test_a_silent_site_is_not_retried(site):
    site.pages["https://slow.com/products.json"] = TimeoutError("timed out")
    assert (await read(url="https://slow.com"))["error"] == "TIMEOUT"
    assert len(site.requested) == 1


async def test_safety_gates_apply_to_catalog_requests(site, monkeypatch):
    site.pages["https://shop.com/products.json"] = {"products": [shopify_row(1)]}
    site.pages["robots"] = "User-agent: *\nDisallow: /"
    assert (await read(url="https://shop.com"))["error"] == "ROBOTS_TXT_DISALLOWED"

    core.reset_fetch_cache()
    del site.pages["robots"]
    site.pages["policy"] = web_policy.WebPolicy(enabled=False)
    assert (await read(url="https://shop.com"))["error"] == "WEB_DISABLED"
    del site.pages["policy"]

    # A public store must not be able to redirect the reader into the internal network.
    site.pages["https://shop.com/products.json"] = (302, {"Location": "http://169.254.169.254/latest"}, "")
    assert (await read(url="https://shop.com"))["success"] is False
    monkeypatch.setattr(
        socket, "getaddrinfo", lambda host, port, *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.0.0.5", 443))]
    )
    assert (await read(url="https://intranet.example.com"))["success"] is False
    assert not [u for u in site.requested if "169.254" in u or "intranet" in u]


async def test_tracked_competitor_shows_what_changed_since_it_was_saved(site, db):  # noqa: F811
    db.execute(text("UPDATE competitor_products SET sku = NULL WHERE name = 'No Price'"))
    site.pages["https://www.rival.com/products.json"] = {"products": [
        {"title": "Brand New", "handle": "n", "variants": [{"price": "70", "sku": "N"}]},
        {"title": "حذاء رياضي أبيض", "handle": "shoe", "variants": [{"price": "400"}]},
        {"title": "Leather Bag v2", "handle": "bag", "variants": [{"price": "180", "sku": "sku-1"}]},
    ]}
    site.pages["https://www.rival.com/meta.json"] = {"currency": "EGP"}
    result = await read(competitor_id="c1")
    assert [(p["name"], p["status"], p.get("savedPrice")) for p in result["products"]] == [
        ("Leather Bag v2", "changed", 200.0), ("حذاء رياضي أبيض", "same", 400.0), ("Brand New", "new", None),
    ]
    assert result["statusCounts"] == {"changed": 1, "same": 1, "new": 1}
    assert set(result["savedNotFound"]) == {"شنطة سفر كبيرة", "Imported Watch", "No Price"}


async def test_another_companys_competitor_is_never_read(site):
    assert await read(competitor_id="c2") == {"success": False, "error": "Competitor not found"}
    assert site.requested == []


@pytest.mark.parametrize("payload", [{"url": "file:///etc/passwd"}, {"url": "javascript:alert(1)"}, {"url": "a.com", "limit": 500}])
def test_unsafe_or_oversized_input_is_rejected(payload):
    with pytest.raises(ValidationError):
        CompetitorReadStoreInput(**payload)


async def test_every_returned_product_reaches_the_model_whole(site):
    rows = [{**shopify_row(n), "title": f"شنطة جلد طبيعي بتصميم كلاسيك مقاس كبير {n} " * 4} for n in range(50)]
    site.pages["https://shop.com/products.json?limit=50&page=1"] = {"products": rows}
    result = await read(url="https://shop.com", limit=60)
    assert 0 < len(result["products"]) < 50 and result["hasMore"] is True and result["found"] == 50
    seen = ToolResultCompactor.enforce_budget(ToolResultCompactor.compact(result), tool_name="competitor_read_store")
    assert seen["products"]["items"] == result["products"]


async def test_step_limit_declared_in_the_manifest_reaches_the_running_agent(monkeypatch):
    async def rounds(budget):
        async def template(slug, session):
            return SimpleNamespace(slug=slug, role="COMPETITOR", name=slug, version="1", budget=budget)

        monkeypatch.setattr("src.agents.loader.get_template", template)
        return _max_rounds(SimpleNamespace(agent=await BaseAgent.from_template("x", "mine", session=object())))

    assert await rounds({"maxRounds": 6}) == 6
    assert await rounds({"maxToolCallsPerRun": 8}) == 4
    assert await rounds({"maxRounds": 50}) == 8


async def test_reads_course_jsonld_and_opengraph_price_tags(site):
    course_ld = {
        "@type": "Course",
        "name": "Python for Kids",
        "url": "/courses/python-kids",
        "offers": {"@type": "Offer", "price": "1200", "priceCurrency": "EGP"},
    }
    site.pages["https://academy.example/courses/"] = (
        f'<script type="application/ld+json">{json.dumps(course_ld)}</script>'
    )
    res_course = await read(url="https://academy.example/courses/")
    assert res_course["success"] is True and res_course["source"] == "page"
    assert res_course["products"][0]["name"] == "Python for Kids"
    assert res_course["products"][0]["price"] == 1200.0

    site.pages["https://og-shop.example/track/"] = (
        '<html><head><meta property="og:title" content="Robotics Track" />'
        '<meta property="product:price:amount" content="950" />'
        '<meta property="product:price:currency" content="EGP" /></head><body></body></html>'
    )
    res_og = await read(url="https://og-shop.example/track/")
    assert res_og["success"] is True and res_og["source"] == "page"
    assert res_og["products"][0]["name"] == "Robotics Track"
    assert res_og["products"][0]["price"] == 950.0


async def test_service_page_without_jsonld_returns_readable_page_content_fallback(site):
    filler = "<p>محتوى تعريفي عن الأكاديمية والمدربين والأنشطة التفاعلية للطلاب. </p>" * 180
    html = (
        "<html><head><title>Codez Academy</title></head><body><main>"
        "<h1>كورسات برمجة للأطفال في الإسكندرية</h1>"
        '<a href="/pricing">الباقات والأسعار</a>'
        '<a href="/programs">البرامج</a>'
        f"{filler}"
        "<h2>الباقات</h2>"
        "<p>الباقة الشهرية بسعر 740 ج.م وتشمل 4 حصص، وباقة 3 أشهر بسعر 2025 ج.م، وباقة 6 أشهر بسعر 4050 ج.م.</p>"
        "</main></body></html>"
    )
    site.pages["https://codez.example/pricing-home"] = html
    res = await read(url="https://codez.example/pricing-home")
    assert res["success"] is True and res["source"] == "page_text" and res["structuredCatalog"] is False
    assert res["products"] == [] and res["found"] == 0
    assert "pageContent" in res and "740" in res["pageContent"] and "4050" in res["pageContent"]
    assert res["untrusted"] is True
    assert any(link["url"] == "https://codez.example/pricing" for link in res.get("pricingLinks", []))
