from __future__ import annotations

from types import SimpleNamespace

from src.api.admin.agent_routing import _resolve_order, _resolve_target
from src.llm.key_usage_tracker import (
    clear_rate_limit_marker,
    extract_usage_metrics,
    merge_balance_settings,
    parse_key_usage,
    parse_provider_rate_limit,
)


def test_extract_opencode_usage_cost_and_billing_source():
    usage = {
        "prompt_tokens": 33,
        "completion_tokens": 10,
        "total_tokens": 43,
        "cost": 0.00000876,
        "opencode": {
            "billing_source": "balance",
            "list_cost": 0.00000876,
            "tokens": {"input": 33, "output": 10, "reasoning": 10, "cache_read": 5},
        },
    }
    m = extract_usage_metrics(usage)
    assert m["input_tokens"] == 33
    assert m["output_tokens"] == 10
    assert m["cached_tokens"] == 5
    assert m["cost_usd"] == 0.00000876
    assert m["billing_source"] == "balance"


def test_parse_and_merge_balance_settings():
    raw = merge_balance_settings("{}", initial_balance_usd=10.0)
    parsed = parse_key_usage(raw)
    assert parsed["initial_balance_usd"] == 10.0
    assert parsed["remaining_balance_usd"] == 10.0

    # Simulate spent $2.25 then reset on top-up
    spent_raw = '{"initial_balance_usd": 10.0, "total_cost_usd": 2.25, "requests": 12}'
    p2 = parse_key_usage(spent_raw)
    assert p2["remaining_balance_usd"] == 7.75

    reset_raw = merge_balance_settings(spent_raw, initial_balance_usd=20.0, reset_usage_cost=True)
    p3 = parse_key_usage(reset_raw)
    assert p3["initial_balance_usd"] == 20.0
    assert p3["total_cost_usd"] == 0.0
    assert p3["remaining_balance_usd"] == 20.0


def test_agent_routing_resolves_opencode_key():
    oc_key = SimpleNamespace(id="k_oc", name="OpenCode Console", provider="OPENCODE")
    ds_key = SimpleNamespace(id="k_ds", name="DeepSeek", provider="DEEPSEEK")
    keys = [(ds_key, ["deepseek-v4-flash"]), (oc_key, ["deepseek-v4.1-flash"])]

    # Case 1: DEEPSEEK #1 — explicit deepseek-v4.1-flash still goes to OPENCODE;
    # legacy deepseek-flash goes to DEEPSEEK.
    ds_first = _resolve_order(["DEEPSEEK", "OPENCODE"])
    key, model = _resolve_target("deepseek-v4.1-flash", priority_order=ds_first, active_keys=keys)
    assert key is oc_key and model == "deepseek-v4.1-flash"
    fb_key, fb_model = _resolve_target("deepseek-flash", priority_order=ds_first, active_keys=keys)
    assert fb_key is ds_key and fb_model == "deepseek-v4-flash"

    # Case 2: OPENCODE #1 — deepseek-flash & deepseek-v4-flash route to OPENCODE deepseek-v4.1-flash.
    oc_first = _resolve_order(["OPENCODE", "DEEPSEEK"])
    assert oc_first[0] == "OPENCODE"
    for req_model in ("deepseek-flash", "deepseek-v4-flash", "deepseek-v4.1-flash"):
        k, m = _resolve_target(req_model, priority_order=oc_first, active_keys=keys)
        assert k is oc_key and m == "deepseek-v4.1-flash"

    # Case 3: Failover — if OPENCODE has no active keys, deepseek-v4.1-flash falls back to DEEPSEEK.
    only_ds = [(ds_key, ["deepseek-v4-flash"])]
    k_fb, m_fb = _resolve_target("deepseek-v4.1-flash", priority_order=oc_first, active_keys=only_ds)
    assert k_fb is ds_key and m_fb == "deepseek-v4-flash"


async def test_model_manager_402_cooldown():
    import time
    from src.llm.model_manager import ModelManager

    mm = ModelManager()
    before = time.monotonic()
    await mm.record_failure("k_empty", "HTTP 402 Payment Required: insufficient balance")
    assert mm._cooldowns["k_empty"] >= before + 590.0


def test_parse_opencode_go_usage_and_allowance():
    usage = {
        "prompt_tokens": 18,
        "completion_tokens": 12,
        "total_tokens": 30,
        "cost": 0,
        "opencode": {
            "billing_source": "go",
            "allowance": 0.0000142,
            "list_cost": 0.0000142,
            "tokens": {"input": 18, "output": 12},
        },
    }
    m = extract_usage_metrics(usage)
    assert m["cost_usd"] == 0.0
    assert m["allowance_usd"] == 0.0000142
    assert m["billing_source"] == "go"


def test_parse_provider_rate_limit_go_monthly():
    class FakeResp:
        status_code = 429
        headers = {"retry-after": "1297009"}

        def json(self):
            return {
                "type": "error",
                "error": {
                    "type": "GoUsageLimitError",
                    "message": "Monthly usage limit exceeded. Try again in 15 days.",
                },
                "metadata": {"limitName": "monthly"},
            }

    exc = Exception("429 GoUsageLimitError")
    exc.status_code = 429
    exc.response = FakeResp()
    info = parse_provider_rate_limit(exc)
    assert info is not None
    assert info["status_code"] == 429
    assert info["limit_window"] == "monthly"
    assert info["retry_after_s"] == 1297009
    assert info["resets_at"] is not None


def test_parse_key_usage_active_and_expired_rate_limit():
    from datetime import UTC, datetime, timedelta
    import json

    future_iso = (datetime.now(UTC) + timedelta(hours=3)).isoformat()
    raw_active = json.dumps({
        "rate_limit_window": "5h",
        "rate_limit_resets_at": future_iso,
        "rate_limit_message": "5h limit reached",
        "total_allowance_usd": 0.125,
    })
    parsed = parse_key_usage(raw_active)
    assert parsed["rate_limit_window"] == "5h"
    assert parsed["rate_limit_retry_after_s"] is not None and parsed["rate_limit_retry_after_s"] > 10000
    assert parsed["total_allowance_usd"] == 0.125

    past_iso = (datetime.now(UTC) - timedelta(minutes=5)).isoformat()
    raw_expired = json.dumps({
        "rate_limit_window": "5h",
        "rate_limit_resets_at": past_iso,
    })
    p_exp = parse_key_usage(raw_expired)
    assert p_exp["rate_limit_window"] is None
    assert p_exp["rate_limit_retry_after_s"] is None


def test_agent_routing_skips_rate_limited_key():
    from datetime import UTC, datetime, timedelta
    import json

    future_iso = (datetime.now(UTC) + timedelta(days=15)).isoformat()
    cooled_oc = SimpleNamespace(
        id="k_oc_1",
        name="OpenCode Go #2",
        provider="OPENCODE",
        usage=json.dumps({"rate_limit_window": "monthly", "rate_limit_resets_at": future_iso}),
    )
    healthy_oc = SimpleNamespace(id="k_oc_2", name="OpenCode Go #1", provider="OPENCODE", usage="{}")
    ds_key = SimpleNamespace(id="k_ds", name="DeepSeek", provider="DEEPSEEK", usage="{}")

    order = _resolve_order(["DEEPSEEK", "OPENCODE"])
    key, model = _resolve_target(
        "deepseek-v4.1-flash",
        priority_order=order,
        active_keys=[
            (cooled_oc, ["deepseek-v4.1-flash"]),
            (healthy_oc, ["deepseek-v4.1-flash"]),
            (ds_key, ["deepseek-v4-flash"]),
        ],
    )
    assert key is healthy_oc and model == "deepseek-v4.1-flash"

    # When ALL OpenCode keys are cooled, falls back to healthy DeepSeek key
    fb_key, fb_model = _resolve_target(
        "deepseek-v4.1-flash",
        priority_order=order,
        active_keys=[
            (cooled_oc, ["deepseek-v4.1-flash"]),
            (ds_key, ["deepseek-v4-flash"]),
        ],
    )
    assert fb_key is ds_key and fb_model == "deepseek-v4-flash"


def test_clear_rate_limit_marker_preserves_usage_counters():
    import json
    from datetime import UTC, datetime, timedelta

    raw = json.dumps({
        "requests": 42,
        "total_allowance_usd": 0.25,
        "rate_limit_window": "monthly",
        "rate_limit_resets_at": (datetime.now(UTC) + timedelta(days=10)).isoformat(),
        "rate_limit_message": "Monthly limit",
    })
    cleaned = clear_rate_limit_marker(raw)
    parsed = parse_key_usage(cleaned)
    assert parsed["requests"] == 42
    assert parsed["total_allowance_usd"] == 0.25
    assert parsed["rate_limit_window"] is None
    assert parsed["rate_limit_resets_at"] is None


def test_llm_client_build_openai_client_injects_opencode_headers():
    from src.llm.client import LLMClient

    oc_client = LLMClient(
        provider="OPENCODE",
        model="deepseek-v4.1-flash",
        api_key="oc_sk_test",
        base_url="https://opencode.ai/inference/go/openai/v1",
        company_id="comp_123",
        key_id="aikey_test",
    )
    sdk_client = oc_client._build_openai_client()
    hdrs = {k.lower(): v for k, v in sdk_client.default_headers.items()}
    assert hdrs.get("x-opencode-session") == "maxp_comp_123"
    assert hdrs.get("x-opencode-request", "").startswith("req_")


def test_validate_provider_base_url_blocks_ssrf():
    import pytest
    from src.llm.key_usage_tracker import validate_provider_base_url

    assert validate_provider_base_url("https://opencode.ai/inference/go/openai/v1/", "OPENCODE") == "https://opencode.ai/inference/go/openai/v1"
    assert validate_provider_base_url("http://localhost:11434/v1", "OLLAMA") == "http://localhost:11434/v1"

    for bad_url in (
        "http://opencode.ai/inference/go/openai/v1",
        "https://127.0.0.1:8000/admin",
        "https://169.254.169.254/latest/meta-data",
        "https://10.0.0.5/v1",
        "https://metadata.google.internal/computeMetadata/v1",
        "https://localhost:3007/api",
    ):
        with pytest.raises(ValueError):
            validate_provider_base_url(bad_url, "OPENCODE")

    with pytest.raises(ValueError):
        validate_provider_base_url("http://169.254.169.254/latest", "OLLAMA")


def test_merge_test_result_persists_last_tested_fields():
    from src.llm.key_usage_tracker import merge_test_result, parse_key_usage

    raw = merge_test_result('{"requests": 3}', status="ok", tested_at_iso="2026-12-17T03:00:00+00:00")
    parsed = parse_key_usage(raw)
    assert parsed["requests"] == 3
    assert parsed["last_test_status"] == "ok"
    assert parsed["last_tested_at"] == "2026-12-17T03:00:00+00:00"


def test_agent_routing_enforces_tenant_isolation_on_company_keys():
    co_a_key = SimpleNamespace(
        id="k_co_a",
        name="Company A Key",
        provider="OPENCODE",
        key_type="COMPANY",
        company_id="company_a",
        usage="{}",
    )
    central_ds = SimpleNamespace(
        id="k_ds",
        name="Central DeepSeek",
        provider="DEEPSEEK",
        key_type="CENTRAL",
        company_id=None,
        usage="{}",
    )
    order = _resolve_order(["OPENCODE", "DEEPSEEK"])

    # Template (company_id=None) and Company B must NOT use Company A's private key
    k_tpl, m_tpl = _resolve_target(
        "deepseek-flash",
        priority_order=order,
        active_keys=[(co_a_key, ["deepseek-v4.1-flash"]), (central_ds, ["deepseek-v4-flash"])],
        company_id=None,
    )
    assert k_tpl is central_ds and m_tpl == "deepseek-v4-flash"

    k_b, m_b = _resolve_target(
        "deepseek-flash",
        priority_order=order,
        active_keys=[(co_a_key, ["deepseek-v4.1-flash"]), (central_ds, ["deepseek-v4-flash"])],
        company_id="company_b",
    )
    assert k_b is central_ds and m_b == "deepseek-v4-flash"

    # Company A DOES resolve to its own COMPANY key
    k_a, m_a = _resolve_target(
        "deepseek-flash",
        priority_order=order,
        active_keys=[(co_a_key, ["deepseek-v4.1-flash"]), (central_ds, ["deepseek-v4-flash"])],
        company_id="company_a",
    )
    assert k_a is co_a_key and m_a == "deepseek-v4.1-flash"


async def test_llm_client_pooled_per_loop_and_multi_tenant_headers():
    from src.llm.client import LLMClient

    c1 = LLMClient(
        provider="OPENCODE",
        model="deepseek-v4.1-flash",
        api_key="oc_sk_shared",
        base_url="https://opencode.ai/inference/go/openai/v1",
        company_id="comp_1",
        key_id="k1",
    )
    c2 = LLMClient(
        provider="OPENCODE",
        model="deepseek-v4.1-flash",
        api_key="oc_sk_shared",
        base_url="https://opencode.ai/inference/go/openai/v1",
        company_id="comp_2",
        key_id="k1",
    )
    assert c1._get_pooled_openai_client() is c2._get_pooled_openai_client()
    assert c1._get_pooled_openai_client()._client.follow_redirects is False
    assert c1._build_openai_client()._client.follow_redirects is False
    assert c1._opencode_extra_headers()["x-opencode-session"] == "maxp_comp_1"
    assert c2._opencode_extra_headers()["x-opencode-session"] == "maxp_comp_2"


async def test_emit_quota_alert_uses_redis_services_dedupe(monkeypatch):
    from src.llm import key_usage_tracker
    from src.services import redis_client as redis_mod

    seen_keys: dict[str, str] = {}

    class FakeRawRedis:
        async def set(self, key: str, value: str, nx: bool = False, ex: int | None = None):
            if nx and key in seen_keys:
                return None
            seen_keys[key] = value
            return True

    fake_client = type("FakeRedisClient", (), {"available": True, "_client": FakeRawRedis()})()
    monkeypatch.setattr(redis_mod, "redis_client", fake_client)

    key_usage_tracker._alert_last_sent.clear()
    # First call claims NX key in Redis (falls through DB/Telegram silently in unit test env)
    await key_usage_tracker.emit_quota_alert(
        dedupe_key="unit-test-dedupe",
        severity="warning",
        title="t",
        message="m",
    )
    assert "mm:alert:unit-test-dedupe" in seen_keys
    # Second call sees Redis NX fail and returns before touching in-memory fallback
    await key_usage_tracker.emit_quota_alert(
        dedupe_key="unit-test-dedupe",
        severity="warning",
        title="t",
        message="m",
    )
    assert "unit-test-dedupe" not in key_usage_tracker._alert_last_sent


async def test_record_usage_and_failure_attach_agent_id_metadata(monkeypatch):
    from src.db import session as session_mod
    from src.llm import key_usage_tracker

    captured = []

    class FakeResult:
        def scalar_one_or_none(self):
            return None

    class FakeDB:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def execute(self, *args, **kwargs):
            return FakeResult()

        def add(self, obj):
            captured.append(obj)

        async def commit(self):
            pass

    monkeypatch.setattr(session_mod, "async_session", FakeDB)

    tok = key_usage_tracker.current_agent_id.set("agent_ctx_123")
    try:
        await key_usage_tracker.record_key_usage_to_db(
            key_id="k1",
            provider="OPENCODE",
            model="deepseek-v4.1-flash",
            usage={"prompt_tokens": 10, "completion_tokens": 5},
            company_id="comp_1",
        )
        await key_usage_tracker.record_key_failure_to_db(
            key_id="k1",
            provider="OPENCODE",
            model="deepseek-v4.1-flash",
            error_code="429",
            company_id="comp_1",
            agent_id="agent_explicit_456",
        )
    finally:
        key_usage_tracker.current_agent_id.reset(tok)

    assert len(captured) == 2
    assert [event.agent_id for event in captured] == ["agent_ctx_123", "agent_explicit_456"]
    assert captured[0].event_metadata["agent_id"] == "agent_ctx_123"
    assert captured[1].event_metadata["agent_id"] == "agent_explicit_456"


def test_ai_key_schemas_default_to_unlimited_daily_limit():
    from src.api.admin.schemas import AiKeyCreate, AiKeyUpdate

    created = AiKeyCreate(name="OpenCode Unlimited", provider="OPENCODE", api_key="sk-test")
    assert created.max_requests_per_day == 0

    updated = AiKeyUpdate(max_requests_per_day=0)
    assert updated.max_requests_per_day == 0
    assert updated.model_dump(exclude_unset=True) == {"max_requests_per_day": 0}


def test_parse_provider_rate_limit_handles_403_subscription_ended():
    exc = Exception(
        "Error code: 403 - {'error': {'type': 'permission_error', 'message': 'Your OpenCode Go subscription has ended.'}, 'metadata': {'reason': 'ended'}}"
    )
    exc.status_code = 403
    exc.body = {
        "error": {"type": "permission_error", "message": "Your OpenCode Go subscription has ended."},
        "metadata": {"reason": "ended"},
    }
    info = parse_provider_rate_limit(exc)
    assert info is not None
    assert info["status_code"] == 403
    assert info["limit_window"] == "subscription"
    assert info["retry_after_s"] == 3600
    assert info["resets_at"]


async def test_model_manager_403_cooldown_and_auto_clear_on_success():
    import time
    from src.llm.model_manager import ModelManager

    mm = ModelManager()
    before = time.monotonic()
    await mm.record_failure("k_sub_ended", "403")
    assert mm.is_key_in_cooldown("k_sub_ended") is True
    assert mm._cooldowns["k_sub_ended"] >= before + 3590.0

    # Once recharged and a call succeeds, cooldown clears automatically
    await mm.record_success("k_sub_ended", {"total_tokens": 20})
    assert mm.is_key_in_cooldown("k_sub_ended") is False


async def test_base_agent_ensure_client_rotates_off_cooled_key(monkeypatch):
    import time
    from src.agents.base import BaseAgent, BaseAgentConfig
    from src.llm.model_manager import model_manager

    agent = BaseAgent(
        config=BaseAgentConfig(
            id="agent_swan_test",
            company_id="co_swan",
            name="ياسمين",
            role="SUPPORT",
            model="deepseek-flash",
        )
    )
    stale_client = SimpleNamespace(_llm_client=SimpleNamespace(_key_id="k_expired_1"))
    fresh_client = SimpleNamespace(_llm_client=SimpleNamespace(_key_id="k_healthy_3"))
    agent.client = stale_client

    build_calls = 0

    async def fake_try_build(**kwargs):
        nonlocal build_calls
        build_calls += 1
        return fresh_client

    monkeypatch.setattr(agent, "_try_build_client", fake_try_build)
    try:
        # Healthy key: cached client is reused
        model_manager._cooldowns.pop("k_expired_1", None)
        assert await agent.ensure_client() is stale_client
        assert build_calls == 0

        # Key enters cooldown: ensure_client rotates off immediately
        model_manager._cooldowns["k_expired_1"] = time.monotonic() + 3600.0
        assert await agent.ensure_client() is fresh_client
        assert build_calls == 1
    finally:
        model_manager._cooldowns.pop("k_expired_1", None)


def test_chat_request_allows_image_only_without_text():
    import pytest
    from pydantic import ValidationError
    from src.api.chat import ChatRequest

    req = ChatRequest(
        message="",
        channel="FACEBOOK",
        attachments=[{"type": "image", "url": "https://maxp.online/uploads/chat-media/test.jpg"}],
    )
    assert req.message == ""
    assert len(req.attachments or []) == 1

    # Empty message with no attachments and no resume_run_id must still fail validation
    with pytest.raises(ValidationError):
        ChatRequest(message="   ", channel="FACEBOOK")
