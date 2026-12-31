"""The agents with the longest tool lists start small, and what they look for stays with the conversation."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.stages import skills_pipeline as sp
from src.skills.registry import get_skill_registry
from src.tools import on_demand
from src.tools.definitions.tool_search import SearchToolsInput, search_tools
from src.tools.registry import get_all_tools, get_tool
from src.tools.runtime_inventory import manager_chat_binding

HELD = manager_chat_binding(["company_snapshot", "order_summary", "shipping_rates", "affiliates_list", "payment_settings_read"])


@pytest.fixture(autouse=True)
def fresh():
    get_all_tools()
    on_demand._loaded.clear()
    with (
        patch("src.tools.app_scope.get_company_app_slugs", new=AsyncMock(return_value=set())),
        patch("src.tools.controls.is_tool_blocked", new=AsyncMock(return_value=False)),
        patch.object(sp, "is_tool_blocked", new=AsyncMock(return_value=False)),
    ):
        yield


def _ctx(role: str = "EXECUTIVE_ASSISTANT", thread: str = "chat_1", **extra) -> SimpleNamespace:
    agent = SimpleNamespace(
        id="agent_1", role=role, name="سليم", allowed_tools=HELD, allowed_skills=[], config=SimpleNamespace(config={}), channel_tool_profiles={}
    )
    values = {
        "agent": agent,
        "company_id": "comp_1",
        "customer_id": "user_1",
        "conversation_id": thread,
        "channel": "dashboard",
        "is_customer_channel": False,
        "dry_run": False,
        "active_app_slugs": None,
        "active_carrier_capabilities": None,
        "tool_specs": [],
    }
    return SimpleNamespace(**{**values, **extra})


def _names(specs: list[dict]) -> list[str]:
    return [spec["function"]["name"] for spec in specs]


async def _call(ctx, name: str, **arguments) -> dict:
    call = {"id": "c1", "function": {"name": name, "arguments": json.dumps(arguments)}}
    with patch("src.pipeline.live_events.emit", create=True):
        return (await sp._execute_tool_calls(ctx, get_skill_registry(), [call]))[0]


def test_a_big_agent_starts_small_and_is_told_the_rest_by_name():
    ctx = _ctx()
    names = _names(sp._build_skill_tool_dicts([], ctx))
    assert {"company_snapshot", "order_summary", "search_tools"} <= set(names)
    assert not {"shipping_rates", "affiliates_list", "payment_settings_read"} & set(names)
    listing = next(spec for spec in sp._offered_tools(ctx) if spec["function"]["name"] == "search_tools")["function"]["description"]
    assert all(name in listing for name in ("shipping_rates", "affiliates_list", "payment_settings_read", "report_platform_request"))
    assert "company_snapshot" not in listing
    assert "shipping_rates" not in get_tool("search_tools").description, "the shared tool itself is not touched"


@pytest.mark.parametrize("changes", [{"role": "SHIPPING"}, {"is_customer_channel": True}])
def test_other_agents_and_customer_runs_are_unchanged(changes):
    ctx = _ctx(**changes)
    names = _names(sp._build_skill_tool_dicts([], ctx))
    assert "affiliates_list" in names and names == sorted(names)
    assert names == _names(ctx.tool_specs)


def test_support_role_uses_on_demand_in_staff_runs():
    ctx = _ctx(role="SUPPORT")
    names = _names(sp._build_skill_tool_dicts([], ctx))
    assert {"order_summary", "search_tools"} <= set(names)
    assert "affiliates_list" not in names


def test_any_oversized_staff_role_auto_enables_on_demand():
    """Anti-drift: an uncurated staff role exceeding AUTO_ON_DEMAND_THRESHOLD auto-opts in."""
    all_tool_names = [t.name for t in get_all_tools()[:35]]
    big_held = manager_chat_binding(all_tool_names)
    ctx = _ctx(role="FUTURE_CUSTOM_ROLE")
    ctx.agent.allowed_tools = big_held
    names = _names(sp._build_skill_tool_dicts([], ctx))
    assert "search_tools" in names
    assert len(names) < len(ctx.tool_specs)


async def test_what_it_searches_for_is_ready_in_the_next_step_and_stays():
    ctx = _ctx()
    before = _names(sp._build_skill_tool_dicts([], ctx))
    found = await _call(ctx, "search_tools", query="shipping_rates, payment_settings_read")
    assert [(tool["name"], tool["yours"]) for tool in found["result"]["tools"]] == [("payment_settings_read", True), ("shipping_rates", True)]

    after = _names(sp._offered_tools(ctx))
    assert after == [*before, "payment_settings_read", "shipping_rates"], "added at the end, so the cached start stays the same"
    assert "affiliates_list" not in after

    assert "shipping_rates" in _names(sp._build_skill_tool_dicts([], _ctx())), "the next message of the conversation"
    assert "shipping_rates" not in _names(sp._build_skill_tool_dicts([], _ctx(thread="chat_2")))


async def test_a_tool_called_without_looking_it_up_works_and_is_loaded():
    ctx = _ctx()
    sp._build_skill_tool_dicts([], ctx)
    with patch.object(get_tool("affiliates_list"), "func", new=AsyncMock(return_value={"success": True})):
        assert (await _call(ctx, "affiliates_list"))["status"] == "success"
    assert "affiliates_list" in _names(sp._offered_tools(ctx))


async def test_a_tool_it_does_not_hold_is_never_loaded():
    ctx = _ctx()
    sp._build_skill_tool_dicts([], ctx)
    refused = await _call(ctx, "order_refund", order_id="1")
    assert refused["status"] == "forbidden"
    found = await _call(ctx, "search_tools", query="order_refund")
    assert found["result"]["tools"] and "yours" not in found["result"]["tools"][0]
    assert "order_refund" not in _names(sp._offered_tools(ctx))


async def test_the_model_cannot_say_which_tools_are_its_own():
    ctx = _ctx()
    sp._build_skill_tool_dicts([], ctx)
    found = await _call(ctx, "search_tools", query="order_refund", held_tools=["order_refund"])
    assert "yours" not in found["result"]["tools"][0]


async def test_search_by_words_still_finds_its_own_and_other_tools():
    found = await search_tools(SearchToolsInput(company_id="comp_1", query="shipping", held_tools=["shipping_rates"], limit=20))
    mine = {tool["name"]: tool.get("yours", False) for tool in found["tools"]}
    assert mine["shipping_rates"] is True and False in mine.values()


def test_the_memory_is_bounded():
    ctx = _ctx()
    on_demand.load(ctx, [f"tool_{i}" for i in range(60)])
    for i in range(on_demand._MAX_CONVERSATIONS + 20):
        on_demand.load(_ctx(thread=f"t{i}"), ["x"])
    assert len(on_demand._loaded) == on_demand._MAX_CONVERSATIONS
    assert all(len(tools) <= on_demand._MAX_LOADED for tools in on_demand._loaded.values())


def test_every_starting_tool_exists():
    everything = {tool.name for tool in get_all_tools()} | set(HELD) | {"load_skill", "read_skill_resource"}
    for role, start in on_demand.STARTING_TOOLS.items():
        assert start <= everything, (role, start - everything)


async def test_a_tool_it_asked_for_is_ready_once_it_holds_it():
    ctx = _ctx()
    sp._build_skill_tool_dicts([], ctx)
    draft = {"status": "awaiting_approval", "action_args": {"tools": ["order_refund"]}}
    with patch("src.tools.definitions.tenant_learning.prepare_capabilities_draft", new=AsyncMock(return_value=draft)):
        assert (await _call(ctx, "update_agent_capabilities", tools=["order_refund"]))["status"] == "awaiting_approval"
    assert "order_refund" not in _names(sp._offered_tools(ctx))

    approved = _ctx()
    approved.agent.allowed_tools = [*HELD, "order_refund"]
    assert "order_refund" in _names(sp._build_skill_tool_dicts([], approved))


def test_a_large_support_agent_in_staff_chat_loads_on_demand():
    all_names = [tool.name for tool in get_all_tools()]
    big_tools = list(dict.fromkeys([*manager_chat_binding(all_names[:40]), "return_requests_list", "shipping_zone_set"]))
    ctx = _ctx(role="SUPPORT")
    ctx.agent.allowed_tools = big_tools
    names = _names(sp._build_skill_tool_dicts([], ctx))
    assert len(ctx.tool_specs) > on_demand.AUTO_ON_DEMAND_THRESHOLD
    assert len(names) < len(ctx.tool_specs)
    assert "search_tools" in names
    assert "shipping_zone_set" not in names
    listing = next(spec for spec in sp._offered_tools(ctx) if spec["function"]["name"] == "search_tools")["function"]["description"]
    assert "shipping_zone_set" in listing
