"""A key past its daily limit steps aside, and never leaves a customer without an answer."""
from __future__ import annotations

import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.db import session as session_mod
from src.llm import key_usage_tracker
from src.llm.model_manager import ModelManager

MODEL = "deepseek-v4.1-flash"


def _key(key_id, *, used=0, limit=0, priority=1):
    return SimpleNamespace(
        id=key_id, name=key_id, api_key="k", base_url=None, provider="OPENCODE", company_id=None, key_type="CENTRAL",
        usage="{}", priority=priority, current_usage=used, max_requests_per_day=limit,
    )


@pytest.fixture
def manager(monkeypatch):
    def _with(*keys):
        class FakeDB:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return False

            async def execute(self, *_args):
                return SimpleNamespace(all=lambda: [(key, MODEL) for key in keys])

        monkeypatch.setattr(session_mod, "async_session", FakeDB)
        mm = ModelManager()
        monkeypatch.setattr(mm, "check_config_version", AsyncMock())
        monkeypatch.setattr(mm, "get_global_ui_config", AsyncMock(return_value=None))
        monkeypatch.setattr(mm, "resolve_provider_priority", lambda *_a, **_k: ["OPENCODE"])
        return mm
    return _with


async def _pick(mm):
    return (await mm.get_next_key(MODEL, "c1")).key_id


async def test_a_key_at_its_limit_gives_way_to_a_lower_priority_one(manager):
    mm = manager(_key("spent", used=100, limit=100), _key("next", priority=5))
    assert [await _pick(mm) for _ in range(3)] == ["next"] * 3


async def test_below_the_limit_and_without_a_limit_nothing_changes(manager):
    assert await _pick(manager(_key("a", used=99, limit=100), _key("b", priority=5))) == "a"
    assert await _pick(manager(_key("open", used=99999, limit=0), _key("b", priority=5))) == "open"


async def test_the_limit_is_passed_rather_than_leaving_a_customer_unanswered(manager):
    mm = manager(_key("spent", used=100, limit=100), _key("empty", priority=5))
    mm._cooldowns["empty"] = time.monotonic() + 600
    assert await _pick(mm) == "spent"


@pytest.mark.parametrize(("used", "limit", "told"), [(9, 10, 1), (10, 10, 0), (8, 10, 0), (9, 0, 0)])
async def test_the_platform_is_told_once_when_a_key_reaches_its_limit(monkeypatch, used, limit, told):
    row = _key("k1", used=used, limit=limit)

    class FakeDB:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def execute(self, *_args):
            return SimpleNamespace(scalar_one_or_none=lambda: row)

        def add(self, _obj):
            pass

        async def commit(self):
            pass

    monkeypatch.setattr(session_mod, "async_session", FakeDB)
    alert = AsyncMock()
    monkeypatch.setattr(key_usage_tracker, "emit_quota_alert", alert)
    await key_usage_tracker.record_key_usage_to_db(key_id="k1", provider="OPENCODE", model=MODEL, usage={"prompt_tokens": 1})
    assert alert.await_count == told
    assert row.current_usage == used + 1


async def test_get_next_key_excludes_tried_and_skips_cooled_when_disabled(manager):
    from src.llm.model_manager import ModelManagerError

    mm = manager(_key("k1"), _key("k2"), _key("k3"))
    mm._cooldowns["k1"] = time.monotonic() + 3600.0

    # Excludes k2 and skips cooled k1 -> picks healthy k3
    res = await mm.get_next_key(MODEL, "c1", exclude_key_ids={"k2"}, allow_cooled_fallback=False)
    assert res.key_id == "k3"

    # Once k2 and k3 are excluded and k1 is cooled, raises instead of returning cooled k1
    with pytest.raises(ModelManagerError):
        await mm.get_next_key(MODEL, "c1", exclude_key_ids={"k2", "k3"}, allow_cooled_fallback=False)
