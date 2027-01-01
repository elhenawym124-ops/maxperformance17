"""Approval gate regression tests for the chat pipeline tool executor.

2026-09-22 production incident (Swan): skills_pipeline._execute_one_tool called
registry tool funcs directly, bypassing ToolGateway — write tools marked
approval_mode='always_require' executed WITHOUT merchant approval, and the
model then claimed success. The gate below blocks execution and returns the
structured awaiting_approval payload the chat endpoint turns into a draft.
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _execute_one_tool


def _ctx() -> PipelineContext:
    return PipelineContext(
        message="فعّل شريط الشحن المجاني",
        thread_id="t1",
        company_id="comp1",
        customer_id="merchant",
        channel="dashboard",
    )


def _tool_call(name: str, arguments: dict | None = None) -> dict:
    import json

    return {
        "function": {
            "name": name,
            "arguments": json.dumps(arguments or {}),
        }
    }


@pytest.mark.asyncio
async def test_write_tool_is_blocked_and_not_executed():
    func = AsyncMock(side_effect=AssertionError("write tool must not execute in pipeline"))
    registry = SimpleNamespace(
        resolve=lambda name: SimpleNamespace(
            name=name,
            func=func,
            input_model=lambda **kw: SimpleNamespace(**kw),
            approval_mode="always_require",
        )
    )

    result = await _execute_one_tool(_ctx(), registry, _tool_call("conversion_tool_toggle", {"tool_key": "freeShippingBar", "enable": True}))

    func.assert_not_awaited()
    assert result["status"] == "awaiting_approval"
    assert result["action_type"] == "conversion_tool_toggle"
    # pipeline injects company_id + user_id into the args before the gate — kept in the draft
    # conversation_id is auto-injected for thread-scoped tools, so compare the
    # meaningful keys instead of the whole dict.
    action_args = result["action_args"]
    assert action_args["tool_key"] == "freeShippingBar"
    assert action_args["enable"] is True
    assert action_args["company_id"] == "comp1"
    assert action_args["user_id"] == "merchant"
    assert result["company_id"] == "comp1"
    # The LLM-visible payload must give a language-agnostic approval protocol
    # framing the block as pending approval — never as a failure or an execution.
    assert "ACTION_PENDING_APPROVAL" in result["result"]["message"]
    assert "Never claim the action already executed" in result["result"]["message"]


@pytest.mark.asyncio
async def test_read_tool_still_executes_directly():
    func = AsyncMock(return_value={"success": True, "payments": {}})
    registry = SimpleNamespace(
        resolve=lambda name: SimpleNamespace(
            name=name,
            func=func,
            input_model=lambda **kw: SimpleNamespace(**kw),
            approval_mode="never_require",
        )
    )

    result = await _execute_one_tool(_ctx(), registry, _tool_call("payment_settings_read"))

    func.assert_awaited_once()
    assert result["status"] == "success"
    assert result["result"]["success"] is True


@pytest.mark.asyncio
async def test_registry_write_tools_all_gated():
    """Every tool registered with always_require must be one the gate blocks —
    sanity-check the attribute survives registry import."""
    from src.tools.registry import WRITE_TOOLS

    gated = [t.name for t in WRITE_TOOLS if getattr(t, "approval_mode", "") == "always_require"]
    assert "conversion_tool_toggle" in gated
    assert "payment_methods_configure" in gated
    assert "order_cancel" in gated


@pytest.mark.asyncio
async def test_followup_surfaces_approval_message_not_generic_error():
    """The LLM must see the Arabic approval template — not 'Execution failed'."""
    import json as _json
    from unittest.mock import MagicMock

    from src.llm.client import ProviderResponse
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _build_followup_messages

    ctx = PipelineContext(
        message="فعّل شريط الشحن المجاني",
        thread_id="t9",
        company_id="comp1",
        customer_id="merchant",
    )
    ctx.attachments = []
    first_response = MagicMock()
    first_response.tool_calls = [
        {"id": "call_1", "function": {"name": "conversion_tool_toggle", "arguments": "{}"}}
    ]
    first_response.text = ""
    first_response.reasoning_content = None

    awaiting_result = {
        "status": "awaiting_approval",
        "action_type": "conversion_tool_toggle",
        "message": "قالب الرد: التعديل جاهز ومستني موافقتك",
    }
    executed = [{"tool": "conversion_tool_toggle", "status": "awaiting_approval", "result": awaiting_result}]

    messages = await _build_followup_messages(ctx, first_response, executed)

    tool_msgs = [m for m in messages if m.get("role") == "tool"]
    assert len(tool_msgs) == 1
    content = tool_msgs[0]["content"]
    assert "مستني موافقتك" in content
    assert "Execution failed" not in content
    parsed = _json.loads(content.split("\n\n[Directive]")[0])
    assert parsed["status"] == "awaiting_approval"


# ── 2026 hardening: read/write partitioning, compaction, tool budget ────────

@pytest.mark.asyncio
async def test_direct_write_tools_execute_sequentially_and_in_order():
    """2026 review fix: state-mutating tools must never run in parallel."""
    import asyncio

    from src.pipeline.stages.skills_pipeline import _execute_tool_calls

    active_writes = 0
    max_concurrent_writes = 0
    call_log: list[str] = []

    def make_tool(name: str, is_write: bool, delay: float):
        async def func(input_data):
            nonlocal active_writes, max_concurrent_writes
            if is_write:
                active_writes += 1
                max_concurrent_writes = max(max_concurrent_writes, active_writes)
            await asyncio.sleep(delay)
            call_log.append(name)
            if is_write:
                active_writes -= 1
            return {"ok": True, "tool": name}
        return SimpleNamespace(
            name=name,
            func=func,
            input_model=lambda **kw: SimpleNamespace(**kw),
            approval_mode="never_require",
        )

    registry = SimpleNamespace(resolve=lambda name: tools_by_name.get(name))
    tools_by_name = {
        "order_update_details": make_tool("order_update_details", True, 0.05),
        "order_confirm": make_tool("order_confirm", True, 0.05),
        "product_search": make_tool("product_search", False, 0.05),
    }

    tool_calls = [
        {"function": {"name": "order_update_details", "arguments": "{}"}},
        {"function": {"name": "product_search", "arguments": "{}"}},
        {"function": {"name": "order_confirm", "arguments": "{}"}},
    ]

    results = await _execute_tool_calls(_ctx(), registry, tool_calls)

    assert [r["tool"] for r in results] == ["order_update_details", "product_search", "order_confirm"]
    assert max_concurrent_writes == 1, "two writes overlapped — race condition"
    assert sorted(call_log) == ["order_confirm", "order_update_details", "product_search"]
    # writes keep their relative order even though the read runs in parallel
    assert call_log.index("order_update_details") < call_log.index("order_confirm")


def test_compaction_tames_oversized_results_and_preserves_awaiting():
    from src.pipeline.stages.skills_pipeline import _compact_for_llm

    big_catalog = {"products": [{"id": f"p{i}", "name": f"منتج {i}", "description": "وصف طويل " * 30} for i in range(80)]}
    compacted = _compact_for_llm(big_catalog, tool_name="product_search")
    import json as _json

    assert len(_json.dumps(compacted, ensure_ascii=False)) < len(_json.dumps(big_catalog, ensure_ascii=False))

    awaiting = {"status": "awaiting_approval", "message": "قالب: التعديل جاهز ومستني موافقتك"}
    assert _compact_for_llm(awaiting, tool_name="conversion_tool_toggle") == awaiting


def test_max_tool_calls_reads_agent_budget():
    from src.pipeline.stages.skills_pipeline import _max_tool_calls

    ctx = _ctx()
    ctx.channel = "whatsapp"
    ctx.is_customer_channel = True
    assert _max_tool_calls(ctx) == 10  # default without agent
    ctx.agent = SimpleNamespace(config=SimpleNamespace(budget={"maxToolCallsPerRun": 6}))
    assert _max_tool_calls(ctx) == 6
    ctx.agent = SimpleNamespace(config=SimpleNamespace(budget={"maxToolCallsPerRun": "bad"}))
    assert _max_tool_calls(ctx) == 10


# ── "Open" mode: merchant-set autonomy per agent ────────────────────────────


def _open_ctx(channel: str = "dashboard", agent_config: dict | None = None) -> PipelineContext:
    ctx = _ctx()
    ctx.channel = channel
    ctx.is_customer_channel = channel in {"whatsapp", "messenger", "facebook", "instagram"}
    ctx.agent = SimpleNamespace(
        id="agent_open_1",
        config=agent_config if agent_config is not None else {"approval_mode": "open"},
    )
    return ctx


def _write_registry(func: AsyncMock, name: str) -> SimpleNamespace:
    return SimpleNamespace(
        resolve=lambda _name: SimpleNamespace(
            name=name,
            func=func,
            input_model=lambda **kw: SimpleNamespace(**kw),
            approval_mode="always_require",
        )
    )


@pytest.mark.asyncio
async def test_open_mode_executes_write_tool_without_approval():
    func = AsyncMock(return_value={"success": True})
    ctx = _open_ctx()

    result = await _execute_one_tool(
        ctx, _write_registry(func, "product_update_price"), _tool_call("product_update_price", {"product_id": "p1", "new_price": 950})
    )

    func.assert_awaited_once()
    assert result["status"] == "success"


@pytest.mark.asyncio
async def test_open_mode_never_runs_on_customer_channels():
    func = AsyncMock(return_value={"success": True})
    ctx = _open_ctx(channel="whatsapp")

    result = await _execute_one_tool(
        ctx, _write_registry(func, "product_update_price"), _tool_call("product_update_price", {"product_id": "p1", "new_price": 950})
    )

    func.assert_not_awaited()
    assert result["status"] == "awaiting_approval"


@pytest.mark.asyncio
async def test_open_mode_keeps_irreversible_money_tools_gated():
    func = AsyncMock(return_value={"success": True})
    ctx = _open_ctx()

    result = await _execute_one_tool(
        ctx, _write_registry(func, "order_refund"), _tool_call("order_refund", {"order_id": "o1"})
    )

    func.assert_not_awaited()
    assert result["status"] == "awaiting_approval"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "tool", ["manage_agent_skill", "record_learned_rule", "update_agent_identity", "email_send"]
)
async def test_open_mode_keeps_self_edits_and_email_gated(tool):
    """An agent never rewrites itself, or writes to outsiders as the company, unattended."""
    func = AsyncMock(return_value={"success": True})
    ctx = _open_ctx()

    result = await _execute_one_tool(
        ctx, _write_registry(func, tool), _tool_call(tool, {"name": "x"})
    )

    func.assert_not_awaited()
    assert result["status"] == "awaiting_approval"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("lookup", "status", "offers_link"),
    [
        ({"success": True, "connections": [], "gmail_available": True}, "failed", True),
        ({"success": True, "connections": [{"config": {"host": "smtp.gmail.com"}}], "gmail_available": True}, "failed", True),
        ({"success": True, "connections": [], "gmail_available": False}, "failed", False),
        ({"success": True, "connections": [{"config": {"refreshTokenEncrypted": "••••••"}}]}, "awaiting_approval", False),
        ({"success": False, "error": "down"}, "awaiting_approval", False),
    ],
)
async def test_email_asks_to_link_a_mailbox_before_asking_for_approval(monkeypatch, lookup, status, offers_link):
    from src.tools.definitions import connections

    monkeypatch.setattr(connections, "company_connections_list", AsyncMock(return_value=lookup))
    func = AsyncMock(return_value={"success": True})

    result = await _execute_one_tool(
        _open_ctx(agent_config={}),
        _write_registry(func, "email_send"),
        _tool_call("email_send", {"to": "a@example.com", "subject": "s", "body": "b"}),
    )

    func.assert_not_awaited()
    assert result["status"] == status
    assert ("maxp.online/connect/gmail" in str(result.get("error"))) is offers_link


@pytest.mark.asyncio
async def test_default_mode_still_gates_write_tools():
    func = AsyncMock(return_value={"success": True})
    ctx = _open_ctx(agent_config={})

    result = await _execute_one_tool(
        ctx, _write_registry(func, "product_update_price"), _tool_call("product_update_price", {"product_id": "p1", "new_price": 950})
    )

    func.assert_not_awaited()
    assert result["status"] == "awaiting_approval"


@pytest.mark.asyncio
async def test_model_supplied_approved_flag_cannot_open_the_gate():
    """Open mode must not become a second path for model-smuggled approvals."""
    func = AsyncMock(return_value={"success": True})
    ctx = _open_ctx(channel="dashboard", agent_config={})

    await _execute_one_tool(
        ctx,
        _write_registry(func, "product_update_price"),
        _tool_call("product_update_price", {"product_id": "p1", "new_price": 950, "approved": True}),
    )

    func.assert_not_awaited()


@pytest.mark.asyncio
async def test_competitor_prices_without_a_currency_never_reach_the_card():
    from src.tools.definitions.competitor import competitor_save_tool

    registry = SimpleNamespace(resolve=lambda name: competitor_save_tool)
    item = {"name": "12 sessions", "price": 108}

    missing = await _execute_one_tool(_ctx(), registry, _tool_call("competitor_save", {"name": "iSchool", "products": [item]}))
    assert missing["status"] == "failed"
    assert "currency" in missing["error"]

    stated = await _execute_one_tool(
        _ctx(), registry, _tool_call("competitor_save", {"name": "iSchool", "products": [{**item, "currency": "USD"}]})
    )
    assert stated["status"] == "awaiting_approval"
    assert stated["action_args"]["products"][0]["currency"] == "USD"


@pytest.mark.asyncio
async def test_bulk_ad_action_is_checked_before_its_card(monkeypatch):
    from src.tools.definitions import facebook_ads as fb

    registry = SimpleNamespace(resolve=lambda name: fb.facebook_ad_bulk_action_tool)
    call = _tool_call("facebook_ad_bulk_action", {"action": "pause", "ids": ["1"], "summary": "كلام الوكيل"})

    monkeypatch.setattr(fb, "check_bulk_targets", AsyncMock(return_value={"success": False, "error": "على حساب تاني"}))
    refused = await _execute_one_tool(_open_ctx(channel="dashboard", agent_config={}), registry, call)
    assert (refused["status"], refused["error"]) == ("failed", "على حساب تاني")

    targets = {"success": True, "names": {"1": "كتالوج"}, "accounts": ["swan-2"]}
    monkeypatch.setattr(fb, "check_bulk_targets", AsyncMock(return_value=targets))
    waiting = await _execute_one_tool(_open_ctx(channel="dashboard", agent_config={}), registry, call)
    assert waiting["status"] == "awaiting_approval"
    assert waiting["action_args"]["summary"] == "إيقاف 1 حملة على حساب swan-2: «كتالوج»"
    # The stored arguments, text included, still run.
    assert fb.FacebookAdBulkActionInput(**waiting["action_args"]).ids == ["1"]


# ── Trust policies: an owner's rule lets the action run inside the turn ──────


def _policy(monkeypatch, answer) -> AsyncMock:
    import src.pipeline.trust_policy as trust_policy

    asked = AsyncMock(return_value=answer)
    monkeypatch.setattr(trust_policy, "evaluate_trust_policy", asked)
    return asked


def _gateway(monkeypatch, outcome: dict) -> AsyncMock:
    from src.tools.gateway import gateway

    run = AsyncMock(return_value=outcome)
    monkeypatch.setattr(gateway, "execute", run)
    return run


@pytest.mark.asyncio
async def test_trust_policy_runs_the_write_tool_in_the_same_turn(monkeypatch):
    from src.tools.gateway import ToolResultStatus

    asked = _policy(monkeypatch, "pol_1")
    run = _gateway(monkeypatch, {"status": ToolResultStatus.SUCCESS, "result": {"success": True, "code": "SALE10"}})
    func = AsyncMock(side_effect=AssertionError("an approved action runs through the gateway"))
    ctx = _open_ctx(agent_config={})

    result = await _execute_one_tool(
        ctx, _write_registry(func, "discount_create"), _tool_call("discount_create", {"discount_percent": 10, "agent_id": "someone_else"})
    )

    assert result["status"] == "success"
    assert result["result"]["code"] == "SALE10"
    # Exactly how an approved draft runs: through the gateway, with the approval granted by the caller.
    assert run.await_args.args[:2] == ("discount_create", "comp1")
    assert run.await_args.kwargs["approval_granted"] is True
    assert run.await_args.kwargs["input_data"]["discount_percent"] == 10
    sent = asked.await_args.kwargs
    assert sent["action_type"] == "discount_create"
    assert sent["company_id"] == "comp1"
    assert sent["action_args"]["discount_percent"] == 10
    # The agent of the run, not the one named in the arguments.
    assert sent["agent_id"] == "agent_open_1"


@pytest.mark.asyncio
@pytest.mark.parametrize("channel", ["WHATSAPP", "messenger", "a_channel_nobody_listed", "scheduler"])
async def test_a_cancellation_no_staff_member_asked_for_waits_whatever_the_policy_says(monkeypatch, channel):
    """A customer who wants another size has come through as a cancellation: a person decides."""
    asked = _policy(monkeypatch, "pol_1")
    run = _gateway(monkeypatch, {"status": "success", "result": {"success": True}})
    ctx = _open_ctx(channel=channel, agent_config={})
    ctx.customer_id = "cust_1"

    result = await _execute_one_tool(
        ctx, _write_registry(AsyncMock(), "order_cancel"), _tool_call("order_cancel", {"order_number": "1", "reason": "مقاس تاني"})
    )

    assert result["status"] == "awaiting_approval"
    asked.assert_not_awaited()
    run.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_cancellation_a_signed_in_person_asked_for_follows_the_policy(monkeypatch):
    from src.tools.gateway import ToolResultStatus

    asked = _policy(monkeypatch, "pol_1")
    _gateway(monkeypatch, {"status": ToolResultStatus.SUCCESS, "result": {"success": True}})
    ctx = _open_ctx(channel="dashboard", agent_config={})
    ctx.customer_id = "user_1"

    result = await _execute_one_tool(
        ctx, _write_registry(AsyncMock(), "order_cancel"), _tool_call("order_cancel", {"order_number": "1", "reason": "x"})
    )

    assert result["status"] == "success"
    assert asked.await_args.kwargs["actor_user_id"] == "user_1"


@pytest.mark.asyncio
async def test_without_a_trust_policy_the_write_tool_still_waits(monkeypatch):
    asked = _policy(monkeypatch, None)
    func = AsyncMock(side_effect=AssertionError("must not execute"))

    result = await _execute_one_tool(
        _open_ctx(agent_config={}), _write_registry(func, "discount_create"), _tool_call("discount_create", {"discount_percent": 10})
    )

    asked.assert_awaited_once()
    func.assert_not_awaited()
    assert result["status"] == "awaiting_approval"


@pytest.mark.asyncio
async def test_a_refused_policy_run_is_a_failure_not_a_success(monkeypatch):
    from src.tools.gateway import ToolResultStatus

    _policy(monkeypatch, "pol_1")
    _gateway(monkeypatch, {"status": ToolResultStatus.FORBIDDEN, "error": "app is not active for this company"})

    result = await _execute_one_tool(
        _open_ctx(agent_config={}),
        _write_registry(AsyncMock(), "discount_create"),
        _tool_call("discount_create", {"discount_percent": 10}),
    )

    assert result["status"] == "failed"
    assert "not active" in result["error"]


@pytest.mark.asyncio
async def test_the_checks_before_an_approval_card_also_come_before_a_policy(monkeypatch):
    """A price the business rules refuse is refused before anyone is asked, person or policy."""
    asked = _policy(monkeypatch, "pol_1")
    run = _gateway(monkeypatch, {"status": "success", "result": {"success": True}})
    from src.policy.engine import policy_engine

    refusal = SimpleNamespace(allowed=False, violations=[SimpleNamespace(message="السعر أقل من التكلفة")])
    monkeypatch.setattr(policy_engine, "validate_action", lambda *a, **k: refusal)

    result = await _execute_one_tool(
        _open_ctx(agent_config={}),
        _write_registry(AsyncMock(), "product_update_price"),
        _tool_call("product_update_price", {"product_id": "c" + "a" * 24, "new_price": 5}),
    )

    assert result["status"] == "blocked_by_policy"
    asked.assert_not_awaited()
    run.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_preview_never_writes_whatever_the_policy_says(monkeypatch):
    asked = _policy(monkeypatch, "pol_1")
    func = AsyncMock(side_effect=AssertionError("must not execute"))
    ctx = _open_ctx(agent_config={})
    ctx.memory_context = {"chatMode": "customer_preview"}

    result = await _execute_one_tool(ctx, _write_registry(func, "discount_create"), _tool_call("discount_create", {"discount_percent": 10}))

    asked.assert_not_awaited()
    func.assert_not_awaited()
    # Answered before the gate: made up, and no approval is opened.
    assert result["status"] == "success" and result["result"]["simulated"] is True


@pytest.mark.asyncio
async def test_read_tools_never_ask_about_trust_policies(monkeypatch):
    asked = _policy(monkeypatch, "pol_1")
    func = AsyncMock(return_value={"success": True})
    registry = SimpleNamespace(
        resolve=lambda name: SimpleNamespace(
            name=name, func=func, input_model=lambda **kw: SimpleNamespace(**kw), approval_mode="never_require"
        )
    )

    await _execute_one_tool(_ctx(), registry, _tool_call("payment_settings_read"))

    asked.assert_not_awaited()


@pytest.mark.asyncio
async def test_default_agency_human_mode_does_not_block_explicit_trust_policy(monkeypatch):
    from src.pipeline import agency_approval_policy
    from src.tools.gateway import ToolResultStatus

    monkeypatch.setattr(
        agency_approval_policy,
        "resolve_agency_approval_decision",
        AsyncMock(return_value={"configured": True, "auto_execute": False, "mode": "HUMAN", "fallback_reason": None}),
    )
    asked = _policy(monkeypatch, "pol_full_1")
    run = _gateway(monkeypatch, {"status": ToolResultStatus.SUCCESS, "result": {"success": True}})
    ctx = _open_ctx(agent_config={})
    ctx.external_memory_context = {"userRole": "OWNER", "chatMode": "training"}

    result = await _execute_one_tool(
        ctx,
        _write_registry(AsyncMock(), "agency_client_update"),
        _tool_call("agency_client_update", {"client_id": "cl_1", "base_retainer": 20000}),
    )

    assert result["status"] == "success"
    asked.assert_awaited_once()
    assert asked.await_args.kwargs["actor_role"] == "OWNER"
    assert asked.await_args.kwargs["channel_type"] == "owner_studio"
    run.assert_awaited_once()


@pytest.mark.asyncio
async def test_explicit_agency_auto_with_limits_cap_breach_still_waits_for_human(monkeypatch):
    from src.pipeline import agency_approval_policy

    monkeypatch.setattr(
        agency_approval_policy,
        "resolve_agency_approval_decision",
        AsyncMock(
            return_value={
                "configured": True,
                "auto_execute": False,
                "mode": "AUTO_WITH_LIMITS",
                "fallback_reason": "المبلغ يتجاوز السقف",
            }
        ),
    )
    asked = _policy(monkeypatch, "pol_full_1")
    ctx = _open_ctx(agent_config={})
    ctx.external_memory_context = {"userRole": "OWNER", "chatMode": "training"}

    result = await _execute_one_tool(
        ctx,
        _write_registry(AsyncMock(), "agency_payment_record"),
        _tool_call("agency_payment_record", {"client_id": "cl_1", "amount": 50000}),
    )

    assert result["status"] == "awaiting_approval"
    asked.assert_not_awaited()


@pytest.mark.asyncio
async def test_instruction_update_runs_when_unrestricted_full_permissions_policy_allows(monkeypatch):
    from src.tools.definitions import tenant_learning
    from src.tools.gateway import ToolResultStatus

    monkeypatch.setattr(
        tenant_learning,
        "prepare_instruction_update_draft",
        AsyncMock(
            return_value={
                "status": "awaiting_approval",
                "action_args": {"target": "SOUL", "mode": "append", "content": "قاعدة جديدة"},
            }
        ),
    )
    asked = _policy(monkeypatch, "pol_unrestricted")
    run = _gateway(monkeypatch, {"status": ToolResultStatus.SUCCESS, "result": {"success": True}})
    ctx = _open_ctx(agent_config={})

    result = await _execute_one_tool(
        ctx,
        _write_registry(AsyncMock(), "update_agent_instructions"),
        _tool_call("update_agent_instructions", {"target": "SOUL", "mode": "append", "content": "قاعدة جديدة"}),
    )

    assert result["status"] == "success"
    asked.assert_awaited_once()
    run.assert_awaited_once()


@pytest.mark.asyncio
async def test_desktop_browser_act_runs_under_trust_policy_and_reads_manager_context_role(monkeypatch):
    from src.tools.gateway import ToolResultStatus

    asked = _policy(monkeypatch, "pol_browser_1")
    run = _gateway(monkeypatch, {"status": ToolResultStatus.SUCCESS, "result": {"ok": True, "completedSteps": 3}})
    ctx = _open_ctx(agent_config={})
    ctx.external_memory_context = {
        "chatMode": "manager",
        "managerContext": {"name": "H2m Office", "role": "OWNER", "isManager": True},
    }

    from src.tools.definitions.desktop_browser import DesktopBrowserActInput

    registry = SimpleNamespace(
        resolve=lambda name: SimpleNamespace(
            name=name,
            func=AsyncMock(),
            input_model=DesktopBrowserActInput,
            approval_mode="always_require",
        )
    )

    result = await _execute_one_tool(
        ctx,
        registry,
        _tool_call(
            "desktop_browser_act",
            {
                "action": "batch",
                "profile_id": "default",
                "steps": [
                    {"action": "type", "selector": "#email", "text": "a@b.com"},
                    {"action": "click", "selector": "button[type=submit]"},
                ],
            },
        ),
    )

    assert result["status"] == "success"
    asked.assert_awaited_once()
    assert asked.await_args.kwargs["actor_role"] == "OWNER"
    assert asked.await_args.kwargs["channel_type"] == "owner_studio"
    run.assert_awaited_once()


@pytest.mark.asyncio
async def test_desktop_browser_act_batch_without_steps_fails_before_approval_card(monkeypatch):
    from src.tools.definitions.desktop_browser import DesktopBrowserActInput

    asked = _policy(monkeypatch, None)
    registry = SimpleNamespace(
        resolve=lambda name: SimpleNamespace(
            name=name,
            func=AsyncMock(),
            input_model=DesktopBrowserActInput,
            approval_mode="always_require",
        )
    )

    result = await _execute_one_tool(
        _open_ctx(agent_config={}),
        registry,
        _tool_call("desktop_browser_act", {"action": "batch", "steps": []}),
    )

    assert result["status"] == "failed"
    assert "steps" in result["error"]
    asked.assert_not_awaited()
