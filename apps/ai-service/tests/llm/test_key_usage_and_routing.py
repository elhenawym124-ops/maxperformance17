from __future__ import annotations

from types import SimpleNamespace

from src.api.admin.agent_routing import _resolve_order, _resolve_target
from src.llm.key_usage_tracker import (
    extract_usage_metrics,
    merge_balance_settings,
    parse_key_usage,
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
    # Even when DEEPSEEK has higher priority than OPENCODE, exact match
    # deepseek-v4.1-flash MUST resolve to OPENCODE rather than being hijacked
    # by DEEPSEEK's fuzzy deepseek alias.
    order = _resolve_order(["DEEPSEEK", "OPENCODE"])
    assert order[0] == "DEEPSEEK"

    oc_key = SimpleNamespace(id="k_oc", name="OpenCode Console", provider="OPENCODE")
    ds_key = SimpleNamespace(id="k_ds", name="DeepSeek", provider="DEEPSEEK")
    keys = [(ds_key, ["deepseek-v4-flash"]), (oc_key, ["deepseek-v4.1-flash"])]

    key, model = _resolve_target("deepseek-v4.1-flash", priority_order=order, active_keys=keys)
    assert key is oc_key
    assert model == "deepseek-v4.1-flash"

    # Legacy alias deepseek-flash still resolves to DEEPSEEK's deepseek-v4-flash.
    fb_key, fb_model = _resolve_target("deepseek-flash", priority_order=order, active_keys=keys)
    assert fb_key is ds_key
    assert fb_model == "deepseek-v4-flash"
