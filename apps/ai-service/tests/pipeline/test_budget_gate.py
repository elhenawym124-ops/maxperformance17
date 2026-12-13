"""execute_pipeline_workflow refuses runs when the agent's day budget is spent.

The gate sits before any executor is built, so a blocked run executes zero
stages. The refusal is audience-aware: merchants are told why and notified
once per agent-day; customers never see internal budget state.
"""
from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.billing.ledger import budget_ledger
from src.pipeline.context import PipelineContext
from src.pipeline.sdk_workflow import execute_pipeline_workflow


@pytest.fixture(autouse=True)
def _clean_local_cache():
    budget_ledger._local_cache.clear()
    budget_ledger._agent_local_lock = None
    yield
    budget_ledger._local_cache.clear()


def _context(daily_usd: float | None, **overrides) -> PipelineContext:
    agent = SimpleNamespace(
        company_id="c1",
        role="SUPPORT",
        model="gemini-2.5-flash",
        policies={"daily_usd": daily_usd},
    )
    return PipelineContext(
        message="مرحبا",
        thread_id="t-1",
        company_id="c1",
        customer_id="cu-1",
        agent=agent,
        **overrides,
    )


class _FakeDb:
    def __init__(self) -> None:
        self.execute = AsyncMock()
        self.commit = AsyncMock()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


@pytest.mark.asyncio
async def test_over_budget_run_is_refused_before_any_stage():
    ran: list[str] = []

    async def _must_not_run(ctx):  # pragma: no cover — must never execute
        ran.append("stage")
        return ctx

    context = _context(daily_usd=0.5)
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 0.5)

    with patch.object(budget_ledger, "notify_agent_budget_exhausted", new_callable=AsyncMock):
        result = await execute_pipeline_workflow(context, stages=[object()])

    assert result is context
    assert result.final_reply
    assert result.reply_source == "template"
    assert ran == []


@pytest.mark.asyncio
async def test_customer_never_sees_budget_state():
    """The agent's budget is the merchant's business — a WhatsApp customer gets
    a safe hold-the-line reply instead of an internal ops message."""
    context = _context(daily_usd=1.0, channel="whatsapp", is_customer_channel=True)
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 1.0)

    with patch.object(budget_ledger, "notify_agent_budget_exhausted", new_callable=AsyncMock) as notify:
        result = await execute_pipeline_workflow(context, stages=[object()])

    reply = result.final_reply or ""
    assert reply
    for internal in ("$", "ميزاني", "الوكيل", "السقف", "budget"):
        assert internal not in reply
    assert "فريق" in reply
    # the merchant is still told why their agent stopped
    notify.assert_awaited_once()
    assert notify.await_args.kwargs["limit"] == 1.0


@pytest.mark.asyncio
async def test_customer_channel_detected_from_channel_name_alone():
    """is_customer_channel may be unset on a fresh context — the channel name decides."""
    context = _context(daily_usd=1.0, channel="whatsapp")
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 1.0)

    with patch.object(budget_ledger, "notify_agent_budget_exhausted", new_callable=AsyncMock):
        result = await execute_pipeline_workflow(context, stages=[object()])

    assert "$" not in (result.final_reply or "")
    assert "ميزاني" not in (result.final_reply or "")


@pytest.mark.asyncio
async def test_merchant_is_told_why_without_a_setting_they_do_not_have():
    """The cap is the template's budget (Super Admin → AI templates) — merchants
    cannot raise it from agent settings, so the refusal must not send them there."""
    context = _context(daily_usd=2.0, channel="dashboard")
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 2.0)

    with patch.object(budget_ledger, "notify_agent_budget_exhausted", new_callable=AsyncMock):
        result = await execute_pipeline_workflow(context, stages=[object()])

    assert "2.0$" in result.final_reply
    assert "إعدادات الوكيل" not in result.final_reply


@pytest.mark.asyncio
async def test_merchant_is_notified_once_per_agent_day():
    fake_db = _FakeDb()

    with patch("src.db.session.async_session", lambda: fake_db):
        await budget_ledger.notify_agent_budget_exhausted("c1", "SUPPORT", limit=2, spent=2.1)
        await budget_ledger.notify_agent_budget_exhausted("c1", "SUPPORT", limit=2, spent=2.1)

    fake_db.execute.assert_awaited_once()
    fake_db.commit.assert_awaited_once()
    params = fake_db.execute.await_args.args[1]
    assert params["company_id"] == "c1"
    assert params["id"].startswith("bud_")
    assert json.loads(params["metadata"]) == {
        "reason": "AGENT_DAILY_BUDGET_EXCEEDED",
        "agentRole": "SUPPORT",
        "limit": 2,
        "current": 2.1,
    }


@pytest.mark.asyncio
async def test_no_budget_declared_runs_normally():
    context = _context(daily_usd=None)

    # With no limit declared the gate is a no-op; stages=[] returns early via
    # the normal empty-stages path without touching final_reply.
    result = await execute_pipeline_workflow(context, stages=[])

    assert result is context
    assert result.final_reply is None


@pytest.mark.asyncio
async def test_infra_error_in_budget_check_fails_open():
    context = _context(daily_usd=1.0)

    with patch(
        "src.billing.ledger.BudgetLedgerService.read_agent_daily_spend",
        side_effect=RuntimeError("redis down"),
    ):
        result = await execute_pipeline_workflow(context, stages=[])

    assert result is context
    assert result.final_reply is None
