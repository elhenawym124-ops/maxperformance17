"""The daily competitor run asks about every changed price, and never saves one by itself."""
from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import text

from src.services import competitor_price_cards as cards
from src.tools.definitions import competitor_store
from src.tools.definitions.competitor import CompetitorSaveInput, competitor_save
from tests.tools.test_competitor_tools import (
    db,  # noqa: F401  (autouse: the same tenants and products)
)

START = datetime.now(UTC) - timedelta(minutes=5)
NOW = datetime.now(UTC).isoformat()


@pytest.fixture(autouse=True)
def approvals(monkeypatch):
    """The approvals table, newest first."""
    rows: list[SimpleNamespace] = []

    class _Repo:
        def __init__(self, session):
            pass

        async def expire_stale(self, company_id=None):
            return 0

        async def list_by_company(self, company_id, status=None, limit=50, offset=0, action_type=None):
            return [r for r in rows if r.company_id == company_id and r.action_type == action_type]

        async def transition_status(self, draft_id, current_status, next_status, decided_by=None):
            for row in rows:
                if row.draft_id == draft_id and row.status == current_status:
                    row.status = next_status

    async def create(**kwargs):
        assert kwargs["notify"] is False  # the created hook may approve a card unattended
        rows.insert(0, SimpleNamespace(
            draft_id=f"d{len(rows) + 1}", status="pending", company_id=kwargs["company_id"],
            action_type=kwargs["action_type"], action_args=kwargs["action_args"], agent_id=kwargs["agent_id"],
        ))
        return {"draft_id": rows[0].draft_id, "status": "pending"}

    async def thread(session, company_id):
        return "t1"

    async def no_check(data):
        checked.append(data.limit)
        return {"success": True}

    checked: list[int] = []
    monkeypatch.setattr(cards, "ApprovalRepository", _Repo)
    monkeypatch.setattr(cards, "_thread_id", thread)
    monkeypatch.setattr("src.workflows.approval.create_approval_draft", create)
    monkeypatch.setattr(competitor_store, "competitor_check_page_changes", no_check)
    return SimpleNamespace(rows=rows, checked=checked)


def page(db, prices, changes=(), checked_at=NOW, competitor="c1"):
    """What the check of the competitor's page stored."""
    meta = {
        "pageSnapshot": {
            "lastCheckedAt": checked_at,
            "prices": [{"name": n, "price": p, "currency": c} for n, p, c in prices],
        },
        "changes": [
            {"detectedAt": at, "diff": {"priceDiffs": {"changed": [
                {"name": n, "oldPrice": old, "newPrice": new, "currency": "EGP"},
            ]}}}
            for n, old, new, at in changes
        ],
    }
    db.execute(text("UPDATE competitors SET metadata = :m WHERE id = :id"), {"m": json.dumps(meta), "id": competitor})


def asked_save(**args):
    return {"tool": "competitor_save", "status": "awaiting_approval", "action_type": "competitor_save", "action_args": args}


async def run(tools=()):
    section, count = await cards.issue_price_cards("mine", "agent1", list(tools), START)
    assert (f"كروت مستنية موافقتك ({count})" in section) == bool(count)
    return section


async def approve(row, monkeypatch):
    """Run what the approved card holds; returns the writes sent to the backend."""
    calls = []

    class _Backend:
        async def request_capability(self, method, path, params=None, json_body=None):
            calls.append((method, path, json_body["price"], json_body["currency"]))
            return {"data": {}}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _Backend())
    return calls, await competitor_save(CompetitorSaveInput(**row.action_args, company_id="mine"))


def asked(approvals):
    return [
        (p["name"], p.get("old_price"), p["price"]) for r in reversed(approvals.rows) if r.status == "pending"
        for p in r.action_args["products"]
    ]


def saved_price(db, name):
    return float(db.execute(text("SELECT price FROM competitor_products WHERE name = :n"), {"n": name}).scalar_one())


async def test_every_changed_price_gets_its_own_card_and_nothing_is_saved(db, approvals):
    page(db, [("leather bag", 250, "EGP"), ("شنطة سفر كبيرة", 800, "EGP"), ("حذاء رياضي أبيض", 400, "EGP")])
    report = await run()
    assert asked(approvals) == [("Leather Bag", 200.0, 250.0), ("شنطة سفر كبيرة", 900.0, 800.0)]
    assert [len(r.action_args["products"]) for r in approvals.rows] == [1, 1]
    assert {(r.agent_id, r.company_id, r.action_args["competitor_id"]) for r in approvals.rows} == {("agent1", "mine", "c1")}
    assert (saved_price(db, "Leather Bag"), saved_price(db, "شنطة سفر كبيرة")) == (200, 900)
    assert "كروت مستنية موافقتك (2)" in report and "Rival — Leather Bag: السعر من 200 إلى 250 EGP" in report


async def test_the_approved_card_updates_exactly_that_saved_product(db, approvals, monkeypatch):
    page(db, [("leather bag", 250, "EGP")])
    await run()
    calls, result = await approve(approvals.rows[0], monkeypatch)
    assert calls == [("PUT", "/api/v1/competitors/c1/products/p1/price", 250.0, "EGP")]
    assert (result["pricesUpdated"], result["productsAdded"]) == (1, 0)


async def test_no_card_when_nothing_changed_or_the_currency_differs(db, approvals):
    page(db, [("Leather Bag", 200, "EGP"), ("Imported Watch", 5000, "EGP")])
    assert await run() == ""
    assert approvals.rows == []


async def test_a_page_that_was_not_read_today_gives_no_card(db, approvals):
    page(db, [("Leather Bag", 250, "EGP")], checked_at=(START - timedelta(days=1)).isoformat())
    assert await run() == ""
    assert approvals.checked == [1]  # the run opened the page the agent skipped


async def test_a_waiting_card_is_not_repeated_and_a_refused_price_is_not_asked_again(db, approvals):
    page(db, [("Leather Bag", 250, "EGP")])
    await run()
    assert await run() == ""
    approvals.rows[0].status = "rejected"
    assert await run() == ""
    page(db, [("Leather Bag", 300, "EGP")])
    await run()
    assert asked(approvals) == [("Leather Bag", 200.0, 300.0)]


async def test_an_unanswered_card_that_expired_is_asked_again(db, approvals):
    page(db, [("Leather Bag", 250, "EGP")])
    await run()
    approvals.rows[0].status = "expired"
    await run()
    assert asked(approvals) == [("Leather Bag", 200.0, 250.0)]


async def test_a_card_with_an_outdated_price_is_withdrawn(db, approvals):
    page(db, [("Leather Bag", 250, "EGP")])
    await run()
    page(db, [("Leather Bag", 300, "EGP")])
    await run()
    assert [r.status for r in approvals.rows] == ["pending", "expired"]
    page(db, [("Leather Bag", 200, "EGP")])  # back to the saved price
    await run()
    assert [r.status for r in approvals.rows] == ["expired", "expired"]


async def test_a_product_the_page_calls_differently_is_found_by_its_old_price(db, approvals):
    page(db, [("Travel Bag XL", 950, "EGP")], changes=[("Travel Bag XL", 900, 950, NOW)])
    await run()
    assert asked(approvals) == [("شنطة سفر كبيرة", 900.0, 950.0)]

    # Approved: the next day the page still shows 950 under its own name, then moves again.
    approvals.rows[0].status = "completed"
    db.execute(text("UPDATE competitor_products SET price = 950 WHERE name = 'شنطة سفر كبيرة'"))
    assert await run() == ""
    page(db, [("Travel Bag XL", 1000, "EGP")])
    await run()
    assert asked(approvals) == [("شنطة سفر كبيرة", 950.0, 1000.0)]


async def test_a_change_of_an_unsaved_product_is_asked_under_the_page_name(db, approvals):
    old = (datetime.now(UTC) - timedelta(days=30)).isoformat()
    page(db, [("Course", 70, "EGP"), ("Old Move", 10, "EGP")], changes=[("Course", 60, 70, NOW), ("Old Move", 9, 10, old)])
    await run()
    assert asked(approvals) == [("Course", 60.0, 70.0)]


async def test_two_prices_of_one_name_that_both_moved_are_reported_not_guessed(db, approvals, monkeypatch):
    db.execute(text("INSERT INTO competitor_products (\"competitorId\", id, name, price, currency) VALUES ('c1', 'p9', 'Leather Bag', 2000, 'EGP')"))
    page(db, [("Leather Bag", 250, "EGP"), ("Leather Bag", 2500, "EGP")])
    report = await run()
    assert approvals.rows == [] and "محتاجة مراجعة" in report and "Leather Bag" in report
    page(db, [("Leather Bag", 200, "EGP"), ("Leather Bag", 2500, "EGP")])  # only one moved
    await run()
    assert asked(approvals) == [("Leather Bag", 2000.0, 2500.0)]
    calls, _ = await approve(approvals.rows[0], monkeypatch)
    assert calls == [("PUT", "/api/v1/competitors/c1/products/p9/price", 2500.0, "EGP")]  # not p1, which has the same name


async def test_monthly_and_yearly_prices_of_one_name_get_a_card_each_once(db, approvals, monkeypatch):
    db.execute(text("INSERT INTO competitor_products (\"competitorId\", id, name, price, currency) VALUES ('c1', 'p9', 'Leather Bag', 2000, 'EGP')"))
    for product, cycle in (("p1", "monthly"), ("p9", "yearly")):
        db.execute(text("UPDATE competitor_products SET metadata = :m WHERE id = :id"), {"m": json.dumps({"cycle": cycle}), "id": product})
    page(db, [("Leather Bag", 250, "EGP"), ("Leather Bag", 2500, "EGP")])
    request = asked_save(competitor_id="c1", name="Rival", products=[
        {"name": "Leather Bag", "price": 250, "currency": "EGP", "billing": "monthly"},
        {"name": "Leather Bag", "price": 2500, "currency": "EGP", "billing": "yearly"},
    ])
    assert "محتاجة مراجعة" not in await run([request])
    assert asked(approvals) == [("Leather Bag", 200.0, 250.0), ("Leather Bag", 2000.0, 2500.0)]
    assert await run([request]) == ""
    written = [(await approve(row, monkeypatch))[0][0][1:3] for row in reversed(approvals.rows)]
    assert written == [("/api/v1/competitors/c1/products/p1/price", 250.0), ("/api/v1/competitors/c1/products/p9/price", 2500.0)]


async def test_a_card_for_a_product_deleted_meanwhile_saves_nothing(db, approvals, monkeypatch):
    page(db, [("Leather Bag", 250, "EGP")])
    await run()
    db.execute(text("DELETE FROM competitor_products WHERE id = 'p1'"))
    with pytest.raises(RuntimeError, match="مابقاش مسجل"):
        await approve(approvals.rows[0], monkeypatch)


def test_the_model_is_not_offered_the_product_id():
    assert "product_id" not in json.dumps(CompetitorSaveInput.model_json_schema())


async def test_saves_the_agent_asked_for_become_cards(db, approvals):
    """This is what used to be dropped: the report said a card was ready and there was none."""
    report = await run([asked_save(competitor_id="c1", name="Rival", company_id="mine", agent_id="agent1", products=[
        {"name": "Leather Bag", "price": 260, "currency": "EGP"},
        {"name": "حذاء رياضي أبيض", "price": 400, "currency": "EGP"},
        {"name": "New Year", "price": 6000, "currency": "EGP", "billing": "yearly"},
    ])])
    assert asked(approvals) == [("Leather Bag", 200.0, 260.0), ("New Year", None, 6000.0)]
    assert len(approvals.rows) == 2 and "Rival — 1 سعر جديد" in report
    assert await run([asked_save(competitor_id="c1", name="Rival", products=[
        {"name": "New Year", "price": 6000, "currency": "EGP"},
    ])]) == ""


async def test_the_agent_cannot_reach_another_companys_competitor(db, approvals):
    await run([asked_save(competitor_id="c2", name="Secret", products=[{"name": "X", "price": 5, "currency": "EGP"}])])
    assert approvals.rows == []


async def test_a_new_competitor_is_one_card_and_is_not_asked_twice(db, approvals):
    request = asked_save(name="Metanoia", url="metanoiaplanet.org", products=[{"name": "A", "price": 5, "currency": "EGP"}])
    await run([request])
    await run([request])
    assert [r.action_args["name"] for r in approvals.rows] == ["Metanoia"]


async def test_failed_or_finished_tool_calls_are_not_requests(db, approvals):
    call = asked_save(competitor_id="c1", products=[{"name": "Leather Bag", "price": 260, "currency": "EGP"}])
    await run([{**call, "status": "failed"}, {**call, "status": "success"}, {**call, "action_args": {"products": "?"}}])
    assert approvals.rows == []
