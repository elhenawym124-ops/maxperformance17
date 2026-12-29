"""Behavior tests for the Media Buyer tools (mocked DB session, no network)."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any

from types import SimpleNamespace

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
async def test_schedule_review_meta_updates_focus_uses_distinct_task_type(monkeypatch):
    now = datetime.now(timezone.utc)
    captured: dict[str, Any] = {}

    def handler(sql: str, params: dict[str, Any]):
        if "SELECT id FROM ai.agents" in sql:
            return _Result([("agent_mb_1",)])
        if "INSERT INTO ai_agent_schedules" in sql:
            captured["insert"] = params
            return _Result([_Row({
                "id": params["id"],
                "agentId": params["agent_id"],
                "taskType": params["task_type"],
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
        fb.FacebookAdScheduleReviewInput(
            company_id="c1",
            schedule_type="DAILY",
            target_time="10:00",
            focus="META_UPDATES",
        )
    )
    assert res["success"] is True
    assert res["schedule"]["taskType"] == "MEDIA_BUYER_META_UPDATES"
    assert res["schedule"]["id"].startswith("mb_meta_")
    ctx = json.loads(captured["insert"]["ctx"])
    assert ctx["focus"] == "META_UPDATES"
    assert "developers.facebook.com" in ctx["instruction"]
    formatted = fb._format_facebook_ad_schedule_review({"success": True, **res})
    assert "ملخص تحديثات Meta الرسمية" in formatted


@pytest.mark.asyncio
async def test_schedule_review_supports_weekly_cadence(monkeypatch):
    now = datetime.now(timezone.utc)
    captured: dict[str, Any] = {}

    def handler(sql: str, params: dict[str, Any]):
        if "SELECT id FROM ai.agents" in sql:
            return _Result([("agent_mb_1",)])
        if "INSERT INTO ai_agent_schedules" in sql:
            captured["insert"] = params
            return _Result([_Row({
                "id": params["id"],
                "agentId": params["agent_id"],
                "taskType": params["task_type"],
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
        fb.FacebookAdScheduleReviewInput(
            company_id="c1",
            schedule_type="WEEKLY",
            day_of_week="SUNDAY",
            target_time="09:30",
            focus="META_UPDATES",
        )
    )
    assert res["success"] is True
    assert res["schedule"]["scheduleType"] == "WEEKLY"
    assert res["schedule"]["dayOfWeek"] == "SUNDAY"
    assert res["schedule"]["taskType"] == "MEDIA_BUYER_META_UPDATES"
    assert captured["insert"]["sched_type"] == "WEEKLY"
    assert captured["insert"]["target_time"] == "09:30"
    ctx = json.loads(captured["insert"]["ctx"])
    assert ctx["dayOfWeek"] == "SUNDAY"
    formatted = fb._format_facebook_ad_schedule_review({"success": True, **res})
    assert "أسبوعياً" in formatted
    assert "الأحد" in formatted
    assert "09:30" in formatted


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


@pytest.mark.asyncio
async def test_facebook_ad_accounts_discover_splits_saved_and_unsaved(monkeypatch):
    class _FakeBackend:
        async def get_facebook_remote_ad_accounts(self, company_id: str, refresh: bool = True):
            assert company_id == "c_swan"
            assert refresh is True
            return {
                "success": True,
                "data": [
                    {"id": "act_1655883795917522", "account_id": "1655883795917522", "name": "swan-2", "currency": "EGP", "isSaved": False, "isActive": False},
                    {"id": "act_872582202020900", "account_id": "872582202020900", "name": "swan-4", "currency": "EGP", "isSaved": True, "isActive": True},
                ],
            }

        async def get_facebook_business_managers(self, company_id: str, business_id=None, ad_account_id=None):
            return {
                "success": True,
                "businesses": [{"id": "bm_1", "name": "Swan BM"}],
                "adAccountUsers": {"adAccountId": ad_account_id, "users": []},
            }

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())

    res = await fb.facebook_ad_accounts_discover(
        fb.FacebookAdAccountsDiscoverInput(
            company_id="c_swan",
            search="swan",
            ad_account_id="act_1655883795917522",
        )
    )
    assert res["success"] is True
    assert res["total_remote_accounts"] == 2
    assert res["saved_accounts_count"] == 1
    assert res["unsaved_accounts_count"] == 1
    assert res["unsaved_accounts"][0]["account_id"] == "act_1655883795917522"
    assert res["business_managers_count"] == 1


@pytest.mark.asyncio
async def test_facebook_ad_account_connect_requires_approval_and_calls_backend(monkeypatch):
    from src.tools.registry import WRITE_TOOL_NAMES
    from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS

    assert "facebook_ad_account_connect" in WRITE_TOOL_NAMES
    assert "facebook_ad_account_connect" in MERCHANT_OPS_ONLY_TOOLS
    assert fb.facebook_ad_account_connect_tool.approval_mode == "always_require"

    captured: dict[str, Any] = {}

    class _FakeBackend:
        async def save_facebook_ad_account(self, **kwargs):
            captured.update(kwargs)
            return {"success": True, "data": {"accountId": "1655883795917522", "name": "swan-2", "isActive": True}}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())

    res = await fb.facebook_ad_account_connect(
        fb.FacebookAdAccountConnectInput(company_id="c_swan", account_id="act_1655883795917522")
    )
    assert res["success"] is True
    assert captured["account_id"] == "act_1655883795917522"


def _bulk_row(meta_id, name=None, account="swan-2", on_active=True):
    return SimpleNamespace(id=f"local-{meta_id}", meta_id=meta_id, name=name or f"حملة {meta_id}", account_name=account, on_active=on_active)


def _bulk_rows(monkeypatch, *rows):
    class _Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_exc):
            return False

        async def execute(self, _sql, _params):
            return SimpleNamespace(fetchall=lambda: list(rows))

    monkeypatch.setattr(fb._db_mod, "async_session", lambda: _Session())


def _bulk_backend(monkeypatch, answer):
    calls = []

    class _Backend:
        async def bulk_update_facebook_ads_status(self, **kwargs):
            calls.append(kwargs)
            if isinstance(answer, Exception):
                raise answer
            return answer

        bulk_update_facebook_ads_budget = bulk_update_facebook_ads_status

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _Backend())
    return calls


def _pause(*ids):
    return fb.FacebookAdBulkActionInput(company_id="c_swan", action="pause", ids=list(ids))


@pytest.mark.asyncio
async def test_bulk_action_touches_nothing_when_one_campaign_is_on_another_account(monkeypatch):
    """Swan, 2026-12-29: a list called "swan-2" also held campaigns of other brands."""
    calls = _bulk_backend(monkeypatch, {"success": True})
    _bulk_rows(monkeypatch, _bulk_row("1"), _bulk_row("2", account="sola", on_active=False))
    budget = fb.FacebookAdBulkActionInput(
        company_id="c_swan", action="update_budget", budget_updates=[{"id": "1", "daily_budget": 300}, {"id": "2", "daily_budget": 300}]
    )
    for request in (_pause("1", "2"), budget):
        res = await fb.facebook_ad_bulk_action(request)
        assert res["success"] is False
        assert "sola (1: 2)" in res["error"] and "ما اتغيرش أي حاجة" in res["error"]
    missing = await fb.facebook_ad_bulk_action(_pause("1", "999"))
    assert missing["success"] is False and "999" in missing["error"]
    assert calls == []


@pytest.mark.asyncio
async def test_bulk_action_touches_nothing_when_the_accounts_cannot_be_read(monkeypatch):
    calls = _bulk_backend(monkeypatch, {"success": True})
    monkeypatch.setattr(fb._db_mod, "async_session", None)
    assert (await fb.facebook_ad_bulk_action(_pause("1")))["success"] is False
    assert calls == []


@pytest.mark.asyncio
async def test_bulk_action_names_what_changed_and_what_did_not(monkeypatch):
    """The platform says success=false when any item fails; that hid 24 paused campaigns."""
    _bulk_rows(monkeypatch, _bulk_row("1", "\u200fكتالوج\u200e"), _bulk_row("2", "بوت"))
    refused = {"id": "2", "success": False, "error": {"error": {"message": "Permission denied"}}}
    _bulk_backend(monkeypatch, {"success": False, "updatedCount": 1, "failedCount": 1, "results": [{"id": "1", "success": True}, refused]})
    res = await fb.facebook_ad_bulk_action(_pause("1", "2"))
    assert (res["success"], res["partial"], res["updated_count"], res["failed_count"]) == (True, True, 1, 1)
    assert "error" not in res
    assert res["message"] == (
        "اتوقف 1 من 2 حملة على حساب swan-2. ما اتنفذش على 1: «بوت» (Permission denied). اللي اتنفذ: «كتالوج»."
    )

    _bulk_backend(monkeypatch, {"success": False, "results": [refused]})
    none_done = await fb.facebook_ad_bulk_action(_pause("2"))
    assert none_done["success"] is False and none_done["partial"] is False
    assert "Permission denied" in none_done["error"]


@pytest.mark.asyncio
async def test_bulk_action_never_says_nothing_happened_when_the_answer_is_lost(monkeypatch):
    from src.tools.backend_client import BackendAPIError

    _bulk_rows(monkeypatch, _bulk_row("1"))
    for lost in (BackendAPIError("تعذر إكمال الاتصال", status_code=503), TimeoutError()):
        _bulk_backend(monkeypatch, lost)
        assert (await fb.facebook_ad_bulk_action(_pause("1")))["error"] == fb._BULK_NO_ANSWER
    _bulk_backend(monkeypatch, BackendAPIError("هذا الحساب غير متاح", status_code=403))
    assert (await fb.facebook_ad_bulk_action(_pause("1")))["error"] == "هذا الحساب غير متاح"


@pytest.mark.asyncio
async def test_bulk_plan_says_in_words_what_the_card_will_run(monkeypatch):
    _bulk_rows(monkeypatch, _bulk_row("1", "كتالوج"), _bulk_row("2", "بوت"))
    plan = await fb.plan_bulk_action({"company_id": "c_swan", "action": "pause", "ids": ["1", "2", "1"]})
    assert plan == {"success": True, "summary": "إيقاف 2 حملة على حساب swan-2: «كتالوج»، «بوت»"}
    budget = await fb.plan_bulk_action(
        {"company_id": "c_swan", "action": "update_budget", "budget_updates": [{"id": "2", "daily_budget": 300}]}
    )
    assert budget["summary"] == "تعديل ميزانية 1 حملة على حساب swan-2: «بوت» إلى 300 في اليوم"
    assert (await fb.plan_bulk_action({"company_id": "c_swan", "action": "pause"}))["success"] is False


@pytest.mark.asyncio
async def test_facebook_ad_bulk_action_guards_and_execution(monkeypatch):
    from src.tools.registry import WRITE_TOOL_NAMES
    from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS

    assert "facebook_ad_bulk_action" in WRITE_TOOL_NAMES
    assert "facebook_ad_bulk_action" in MERCHANT_OPS_ONLY_TOOLS
    assert fb.facebook_ad_bulk_action_tool.approval_mode == "always_require"

    class _FakeBackend:
        async def bulk_update_facebook_ads_status(self, company_id, entity_type, ids, status):
            return {"success": True, "updatedCount": len(ids), "failedCount": 0, "results": [{"id": i, "success": True} for i in ids]}

        async def bulk_update_facebook_ads_budget(self, company_id, entity_type, items, allow_high_jump=False):
            return {"success": True, "updatedCount": len(items), "failedCount": 0, "results": [{"id": x["id"], "success": True} for x in items]}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())
    _bulk_rows(monkeypatch, _bulk_row("120201"), _bulk_row("120202"), _bulk_row("adset_1"))

    pause_res = await fb.facebook_ad_bulk_action(
        fb.FacebookAdBulkActionInput(
            company_id="c_swan",
            action="pause",
            entity_type="campaign",
            ids=["120201", "120202"],
        )
    )
    assert pause_res["success"] is True
    assert pause_res["updated_count"] == 2
    assert pause_res["audit_logged"] is True

    # Safety ceiling (>10,000 EGP) rejected before hitting backend
    over_cap = await fb.facebook_ad_bulk_action(
        fb.FacebookAdBulkActionInput(
            company_id="c_swan",
            action="update_budget",
            entity_type="campaign",
            budget_updates=[fb.BulkBudgetItemInput(id="120201", daily_budget=15000)],
        )
    )
    assert over_cap["success"] is False
    assert "10,000" in over_cap["error"]

    ok_budget = await fb.facebook_ad_bulk_action(
        fb.FacebookAdBulkActionInput(
            company_id="c_swan",
            action="update_budget",
            entity_type="adset",
            budget_updates=[fb.BulkBudgetItemInput(id="adset_1", daily_budget=500)],
        )
    )
    assert ok_budget["success"] is True
    assert ok_budget["updated_count"] == 1


@pytest.mark.asyncio
async def test_store_profit_analytics_reads_backend(monkeypatch):
    class _FakeBackend:
        async def get_store_profit_analytics(self, company_id, start_date=None, end_date=None):
            return {"success": True, "data": {"totalRevenue": 50000, "netProfit": 18000}}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())
    res = await fb.store_profit_analytics(fb.StoreProfitAnalyticsInput(company_id="c_swan", start_date="2026-12-01"))
    assert res["success"] is True
    assert res["data"]["netProfit"] == 18000


@pytest.mark.asyncio
async def test_create_full_draft_supports_video_url(monkeypatch):
    inserted_drafts: list[dict[str, Any]] = []

    def handler(sql: str, params: dict[str, Any]):
        if "FROM public.products" in sql:
            return _Result([])
        if "INSERT INTO public.facebook_ads_ai_drafts" in sql:
            inserted_drafts.append(params)
        return _Result([])

    _wire_session(monkeypatch, handler)
    res = await fb.facebook_ad_create_full_draft(
        fb.FacebookAdCreateFullDraftInput(
            company_id="c_swan",
            product_url="https://swan.maxp.online/product/heels-1",
            ad_account_id="act_123",
            page_id="page_1",
            pixel_id="pix_1",
            angles=[
                fb.AdAngleDraft(
                    angle="video_reels",
                    campaign_name="Swan Video",
                    adset_name="Reels EG",
                    ad_name="Heels Video Ad",
                    primary_text="أشيك هيلز مريح ليكي",
                    headline="اطلبي دلوقتي",
                    video_url="https://swan.maxp.online/uploads/video_studio/demo.mp4",
                )
            ],
        )
    )
    assert res["success"] is True
    assert len(inserted_drafts) == 1
    payload = json.loads(inserted_drafts[0]["createFullAdData"])
    assert payload["creativeType"] == "SINGLE_VIDEO"
    assert payload["videoUrl"] == "https://swan.maxp.online/uploads/video_studio/demo.mp4"


@pytest.mark.asyncio
async def test_facebook_ad_sync_and_connection_health_tools(monkeypatch):
    class _FakeBackend:
        async def sync_facebook_ad_account(self, company_id, ad_account_id=None, include_structure=True):
            assert company_id == "c_swan"
            assert ad_account_id == "act_1655883795917522"
            return {
                "success": True,
                "data": [{"id": "c1"}, {"id": "c2"}],
                "meta": {
                    "adAccount": {"accountId": "1655883795917522", "name": "swan-2"},
                    "syncedAdSets": 5,
                    "syncedAds": 11,
                    "insights": {"success": True, "saved": 30, "since": "2026-11-28", "until": "2026-12-27"},
                    "structureSyncWarnings": [],
                },
                "message": "Synced 2 campaigns from Facebook",
            }

        async def get_facebook_ads_connection_health(self, company_id):
            assert company_id == "c_swan"
            return {
                "success": True,
                "data": {
                    "connected": True,
                    "permissions": {"ok": True, "missingRequired": []},
                    "accounts": {"totalRemote": 44, "totalSaved": 24, "unsavedCount": 1},
                    "businessManagers": {"count": 25},
                    "alerts": [{"code": "UNSAVED_AD_ACCOUNTS", "severity": "low"}],
                },
            }

        async def save_facebook_ad_account(self, **kwargs):
            return {
                "success": True,
                "data": {"accountId": "1655883795917522", "name": "swan-2"},
                "sync": {"synced": True, "campaignsCount": 14, "adSetsCount": 20, "adsCount": 40, "insightsSaved": 120},
            }

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())

    sync_res = await fb.facebook_ad_sync(
        fb.FacebookAdSyncInput(company_id="c_swan", ad_account_id="act_1655883795917522")
    )
    assert sync_res["success"] is True
    assert sync_res["campaigns_count"] == 2
    assert sync_res["ad_sets_count"] == 5
    assert sync_res["ads_count"] == 11
    assert sync_res["insights_saved"] == 30

    health_res = await fb.facebook_ad_connection_health(
        fb.FacebookAdConnectionHealthInput(company_id="c_swan")
    )
    assert health_res["success"] is True
    assert health_res["health"]["businessManagers"]["count"] == 25
    assert health_res["health"]["accounts"]["unsavedCount"] == 1

    conn_res = await fb.facebook_ad_account_connect(
        fb.FacebookAdAccountConnectInput(company_id="c_swan", account_id="act_1655883795917522")
    )
    assert conn_res["success"] is True
    assert "14 حملة" in conn_res["message"]


@pytest.mark.asyncio
async def test_facebook_ad_account_info_enriches_prepaid_and_postpaid_billing(monkeypatch):
    def handler(sql: str, params: dict[str, Any]):
        if "FROM public.facebook_ad_accounts a" in sql:
            return _Result([
                _Row({
                    "id": "rec_pre",
                    "accountId": "2165645534320632",
                    "name": "Max-P Prepaid",
                    "currency": "EGP",
                    "timezone": "Africa/Cairo",
                    "isActive": True,
                    "campaigns_count": 3,
                }),
                _Row({
                    "id": "rec_post",
                    "accountId": "1655883795917522",
                    "name": "swan-2",
                    "currency": "EGP",
                    "timezone": "Africa/Cairo",
                    "isActive": False,
                    "campaigns_count": 14,
                }),
            ])
        return _Result([])

    _wire_session(monkeypatch, handler)

    class _FakeBackend:
        async def get_facebook_remote_ad_accounts(self, company_id: str, refresh: bool = True):
            assert company_id == "c_swan"
            assert refresh is True
            return {
                "success": True,
                "data": [
                    {
                        "id": "act_2165645534320632",
                        "account_id": "2165645534320632",
                        "name": "Max-P Prepaid",
                        "billingHealth": {
                            "accountStatusCode": "1",
                            "accountStatusLabel": "نشط",
                            "isAccountUsable": True,
                            "disableReason": None,
                            "hasFundingSource": True,
                            "fundingSourceType": 20,
                            "fundingSourceDisplay": "الرصيد المتوفر (ج.م. 1,604.04 EGP)",
                            "amountSpent": 795.96,
                            "balance": 0.0,
                            "spendCap": 2400.0,
                            "isPrepaid": True,
                            "prepaidLeft": 1604.04,
                            "capLeft": 1604.04,
                            "warnings": [],
                        },
                    },
                    {
                        "id": "act_1655883795917522",
                        "account_id": "1655883795917522",
                        "name": "swan-2",
                        "billingHealth": {
                            "accountStatusCode": "1",
                            "accountStatusLabel": "نشط",
                            "isAccountUsable": True,
                            "disableReason": None,
                            "hasFundingSource": True,
                            "fundingSourceType": 1,
                            "fundingSourceDisplay": "1",
                            "amountSpent": 276723.71,
                            "balance": 187.93,
                            "spendCap": 0.0,
                            "isPrepaid": False,
                            "prepaidLeft": None,
                            "capLeft": None,
                            "warnings": [],
                        },
                    },
                ],
            }

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())

    res = await fb.facebook_ad_account_info(fb.FacebookAdAccountInfoInput(company_id="c_swan"))
    assert res["success"] is True
    assert res["billing_available"] is True
    assert res["active_account_billing"]["payment_mode"] == "prepaid"
    assert res["active_account_billing"]["prepaid_balance_left"] == 1604.04
    assert res["active_account_billing"]["remaining_balance"] == 1604.04
    assert res["active_account_billing"]["spend_cap"] == 2400.0
    assert res["active_account_billing"]["amount_spent"] == 795.96

    postpaid = res["all_ad_accounts"][1]["billing"]
    assert postpaid["payment_mode"] == "postpaid"
    assert postpaid["prepaid_balance_left"] is None
    assert postpaid["amount_due_to_meta"] == 187.93

    formatted = fb._format_facebook_ad_account_info(res)
    assert "Max-P Prepaid" in formatted
    assert "دفع مقدم (Prepaid)" in formatted
    assert "1604.04" in formatted
    assert "دفع آجل (Postpaid / بطاقة)" in formatted
    assert "187.93" in formatted


@pytest.mark.asyncio
async def test_facebook_ad_account_info_graceful_when_billing_fetch_fails(monkeypatch):
    def handler(sql: str, params: dict[str, Any]):
        if "FROM public.facebook_ad_accounts a" in sql:
            return _Result([
                _Row({
                    "id": "rec_1",
                    "accountId": "1655883795917522",
                    "name": "swan-2",
                    "currency": "EGP",
                    "timezone": "Africa/Cairo",
                    "isActive": True,
                    "campaigns_count": 14,
                }),
            ])
        return _Result([])

    _wire_session(monkeypatch, handler)

    class _FailingBackend:
        async def get_facebook_remote_ad_accounts(self, company_id: str, refresh: bool = True):
            raise RuntimeError("backend timeout")

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FailingBackend())

    res = await fb.facebook_ad_account_info(fb.FacebookAdAccountInfoInput(company_id="c_swan"))
    assert res["success"] is True
    assert res["billing_available"] is False
    assert "backend timeout" in (res["billing_error"] or "")
    assert res["active_ad_account"]["account_id"] == "act_1655883795917522"
    assert "billing" not in res["active_ad_account"]


@pytest.mark.asyncio
async def test_facebook_ad_accounts_discover_includes_billing_health(monkeypatch):
    class _FakeBackend:
        async def get_facebook_remote_ad_accounts(self, company_id: str, refresh: bool = True):
            return {
                "success": True,
                "data": [
                    {
                        "id": "act_1655883795917522",
                        "account_id": "1655883795917522",
                        "name": "swan-2",
                        "currency": "EGP",
                        "isSaved": True,
                        "isActive": True,
                        "billingHealth": {
                            "isPrepaid": False,
                            "prepaidLeft": None,
                            "capLeft": None,
                            "balance": 187.93,
                            "amountSpent": 276723.71,
                            "spendCap": 0,
                            "fundingSourceType": 1,
                            "fundingSourceDisplay": "1",
                            "hasFundingSource": True,
                            "accountStatusCode": "1",
                            "accountStatusLabel": "نشط",
                            "isAccountUsable": True,
                            "disableReason": None,
                            "warnings": [],
                        },
                    }
                ],
            }

        async def get_facebook_business_managers(self, company_id: str, business_id=None, ad_account_id=None):
            return {"success": True, "businesses": []}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())

    res = await fb.facebook_ad_accounts_discover(fb.FacebookAdAccountsDiscoverInput(company_id="c_swan"))
    assert res["success"] is True
    assert res["saved_accounts"][0]["billing"]["payment_mode"] == "postpaid"
    assert res["saved_accounts"][0]["billing"]["amount_due_to_meta"] == 187.93


@pytest.mark.asyncio
async def test_get_decision_supports_today_yesterday_date_range_and_daily_breakdown(monkeypatch):
    from datetime import date as date_cls

    now = datetime.now(timezone.utc)
    seen_calls: list[tuple[str, dict[str, Any]]] = []

    def handler(sql: str, params: dict[str, Any]):
        seen_calls.append((sql, params))
        if "SELECT settings FROM public.facebook_ad_accounts" in sql:
            return _Result([])
        if "MAX(i.date)" in sql:
            return _Result([_Row({"latest_date": now, "latest_synced": now})])
        if "FROM public.companies" in sql:
            return _Result([_Row({"currency": "EGP", "name": "شوز", "price": 600.0, "cost": 250.0})])
        if "COUNT(id) AS total_orders" in sql:
            return _Result([_Row({"total_orders": 15, "delivered_orders": 12, "cancelled_orders": 1})])
        if "FROM public.orders" in sql:
            return _Result([])
        if "FROM public.facebook_campaigns" in sql:
            return _Result([
                _Row({
                    "id": "row_c_today",
                    "facebookCampaignId": "cmp_today",
                    "name": "حملة اليوم",
                    "status": "ACTIVE",
                    "budgetType": "DAILY",
                    "budgetAmount": 400.0,
                    "createdAt": now,
                    "total_spend": 320.0,
                    "total_impressions": 4000,
                    "total_clicks": 100,
                    "total_purchases": 3,
                    "total_revenue": 1800.0,
                    "ads_count": 2,
                })
            ])
        if "FROM public.facebook_ads a" in sql:
            return _Result([])
        if "i.date::date AS day" in sql:
            return _Result([
                _Row({
                    "day": date_cls(2026, 12, 29),
                    "account_currency": "EGP",
                    "spend": 320.0,
                    "impressions": 4000,
                    "clicks": 100,
                    "link_clicks": 85,
                    "purchases": 3,
                    "revenue": 1800.0,
                })
            ])
        raise AssertionError(f"Unexpected SQL: {sql[:120]}")

    _wire_session(monkeypatch, handler)

    res_today = await fb.facebook_ad_get_decision(
        fb.FacebookAdGetDecisionInput(company_id="c_swan", period="today", include_daily=True)
    )
    assert res_today["success"] is True
    assert res_today["period"]["label"] == "today"
    assert res_today["period"]["period_days"] == 1
    assert res_today["period"]["date_from"] == res_today["period"]["date_to"]
    assert res_today["data_freshness"]["period_days"] == 1
    assert res_today["campaigns"][0]["spend"] == 320.0
    assert len(res_today["daily_breakdown"]) == 1
    assert res_today["daily_breakdown"][0]["spend"] == 320.0

    # Verify the campaign SQL received explicit 1-day bounds [today, today+1)
    camp_call = next(p for s, p in seen_calls if "FROM public.facebook_campaigns" in s)
    assert (camp_call["insight_end_excl"] - camp_call["insight_start"]) == timedelta(days=1)

    # Verify explicit date_from / date_to range and invalid range rejection
    res_range = await fb.facebook_ad_get_decision(
        fb.FacebookAdGetDecisionInput(company_id="c_swan", date_from="2026-12-20", date_to="2026-12-22")
    )
    assert res_range["success"] is True
    assert res_range["period"]["period_days"] == 3
    assert res_range["period"]["date_from"] == "2026-12-20"
    assert res_range["period"]["date_to"] == "2026-12-22"

    bad = await fb.facebook_ad_get_decision(
        fb.FacebookAdGetDecisionInput(company_id="c_swan", date_from="2026-12-25", date_to="2026-12-20")
    )
    assert bad["success"] is False


@pytest.mark.asyncio
async def test_facebook_ad_daily_insights_returns_day_by_day_rows_and_excludes_hidden(monkeypatch):
    from datetime import date as date_cls

    now = datetime.now(timezone.utc)
    seen_sql: list[str] = []

    def handler(sql: str, params: dict[str, Any]):
        seen_sql.append(sql)
        if "SELECT currency FROM public.companies" in sql:
            return _Result([_Row({"currency": "EGP"})])
        if "i.date::date AS day" in sql:
            return _Result([
                _Row({
                    "day": date_cls(2026, 12, 29),
                    "entity_local_id": "c1",
                    "entity_meta_id": "cmp_1",
                    "entity_name": "حملة البوت",
                    "entity_status": "ACTIVE",
                    "account_name": "swan-2",
                    "account_meta_id": "act_123",
                    "account_currency": "EGP",
                    "spend": 250.0,
                    "impressions": 3000,
                    "clicks": 75,
                    "link_clicks": 60,
                    "purchases": 2,
                    "revenue": 1400.0,
                }),
                _Row({
                    "day": date_cls(2026, 12, 28),
                    "entity_local_id": "c1",
                    "entity_meta_id": "cmp_1",
                    "entity_name": "حملة البوت",
                    "entity_status": "ACTIVE",
                    "account_name": "swan-2",
                    "account_meta_id": "act_123",
                    "account_currency": "EGP",
                    "spend": 200.0,
                    "impressions": 2500,
                    "clicks": 50,
                    "link_clicks": 40,
                    "purchases": 1,
                    "revenue": 700.0,
                }),
            ])
        if "MAX(i.date)" in sql:
            return _Result([_Row({"latest_date": now, "latest_synced": now})])
        if "SELECT settings FROM public.facebook_ad_accounts" in sql:
            return _Result([])
        raise AssertionError(f"Unexpected SQL: {sql[:120]}")

    _wire_session(monkeypatch, handler)

    res = await fb.facebook_ad_daily_insights(
        fb.FacebookAdDailyInsightsInput(company_id="c_swan", date_from="2026-12-28", date_to="2026-12-29", level="campaign")
    )
    assert res["success"] is True
    assert res["period"]["period_days"] == 2
    assert res["rows_count"] == 2
    assert res["totals"]["spend"] == 450.0
    assert res["totals"]["purchases"] == 3
    assert res["totals"]["revenue"] == 2100.0
    assert len(res["daily_totals"]) == 2
    assert res["daily_totals"][0]["date"] == "2026-12-29"
    assert res["daily_totals"][0]["spend"] == 250.0
    daily_sql = next(s for s in seen_sql if "i.date::date AS day" in s)
    assert """.settings, '') LIKE '%"hidden":true%'""" in daily_sql

    formatted = fb._format_facebook_ad_daily_insights(res)
    assert "450.0" in formatted
    assert "2026-12-29" in formatted
