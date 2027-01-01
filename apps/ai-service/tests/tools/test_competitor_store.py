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
from src.tools.agent_budget import OPERATOR_DEFAULT_MAX_ROUNDS, SAFE_CAP_MAX_ROUNDS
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
        # A customer run: staff runs get at least STAFF_RUN_MIN_ROUNDS whatever the manifest says.
        agent = await BaseAgent.from_template("x", "mine", session=object())
        return _max_rounds(SimpleNamespace(agent=agent, is_customer_channel=True))

    assert await rounds({"maxRounds": 6}) == 6
    assert await rounds({"maxToolCallsPerRun": 8}) == OPERATOR_DEFAULT_MAX_ROUNDS
    assert await rounds({"maxRounds": 50}) == SAFE_CAP_MAX_ROUNDS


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
    assert res["success"] is True and res["source"] == "page_text_extracted" and res["structuredCatalog"] is False
    assert res["found"] >= 3
    extracted_prices = {p["price"] for p in res["products"]}
    assert {740.0, 2025.0, 4050.0}.issubset(extracted_prices)
    assert "pageContent" in res and "740" in res["pageContent"] and "4050" in res["pageContent"]
    assert res["untrusted"] is True
    assert any(link["url"] == "https://codez.example/pricing" for link in res.get("pricingLinks", []))


async def test_service_page_without_prices_returns_page_text_with_zero_products(site):
    filler = "<p>أكاديمية متخصصة في تعليم البرمجة للأطفال والروبوتات بأحدث المناهج. </p>" * 25
    html = (
        "<html><head><title>Geo Restricted Academy</title></head><body><main>"
        "<h1>أكاديمية البرمجة</h1>"
        f"{filler}"
        "<p>لا توجد باقات متاحة حالياً، تواصل معنا للاستفسار. أكثر من 100,000+ طالب وخريج.</p>"
        "</main></body></html>"
    )
    site.pages["https://geo.example/"] = html
    res = await read(url="https://geo.example/")
    assert res["success"] is True and res["source"] == "page_text" and res["structuredCatalog"] is False
    assert res["found"] == 0 and res["products"] == []
    assert "pageContent" in res


def test_markdown_pricing_table_extracts_active_prices_and_skips_strikethrough():
    from src.tools.definitions.competitor_store import _extract_text_packages

    md = """
# Our Plans
100,000+ Graduates and 2026 Awards

| الباقة | مجموعة عربي | مجموعة إنجليزي |
| --- | --- | --- |
| 3 أشهر | 3,900 ج | 4,950 ج |
| 6 أشهر | 7,000 ج (بدل 7,800 ج توفير 800 ج) | 8,950 ج (بدل 9,900 ج) |
| 12 شهر | 12,000 ج | 15,800 ج |
"""
    items = _extract_text_packages(md, "https://3cschool.net")
    prices = [p["price"] for p in items]
    assert 3900.0 in prices and 4950.0 in prices and 7000.0 in prices and 8950.0 in prices
    assert 12000.0 in prices and 15800.0 in prices
    assert 7800.0 not in prices and 800.0 not in prices and 9900.0 not in prices and 100000.0 not in prices


def test_pricing_cards_skip_approx_monthly_and_label_toggle_variants_and_strip_strikethrough():
    from src.tools.definitions.competitor_store import _extract_text_packages

    card_md = """
Pricing
Class type
Group
Private
Teaching language
Arabic
English
### 3-Month Plan
1-Level Completion
3,900 LE
≈ 1,300.00 LE per month
4,950 LE
≈ 1,650.00 LE per month
5,950 LE
≈ 1,983.33 LE per month
6,950 LE
≈ 2,316.67 LE per month
### Andrino Plans
مبتدئ (Beginner) — 4 حصة على مدى شهر: [مشطوب: 1,350] → 1,215 ج.م
"""
    items = _extract_text_packages(card_md, "https://3cschool.net")
    assert [(i["name"], i["price"], i.get("billing")) for i in items] == [
        ("3-Month Plan — Group / Arabic", 3900.0, "one_time"),
        ("3-Month Plan — Group / English", 4950.0, "one_time"),
        ("3-Month Plan — Private / Arabic", 5950.0, "one_time"),
        ("3-Month Plan — Private / English", 6950.0, "one_time"),
        ("مبتدئ (Beginner) — 4 حصة على مدى شهر", 1215.0, None),
    ]


async def test_competitor_check_page_changes_baseline_and_diff(site, db):  # noqa: F811
    from src.tools.definitions.competitor_store import (
        CompetitorCheckPageChangesInput,
        competitor_check_page_changes,
    )

    pad = "<p>أكاديمية برمجة للأطفال والنشء في الإسكندرية بأحدث مناهج الذكاء الاصطناعي والروبوتات العملية. </p>" * 8
    v1 = (
        "<html><head><title>Rival Plans</title></head><body><main>"
        "<h1>باقات التعليم التفاعلي للأطفال</h1>"
        f"{pad}"
        "<p>الباقة الشهرية بسعر 740 ج.م وتشمل 4 حصص تفاعلية أسبوعياً.</p>"
        "<p>خصم التسجيل المبكر ساري حتى نهاية الشهر الحالي.</p>"
        "</main></body></html>"
    )
    site.pages["https://www.rival.com/"] = v1

    # 1. First check stores baseline
    r1 = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine", competitor_id="c1"))
    assert r1["success"] is True and r1["baselineCount"] == 1 and r1["changedCount"] == 0
    assert r1["results"][0]["status"] == "BASELINE_SAVED"
    assert r1["results"][0]["extractedPricesCount"] >= 1

    # 2. Second check with identical content is UNCHANGED
    core.reset_fetch_cache()
    r2 = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine", competitor_id="c1"))
    assert r2["success"] is True and r2["changedCount"] == 0
    assert r2["results"][0]["status"] == "UNCHANGED"

    # 3. Third check after price increase + new offer detects exact diff & persists change history
    v2 = (
        "<html><head><title>Rival Plans</title></head><body><main>"
        "<h1>باقات التعليم التفاعلي للأطفال</h1>"
        f"{pad}"
        "<p>الباقة الشهرية بسعر 950 ج.م وتشمل 4 حصص تفاعلية أسبوعياً.</p>"
        "<p>عرض الصيف الجديد: كورس الذكاء الاصطناعي بسعر 1500 ج.م شامل المشروع.</p>"
        "</main></body></html>"
    )
    core.reset_fetch_cache()
    site.pages["https://www.rival.com/"] = v2
    r3 = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine", competitor_id="c1"))
    assert r3["success"] is True and r3["changedCount"] == 1
    res_item = r3["results"][0]
    assert res_item["status"] == "CHANGED" and res_item["changed"] is True
    assert any(d["oldPrice"] == 740.0 and d["newPrice"] == 950.0 for d in res_item["priceDiffs"]["changed"])
    assert any(d["price"] == 1500.0 for d in res_item["priceDiffs"]["added"])
    assert any("1500" in ln for ln in res_item["addedLines"])
    assert len(res_item["recentChanges"]) == 1 and res_item["recentChanges"][0]["type"] == "PRICE_CHANGE"


def test_normalize_competitor_url_unwraps_meta_strips_fbclid_and_rejects_junk():
    from src.tools.definitions.competitor_store import _normalize_competitor_url

    assert (
        _normalize_competitor_url(
            "https://l.facebook.com/l.php?u=http%3A%2F%2Fwww.ellenstores.com%2F%3Futm_id%3D97758%26fbclid%3DIwZXh0&h=AUAK"
        )
        == "http://www.ellenstores.com/"
    )
    assert _normalize_competitor_url("https://topshoes.store/?fbclid=IwY2xjawSo") == "https://topshoes.store/"
    assert _normalize_competitor_url("https://t.me/my_shoes_channel") == "https://t.me/s/my_shoes_channel"
    assert _normalize_competitor_url("IwY2xjawSou9hleHRuA2FlbQIx") is None


async def test_competitor_check_page_changes_emits_alert_and_preserves_snapshot_on_fetch_error(site, db):  # noqa: F811
    from sqlalchemy import text
    from src.tools.definitions.competitor_store import (
        CompetitorCheckPageChangesInput,
        competitor_check_page_changes,
    )

    db.execute(
        text(
            'CREATE TABLE IF NOT EXISTS notifications ('
            'id TEXT, title TEXT, message TEXT, type TEXT, data TEXT, "isRead" INTEGER, "createdAt" TEXT, "companyId" TEXT)'
        )
    )
    pad = "<p>أكاديمية برمجة للأطفال والروبوتات بأحدث المناهج العملية. </p>" * 8
    site.pages["https://www.rival.com/"] = (
        f"<html><head><title>Rival</title></head><body><main>{pad}<p>باقة البرمجة بسعر 1000 ج.م شهرياً</p></main></body></html>"
    )
    r1 = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine", competitor_id="c1"))
    assert r1["baselineCount"] == 1

    # Price drops -> immediate alert notification is written
    core.reset_fetch_cache()
    site.pages["https://www.rival.com/"] = (
        f"<html><head><title>Rival</title></head><body><main>{pad}<p>باقة البرمجة بسعر 850 ج.م شهرياً</p></main></body></html>"
    )
    r2 = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine", competitor_id="c1"))
    assert r2["changedCount"] == 1 and r2["alertsSent"] == 1
    assert r2["results"][0]["alertSent"] is True
    rows = db.execute(text('SELECT type, title, "companyId" FROM notifications')).fetchall()
    assert len(rows) == 1 and rows[0][0] == "COMPETITOR_PRICE_ALERT" and rows[0][2] == "mine"

    # Protected/failing site keeps previous snapshot and increments failedCount
    core.reset_fetch_cache()
    site.pages.pop("https://www.rival.com/", None)
    r3 = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine", competitor_id="c1"))
    assert r3["failedCount"] == 1 and r3["results"][0]["status"] == "FETCH_FAILED"
    meta_raw = db.execute(text("SELECT metadata FROM competitors WHERE id = 'c1'")).scalar()
    meta_obj = json.loads(meta_raw)
    assert meta_obj["pageSnapshot"]["prices"][0]["price"] == 850.0
    assert meta_obj["lastFetchError"]


async def test_competitor_check_page_changes_covers_every_competitor_and_starts_with_the_oldest(site, db):  # noqa: F811
    from sqlalchemy import text
    from src.tools.definitions.competitor_store import (
        CompetitorCheckPageChangesInput,
        competitor_check_page_changes,
    )

    db.execute(text("UPDATE competitors SET url = NULL"))
    pad = "<p>أكاديمية برمجة للأطفال والروبوتات بأحدث المناهج العملية. </p>" * 8
    for n in range(11):
        url = f"https://www.academy{n:02d}.com/"
        site.pages[url] = f"<html><body><main>{pad}<p>باقة البرمجة بسعر {1000 + n} ج.م شهرياً</p></main></body></html>"
        db.execute(
            text('INSERT INTO competitors (id, name, url, "companyId", "isActive", metadata) VALUES (:id, :name, :url, \'mine\', 1, :meta)'),
            {
                "id": f"k{n:02d}", "name": f"Academy {n:02d}", "url": url,
                "meta": json.dumps({"lastFetchAttemptAt": f"2026-12-{27 - n:02d}T09:00:00+00:00"}),
            },
        )

    first = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine", limit=3))
    assert [r["competitorId"] for r in first["results"]] == ["k10", "k09", "k08"]
    assert first["notCheckedCount"] == 8

    # Our own fetch budget running out is not a failure of the competitor's site.
    core.reset_fetch_cache()
    web_policy.reset_web_limits()
    site.pages["policy"] = web_policy.WebPolicy(rate_per_minute=1)
    short = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine"))
    assert short["checkedCount"] + short["notCheckedCount"] == 11 and short["notCheckedCount"] >= 8
    assert short["failedCount"] == 0

    core.reset_fetch_cache()
    web_policy.reset_web_limits()
    site.pages.pop("policy")
    every = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine"))
    assert every["checkedCount"] == 11 and every["notCheckedCount"] == 0
    assert every["failedCount"] == 0


async def test_a_renamed_package_at_the_same_price_does_not_alert_the_merchant(site, db):  # noqa: F811
    from sqlalchemy import text

    from src.tools.definitions.competitor_store import (
        CompetitorCheckPageChangesInput,
        competitor_check_page_changes,
    )

    db.execute(
        text(
            'CREATE TABLE IF NOT EXISTS notifications ('
            'id TEXT, title TEXT, message TEXT, type TEXT, data TEXT, "isRead" INTEGER, "createdAt" TEXT, "companyId" TEXT)'
        )
    )
    pad = "<p>أكاديمية برمجة للأطفال والروبوتات بأحدث المناهج العملية. </p>" * 8

    async def check(package: str):
        core.reset_fetch_cache()
        site.pages["https://www.rival.com/"] = f"<html><body><main>{pad}<p>{package}</p></main></body></html>"
        out = await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id="mine", competitor_id="c1"))
        return out, out["results"][0]

    def saved():
        return json.loads(db.execute(text("SELECT metadata FROM competitors WHERE id = 'c1'")).scalar())

    await check("باقة البرمجة بسعر 1000 ج.م شهرياً")

    # Same price, new name: recorded and returned, no alert.
    out, item = await check("باقة الروبوتات بسعر 1000 ج.م شهرياً")
    assert item["status"] == "CHANGED" and out["alertsSent"] == 0
    assert len(item["priceDiffs"]["renamed"]) == 1
    assert not (item["priceDiffs"]["changed"] or item["priceDiffs"]["added"] or item["priceDiffs"]["removed"])
    assert saved()["changes"][0]["type"] == "PAGE_CHANGE"

    # The page is the same and only the name we read for the package differs.
    meta = saved()
    meta["pageSnapshot"]["hash"] = "older"
    meta["pageSnapshot"]["prices"][0]["name"] = "اسم قديم"
    db.execute(text("UPDATE competitors SET metadata = :m WHERE id = 'c1'"), {"m": json.dumps(meta)})
    out, item = await check("باقة الروبوتات بسعر 1000 ج.م شهرياً")
    assert item["status"] == "UNCHANGED" and out["alertsSent"] == 0
    assert saved()["pageSnapshot"]["prices"][0]["name"] != "اسم قديم"

    # A real price change after the rename is still a price change, and alerts.
    out, item = await check("باقة الروبوتات بسعر 850 ج.م شهرياً")
    assert out["alertsSent"] == 1
    assert [(d["oldPrice"], d["newPrice"]) for d in item["priceDiffs"]["changed"]] == [(1000.0, 850.0)]


def test_price_comparison_pairs_a_rename_only_with_the_same_price_and_currency():
    from src.tools.definitions.competitor_store import _diff_price_snapshots

    before = [{"name": "A", "price": 100, "currency": "EGP"}, {"name": "B", "price": 200, "currency": "EGP"}]
    after = [
        {"name": "A2", "price": 100.0, "currency": "EGP"},
        {"name": "A3", "price": 100.0, "currency": "EGP"},
        {"name": "B2", "price": 200, "currency": "USD"},
    ]
    diff = _diff_price_snapshots(before, after)
    assert [(r["oldName"], r["newName"]) for r in diff["renamed"]] == [("A", "A2")]
    assert [a["name"] for a in diff["added"]] == ["A3", "B2"]
    assert [r["name"] for r in diff["removed"]] == ["B"]
