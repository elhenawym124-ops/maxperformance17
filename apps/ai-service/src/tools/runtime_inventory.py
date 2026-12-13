"""Single source of truth for the tools an agent actually gets at runtime.

Why this exists (2026-12-12, agentchat_1797113866907_5iyvw): the manager-chat
capability manifest in the Node backend described the agent's tools from a
hand-written list. It advertised `update_agent_instructions` and
`update_agent_capabilities` — which the chat path never binds — and omitted
`manage_agent_skill`, which it always binds. The agent then flipped four times
in one conversation ("مش متاحة" → "موجودة والغلط مني" → "مش متاحة" → "مفيش
مسار تنفيذ") and the owner could not tell what the agent can actually do.

2026-12-13: the owner wanted the opposite behaviour on purpose — an agent in the
agent-profile chat must be able to propose an edit to its own instruction files.
`update_agent_instructions` is bound here for every role: the pipeline strips
`approved` from model arguments, so the turn can only produce an approval draft
the owner clicks, and `_self_edit_target` pins the write to the running agent in
that tenant. `update_agent_capabilities` stays out — granting tools is a
privilege change, not an instruction edit.

The inventory is derived here, once, and consumed both by the chat loader
(what gets bound) and by the admin endpoint (what gets advertised).
"""

from __future__ import annotations

from typing import Any

# Bound for every role on the manager-chat path — see `_load_chat_agent`.
MANAGER_CHAT_SELF_TOOLS: tuple[str, ...] = (
    "record_learned_rule",
    "manage_agent_skill",
    "update_agent_instructions",
    "list_company_skills",
)


def _add(names: list[str], value: Any) -> None:
    name = str(value or "").strip()
    if name and name not in names:
        names.append(name)


def manager_chat_binding(allowed_tools: list[str] | None) -> list[str]:
    """Exactly what `_load_chat_agent` appends before building the agent."""
    tools: list[str] = []
    for tool in allowed_tools or []:
        _add(tools, tool)
    for tool in MANAGER_CHAT_SELF_TOOLS:
        _add(tools, tool)
    return tools


def effective_chat_tools(
    allowed_tools: list[str] | None,
    role: str | None,
    allowed_skills: list[str] | None = None,
) -> list[str]:
    """What the skills pipeline can actually offer this agent in a chat turn.

    Mirrors `skills_pipeline._filter_skills_for_agent`: agent row tools ∪
    self-edit additions ∪ skill-manifest tools ∪ catalog role grants, then
    restricted to tools that exist in the registry (the filter drops the rest,
    so advertising them would be the same lie in a new place).
    """
    names = manager_chat_binding(allowed_tools)

    skills = [str(skill) for skill in (allowed_skills or []) if str(skill).strip()]
    if skills:
        try:
            from src.skills.integration import get_skill_allowed_tools, get_skill_tool_names

            for skill in skills:
                for tool in get_skill_allowed_tools(skill):
                    _add(names, tool)
            for tool in get_skill_tool_names():
                _add(names, tool)
        except Exception:  # pragma: no cover - fail-soft inventory
            pass

    try:
        from src.tools.catalog import get_catalog_tools_for_role

        for tool in get_catalog_tools_for_role(role):
            _add(names, tool)
    except Exception:  # pragma: no cover - fail-soft inventory
        pass

    try:
        from src.tools.names import canonical_tool_name
        from src.tools.registry import get_all_tools

        registered = {canonical_tool_name(str(tool.name)).lower() for tool in get_all_tools()}
        names = [name for name in names if canonical_tool_name(name).lower() in registered]
    except Exception:  # pragma: no cover - registry unavailable
        pass

    return names
