"""execute_pipeline_workflow refuses runs when the agent's day budget is spent.

The gate sits before any executor is built, so a blocked run executes zero
stages and returns the Arabic refusal through final_reply.
"""
from __future__ import annotations

from types import SimpleNamespace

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


def _context(daily_usd: float | None) -> PipelineContext:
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
    )


@pytest.mark.asyncio
async def test_over_budget_run_is_refused_before_any_stage():
    ran: list[str] = []

    async def _must_not_run(ctx):  # pragma: no cover — must never execute
        ran.append("stage")
        return ctx

    context = _context(daily_usd=0.5)
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 0.5)

    result = await execute_pipeline_workflow(context, stages=[object()])

    assert result is context
    assert result.final_reply
    assert "الحد اليومي" in result.final_reply
    assert result.reply_source == "template"
    assert ran == []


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

    from unittest.mock import patch

    with patch(
        "src.billing.ledger.BudgetLedgerService.read_agent_daily_spend",
        side_effect=RuntimeError("redis down"),
    ):
        result = await execute_pipeline_workflow(context, stages=[])

    assert result is context
    assert result.final_reply is None
