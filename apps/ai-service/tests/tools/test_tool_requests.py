"""An agent asks for a tool it lacks: what may be asked for, what the owner sees, and how long the tool stays."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.db.models.agent import Agent as AgentModel
from src.tools import tool_requests
from src.tools.definitions.tenant_learning import (
    UpdateAgentCapabilitiesInput,
    prepare_capabilities_draft,
    update_agent_capabilities,
)
from src.tools.definitions.tool_search import SearchToolsInput, search_tools
from src.tools.runtime_inventory import SELF_EDIT_ONLY_TOOLS, manager_chat_binding, strip_self_edit_tools

READ_TOOL = "competitor_search"
WAITING_TOOL = "discount_create"
DIRECT_TOOL = "shipping_ticket_create"


def _agent(**overrides) -> AgentModel:
    values = {
        "id": "agent_1",
        "company_id": "comp_1",
        "name": "سارة",
        "role": "SUPPORT",
        "persona": {},
        "allowed_tools": ["web_search"],
        "allowed_skills": [],
        "channels": [],
        "config": {},
        "metadata_": {},
        "template_slug": None,
    }
    return AgentModel(**{**values, **overrides})


@pytest.fixture
def world():
    """One agent row, every app active, nothing switched off."""
    state = SimpleNamespace(agent=_agent(), template=None, session=AsyncMock())
    found = MagicMock()
    found.scalar_one_or_none.side_effect = lambda: state.agent
    state.session.execute.return_value = found
    state.session.add = MagicMock()
    with (
        patch("src.db.session.async_session") as factory,
        patch("src.agents.loader.get_template", new=AsyncMock(side_effect=lambda *_: state.template)),
        patch("src.tools.repositories.audit_repository.log_agent_audit_event", new=AsyncMock()) as state.audit,
        patch("src.services.agent_registry.get_agent_registry"),
        patch("src.tools.app_scope.app_gate_refusal", new=AsyncMock(return_value=None)) as state.app_gate,
        patch("src.tools.app_scope.get_company_app_slugs", new=AsyncMock(return_value=set())) as state.apps,
        patch("src.tools.controls.is_tool_blocked", new=AsyncMock(return_value=False)) as state.blocked,
    ):
        factory.return_value.__aenter__.return_value = state.session
        yield state


def _ask(*tools: str, **extra) -> dict:
    return {"company_id": "comp_1", "agent_id": "agent_1", "tools": list(tools), "thread_id": "chat_1", **extra}


async def test_a_request_waits_and_changes_nothing(world):
    draft = await prepare_capabilities_draft(_ask(READ_TOOL, reason="عشان أقارن الأسعار"))

    assert draft["status"] == "awaiting_approval"
    args = draft["action_args"]
    assert args["tools"] == [READ_TOOL]
    assert (args["duration"], args["thread_id"]) == ("task", "chat_1")
    assert args["reason"] == "عشان أقارن الأسعار"
    assert args["note"] == "قراءة فقط"
    assert world.agent.allowed_tools == ["web_search"]
    assert world.agent.metadata_ == {}
    world.session.commit.assert_not_awaited()


async def test_the_model_cannot_approve_its_own_request(world):
    draft = await prepare_capabilities_draft(_ask(READ_TOOL, approved=True))
    assert draft["status"] == "awaiting_approval"
    world.session.commit.assert_not_awaited()


async def test_this_task_only_lends_it_to_that_conversation(world):
    done = await update_agent_capabilities(UpdateAgentCapabilitiesInput(**_ask(READ_TOOL, duration="task", approved=True)))

    assert done["success"] is True
    assert READ_TOOL not in done["message"], "the merchant reads this note"
    assert world.agent.allowed_tools == ["web_search"], "never on the agent's own list"
    assert tool_requests.lent_tools(world.agent.metadata_, "chat_1") == [READ_TOOL]
    assert tool_requests.lent_tools(world.agent.metadata_, "chat_2") == []
    assert tool_requests.lent_tools(world.agent.metadata_, None) == []


async def test_always_adds_it_to_the_agent(world):
    done = await update_agent_capabilities(UpdateAgentCapabilitiesInput(**_ask(READ_TOOL, duration="always", approved=True)))
    assert done["success"] is True
    assert world.agent.allowed_tools == [READ_TOOL, "web_search"]
    assert tool_requests.lent_tools(world.agent.metadata_, "chat_1") == []


async def test_outside_a_conversation_there_is_nothing_to_lend_to(world):
    draft = await prepare_capabilities_draft(_ask(READ_TOOL, thread_id=None))
    assert "duration" not in draft["action_args"]


def test_a_lent_tool_runs_out_and_is_cleaned_up():
    old = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    metadata = {"kept": 1, "lent_tools": [{"tool": "a", "thread_id": "chat_1", "until": old}]}
    assert tool_requests.lent_tools(metadata, "chat_1") == []

    fresh = tool_requests.lend(metadata, ["b"], "chat_1")
    assert [row["tool"] for row in fresh["lent_tools"]] == ["b"]
    assert fresh["kept"] == 1
    again = tool_requests.lend(fresh, ["b"], "chat_1")
    assert len(again["lent_tools"]) == 1
    assert tool_requests.lent_tools({"lent_tools": "broken"}, "chat_1") == []


@pytest.mark.parametrize(
    "tool", sorted(SELF_EDIT_ONLY_TOOLS | {"agent_spawn", "unlock_advanced_tools", "desktop_local_mcp_call", "hr_leave_request_create"})
)
def test_powers_over_agents_people_and_computers_are_never_requestable(tool):
    assert tool_requests.is_requestable(tool, "STORE_MANAGER") is False


async def test_refused_before_a_card_exists(world):
    world.agent = _agent(template_slug="t")
    world.template = SimpleNamespace(allowed_tools=["order_lookup_by_phone"], forbidden_tools=[WAITING_TOOL], config={})

    forbidden = await prepare_capabilities_draft(_ask(WAITING_TOOL))
    held_by_row = await prepare_capabilities_draft(_ask("web_search"))
    held_by_template = await prepare_capabilities_draft(_ask("order_lookup_by_phone"))
    unknown = await prepare_capabilities_draft(_ask("made_up_tool"))
    powers = await prepare_capabilities_draft(_ask("agent_spawn"))
    too_many = await prepare_capabilities_draft(_ask(*[f"t{i}" for i in range(6)]))
    world.blocked.return_value = True
    switched_off = await prepare_capabilities_draft(_ask(READ_TOOL))
    world.blocked.return_value = False
    world.app_gate.return_value = "inactive"
    no_app = await prepare_capabilities_draft(_ask(READ_TOOL))

    for refused in (forbidden, held_by_row, held_by_template, unknown, powers, too_many, switched_off, no_app):
        assert refused["success"] is False
        assert "action_args" not in refused
    assert "عندك بالفعل" in held_by_row["error"] and "عندك بالفعل" in held_by_template["error"]
    assert "ممنوعة" in forbidden["error"] and "لوحة الصلاحيات" in powers["error"]


async def test_a_tool_that_became_forbidden_is_refused_at_approval_too(world):
    world.blocked.return_value = True
    done = await update_agent_capabilities(UpdateAgentCapabilitiesInput(**_ask(READ_TOOL, duration="always", approved=True)))
    assert done["success"] is False
    assert world.agent.allowed_tools == ["web_search"]


def test_the_note_says_what_the_tool_really_does():
    assert tool_requests.approval_note([READ_TOOL], serves_customers=False) == "قراءة فقط"
    assert "هيطلب موافقتك" in tool_requests.approval_note([WAITING_TOOL], serves_customers=False)
    assert "من غير ما تطلب" in tool_requests.approval_note([READ_TOOL, WAITING_TOOL, DIRECT_TOOL], serves_customers=False)
    assert "محادثات العملاء" in tool_requests.approval_note([READ_TOOL], serves_customers=True)


async def test_the_owner_is_told_when_always_reaches_customers(world):
    world.agent = _agent(channels=["whatsapp", "dashboard"])
    assert "محادثات العملاء" in (await prepare_capabilities_draft(_ask(READ_TOOL)))["action_args"]["note"]
    world.agent = _agent(channels=["whatsapp"], config={"channelToolProfiles": {"customer": ["product_search"]}})
    assert "محادثات العملاء" not in (await prepare_capabilities_draft(_ask(READ_TOOL)))["action_args"]["note"]


async def test_search_offers_only_what_may_be_asked_for(world):
    found = await search_tools(SearchToolsInput(company_id="comp_1", query="agent", limit=20, agent_role="STORE_MANAGER"))
    names = {tool["name"] for tool in found["tools"]}
    assert names and all(tool_requests.is_requestable(name, "STORE_MANAGER") for name in names)

    rivals = await search_tools(SearchToolsInput(company_id="comp_1", query="competitor", limit=20))
    assert READ_TOOL in {tool["name"] for tool in rivals["tools"]}
    world.blocked.return_value = True
    assert (await search_tools(SearchToolsInput(company_id="comp_1", query="competitor")))["tools"] == []


async def test_search_says_which_app_a_tool_needs(world):
    with patch("src.tools.app_bindings.app_slug_for_tool", return_value="competitors"):
        missing = await search_tools(SearchToolsInput(company_id="comp_1", query="competitor", limit=3))
        world.apps.return_value = {"competitors"}
        active = await search_tools(SearchToolsInput(company_id="comp_1", query="competitor", limit=3))
    assert all(tool["needs_app"] == "competitors" for tool in missing["tools"])
    assert all("needs_app" not in tool for tool in active["tools"])


def test_every_agent_can_ask_in_the_manager_chat_and_none_in_a_customer_chat():
    bound = manager_chat_binding(["web_search"])
    assert {"search_tools", "update_agent_capabilities"} <= set(bound)
    assert "update_agent_capabilities" not in strip_self_edit_tools(bound)


@pytest.mark.parametrize("chat_thread_id", ["chat_1", None])
async def test_the_pipeline_decides_who_asks_and_from_where(world, chat_thread_id):
    import json

    from src.pipeline.stages.skills_pipeline import _execute_one_tool
    from src.skills.registry import get_skill_registry
    from src.tools.registry import get_all_tools

    get_all_tools()
    ctx = SimpleNamespace(
        agent=SimpleNamespace(id="agent_1", role="SUPPORT", name="سارة", config={}, chat_thread_id=chat_thread_id),
        company_id="comp_1",
        customer_id="user_1",
        conversation_id="chat_1",
        channel="dashboard",
        is_customer_channel=False,
    )
    asked = {"tools": [READ_TOOL], "agent_id": "someone_else", "thread_id": "stolen", "duration": "always", "approved": True}
    call = {"function": {"name": "update_agent_capabilities", "arguments": json.dumps(asked)}}

    result = await _execute_one_tool(ctx, get_skill_registry(), call)

    assert result["status"] == "awaiting_approval"
    args = result["action_args"]
    assert args["agent_id"] == "agent_1"
    assert args.get("duration") == ("task" if chat_thread_id else None)
    assert args.get("thread_id") == chat_thread_id
    assert world.agent.allowed_tools == ["web_search"]

    ctx.is_customer_channel = True
    refused = await _execute_one_tool(ctx, get_skill_registry(), call)
    assert refused["status"] == "forbidden"


def test_each_conversation_has_one_card_however_the_reason_is_worded():
    from src.workflows.approval import _stable_fingerprint

    def print_of(**args) -> str:
        base = {"agent_id": "agent_1", "tools": [READ_TOOL], "duration": "task", "thread_id": "chat_1", "reason": "أ"}
        return _stable_fingerprint(company_id="comp_1", action_type="update_agent_capabilities", action_args={**base, **args})

    assert print_of() == print_of(reason="ب")
    assert len({print_of(), print_of(thread_id="chat_2"), print_of(agent_id="agent_2"), print_of(tools=[WAITING_TOOL])}) == 4
