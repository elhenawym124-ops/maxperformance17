"""Behavior tests for the Media Buyer tools (mocked DB session, no network)."""
from __future__ import annotations

import json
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

    def mappings(self):
        return self


class _FakeSession:
    def __init__(self, handler):
        self._handler = handler

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def execute(self, stmt, params=None):
        return self._handler(str(stmt), params or {})

    async def commit(self):
        return None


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
        if "SELECT settings FROM public.facebook_ad_accounts" in sql:
            return _Result([])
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
        if "SELECT settings FROM public.facebook_ad_accounts" in sql:
            return _Result([])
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


@pytest.mark.asyncio
async def test_schedule_review_creates_daily_schedule(monkeypatch):
    now = datetime.now(timezone.utc)
    captured: dict[str, Any] = {}

    def handler(sql: str, params: dict[str, Any]):
        if "SELECT id FROM ai.agents" in sql:
            captured["agent_query"] = params
            return _Result([("agent_mb_1",)])
        if "INSERT INTO ai_agent_schedules" in sql:
            captured["insert"] = params
            return _Result([_Row({
                "id": params["id"],
                "agentId": params["agent_id"],
                "taskType": "MEDIA_BUYER",
                "scheduleType": params["sched_type"],
                "targetTime": params["target_time"],
                "intervalMinutes": params["interval_min"],
                "timezone": params["tz_name"],
                "enabled": params["enabled"],
                "nextRunAt": now,
            })])
        raise AssertionError(f"Unexpected SQL: {sql[:120]}")

    _wire_session(monkeypatch, handler)
    res = await fb.facebook_ad_schedule_review(
        fb.FacebookAdScheduleReviewInput(company_id="c1", schedule_type="DAILY", target_time="09:00")
    )
    assert res["success"] is True
    assert res["action"] == "UPSERT"
    assert res["schedule"]["taskType"] == "MEDIA_BUYER"
    assert res["schedule"]["targetTime"] == "09:00"
    assert res["schedule"]["agentId"] == "agent_mb_1"
    assert res["schedule"]["enabled"] is True
    assert res["schedule"]["nextRunAt"] == now.isoformat()
    assert captured["agent_query"] == {"cid": "c1"}
    ctx = json.loads(captured["insert"]["ctx"])
    assert ctx["source"] == "facebook_ad_schedule_review"
    assert ctx["channel"] == "dashboard"
    assert "get_decision" in ctx["instruction"]
    assert "campaign_attribution_report" in ctx["instruction"]

    formatted = fb._format_facebook_ad_schedule_review({"success": True, **res})
    assert "يومياً الساعة 09:00" in formatted
    assert res["schedule"]["id"] in formatted


@pytest.mark.asyncio
async def test_schedule_review_updates_existing_and_validates(monkeypatch):
    custom = "راجع حملات الأسبوع وقارنها بالشهر اللي فات"

    def handler(sql: str, params: dict[str, Any]):
        if "SELECT id FROM ai.agents" in sql:
            return _Result([("agent_mb_1",)])
        if "UPDATE ai_agent_schedules" in sql:
            assert params["sid"] == "sched_existing"
            assert json.loads(params["ctx"])["instruction"] == custom
            return _Result([_Row({
                "id": "sched_existing",
                "agentId": "agent_mb_1",
                "taskType": "MEDIA_BUYER",
                "scheduleType": "INTERVAL",
                "targetTime": None,
                "intervalMinutes": params["interval_min"],
                "timezone": "Africa/Cairo",
                "enabled": False,
                "nextRunAt": datetime.now(timezone.utc),
            })])
        raise AssertionError(f"Unexpected SQL: {sql[:120]}")

    _wire_session(monkeypatch, handler)
    res = await fb.facebook_ad_schedule_review(
        fb.FacebookAdScheduleReviewInput(
            company_id="c1",
            schedule_id="sched_existing",
            schedule_type="INTERVAL",
            interval_minutes=5,  # clamped to 15
            enabled=False,
            prompt_instruction=custom,
        )
    )
    assert res["success"] is True
    assert res["action"] == "UPDATE"
    assert res["schedule"]["intervalMinutes"] == 15

    # Invalid time is rejected before any DB call.
    bad = await fb.facebook_ad_schedule_review(
        fb.FacebookAdScheduleReviewInput(company_id="c1", schedule_type="DAILY", target_time="25:99")
    )
    assert bad["success"] is False
    assert bad["error"] == "INVALID_TARGET_TIME_HH_MM"

    # Missing MEDIA_BUYER agent is reported clearly.
    def no_agent_handler(sql: str, params: dict[str, Any]):
        if "SELECT id FROM ai.agents" in sql:
            return _Result([])
        raise AssertionError(f"Unexpected SQL: {sql[:120]}")

    _wire_session(monkeypatch, no_agent_handler)
    none_res = await fb.facebook_ad_schedule_review(
        fb.FacebookAdScheduleReviewInput(company_id="c1")
    )
    assert none_res["success"] is False
    assert none_res["error"] == "NO_ACTIVE_MEDIA_BUYER_AGENT"
    assert "مفيش وكيل إعلانات" in fb._format_facebook_ad_schedule_review(none_res)


@pytest.mark.asyncio
async def test_agent_does_not_read_ad_accounts_the_company_hid(monkeypatch):
    seen: list[str] = []

    class _Recording(_FakeSession):
        async def execute(self, stmt, params=None):
            assert "true" not in stmt._bindparams
            seen.append(str(stmt))
            return _Result([])

    monkeypatch.setattr("src.db.session.async_session", lambda: _Recording(None))
    await fb.facebook_ad_get_decision(fb.FacebookAdGetDecisionInput(company_id="c1", status="ACTIVE", limit=10))
    await fb.facebook_ad_account_info(fb.FacebookAdAccountInfoInput(company_id="c1"))

    reads = [
        sql
        for sql in seen
        if "SUM(i.spend)" in sql or "facebook_ad_accounts a" in sql or "public.facebook_campaigns c WHERE" in sql
    ]
    # Campaigns and ads, each again without the status filter, then the accounts and the pixel.
    assert len(reads) == 6
    for sql in reads:
        assert """.settings, '') LIKE '%"hidden":true%'""" in sql


def _judge(**over: Any) -> dict[str, Any]:
    """A campaign that spent 1000 and brought 8 purchases worth 8000, for a product sold at 1000 that costs 400."""
    item: dict[str, Any] = {
        "item_type": "CAMPAIGN", "item_id": "1", "name": "حملة", "status": "ACTIVE", "currency": "EGP",
        "spend": 1000.0, "impressions": 10000, "clicks": 200, "purchases": 8, "revenue": 8000.0,
        "price": 1000.0, "cost": 400.0,
    }
    return fb._evaluate_performance_item(**{**item, **over})


@pytest.mark.parametrize(
    ("over", "decision"),
    [
        ({}, "SCALE"),
        # The store's own orders for the campaign do not cover the product's cost.
        ({"store_sales": 1, "store_sales_revenue": 1000.0}, "RISKY_SCALE"),
        ({"decided_orders": 20, "delivery_rate": 0.4, "cancellation_rate": 0.6}, "RISKY_SCALE"),
        ({"cost": 1200.0}, "FIX_OFFER"),
        ({"purchases": 0, "revenue": 0.0, "spend": 1600.0}, "KILL"),
        # Sales the pixel missed: never KILL, neither the campaign nor its ad.
        ({"purchases": 0, "revenue": 0.0, "spend": 1600.0, "store_sales": 5, "store_sales_revenue": 5000.0}, "WATCH"),
        ({"item_type": "AD", "purchases": 0, "revenue": 0.0, "spend": 1600.0, "untracked_sales": 5}, "WATCH"),
        # A price in pounds is no limit for spend in dollars.
        ({"purchases": 0, "revenue": 0.0, "spend": 1600.0, "clicks": 30, "currency": "USD", "same_currency": False}, "FIX_CREATIVE"),
        ({"purchases": 0, "revenue": 0.0, "spend": 500.0, "clicks": 90}, "FIX_CREATIVE"),
        ({"purchases": 0, "revenue": 0.0, "spend": 500.0, "clicks": 110}, "FIX_LANDING"),
        ({"spend": 0.0, "impressions": 0, "purchases": 0, "revenue": 0.0, "synced": False}, "NO_DATA"),
        ({"spend": 0.0, "impressions": 0, "purchases": 0, "revenue": 0.0}, "NO_SPEND"),
    ],
)
def test_decision_rules(over, decision):
    assert _judge(**over)["decision"] == decision


def test_click_rate_comes_from_the_counts_and_an_unknown_cost_is_said():
    assert _judge()["ctr"] == "2.0%"
    assert _judge()["breakeven_roas"] == "1.67x"
    guess = _judge(price=None, cost=None)
    assert guess["economics"] == "estimated"
    assert "تقديري" in guess["analysis"]


def test_store_orders_match_by_id_or_whole_name():
    named = {"حملة كوتشي": {"orders_count": 4}}
    assert fb._match_store_campaign(named, "حملة كوتشي - زاوية 1")["orders_count"] == 4
    assert fb._match_store_campaign(named, "حملة كوتشي 2") is None
    assert fb._match_store_campaign(named, "حملة كوتشي", {"orders_count": 9})["orders_count"] == 9
    assert fb._match_store_campaign({}, "أي حملة", {"orders_count": 1})["orders_count"] == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("settings", "reason"),
    [('{"syncProblem": {"reason": "LOGIN_EXPIRED"}}', "LOGIN_EXPIRED"), ('{"insightsSyncedAt": "x"}', None), (None, None)],
)
async def test_an_account_that_cannot_be_read_is_said_before_suggesting_ads(monkeypatch, settings, reason):
    def handler(sql: str, params: dict[str, Any]):
        if "SELECT settings FROM public.facebook_ad_accounts" in sql:
            return _Result([_Row({"settings": settings})])
        if "FROM public.companies" in sql:
            return _Result([_Row({"currency": "EGP", "name": "كوتشي", "price": 500.0})])
        return _Result([])

    _wire_session(monkeypatch, handler)
    res = await fb.facebook_ad_get_decision(fb.FacebookAdGetDecisionInput(company_id="c1"))
    problem = res["data_freshness"]["sync_problem"]
    assert (problem or {}).get("reason") == reason
    assert ("إعادة الربط" in res["message"]) is (reason is not None)
    assert ("كوتشي" in res["message"]) is (reason is None)
