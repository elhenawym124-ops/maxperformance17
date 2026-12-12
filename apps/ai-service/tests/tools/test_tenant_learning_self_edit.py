"""Self-edit surfaces: instruction files + capability grants.

The runtime reads instructions from `persona` JSONB, so these tests use the real
SQLAlchemy Agent row: a write that lands on the legacy `soul` column alone is
shadowed by `persona.soulInstructions` and changes nothing in production (the
same column-mismatch class as the 2026-12-11 identity bug).
"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.db.models.agent import Agent as AgentModel
from src.pipeline.agent_scope import agent_scope
from src.tools.definitions.tenant_learning import (
    UpdateAgentCapabilitiesInput,
    UpdateAgentInstructionsInput,
    update_agent_capabilities,
    update_agent_instructions,
)


def _session_with_agent(agent: AgentModel) -> AsyncMock:
    """Fake AsyncSession whose lookups return the given real Agent row."""
    session = AsyncMock()
    result = MagicMock()
    result.scalar_one_or_none.return_value = agent
    result.scalars.return_value.first.return_value = agent
    session.execute.return_value = result
    session.commit = AsyncMock()
    session.add = MagicMock()
    session.rollback = AsyncMock()
    return session


def _nour(**overrides) -> AgentModel:
    defaults = {
        "id": "agent_nour",
        "company_id": "comp_1",
        "name": "نور — منسقة التسجيل",
        "role": "EDUCATION_CENTER",
        "persona": {"soulInstructions": "روح قديمة", "language": "ar"},
        "allowed_tools": ["education_info"],
        "allowed_skills": ["education-center-info"],
    }
    defaults.update(overrides)
    return AgentModel(**defaults)


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
@patch("src.db.session.async_session")
async def test_instruction_request_waits_for_approval(mock_async_session, mock_audit):
    agent = _nour()
    session = _session_with_agent(agent)
    mock_async_session.return_value.__aenter__.return_value = session

    inp = UpdateAgentInstructionsInput(
        company_id="comp_1",
        target="SOUL",
        mode="append",
        content="لو العميل سأل عن الخصم، حوّله للفريق.",
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_instructions(inp)

    assert res["status"] == "awaiting_approval"
    assert res["action_args"]["agent_id"] == "agent_nour"
    assert res["action_args"]["target"] == "SOUL"
    assert res["action_args"]["mode"] == "append"
    assert res["action_args"]["approved"] is True
    assert res["action_args"]["previous_excerpt"] == "روح قديمة"
    # Nothing is written before the owner approves.
    assert agent.persona["soulInstructions"] == "روح قديمة"
    session.commit.assert_not_awaited()
    assert mock_audit.await_args.kwargs["action"] == "AGENT_INSTRUCTIONS_UPDATE_REQUESTED"


@pytest.mark.asyncio
@patch("src.services.agent_registry.get_agent_registry")
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
@patch("src.db.session.async_session")
async def test_approved_append_lands_on_persona_and_evicts_runtime(
    mock_async_session,
    mock_audit,
    mock_registry,
):
    agent = _nour()
    session = _session_with_agent(agent)
    mock_async_session.return_value.__aenter__.return_value = session
    registry = MagicMock()
    mock_registry.return_value = registry

    inp = UpdateAgentInstructionsInput(
        company_id="comp_1",
        target="SOUL",
        mode="append",
        content="لو العميل سأل عن الخصم، حوّله للفريق.",
        approved=True,
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_instructions(inp)

    assert res["success"] is True
    merged = agent.persona["soulInstructions"]
    assert merged.startswith("روح قديمة")
    assert "لو العميل سأل عن الخصم" in merged
    # The legacy snapshot follows, but persona is what the runtime reads.
    assert agent.soul == merged
    assert agent.persona["language"] == "ar"
    session.commit.assert_awaited()
    registry.remove.assert_called_once_with("comp_1", "agent_nour")
    assert mock_audit.await_args.kwargs["action"] == "AGENT_INSTRUCTIONS_UPDATED"


@pytest.mark.asyncio
@patch("src.services.agent_registry.get_agent_registry")
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
@patch("src.db.session.async_session")
async def test_approved_replace_rewrites_agents_file(mock_async_session, mock_audit, mock_registry):
    agent = _nour(persona={"soulInstructions": "روح قديمة", "agentInstructions": "قديم"})
    mock_async_session.return_value.__aenter__.return_value = _session_with_agent(agent)
    mock_registry.return_value = MagicMock()

    inp = UpdateAgentInstructionsInput(
        company_id="comp_1",
        target="AGENTS",
        mode="replace",
        content="فريق واحد بس: التسليم للبشري في 6 حالات.",
        approved=True,
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_instructions(inp)

    assert res["success"] is True
    assert agent.persona["agentInstructions"] == "فريق واحد بس: التسليم للبشري في 6 حالات."
    # SOUL was not touched.
    assert agent.persona["soulInstructions"] == "روح قديمة"


@pytest.mark.asyncio
async def test_instruction_input_is_validated_before_any_write():
    base = {"company_id": "comp_1", "mode": "append", "content": "نص"}
    bad_target = await update_agent_instructions(
        UpdateAgentInstructionsInput(target="SKILLS", **base)
    )
    empty = await update_agent_instructions(
        UpdateAgentInstructionsInput(target="SOUL", mode="append", content="   ", company_id="comp_1")
    )
    too_long = await update_agent_instructions(
        UpdateAgentInstructionsInput(
            target="SOUL", mode="append", content="x" * 20_001, company_id="comp_1"
        )
    )
    bad_mode = await update_agent_instructions(
        UpdateAgentInstructionsInput(target="SOUL", mode="prepend", content="نص", company_id="comp_1")
    )

    for result in (bad_target, empty, too_long, bad_mode):
        assert result["success"] is False
        assert result["error"]


@pytest.mark.asyncio
async def test_instruction_edits_cannot_target_another_agent():
    inp = UpdateAgentInstructionsInput(
        company_id="comp_1",
        target="SOUL",
        content="نص",
        agent_id="agent_other",
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_instructions(inp)

    assert res["success"] is False
    assert "وكيل تاني" in res["error"]


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
@patch("src.db.session.async_session")
async def test_capability_request_waits_for_approval(mock_async_session, mock_audit):
    agent = _nour()
    session = _session_with_agent(agent)
    mock_async_session.return_value.__aenter__.return_value = session

    inp = UpdateAgentCapabilitiesInput(
        company_id="comp_1",
        tools=["education_demo_day_list", "education_info"],
        skills=["education-enrollment"],
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_capabilities(inp)

    assert res["status"] == "awaiting_approval"
    assert res["action_args"]["agent_id"] == "agent_nour"
    assert res["action_args"]["tools"] == ["education_demo_day_list", "education_info"]
    assert res["action_args"]["previous_state"]["tools"] == ["education_info"]
    assert agent.allowed_tools == ["education_info"]
    session.commit.assert_not_awaited()
    assert mock_audit.await_args.kwargs["action"] == "AGENT_CAPABILITIES_UPDATE_REQUESTED"


@pytest.mark.asyncio
@patch("src.services.agent_registry.get_agent_registry")
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
@patch("src.db.session.async_session")
async def test_approved_capability_add_dedupes_and_evicts(mock_async_session, mock_audit, mock_registry):
    agent = _nour()
    mock_async_session.return_value.__aenter__.return_value = _session_with_agent(agent)
    registry = MagicMock()
    mock_registry.return_value = registry

    inp = UpdateAgentCapabilitiesInput(
        company_id="comp_1",
        tools=["education_info", "education_demo_day_list"],
        skills=["education-center-info", "education-enrollment"],
        approved=True,
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_capabilities(inp)

    assert res["success"] is True
    assert agent.allowed_tools == ["education_info", "education_demo_day_list"]
    assert agent.allowed_skills == ["education-center-info", "education-enrollment"]
    registry.remove.assert_called_once_with("comp_1", "agent_nour")
    assert mock_audit.await_args.kwargs["action"] == "AGENT_CAPABILITIES_UPDATED"


@pytest.mark.asyncio
@patch("src.services.agent_registry.get_agent_registry")
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
@patch("src.db.session.async_session")
async def test_approved_capability_remove(mock_async_session, mock_audit, mock_registry):
    agent = _nour(
        allowed_tools=["education_info", "education_demo_day_list"],
        allowed_skills=["education-center-info"],
    )
    mock_async_session.return_value.__aenter__.return_value = _session_with_agent(agent)
    mock_registry.return_value = MagicMock()

    inp = UpdateAgentCapabilitiesInput(
        company_id="comp_1",
        action="remove",
        tools=["education_info"],
        skills=["education-center-info"],
        approved=True,
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_capabilities(inp)

    assert res["success"] is True
    assert agent.allowed_tools == ["education_demo_day_list"]
    assert agent.allowed_skills == []


@pytest.mark.asyncio
async def test_capabilities_reject_unknown_and_blocked_tools():
    unknown = await update_agent_capabilities(
        UpdateAgentCapabilitiesInput(company_id="comp_1", tools=["totally_made_up_tool"])
    )
    blocked = await update_agent_capabilities(
        UpdateAgentCapabilitiesInput(company_id="comp_1", tools=["agent_spawn"])
    )
    empty = await update_agent_capabilities(
        UpdateAgentCapabilitiesInput(company_id="comp_1", tools=[], skills=[])
    )

    assert unknown["success"] is False and "غير معروفة" in unknown["error"]
    assert blocked["success"] is False and "لوحة الصلاحيات" in blocked["error"]
    assert empty["success"] is False


@pytest.mark.asyncio
async def test_capability_edits_cannot_target_another_agent():
    inp = UpdateAgentCapabilitiesInput(
        company_id="comp_1",
        tools=["education_info"],
        agent_id="agent_other",
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_capabilities(inp)

    assert res["success"] is False
    assert "وكيل تاني" in res["error"]


def test_self_edit_tools_are_approval_gated():
    from src.tools.registry import WRITE_TOOL_NAMES, get_all_tools, get_tool

    all_names = {tool.name for tool in get_all_tools()}
    for name in ("update_agent_instructions", "update_agent_capabilities"):
        assert name in all_names, f"{name} must be registered for the runtime agent"
        assert name in WRITE_TOOL_NAMES
        tool = get_tool(name)
        assert tool is not None, name
        assert tool.approval_mode == "always_require", name


def test_education_center_gets_self_edit_tools_but_not_skill_manager():
    from src.tools.registry import (
        SELF_EDIT_ROLES,
        SELF_SERVICE_SKILL_ROLES,
        get_tool_names_for_role,
    )

    assert "EDUCATION_CENTER" in SELF_EDIT_ROLES
    assert "EDUCATION_CENTER" not in SELF_SERVICE_SKILL_ROLES

    names = get_tool_names_for_role("EDUCATION_CENTER")
    assert "update_agent_instructions" in names
    assert "update_agent_capabilities" in names
    # Capability escalation through skills stays closed for the front desk.
    assert "manage_agent_skill" not in names
    # Learning stays universal.
    assert "record_learned_rule" in names
