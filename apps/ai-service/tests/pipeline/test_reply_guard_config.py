from __future__ import annotations

import pytest

from src.pipeline import reply_guard_config as rgc
from src.pipeline.stages.validate_reply import _enforce_honesty_gate


@pytest.fixture(autouse=True)
def _clean_guard_cache():
    rgc.reset_cache()
    yield
    rgc.reset_cache()


def test_invalid_regex_is_skipped_and_valid_pattern_kept():
    config = rgc.build_guard_config(
        {
            "proactiveFollowup": ["[unclosed", r"برجاء الاتصال"],
            "fallbacks": {"proactiveFollowup": "مش هقدر أتصل من نفسي."},
        }
    )
    assert [p.pattern for p in config.proactive_followup] == [r"برجاء الاتصال"]
    assert config.fallbacks["proactiveFollowup"] == "مش هقدر أتصل من نفسي."
    # Missing keys keep the code defaults.
    assert len(config.scheduling) == len(rgc.DEFAULT_CONFIG.scheduling)


def test_empty_lists_and_missing_fallbacks_fall_back_to_defaults():
    config = rgc.build_guard_config({"proactiveFollowup": [], "scheduling": [], "fallbacks": {}})
    assert len(config.proactive_followup) == len(rgc.DEFAULT_CONFIG.proactive_followup)
    assert len(config.scheduling) == len(rgc.DEFAULT_CONFIG.scheduling)
    assert config.fallbacks == rgc.DEFAULT_PATTERNS["fallbacks"]


@pytest.mark.asyncio
async def test_missing_row_falls_back_to_code_defaults(monkeypatch):
    async def no_row():
        return None

    monkeypatch.setattr(rgc, "_fetch_row", no_row)
    config = await rgc.load_guard_config(force=True)
    assert config.is_default is True
    assert config.proactive_followup == rgc.DEFAULT_CONFIG.proactive_followup
    assert config.fallbacks["proactiveFollowup"] == rgc.DEFAULT_CONFIG.fallbacks["proactiveFollowup"]


@pytest.mark.asyncio
async def test_db_error_never_raises_into_the_pipeline(monkeypatch):
    async def boom():
        raise RuntimeError("db down")

    monkeypatch.setattr(rgc, "_fetch_row", boom)
    config = await rgc.load_guard_config(force=True)
    assert config.is_default is True
    assert config.fallbacks == rgc.DEFAULT_PATTERNS["fallbacks"]


@pytest.mark.asyncio
async def test_custom_pattern_changes_gate_behaviour(monkeypatch):
    async def stored_row():
        return {
            "patterns": {
                "proactiveFollowup": [r"هتصل بك بعدين"],
                "fallbacks": {"proactiveFollowup": "مش هقدر أتصل من نفسي."},
            },
            "updated_at": None,
        }

    monkeypatch.setattr(rgc, "_fetch_row", stored_row)
    config = await rgc.load_guard_config(force=True)
    assert config.is_default is False

    promise = "هتصل بك بعدين يا فندم."
    assert _enforce_honesty_gate(promise, [], channel="whatsapp") == "مش هقدر أتصل من نفسي."
    # Dashboard/merchant replies have no "cannot initiate" limitation.
    assert _enforce_honesty_gate(promise, [], channel="dashboard") == promise


@pytest.mark.asyncio
async def test_cache_prevents_refetch_within_ttl(monkeypatch):
    calls = {"count": 0}

    async def counting_row():
        calls["count"] += 1
        return None

    monkeypatch.setattr(rgc, "_fetch_row", counting_row)
    await rgc.load_guard_config()
    await rgc.load_guard_config()
    assert calls["count"] == 1
    await rgc.load_guard_config(force=True)
    assert calls["count"] == 2
