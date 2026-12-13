"""The inventory the capability manifest reads must match what the chat binds."""

from __future__ import annotations

import pytest

from src.tools.runtime_inventory import effective_chat_tools, manager_chat_binding


def test_manager_binding_adds_the_tools_the_chat_actually_binds():
    # 2026-12-12: the manifest advertised update_agent_instructions /
    # update_agent_capabilities (never bound here) and omitted manage_agent_skill
    # (always bound), so the agent contradicted itself four times.
    assert manager_chat_binding(["education_info"]) == [
        "education_info",
        "record_learned_rule",
        "manage_agent_skill",
        "update_agent_instructions",
        "list_company_skills",
    ]


def test_manager_binding_never_duplicates_an_existing_tool():
    tools = manager_chat_binding(
        ["education_info", "record_learned_rule", "manage_agent_skill", "update_agent_instructions", "list_company_skills"]
    )
    assert tools == [
        "education_info",
        "record_learned_rule",
        "manage_agent_skill",
        "update_agent_instructions",
        "list_company_skills",
    ]


def test_manager_binding_tolerates_an_empty_row():
    assert manager_chat_binding(None) == [
        "record_learned_rule",
        "manage_agent_skill",
        "update_agent_instructions",
        "list_company_skills",
    ]


def test_instruction_self_edit_is_bound_for_any_role_on_the_manager_chat():
    # 2026-12-13: an agent profile chat must be able to propose an edit to its own
    # instructions. The role gate in the registry (SELF_EDIT_ROLES) does not apply
    # on this path: the owner is the one chatting, the pipeline strips `approved`
    # from model arguments, and the write stays pinned to the running agent.
    tools = manager_chat_binding([])
    assert "update_agent_instructions" in tools
    # Granting tools is a privilege change, not an instruction edit — still out.
    assert "update_agent_capabilities" not in tools


@pytest.mark.skipif(
    not __import__("importlib").util.find_spec("agent_framework"),
    reason="registry needs agent_framework",
)
def test_effective_chat_tools_drops_tools_the_registry_does_not_have():
    tools = effective_chat_tools(
        ["education_info", "made_up_tool_xyz"],
        "EDUCATION_CENTER",
        ["education-center-info"],
    )
    assert "education_info" in tools
    assert "manage_agent_skill" in tools
    assert "made_up_tool_xyz" not in tools
