"""Competitor tools against real rows (in-memory SQLite): tenant isolation,
price comparison, price changes, and saving through the backend after approval."""
from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine, text
from sqlalchemy.pool import StaticPool

from src.tools.definitions.competitor import (
    CompetitorGenerateReportInput,
    CompetitorGetAdsInput,
    CompetitorGetProductsInput,
    CompetitorPriceChangesInput,
    CompetitorPriceCompareInput,
    CompetitorSaveInput,
    CompetitorSearchInput,
    competitor_generate_report,
    competitor_get_ads,
    competitor_get_products,
    competitor_price_changes,
    competitor_price_compare,
    competitor_save,
    competitor_search,
)
from src.tools.repositories.competitor_repository import CompetitorRepository

SCHEMA = [
    'CREATE TABLE companies (id TEXT, currency TEXT)',
    'CREATE TABLE competitors (id TEXT, name TEXT, url TEXT, description TEXT, "companyId" TEXT,'
    ' slug TEXT, logo TEXT, "isActive" BOOLEAN DEFAULT TRUE, metadata TEXT)',
    'CREATE TABLE competitor_price_history ("productId" TEXT, price NUMERIC, currency TEXT, "recordedAt" TEXT)',
    'CREATE TABLE competitor_products ("competitorId" TEXT, name TEXT, price NUMERIC, currency TEXT,'
    ' sku TEXT, barcode TEXT, "isAvailable" BOOLEAN, "lastSeen" TEXT, id TEXT, url TEXT, metadata TEXT)',
    'CREATE TABLE competitor_ads (id TEXT, "competitorId" TEXT, platform TEXT, "adId" TEXT, "creativeUrl" TEXT,'
    ' copy TEXT, headline TEXT, cta TEXT, "destinationUrl" TEXT, status TEXT, "firstSeen" TEXT,'
    ' "lastSeen" TEXT, "createdAt" TEXT, metadata TEXT)',
    'CREATE TABLE products (name TEXT, price NUMERIC, sku TEXT, barcode TEXT, "companyId" TEXT,'
    ' "isActive" BOOLEAN, "deletedAt" TEXT, "updatedAt" TEXT)',
    "INSERT INTO companies VALUES ('mine', 'EGP'), ('other', 'EGP')",
    "INSERT INTO competitors (id, name, url, description, \"companyId\") VALUES ('c1', 'Rival', 'https://www.rival.com/', NULL, 'mine'), ('c2', 'Secret', NULL, NULL, 'other')",
    "INSERT INTO competitor_ads (id, \"competitorId\", headline, \"createdAt\") VALUES"
    " ('a1', 'c1', 'my rival ad', '2026-12-01'), ('a2', 'c2', 'other tenant ad', '2026-12-01')",
    "INSERT INTO competitor_products (\"competitorId\", name, price, currency, sku, barcode, \"isAvailable\", \"lastSeen\") VALUES"
    " ('c1', 'Leather Bag', 200, 'EGP', 'SKU-1', NULL, TRUE, '5'),"
    " ('c1', 'حذاء رياضي أبيض', 400, 'EGP', NULL, NULL, TRUE, '4'),"
    " ('c1', 'شنطة سفر كبيرة', 900, 'EGP', NULL, NULL, TRUE, '3'),"
    " ('c1', 'Imported Watch', 100, 'USD', 'SKU-9', NULL, TRUE, '2'),"
    " ('c1', 'No Price', NULL, 'EGP', 'SKU-1', NULL, FALSE, '1')",
    "INSERT INTO products VALUES"
    " ('My Bag', 250, 'sku-1', NULL, 'mine', TRUE, NULL, '1'),"
    " ('حذاء رياضي', 300, NULL, NULL, 'mine', TRUE, NULL, '1'),"
    " ('شنطة', 150, NULL, NULL, 'mine', TRUE, NULL, '1'),"
    " ('Watch', 5000, 'SKU-9', NULL, 'mine', TRUE, NULL, '1'),"
    " ('شنطة سفر كبيرة', 1, NULL, NULL, 'other', TRUE, NULL, '1'),"
    " ('شنطة سفر كبيرة', 2, NULL, NULL, 'mine', TRUE, '2026-01-01', '1'),"
    " ('شنطة سفر كبيرة', 3, NULL, NULL, 'mine', FALSE, NULL, '1')",
]


@pytest.fixture(autouse=True)
def db(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    conn = engine.connect()
    for statement in SCHEMA:
        conn.execute(text(statement))
    conn.execute(text("UPDATE competitor_products SET id = 'p' || rowid"))

    class _Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def execute(self, sql, params=None):
            return conn.execute(sql, params or {})

        async def commit(self):
            conn.commit()

    monkeypatch.setattr("src.db.session.async_session", _Session)
    yield conn
    conn.close()
    engine.dispose()


async def test_ads_are_scoped_to_the_company():
    repo = CompetitorRepository(__import__("src.db.session", fromlist=["x"]).async_session())
    assert [a["id"] for a in await repo.get_competitor_ads("c1", company_id="mine")] == ["a1"]
    assert await repo.get_competitor_ads("c2", company_id="mine") == []


async def test_an_ad_seen_once_gets_no_verdict_or_running_time(db):
    db.execute(text("""UPDATE competitor_ads SET status = 'active', "firstSeen" = '2026-11-23 10:00', "lastSeen" = '2026-11-23 10:00'"""))
    ad = (await competitor_get_ads(CompetitorGetAdsInput(competitor_id="c1", company_id="mine")))["ads"][0]
    assert ad == {
        "id": "a1", "headline": "my rival ad", "status": "active",
        "firstSeen": "2026-11-23", "lastSeen": "2026-11-23", "seenOnce": True,
    }
    db.execute(text("""UPDATE competitor_ads SET "lastSeen" = '2026-12-05 09:00'"""))
    ad = (await competitor_get_ads(CompetitorGetAdsInput(competitor_id="c1", company_id="mine")))["ads"][0]
    assert (ad["firstSeen"], ad["lastSeen"], ad["seenOnce"]) == ("2026-11-23", "2026-12-05", False)


async def test_missing_ads_return_empty_not_canned_market_data(monkeypatch):
    async def none(self, *args, **kwargs):
        return []

    # ILIKE lookups are PostgreSQL-only; the direct-id lookup above runs for real.
    monkeypatch.setattr(CompetitorRepository, "search_competitors", none)
    monkeypatch.setattr(CompetitorRepository, "search_competitor_ads", none)
    result = await competitor_get_ads(CompetitorGetAdsInput(competitor_id="c2", company_id="mine"))
    assert result["ads"] == []
    assert result["status"] == "NO_TRACKED_COMPETITOR_ADS"


async def test_report_refuses_another_companys_competitor():
    with pytest.raises(ValueError, match="غير موجود"):
        await competitor_generate_report(CompetitorGenerateReportInput(competitor_id="c2", company_id="mine"))


async def test_approved_report_is_saved_and_tells_the_merchant_what_is_in_it(monkeypatch):
    from src.api.resume import _execution_result_summary

    calls: list[tuple] = []
    products = [{"price": "500", "currency": "EGP"}, {"price": 200, "currency": "EGP"}, {"price": 100, "currency": "USD"}, {"price": None}]

    class _Reports:
        async def request_capability(self, method, path, params=None, json_body=None):
            calls.append((method, path, json_body))
            return {"success": True, "data": {
                "id": "r1", "data": json.dumps({"products": products}),
                "insights": json.dumps({"totalProducts": 4, "totalAds": 1, "priceChangesCount": 2}),
            }}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _Reports())
    result = await competitor_generate_report(
        CompetitorGenerateReportInput(competitor_id="c1", report_type="comprehensive", company_id="mine")
    )
    assert calls == [
        ("POST", "/api/v1/competitors/c1/reports/generate", {"type": "comprehensive", "companyId": "mine"}),
    ]
    # Each currency keeps its own range: EGP and USD prices have no meaningful common average.
    assert _execution_result_summary("competitor_generate_report", {"status": "completed", "result": result}) == (
        "Rival: التقرير اتحفظ في صفحة تقارير المنافسين. "
        "المنتجات 4 (من 200 إلى 500 EGP، 100 USD)، الإعلانات 1، منتجات سعرها اتغيّر 2"
    )


async def test_one_call_returns_every_competitors_products_of_this_company_only(db):
    for column in ("category", "description"):
        db.execute(text(f"ALTER TABLE competitor_products ADD COLUMN {column} TEXT"))
    db.execute(text("INSERT INTO competitors (id, name, \"companyId\") VALUES ('c3', 'Academy', 'mine')"))
    db.execute(text(
        "INSERT INTO competitor_products (\"competitorId\", name, price, currency) VALUES"
        " ('c3', 'Robotics', 900, 'EGP'), ('c2', 'Hidden', 1, 'EGP')"
    ))
    result = await competitor_get_products(CompetitorGetProductsInput(company_id="mine"))
    assert (result["competitorsWithProducts"], result["totalProducts"], result["hasMore"]) == (2, 6, False)
    assert {p["competitorName"] for p in result["products"]} == {"Rival", "Academy"}
    assert "Hidden" not in {p["name"] for p in result["products"]}


def _set_cycle(conn, product_id: str, cycle: str) -> None:
    """As the backend writes it: a JSON string inside a JSON column."""
    conn.execute(text("UPDATE competitor_products SET metadata = :m WHERE id = :id"),
                 {"m": json.dumps(json.dumps({"cycle": cycle})), "id": product_id})


async def test_every_price_says_what_it_covers(db):
    for column in ("image", "category", "description"):
        db.execute(text(f"ALTER TABLE competitor_products ADD COLUMN {column} TEXT"))
    _set_cycle(db, "p1", "monthly")
    db.execute(text("UPDATE competitor_products SET metadata = 'not json' WHERE id = 'p2'"))

    every = await competitor_get_products(CompetitorGetProductsInput(company_id="mine"))
    one = await competitor_get_products(CompetitorGetProductsInput(company_id="mine", competitor_id="c1"))
    compared = await competitor_price_compare(CompetitorPriceCompareInput(company_id="mine", competitor_id="c1"))
    for rows, key in ((every, "name"), (one, "name"), (compared, "productName")):
        billing = {p[key]: p.get("billing") for p in rows["products"]}
        assert (billing["Leather Bag"], billing["حذاء رياضي أبيض"], billing["Imported Watch"]) == ("monthly", None, None)
        assert all("metadata" not in p for p in rows["products"])


async def test_price_compare_uses_the_merchants_own_products():
    result = await competitor_price_compare(CompetitorPriceCompareInput(competitor_id="c1", company_id="mine"))
    rows = {p["productName"]: p for p in result["products"]}

    bag = rows["Leather Bag"]
    assert (bag["yourProduct"], bag["yourPrice"], bag["matchedBy"]) == ("My Bag", 250.0, "sku")
    assert (bag["yourPriceMinusCompetitor"], bag["yourPriceDiffPercent"]) == (50.0, 25.0)

    shoe = rows["حذاء رياضي أبيض"]
    assert (shoe["yourProduct"], shoe["matchedBy"], shoe["yourPriceDiffPercent"]) == ("حذاء رياضي", "similar_name", -25.0)

    # Generic one-word name, other tenant, deleted and inactive products never match.
    assert rows["شنطة سفر كبيرة"]["yourProduct"] is None
    # Different currencies and missing prices are shown but never subtracted.
    assert rows["Imported Watch"]["yourPrice"] == 5000.0
    assert rows["Imported Watch"]["yourPriceDiffPercent"] is None
    assert rows["No Price"]["price"] is None
    assert rows["No Price"]["yourPriceDiffPercent"] is None
    assert (result["yourProductCount"], result["matchedCount"]) == (4, 4)
    # What the merchant sells under another name is listed, so it is not reported as missing.
    assert [p["name"] for p in result["yourUnmatchedProducts"]] == ["شنطة"]


async def test_price_compare_refuses_another_companys_competitor():
    result = await competitor_price_compare(CompetitorPriceCompareInput(competitor_id="c2", company_id="mine"))
    assert result == {"found": False, "error": "Competitor not found"}


async def test_empty_search_lists_every_tracked_competitor_of_the_company():
    result = await competitor_search(CompetitorSearchInput(company_id="mine"))
    assert [(c["name"], c["productCount"], c["adCount"]) for c in result["competitors"]] == [("Rival", 5, 1)]


def _record_price(conn, product_id: str, price: float, days_ago: int, currency: str = "EGP") -> None:
    at = datetime.now(UTC).replace(tzinfo=None) - timedelta(days=days_ago)
    conn.execute(
        text("INSERT INTO competitor_price_history VALUES (:p, :v, :c, :at)"),
        {"p": product_id, "v": price, "c": currency, "at": str(at)},
    )


async def test_price_changes_reports_real_moves_only(db):
    conn = db
    conn.execute(text("INSERT INTO competitor_products (id, \"competitorId\", name) VALUES ('x1', 'c2', 'Hidden')"))
    for days_ago, price in ((60, 100), (10, 80), (5, 80), (2, 100)):
        _record_price(conn, "p1", price, days_ago)
    _record_price(conn, "p2", 400, 90)
    _record_price(conn, "p2", 500, 45)  # outside the 30-day window
    _record_price(conn, "p4", 100, 9, "USD")
    _record_price(conn, "p4", 5000, 3, "EGP")  # currency switch, not a price move
    _record_price(conn, "x1", 10, 9)
    _record_price(conn, "x1", 20, 1)  # another company

    result = await competitor_price_changes(CompetitorPriceChangesInput(company_id="mine"))
    assert [(c["productName"], c["oldPrice"], c["newPrice"], c["changePercent"]) for c in result["changes"]] == [
        ("Leather Bag", 80.0, 100.0, 25.0),
        ("Leather Bag", 100.0, 80.0, -20.0),
    ]
    other = await competitor_price_changes(CompetitorPriceChangesInput(company_id="mine", competitor_id="c2"))
    assert other["changes"] == []
    assert "message" in other


class _Backend:
    def __init__(self, fail_on: str | None = None) -> None:
        self.calls: list[tuple[str, str, dict]] = []
        self.fail_on = fail_on

    async def request_capability(self, method, path, params=None, json_body=None):
        from src.tools.backend_client import BackendAPIError

        if self.fail_on and json_body.get("name") == self.fail_on:
            raise BackendAPIError("rejected", status_code=400)
        self.calls.append((method, path.removeprefix("/api/v1/competitors"), json_body))
        return {"success": True, "data": {"id": f"new{len(self.calls)}", "name": json_body.get("name")}}


@pytest.fixture
def backend(monkeypatch):
    fake = _Backend()
    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: fake)
    return fake


async def test_save_creates_a_new_competitor_with_its_products_and_ads(backend):
    result = await competitor_save(CompetitorSaveInput(
        company_id="mine", name="متجر الأناقة", url="elegance.example",
        products=[{"name": "شنطة", "price": 300, "currency": "EGP", "url": "https://elegance.example/bag"}, {"name": "محفظة", "price": 90, "currency": "EGP"}],
        ads=[{"text": "خصم 20%", "headline": "عرض"}],
    ))
    assert [(m, p) for m, p, _ in backend.calls] == [
        ("POST", ""), ("POST", "/new1/products"), ("POST", "/new1/products"), ("POST", "/new1/ads"),
    ]
    assert all(body["companyId"] == "mine" for _, _, body in backend.calls)
    assert backend.calls[0][2]["url"] == "https://elegance.example"
    assert (result["created"], result["productsAdded"], result["adsAdded"], result["failed"]) == (True, 2, 1, [])


async def test_save_updates_known_prices_instead_of_duplicating(backend):
    result = await competitor_save(CompetitorSaveInput(
        company_id="mine", name="another spelling", url="http://rival.com",  # same site as c1
        products=[
            {"name": "Renamed bag", "price": 180, "currency": "EGP", "sku": "sku-1"},
            {"name": "حذاء رياضي أبيض", "price": 400, "currency": "EGP"},
            {"name": "Brand new", "price": 50, "currency": "EGP"},
            {"name": "Brand new", "price": 50, "currency": "EGP"},
        ],
    ))
    assert [(m, p, b["price"]) for m, p, b in backend.calls] == [
        ("PUT", "/c1/products/p1/price", 180), ("POST", "/c1/products", 50),
    ]
    assert (result["created"], result["pricesUpdated"], result["productsAdded"], result["unchanged"]) == (False, 1, 1, 2)


@pytest.mark.parametrize("page", ["https://academy.example/courses", "https://academy.example/"])
async def test_products_listed_on_one_page_stay_separate(backend, page):
    courses = [
        {"name": name, "price": price, "currency": "EGP", "url": page}
        for name, price in (("Junior", 900), ("Web", 1800), ("Python", 1200))
    ]
    result = await competitor_save(CompetitorSaveInput(company_id="mine", name="Academy", url="academy.example", products=courses))
    assert (result["productsAdded"], result["pricesUpdated"]) == (3, 0)
    assert [m for m, _, _ in backend.calls] == ["POST"] * 4


async def test_saved_products_sharing_a_page_are_updated_by_name(backend, db):
    db.execute(text("UPDATE competitor_products SET url = 'https://rival.com/all' WHERE name IN ('حذاء رياضي أبيض', 'شنطة سفر كبيرة')"))
    result = await competitor_save(CompetitorSaveInput(company_id="mine", competitor_id="c1", products=[
        {"name": "شنطة سفر كبيرة", "price": 950, "currency": "EGP", "url": "https://rival.com/all"},
        {"name": "New on that page", "price": 10, "currency": "EGP", "url": "https://rival.com/all"},
    ]))
    assert [(m, p) for m, p, _ in backend.calls] == [("PUT", "/c1/products/p3/price"), ("POST", "/c1/products")]
    assert (result["pricesUpdated"], result["productsAdded"]) == (1, 1)


async def test_save_records_what_a_price_covers(backend, db):
    _set_cycle(db, "p1", "monthly")
    result = await competitor_save(CompetitorSaveInput(company_id="mine", competitor_id="c1", products=[
        {"name": "Course", "price": 750, "currency": "EGP", "billing": "one_time"},
        {"name": "حذاء رياضي أبيض", "price": 400, "currency": "EGP", "billing": "one_time"},  # saved without a period
        {"name": "Leather Bag", "price": 200, "currency": "EGP", "billing": "monthly"},  # already recorded
        {"name": "شنطة سفر كبيرة", "price": 950, "currency": "EGP"},  # a new price keeps the recorded period
    ]))
    assert [(m, p, b.get("metadata"), b.get("cycle")) for m, p, b in backend.calls] == [
        ("POST", "/c1/products", {"cycle": "one_time"}, None),
        ("PUT", "/c1/products/p2/price", None, "one_time"),
        ("PUT", "/c1/products/p3/price", None, None),
    ]
    assert (result["productsAdded"], result["billingUpdated"], result["pricesUpdated"], result["unchanged"]) == (1, 1, 1, 1)


async def test_monthly_and_yearly_prices_of_one_plan_stay_separate(backend):
    plan = {"name": "Plus", "currency": "EGP"}
    result = await competitor_save(CompetitorSaveInput(company_id="mine", competitor_id="c1", products=[
        {**plan, "price": 100, "billing": "monthly"}, {**plan, "price": 1000, "billing": "yearly"},
    ]))
    assert (result["productsAdded"], result["pricesUpdated"]) == (2, 0)


async def test_save_never_writes_to_another_companys_competitor(backend):
    with pytest.raises(ValueError, match="غير موجود"):
        await competitor_save(CompetitorSaveInput(company_id="mine", competitor_id="c2", products=[{"name": "X", "price": 1, "currency": "EGP"}]))
    assert backend.calls == []


async def test_save_reports_partial_failure_and_fails_when_nothing_was_saved(monkeypatch):
    fake = _Backend(fail_on="Bad")
    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: fake)
    bad, good = {"name": "Bad", "price": 5, "currency": "EGP"}, {"name": "Good", "price": 5, "currency": "EGP"}
    result = await competitor_save(CompetitorSaveInput(company_id="mine", competitor_id="c1", products=[bad, good]))
    assert result["failed"] == ["Bad: rejected"] and result["productsAdded"] == 1
    assert "Bad" in result["message"]
    with pytest.raises(RuntimeError, match="Bad"):
        await competitor_save(CompetitorSaveInput(company_id="mine", competitor_id="c1", products=[bad]))


@pytest.mark.parametrize("payload", [
    {"url": "javascript://alert(1)"},
    {"url": "javascript:alert(1)"},
    {"products": [{"name": "X", "price": 1}]},  # no currency
    {"products": [{"name": "X", "price": 1, "currency": "$"}]},
    {"products": [{"name": "X", "price": 0, "currency": "EGP"}]},
    {"products": [{"name": "X", "price": 1, "currency": "EGP", "billing": "per session"}]},
    {"products": [{"name": "X", "price": 1, "currency": "EGP", "url": "file:///etc/passwd"}]},
    {"products": [{"name": str(i), "price": 1, "currency": "EGP"} for i in range(21)]},
])
def test_save_rejects_unsafe_or_invalid_input(payload):
    with pytest.raises(ValidationError):
        CompetitorSaveInput(name="X", **payload)


async def test_agent_cannot_save_without_merchant_approval(backend):
    from src.tools.gateway import gateway
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, get_tool

    assert get_tool("competitor_save").approval_mode == "always_require"
    assert "competitor_save" not in DIRECT_WRITE_TOOL_NAMES
    request = {"name": "New one", "approved": True}
    pending = await gateway.execute("competitor.save", "mine", input_data=request)
    assert str(getattr(pending["status"], "value", pending["status"])).lower() == "awaiting_approval"
    assert backend.calls == []

    done = await gateway.execute("competitor.save", "mine", input_data=request, approval_granted=True)
    assert done["result"]["created"] is True and len(backend.calls) == 1


def test_agent_manifest_tools_are_registered_and_documented():
    from src.tools.names import canonical_tool_name
    from src.tools.registry import get_all_tools

    folder = Path(__file__).resolve().parents[3] / "backend" / "agents" / "competitor-analysis"
    tools = json.loads((folder / "agent.json").read_text(encoding="utf-8"))["allowedTools"]
    docs = (folder / "TOOLS.md").read_text(encoding="utf-8")
    registered = {t.name for t in get_all_tools()}
    assert {"web.search", "web.fetch", "competitor.save", "competitor.price.changes"} <= set(tools)
    for tool in tools:
        assert canonical_tool_name(tool) in registered
        assert f"`{tool}`" in docs


async def test_competitor_auto_discover_calls_backend_endpoint(monkeypatch):
    from src.tools.definitions.competitor import CompetitorAutoDiscoverInput, competitor_auto_discover

    calls: list[tuple] = []

    class _Client:
        async def request_capability(self, method, path, params=None, json_body=None):
            calls.append((method, path, params))
            return {
                "success": True,
                "data": {
                    "discovered": [{"suggestedName": "Almentor", "url": "https://www.almentor.net"}],
                    "industrySpecialty": "تعليم وأكاديميات",
                    "suggestion": "ابدأ التتبع",
                },
            }

    async def _empty_search(inp):
        return {"success": True, "count": 0, "results": [], "provider": "none"}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _Client())
    monkeypatch.setattr("src.tools.definitions.web.web_search", _empty_search)
    res = await competitor_auto_discover(CompetitorAutoDiscoverInput(company_id="mine", category="academy", max_results=5))
    assert res["success"] is True and res["count"] == 1 and res["source"] == "curated_catalog_fallback"
    assert res["competitors"][0]["suggestedName"] == "Almentor"
    assert res["industry"] == "تعليم وأكاديميات"
    assert calls == [("GET", "/api/v1/competitors/auto-discover", {"companyId": "mine", "maxResults": 5, "category": "academy"})]

    async def _live_search(inp):
        return {
            "success": True,
            "provider": "Google Search (Gemini Grounding:gemini-2.5-flash)",
            "count": 4,
            "results": [
                {"title": "Rival Academy", "link": "https://www.rival.com/kids", "snippet": "already tracked"},
                {"title": "alexschools.info", "link": "https://alexschools.info/coding", "snippet": "Directory listing"},
                {"title": "megaminds-academy.com", "link": "https://megaminds-academy.com/", "snippet": "* **Megaminds Academy**: robotics and programming for kids"},
                {"title": "zaky.lovable.app", "link": "https://zaky.lovable.app/", "snippet": "* **Al-Zaki Academy**: programming for kids aged 7-15"},
                {"title": "metanoiaplanet.org", "link": "https://www.metanoiaplanet.org/ar", "snippet": "* **Metanoia Planet** - robotics and programming in Alexandria"},
                {"title": "Future Coders Alexandria", "link": "https://futurecoders.eg/", "snippet": "Kids coding in Alexandria"},
            ],
        }

    monkeypatch.setattr("src.tools.definitions.web.web_search", _live_search)
    monkeypatch.setattr("src.tools.definitions.competitor._search_serper_maps", lambda *a, **k: asyncio.sleep(0, result=[]))
    live = await competitor_auto_discover(
        CompetitorAutoDiscoverInput(company_id="mine", query="أكاديمية برمجة أطفال", location="الإسكندرية", max_results=5)
    )
    assert live["success"] is True and live["source"] == "live_web_discovery"
    assert [c["suggestedName"] for c in live["competitors"]] == [
        "Megaminds Academy",
        "Al-Zaki Academy",
        "Metanoia Planet",
        "Future Coders Alexandria",
    ]
    assert all("alexschools.info" not in c["url"] for c in live["competitors"])


async def test_competitor_auto_discover_deduplicates_arabic_english_and_merges_maps(monkeypatch, db):
    import asyncio
    from src.tools.definitions.competitor import (
        CompetitorAutoDiscoverInput,
        _phonetic_brand_keys,
        competitor_auto_discover,
    )

    assert _phonetic_brand_keys("أكاديمية الذكي") & _phonetic_brand_keys("Al-Zaki Academy")
    assert _phonetic_brand_keys("كود تريبس") & _phonetic_brand_keys("CodeTreps")
    assert _phonetic_brand_keys("تيكني هاب") & _phonetic_brand_keys("TaqniHub")

    db.execute(
        text(
            "INSERT INTO competitors (id, name, url, description, \"companyId\") "
            "VALUES ('c_zaki', 'أكاديمية الذكي', NULL, NULL, 'mine')"
        )
    )

    async def _fake_maps(query, limit=5):
        return [{
            "title": "RoboKids Alexandria",
            "link": "https://www.google.com/maps?cid=123456",
            "snippet": "Coding Center — Smouha, Alexandria — تقييم 4.9 (85)",
            "source": "Google Maps (Serper)",
            "channel": "google_maps",
            "address": "Smouha, Alexandria",
            "rating": 4.9,
        }]

    async def _fake_web(inp):
        return {
            "success": True,
            "provider": "Google Search (Gemini Grounding:gemini-2.5-flash-lite)",
            "count": 3,
            "results": [
                {"title": "zaky.lovable.app", "link": "https://zaky.lovable.app/", "snippet": "* **Al-Zaki Academy**: programming for kids"},
                {"title": "Coding Parents Group", "link": "https://www.facebook.com/groups/codingparents/", "snippet": "FB group"},
                {"title": "ByteMakers Alex", "link": "https://www.facebook.com/ByteMakersAlex", "snippet": "Official kids coding academy page"},
            ],
        }

    monkeypatch.setattr("src.tools.definitions.competitor._search_serper_maps", _fake_maps)
    monkeypatch.setattr("src.tools.definitions.web.web_search", _fake_web)

    res = await competitor_auto_discover(
        CompetitorAutoDiscoverInput(company_id="mine", query="أكاديمية برمجة أطفال", location="الإسكندرية", max_results=5)
    )
    assert res["success"] is True and res["source"] == "live_web_discovery"
    names = [c["suggestedName"] for c in res["competitors"]]
    assert "Al-Zaki Academy" not in names
    assert "Coding Parents Group" not in names
    assert "RoboKids Alexandria" in names
    assert "ByteMakers Alex" in names
    assert res["skippedTrackedDuplicates"] >= 1
    maps_row = next(c for c in res["competitors"] if c["suggestedName"] == "RoboKids Alexandria")
    assert maps_row["channel"] == "google_maps" and maps_row["rating"] == 4.9
    fb_row = next(c for c in res["competitors"] if c["suggestedName"] == "ByteMakers Alex")
    assert fb_row["channel"] == "facebook"


async def test_competitor_ad_library_search_returns_live_ads_and_handles_missing_token(monkeypatch):
    from src.tools.backend_client import BackendAPIError
    from src.tools.definitions.competitor import CompetitorAdLibrarySearchInput, competitor_ad_library_search

    class _LiveClient:
        async def request_capability(self, method, path, params=None, json_body=None):
            assert method == "GET" and path == "/api/v1/facebook-ads/ad-library/search"
            assert params["companyId"] == "mine" and params["search_terms"] == "iSchool"
            return {
                "success": True,
                "data": [{
                    "id": "ad_999",
                    "page_id": "pg_1",
                    "page_name": "iSchool",
                    "ad_creative_bodies": ["تعلم البرمجة للأطفال"],
                    "ad_creative_link_titles": ["احجز حصة مجانية"],
                    "ad_delivery_start_time": "2026-12-01T10:00:00+0000",
                    "ad_delivery_stop_time": None,
                    "ad_snapshot_url": "https://www.facebook.com/ads/archive/render_ad/?id=999",
                    "publisher_platforms": ["FACEBOOK", "INSTAGRAM"],
                }],
            }

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _LiveClient())
    res = await competitor_ad_library_search(CompetitorAdLibrarySearchInput(company_id="mine", search_terms="iSchool"))
    assert res["success"] is True and res["source"] == "meta_ad_library_live"
    assert res["ads"][0]["isActive"] is True and res["ads"][0]["lastVerifiedAt"]

    class _NoTokenClient:
        async def request_capability(self, method, path, params=None, json_body=None):
            raise BackendAPIError("Facebook Ads Access Token غير موجود", status_code=401)

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _NoTokenClient())
    no_tok = await competitor_ad_library_search(CompetitorAdLibrarySearchInput(company_id="mine", search_terms="iSchool"))
    assert no_tok["success"] is True and no_tok["status"] == "META_ADS_TOKEN_REQUIRED"
    # Egypt: connecting an account shows no commercial ads, so the merchant is not sent to do it.
    assert "SearchApi" in no_tok["message"] and "اربط حساب" not in no_tok["message"]
    assert "facebook.com/ads/library/" in no_tok["adLibraryWebUrl"]
    in_europe = await competitor_ad_library_search(
        CompetitorAdLibrarySearchInput(company_id="mine", search_terms="iSchool", countries=["DE"])
    )
    assert "اربط حساب إعلانات فيسبوك" in in_europe["message"]

    class _PermissionDeniedClient:
        async def request_capability(self, method, path, params=None, json_body=None):
            raise BackendAPIError("Application does not have permission for this action", status_code=400)

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _PermissionDeniedClient())
    no_perm = await competitor_ad_library_search(CompetitorAdLibrarySearchInput(company_id="mine", search_terms="iSchool"))
    assert no_perm["success"] is True and no_perm["status"] == "META_AD_LIBRARY_PERMISSION_REQUIRED"
    assert no_perm["metaError"] == "Application does not have permission for this action"
    assert "توثيق" not in no_perm["message"] and "SearchApi" in no_perm["message"]
    assert "facebook.com/ads/library/" in no_perm["adLibraryWebUrl"]
    assert "iSchool" in no_perm["adLibraryWebUrl"]


async def test_competitor_schedule_tracking_upserts_schedule_and_requires_approval(monkeypatch):
    from src.tools.definitions.competitor import CompetitorScheduleTrackingInput, competitor_schedule_tracking
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, get_tool

    assert get_tool("competitor_schedule_tracking").approval_mode == "always_require"
    assert "competitor_schedule_tracking" not in DIRECT_WRITE_TOOL_NAMES

    executed: list[tuple[str, dict]] = []

    class _MappingResult:
        def __init__(self, row):
            self._row = row

        def first(self):
            return self._row

        def mappings(self):
            return self

    class _FakeSess:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def execute(self, sql, params=None):
            s = str(sql)
            executed.append((s, params or {}))
            if "FROM ai.agents" in s:
                return _MappingResult(("agent_comp_1",))
            if "INSERT INTO ai_agent_schedules" in s:
                return _MappingResult({
                    "id": params["id"],
                    "agentId": params["agent_id"],
                    "taskType": "COMPETITOR",
                    "scheduleType": params["sched_type"],
                    "targetTime": params["target_time"],
                    "intervalMinutes": params["interval_min"],
                    "timezone": params["tz_name"],
                    "enabled": params["enabled"],
                    "nextRunAt": params["next_run"],
                })
            return _MappingResult(None)

        async def commit(self):
            return None

    monkeypatch.setattr("src.db.session.async_session", _FakeSess)
    res = await competitor_schedule_tracking(
        CompetitorScheduleTrackingInput(company_id="mine", schedule_type="DAILY", target_time="09:00")
    )
    assert res["success"] is True and res["schedule"]["taskType"] == "COMPETITOR"
    assert any("INSERT INTO ai_agent_schedules" in sql for sql, _ in executed)
    assert "09:00" in res["message"]

    with pytest.raises(ValueError, match="HH:MM"):
        await competitor_schedule_tracking(
            CompetitorScheduleTrackingInput(company_id="mine", schedule_type="DAILY", target_time="25:99")
        )


async def test_save_blocks_within_batch_price_oscillation_on_same_product(backend):
    result = await competitor_save(
        CompetitorSaveInput(
            company_id="mine",
            competitor_id="c1",
            products=[
                {"name": "Junior Robotics Track", "price": 900, "currency": "EGP"},
                {"name": "Junior Robotics Track", "price": 1800, "currency": "EGP"},
                {"name": "Junior Robotics Track", "price": 1200, "currency": "EGP"},
            ],
        )
    )
    assert result["productsAdded"] == 1
    assert result["pricesUpdated"] == 0
    assert len(result["failed"]) == 2
    assert all("تضارب سعر" in msg for msg in result["failed"])
    assert sum(1 for method, path, _ in backend.calls if method == "PUT" and "/price" in path) == 0


async def test_get_ads_surfaces_live_verification_telemetry_from_metadata(db):
    meta = json.dumps({
        "source": "meta_ad_library_api",
        "lastVerifiedAt": "2026-12-25T10:00:00Z",
        "isActive": True,
        "startedAt": "2026-12-10T08:00:00Z",
        "snapshotUrl": "https://www.facebook.com/ads/archive/render_ad/?id=777",
    })
    db.execute(
        text(
            'UPDATE competitor_ads SET "adId" = \'777\', status = \'active\', '
            '"firstSeen" = \'2026-12-10\', "lastSeen" = \'2026-12-25\', metadata = :meta WHERE id = \'a1\''
        ),
        {"meta": meta},
    )
    ad = (await competitor_get_ads(CompetitorGetAdsInput(competitor_id="c1", company_id="mine")))["ads"][0]
    assert ad["lastVerifiedAt"] == "2026-12-25T10:00:00Z"
    assert ad["isActive"] is True
    assert ad["verifiedSource"] == "meta_ad_library_api"
    assert ad["runningDays"] == 15
    assert ad["snapshotUrl"] == "https://www.facebook.com/ads/archive/render_ad/?id=777"


async def test_competitor_ad_library_search_supports_competitor_diff_and_sync(monkeypatch, db):
    from src.tools.definitions.competitor import CompetitorAdLibrarySearchInput, competitor_ad_library_search

    db.execute(text("UPDATE competitor_ads SET \"adId\" = 'ad_old', status = 'active' WHERE id = 'a1'"))

    calls: list[tuple[str, str, dict | None, dict | None]] = []

    class _Client:
        async def request_capability(self, method, path, params=None, json_body=None):
            calls.append((method, path, params, json_body))
            if method == "POST":
                return {
                    "success": True,
                    "verifiedAt": "2026-12-25T12:00:00Z",
                    "totalFetched": 2,
                    "activeCount": 1,
                    "inactiveCount": 1,
                    "newAdsCount": 1,
                    "stoppedAdsCount": 1,
                    "newAds": [{"adId": "ad_new", "status": "active"}],
                    "stoppedAds": [{"adId": "ad_old", "stoppedAt": "2026-12-24"}],
                    "adLibraryWebUrl": "https://www.facebook.com/ads/library/?q=Rival",
                    "message": "synced",
                }
            return {
                "success": True,
                "data": [
                    {
                        "id": "ad_old",
                        "page_name": "Rival",
                        "ad_creative_bodies": ["Old"],
                        "ad_delivery_start_time": "2026-12-01",
                        "ad_delivery_stop_time": "2026-12-24",
                    },
                    {
                        "id": "ad_new",
                        "page_name": "Rival",
                        "ad_creative_bodies": ["New"],
                        "ad_delivery_start_time": "2026-12-24",
                        "ad_delivery_stop_time": None,
                    },
                ],
            }

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _Client())

    # 1) Read-only diff mode with competitor_id auto-resolves competitor name ("Rival")
    diff_res = await competitor_ad_library_search(
        CompetitorAdLibrarySearchInput(company_id="mine", competitor_id="c1", ad_active_status="ALL")
    )
    assert diff_res["success"] is True
    assert diff_res["diff"] == {"newAdsCount": 1, "stoppedAdsCount": 1, "activeCount": 1}
    assert calls[0][1] == "/api/v1/facebook-ads/ad-library/search"
    assert calls[0][2]["search_terms"] == "Rival"

    # 2) Sync mode calls POST /api/v1/competitors/ads/sync/c1
    sync_res = await competitor_ad_library_search(
        CompetitorAdLibrarySearchInput(company_id="mine", competitor_id="c1", sync=True, ad_active_status="ALL")
    )
    assert sync_res["success"] is True and sync_res["synced"] is True
    assert sync_res["newAdsCount"] == 1 and sync_res["stoppedAdsCount"] == 1
    assert calls[1][0] == "POST" and calls[1][1] == "/api/v1/competitors/ads/sync/c1"
    assert calls[1][3]["searchTerms"] is None  # the backend searches by the competitor's own page when it has one


def test_discovery_blocked_domains_exclude_google_meta_and_appstore_pages():
    from src.tools.definitions.competitor import _DISCOVERY_BLOCKED_DOMAINS

    for noisy in ("cities.google", "support.google.com", "play.google.com", "apps.apple.com"):
        assert noisy in _DISCOVERY_BLOCKED_DOMAINS


async def test_competitor_ad_library_search_propagates_managed_provider_source(monkeypatch):
    from src.tools.definitions.competitor import CompetitorAdLibrarySearchInput, competitor_ad_library_search

    class _ManagedFallbackClient:
        async def request_capability(self, method, path, params=None, json_body=None):
            return {
                "success": True,
                "source": "SearchApi Meta Ad Library (company_byok)",
                "data": [{
                    "id": "eg_1",
                    "page_id": "111222",
                    "page_name": "Top Shoes",
                    "ad_creative_bodies": ["كوتشي جديد"],
                    "ad_creative_link_titles": ["تسوق الآن"],
                    "ad_delivery_start_time": "2026-12-20T00:00:00+00:00",
                    "ad_delivery_stop_time": None,
                }],
            }

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _ManagedFallbackClient())
    res = await competitor_ad_library_search(
        CompetitorAdLibrarySearchInput(company_id="mine", search_terms="Top Shoes", countries=["EG"])
    )
    assert res["success"] is True
    assert res["source"] == "SearchApi Meta Ad Library (company_byok)"
    assert res["count"] == 1
    assert res["ads"][0]["adId"] == "eg_1"

