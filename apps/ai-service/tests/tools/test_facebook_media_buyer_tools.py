"""Behavior tests for the Media Buyer tools (mocked DB session, no network)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import pytest

from src.tools.definitions import facebook_ads as fb


class _Row:
    def __init__(self, data: dict[str, Any]):
        self._mapping = dict(data)
        for k, v in data.items():
            setattr(self, k, v)


class _Result:
    def __init__(self, rows: list[Any]):
        self._rows = list(rows)

    def first(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


class _FakeSession:
    def __init__(self, handler):
        self._handler = handler

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def execute(self, stmt, params=None):
        return self._handler(str(stmt), params or {})


def _wire_session(monkeypatch, handler):
    monkeypatch.setattr("src.db.session.async_session", lambda: _FakeSession(handler))


@pytest.mark.asyncio
async def test_attribution_report_period_tokens_and_format(monkeypatch):
    orders = [
        _Row({
            "orderNumber": "1001",
            "status": "DELIVERED",
            "total": 500.0,
            "metadata": {"attribution": {"source": "facebook", "campaignName": "حملة كوتشي"}},
            "createdAt": datetime.now(timezone.utc),
        }),
        _Row({
            "orderNumber": "1002",
            "status": "PENDING",
            "total": 300.0,
            "metadata": '{"attribution": {"utm_source": "instagram", "utm_campaign": "حملة كوتشي"}}',
            "createdAt": datetime.now(timezone.utc),
        }),
        _Row({
            "orderNumber": "1003",
            "status": "DELIVERED",
            "total": 700.0,
            "metadata": {"attribution": {"source": "facebook", "campaignName": "حملة أخرى"}},
            "createdAt": datetime.now(timezone.utc),
        }),
    ]

    def handler(sql: str, params: dict[str, Any]):
        assert "FROM public.orders" in sql
        return _Result(orders)

    _wire_session(monkeypatch, handler)
    res = await fb.orders_campaign_attribution_report(
        fb.OrdersCampaignAttributionInput(period="week", company_id="c1")
    )
    assert res["success"] is True
    assert res["period_days"] == 7
    assert res["summary"]["total_orders"] == 3
    assert res["summary"]["total_revenue"] == 1500.0
    assert res["summary"]["delivered_orders"] == 2
    assert res["by_campaign"][0]["campaign_name"] == "حملة كوتشي"
    assert res["by_campaign"][0]["orders_count"] == 2
    assert res["by_campaign"][0]["revenue"] == 800.0

    formatted = fb._format_orders_campaign_attribution_report({"success": True, **res})
    assert "3 طلب" in formatted
    assert "1500.0" in formatted
    assert "حملة كوتشي" in formatted


@pytest.mark.asyncio
async def test_get_decision_exposes_freshness_and_real_roas(monkeypatch):
    now = datetime.now(timezone.utc)
    stale_sync = now - timedelta(hours=72)
    orders = [
        _Row({
            "orderNumber": "2001",
            "status": "DELIVERED",
            "total": 500.0,
            "metadata": {"attribution": {"source": "facebook", "campaignName": "حملة كوتشي"}},
            "createdAt": now,
        }),
        _Row({
            "orderNumber": "2002",
            "status": "PENDING",
            "total": 300.0,
            "metadata": {"attribution": {"source": "facebook", "campaignName": "حملة كوتشي"}},
            "createdAt": now,
        }),
    ]

    def handler(sql: str, params: dict[str, Any]):
        if "MAX(i.date)" in sql:
            return _Result([_Row({"latest_date": stale_sync, "latest_synced": stale_sync})])
        if "FROM public.companies" in sql:
            return _Result([_Row({"currency": "EGP", "name": "كوتشي", "price": 500.0, "cost": 200.0})])
        if "COUNT(id) AS total_orders" in sql:
            return _Result([_Row({"total_orders": 20, "delivered_orders": 14, "cancelled_orders": 3})])
        if "FROM public.orders" in sql:
            return _Result(orders)
        if "FROM public.facebook_campaigns" in sql:
            return _Result([
                _Row({
                    "id": "row_c1",
                    "facebookCampaignId": "cmp_1",
                    "name": "حملة كوتشي",
                    "status": "ACTIVE",
                    "budgetType": "DAILY",
                    "budgetAmount": 300.0,
                    "createdAt": now,
                    "total_spend": 200.0,
                    "total_impressions": 5000,
                    "total_clicks": 100,
                    "total_purchases": 4,
                    "total_revenue": 1000.0,
                    "avg_ctr": 0.02,
                    "ads_count": 1,
                })
            ])
        if "FROM public.facebook_ads a" in sql:
            return _Result([])
        raise AssertionError(f"Unexpected SQL: {sql[:120]}")

    _wire_session(monkeypatch, handler)

    async def _fake_distill(**kwargs):
        return {"success": False}

    from src.skills.learner import autonomous_skill_learner

    monkeypatch.setattr(autonomous_skill_learner, "distill_ad_performance", _fake_distill)

    res = await fb.facebook_ad_get_decision(
        fb.FacebookAdGetDecisionInput(company_id="c1", status="ACTIVE", limit=10)
    )
    assert res["success"] is True
    assert res["data_freshness"]["stale"] is True
    assert res["data_freshness"]["latest_insight_synced_at"] == stale_sync.isoformat()
    assert res["store_attribution"]["total_orders"] == 2
    assert res["store_attribution"]["total_revenue"] == 800.0
    assert res["store_attribution"]["delivered_revenue"] == 500.0
    assert res["store_attribution"]["matched_campaigns_count"] == 1

    camp = res["campaigns"][0]
    assert camp["store_orders"] == 2
    assert camp["store_revenue"] == 800.0
    assert camp["store_delivered_revenue"] == 500.0
    assert camp["real_roas"] == 4.0
    assert camp["net_roas"] == 2.5
    assert res["metrics"]["real_roas"] == 4.0
    assert res["metrics"]["net_roas"] == 2.5

    formatted = fb._format_facebook_ad_get_decision(res)
    assert "ROAS المتجر: 4.0x" in formatted
    assert "Insights" in formatted


@pytest.mark.asyncio
async def test_get_decision_fresh_data_not_stale(monkeypatch):
    now = datetime.now(timezone.utc)

    def handler(sql: str, params: dict[str, Any]):
        if "MAX(i.date)" in sql:
            return _Result([_Row({"latest_date": now, "latest_synced": now})])
        if "FROM public.companies" in sql:
            return _Result([_Row({"currency": "EGP", "name": "منتج", "price": 500.0, "cost": 200.0})])
        if "COUNT(id) AS total_orders" in sql:
            return _Result([_Row({"total_orders": 12, "delivered_orders": 10, "cancelled_orders": 1})])
        if "FROM public.orders" in sql:
            return _Result([])
        if "FROM public.facebook_campaigns" in sql:
            return _Result([
                _Row({
                    "id": "row_c2",
                    "facebookCampaignId": "cmp_2",
                    "name": "حملة أخرى",
                    "status": "ACTIVE",
                    "budgetType": "DAILY",
                    "budgetAmount": 150.0,
                    "createdAt": now,
                    "total_spend": 100.0,
                    "total_impressions": 3000,
                    "total_clicks": 60,
                    "total_purchases": 2,
                    "total_revenue": 500.0,
                    "avg_ctr": 0.02,
                    "ads_count": 1,
                })
            ])
        if "FROM public.facebook_ads a" in sql:
            return _Result([])
        raise AssertionError(f"Unexpected SQL: {sql[:120]}")

    _wire_session(monkeypatch, handler)

    async def _fake_distill(**kwargs):
        return {"success": False}

    from src.skills.learner import autonomous_skill_learner

    monkeypatch.setattr(autonomous_skill_learner, "distill_ad_performance", _fake_distill)

    res = await fb.facebook_ad_get_decision(
        fb.FacebookAdGetDecisionInput(company_id="c1", status="ACTIVE", limit=10)
    )
    assert res["data_freshness"]["stale"] is False
    assert res["campaigns"][0]["real_roas"] == 0.0
    assert res["store_attribution"]["total_orders"] == 0
