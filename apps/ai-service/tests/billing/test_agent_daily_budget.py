"""Per-agent daily budget (contract budget.dailyUsd) in the shared ledger.

The contract field was declared in 37 manifests and never deducted; these
tests pin the atomic accumulate → gate behavior on the local-cache path
(Redis path shares the same merge under a distributed lock in production).
"""
from __future__ import annotations

import pytest

from src.billing.ledger import budget_ledger


@pytest.fixture(autouse=True)
def _clean_local_cache():
    budget_ledger._local_cache.clear()
    budget_ledger._agent_local_lock = None
    yield
    budget_ledger._local_cache.clear()


@pytest.mark.asyncio
async def test_no_limit_is_fail_open():
    decision = await budget_ledger.check_agent_daily_budget("c1", "SUPPORT", None)
    assert decision["allowed"] is True


@pytest.mark.asyncio
async def test_zero_and_negative_limits_are_ignored():
    for bad in (0, "0", -1, "abc"):
        decision = await budget_ledger.check_agent_daily_budget("c1", "SUPPORT", bad)
        assert decision["allowed"] is True


@pytest.mark.asyncio
async def test_spend_accumulates_atomically_and_blocks_at_cap():
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 0.4)
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 0.4)

    spent = await budget_ledger.read_agent_daily_spend("c1", "SUPPORT")
    assert spent == pytest.approx(0.8, abs=1e-6)

    decision = await budget_ledger.check_agent_daily_budget("c1", "SUPPORT", 0.8)
    assert decision["allowed"] is False
    assert decision["reason"] == "AGENT_DAILY_BUDGET_EXCEEDED"
    assert decision["spent"] == pytest.approx(0.8, abs=1e-4)


@pytest.mark.asyncio
async def test_under_cap_still_allowed():
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 0.25)
    decision = await budget_ledger.check_agent_daily_budget("c1", "SUPPORT", 1.0)
    assert decision["allowed"] is True
    assert decision["spent"] == pytest.approx(0.25, abs=1e-4)


@pytest.mark.asyncio
async def test_agents_are_isolated_per_role_and_company():
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 1.0)

    assert (await budget_ledger.check_agent_daily_budget("c1", "SALES", 1.0))["allowed"] is True
    assert (await budget_ledger.check_agent_daily_budget("c2", "SUPPORT", 1.0))["allowed"] is True
    assert (await budget_ledger.check_agent_daily_budget("c1", "SUPPORT", 1.0))["allowed"] is False


@pytest.mark.asyncio
async def test_non_positive_cost_is_not_recorded():
    await budget_ledger.record_agent_spend("c1", "SUPPORT", 0.0)
    await budget_ledger.record_agent_spend("c1", "SUPPORT", -2)
    await budget_ledger.record_agent_spend("c1", "SUPPORT", "not-a-number")

    assert await budget_ledger.read_agent_daily_spend("c1", "SUPPORT") == 0.0
