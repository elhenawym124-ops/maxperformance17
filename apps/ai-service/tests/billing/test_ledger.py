"""What an agent spends in a day (billing/ledger.py)."""

from __future__ import annotations

import pytest
import time

from src.billing.ledger import (
    BudgetLedgerService,
    budget_ledger,
    BudgetIdentity,
    PREFIX,
    get_model_cost,
)


@pytest.fixture
def ledger() -> BudgetLedgerService:
    service = BudgetLedgerService()
    yield service
    service.reset_for_tests()


class TestWindowKeys:
    def test_window_keys_generation(self, ledger: BudgetLedgerService):
        identity = BudgetIdentity(
            provider="OPENAI", model="gpt-4o", key_id="key-123",
            hash="abc123", raw="OPENAI:gpt-4o:key-123"
        )
        now_ms = int(time.time() * 1000)
        windows = ledger._get_window_keys(identity, now_ms)
        assert windows.minute.startswith(f"{PREFIX}:usage:abc123:minute:")
        assert windows.day.startswith(f"{PREFIX}:usage:abc123:day:")
        assert windows.minute_reset_at > now_ms
        assert windows.day_reset_at > now_ms
        assert windows.minute_bucket == now_ms // 60000

    def test_window_keys_different_buckets(self, ledger: BudgetLedgerService):
        identity = BudgetIdentity(
            provider="ANTHROPIC", model="claude-3", key_id="key-456",
            hash="def456", raw="ANTHROPIC:claude-3:key-456"
        )
        now1 = 1700000000000
        now2 = 1700000060000
        w1 = ledger._get_window_keys(identity, now1)
        w2 = ledger._get_window_keys(identity, now2)
        assert w1.minute_bucket != w2.minute_bucket


class TestModelCost:
    def test_get_model_cost_known(self):
        cost = get_model_cost("gemini-2.5-flash")
        assert cost["input"] == 0.000075
        assert cost["output"] == 0.0003

    def test_get_model_cost_unknown(self):
        cost = get_model_cost("unknown-model-xyz")
        assert cost["input"] == 0.00001
        assert cost["output"] == 0.00003


class TestLocalCache:
    def test_local_cache_set_get(self, ledger: BudgetLedgerService):
        ledger._local_cache.set("test-key", {"value": 42}, 60)
        result = ledger._local_cache.get("test-key")
        assert result == {"value": 42}

    def test_local_cache_expiry(self, ledger: BudgetLedgerService):
        ledger._local_cache.set("expire-key", {"value": 1}, 0)
        import time
        time.sleep(0.02)
        assert ledger._local_cache.get("expire-key") is None

    def test_local_cache_clear(self, ledger: BudgetLedgerService):
        ledger._local_cache.set("k1", "v1", 60)
        ledger._local_cache.set("k2", "v2", 60)
        ledger._local_cache.clear()
        assert ledger._local_cache.get("k1") is None
        assert ledger._local_cache.get("k2") is None


class TestBudgetLedgerSingleton:
    def test_budget_ledger_singleton(self):
        assert budget_ledger is not None
        assert isinstance(budget_ledger, BudgetLedgerService)


class TestBudgetIdentityObject:
    def test_budget_identity_dataclass(self):
        identity = BudgetIdentity(
            provider="OPENAI",
            model="gpt-4o",
            key_id="key-123",
            hash="abc123",
            raw="OPENAI:gpt-4o:key-123",
        )
        assert identity.provider == "OPENAI"
        assert identity.model == "gpt-4o"
        assert identity.key_id == "key-123"
