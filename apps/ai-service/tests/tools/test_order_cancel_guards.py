from __future__ import annotations

import os
from types import SimpleNamespace

import pytest

from src.tools.repositories.order_repository import OrderRepository


class _Result:
    def __init__(self, row=None, scalar=None):
        self._row = row
        self._scalar = scalar

    def first(self):
        return self._row

    def scalar_one_or_none(self):
        return self._scalar


class _FakeSession:
    """Minimal async session stub keyed on the SQL text."""

    def __init__(self, order=None, shipment=None, today_count=0, company=None):
        self.order = order
        self.shipment = shipment
        self.today_count = today_count
        self.company = company
        self.statements: list[str] = []
        self.committed = False

    async def execute(self, statement, params=None):
        sql = str(statement)
        self.statements.append(sql)
        if "FROM orders" in sql:
            return _Result(row=self.order)
        if "FROM companies" in sql:
            return _Result(row=self.company)
        if "FROM shipments" in sql:
            return _Result(row=self.shipment)
        if "COUNT(*)" in sql:
            return _Result(scalar=self.today_count)
        return _Result()

    async def commit(self):
        self.committed = True


def _order(**overrides):
    base = dict(
        id="ord_1",
        status="CONFIRMED",
        total=425.0,
        paymentStatus="PENDING",
        customerPhone="01037771603",
        turboTrackingNumber=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    monkeypatch.delenv("AGENT_CANCEL_MAX_TOTAL_EGP", raising=False)
    monkeypatch.delenv("AGENT_CANCEL_DAILY_LIMIT", raising=False)


@pytest.mark.asyncio
async def test_cancels_a_clean_pre_shipment_order():
    session = _FakeSession(order=_order())
    result = await OrderRepository(session).cancel_order("c1", "ORD-1", "01037771603")
    assert result["success"] is True
    assert result["newStatus"] == "CANCELLED"
    assert any("UPDATE orders" in s for s in session.statements)
    assert any("activity_logs" in s for s in session.statements)
    assert session.committed is True


@pytest.mark.asyncio
async def test_blocks_when_phone_does_not_match():
    session = _FakeSession(order=_order(customerPhone="01037771603"))
    result = await OrderRepository(session).cancel_order("c1", "ORD-1", "01200000000")
    assert result["success"] is False
    assert result["blockedReason"] == "PHONE_MISMATCH"
    assert not any("UPDATE orders" in s for s in session.statements)
    assert session.committed is False


@pytest.mark.asyncio
async def test_blocks_collected_payment():
    session = _FakeSession(order=_order(paymentStatus="PAID"))
    result = await OrderRepository(session).cancel_order("c1", "ORD-1", "01037771603")
    assert result["blockedReason"] == "PAYMENT_COLLECTED"


@pytest.mark.asyncio
async def test_blocks_high_value_order(monkeypatch):
    monkeypatch.setenv("AGENT_CANCEL_MAX_TOTAL_EGP", "1500")
    session = _FakeSession(order=_order(total=1745.0))
    result = await OrderRepository(session).cancel_order("c1", "ORD-1", "01037771603")
    assert result["blockedReason"] == "VALUE_LIMIT"
    assert result["limit"] == 1500.0


@pytest.mark.asyncio
async def test_blocks_daily_limit(monkeypatch):
    monkeypatch.setenv("AGENT_CANCEL_DAILY_LIMIT", "5")
    session = _FakeSession(order=_order(), today_count=5)
    result = await OrderRepository(session).cancel_order("c1", "ORD-1", "01037771603")
    assert result["blockedReason"] == "DAILY_LIMIT"


@pytest.mark.asyncio
async def test_blocks_shipped_order():
    session = _FakeSession(
        order=_order(turboTrackingNumber="39290681"),
        shipment=SimpleNamespace(trackingNumber="39290681", status="turbo_sent"),
    )
    result = await OrderRepository(session).cancel_order("c1", "ORD-1", "01037771603")
    assert result["blockedReason"] == "ALREADY_SHIPPED"
    assert "39290681" in result["error"]


@pytest.mark.asyncio
async def test_blocks_final_state():
    session = _FakeSession(order=_order(status="DELIVERED"))
    result = await OrderRepository(session).cancel_order("c1", "ORD-1", "01037771603")
    assert result["blockedReason"] == "FINAL_STATE"


@pytest.mark.asyncio
async def test_already_cancelled_is_idempotent():
    session = _FakeSession(order=_order(status="CANCELLED"))
    result = await OrderRepository(session).cancel_order("c1", "ORD-1", "01037771603")
    assert result["alreadyCancelled"] is True
    assert result["success"] is False


def test_shipment_conflict_detects_closed_order_with_live_parcel():
    from src.tools.definitions.order import _shipment_conflict

    assert _shipment_conflict("CANCELLED", "39299197", "turbo_sent") == "ORDER_CLOSED_BUT_SHIPMENT_ACTIVE"
    assert _shipment_conflict("CANCELLED", "39299197", "DELIVERED") == ""
    assert _shipment_conflict("PROCESSING", "", "") == ""


@pytest.mark.asyncio
async def test_uses_per_company_cancel_limits_and_currency():
    company = SimpleNamespace(
        currency="SAR",
        settings='{"shipping_agent_threads":{"cancelMaxTotal":500,"cancelDailyLimit":2}}',
    )
    session = _FakeSession(order=_order(total=650.0), company=company)
    res = await OrderRepository(session).cancel_order("c_ksa", "ORD-KSA-1", "01037771603")
    assert res["blockedReason"] == "VALUE_LIMIT"
    assert res["limit"] == 500.0
    assert res["currency"] == "SAR"
    assert "ر.س" in res["error"]

    # Within company limit (400 <= 500) but hits company daily cap (2)
    session2 = _FakeSession(order=_order(total=400.0), today_count=2, company=company)
    res2 = await OrderRepository(session2).cancel_order("c_ksa", "ORD-KSA-2", "01037771603")
    assert res2["blockedReason"] == "DAILY_LIMIT"
    assert res2["limit"] == 2


@pytest.mark.asyncio
async def test_blocks_non_turbo_shipped_order_via_generic_tracking_number():
    session = _FakeSession(order=_order(trackingNumber="BOSTA-882199", turboTrackingNumber=None))
    res = await OrderRepository(session).cancel_order("c_bosta", "ORD-B1", "01037771603")
    assert res["blockedReason"] == "ALREADY_SHIPPED"
    assert "BOSTA-882199" in res["error"]


@pytest.mark.asyncio
async def test_zero_company_cancel_limit_disables_auto_cancel():
    company_zero_val = SimpleNamespace(
        currency="EGP",
        settings='{"shipping_agent_threads":{"cancelMaxTotal":0}}',
    )
    res1 = await OrderRepository(_FakeSession(order=_order(total=50.0), company=company_zero_val)).cancel_order(
        "c_no_cancel", "ORD-Z1", "01037771603"
    )
    assert res1["success"] is False
    assert res1["blockedReason"] == "VALUE_LIMIT"
    assert res1["limit"] == 0.0

    company_zero_daily = SimpleNamespace(
        currency="EGP",
        settings='{"shipping_agent_threads":{"cancelDailyLimit":0}}',
    )
    res2 = await OrderRepository(_FakeSession(order=_order(total=50.0), today_count=0, company=company_zero_daily)).cancel_order(
        "c_no_cancel_2", "ORD-Z2", "01037771603"
    )
    assert res2["success"] is False
    assert res2["blockedReason"] == "DAILY_LIMIT"
    assert res2["limit"] == 0
