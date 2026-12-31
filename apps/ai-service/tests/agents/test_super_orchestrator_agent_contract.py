from __future__ import annotations

import json
from pathlib import Path

from src.agents.loader import _discover_templates
from src.agents.role_registry import get_role
from src.services.thinking_level import apply_thinking_level, resolve_thinking_level
from src.tools.agent_budget import (
    SAFE_CAP_MAX_ROUNDS,
    SAFE_CAP_MAX_TOOL_CALLS,
    SUPER_CAP_MAX_ROUNDS,
    SUPER_CAP_MAX_TOOL_CALLS,
    resolve_max_rounds,
    resolve_max_tool_calls,
)
from src.tools.names import canonical_tool_name
from src.tools.registry import (
    DIRECT_WRITE_TOOL_NAMES,
    SELF_EDIT_ROLES,
    SELF_SERVICE_SKILL_ROLES,
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
)

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "super-orchestrator-agent"
MANIFEST_PATH = AGENT_DIR / "agent.json"


def _manifest() -> dict:
    with open(MANIFEST_PATH, encoding="utf-8") as f:
        return json.load(f)


def test_contract_folder_has_all_files():
    for filename in ("agent.json", "SOUL.md", "PERSONA.md", "TOOLS.md", "AGENTS.md", "evals.json"):
        assert (AGENT_DIR / filename).exists(), filename


def test_discovered_by_loader_with_instructions():
    templates = {t["slug"]: t for t in _discover_templates()}
    template = templates.get("super-orchestrator-agent")
    assert template is not None, "super-orchestrator-agent must be discovered from backend/agents"
    assert template["role"] == "SUPER_ORCHESTRATOR"
    assert template["instructions_soul"], "SOUL.md must be attached"
    assert template["instructions_tools"], "TOOLS.md must be attached"
    assert template["instructions_persona"], "PERSONA.md must be attached"
    assert template["instructions_agents"], "AGENTS.md must be attached"


def test_role_registered_with_elevated_memory_and_self_edit():
    spec = get_role("SUPER_ORCHESTRATOR")
    assert spec.domain == "EXECUTIVE"
    assert spec.memory_policy.get("retain_days", 0) >= 180
    assert "SUPER_ORCHESTRATOR" in SELF_SERVICE_SKILL_ROLES
    assert "SUPER_ORCHESTRATOR" in SELF_EDIT_ROLES


def test_every_allowed_tool_resolves_in_registry():
    from src.tools.catalog_seed import CURATED_CAPABILITIES

    catalog_names = {str(c["name"]) for c in CURATED_CAPABILITIES}
    manifest = _manifest()
    unresolved = [
        name
        for name in manifest["allowedTools"]
        if get_tool(canonical_tool_name(name)) is None
        and canonical_tool_name(name) not in catalog_names
    ]
    assert unresolved == [], f"allowedTools not found in registry: {unresolved}"


def test_manifest_tools_match_role_yaml():
    manifest = _manifest()
    manifest_tools = {canonical_tool_name(n) for n in manifest["allowedTools"]}
    role_tools = set(get_tool_names_for_role("SUPER_ORCHESTRATOR"))
    assert role_tools == manifest_tools, (
        "role_tools.yaml SUPER_ORCHESTRATOR must mirror agent.json allowedTools; "
        f"yaml-only={sorted(role_tools - manifest_tools)}, "
        f"manifest-only={sorted(manifest_tools - role_tools)}"
    )


def test_desktop_workspace_and_super_tools_present():
    manifest_tools = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    for expected in (
        "desktop_bridge_status",
        "desktop_browser_open",
        "desktop_browser_snapshot",
        "desktop_browser_screenshot",
        "desktop_browser_act",
        "desktop_local_mcp_list",
        "desktop_local_mcp_call",
        "desktop_workspace_list",
        "desktop_workspace_read",
        "desktop_workspace_write",
        "remote_mcp_tools_list",
        "remote_mcp_call_tool",
        "agent_spawn",
        "scheduler_create_job",
        "delegate_task",
        "handoff_to_agent",
        "record_learned_rule",
        "manage_agent_skill",
        "read_agent_instructions",
        "update_agent_instructions",
        "update_agent_capabilities",
    ):
        assert expected in manifest_tools, expected


def test_write_tools_remain_approval_gated():
    manifest = _manifest()
    for name in manifest["allowedTools"]:
        canonical = canonical_tool_name(name)
        if canonical in WRITE_TOOL_NAMES and canonical not in DIRECT_WRITE_TOOL_NAMES:
            tool = get_tool(canonical)
            if tool is not None:
                assert tool.approval_mode == "always_require", canonical


def test_elevated_budget_caps_isolated_to_super_orchestrator():
    assert resolve_max_rounds({"role": "SUPER_ORCHESTRATOR", "maxRounds": 24}) == SUPER_CAP_MAX_ROUNDS == 24
    assert resolve_max_tool_calls({"role": "SUPER_ORCHESTRATOR", "maxToolCallsPerRun": 48}) == SUPER_CAP_MAX_TOOL_CALLS == 48
    # Other roles remain strictly bounded by SAFE_CAP
    assert resolve_max_rounds({"role": "EXECUTIVE_ASSISTANT", "maxRounds": 24}) == SAFE_CAP_MAX_ROUNDS == 16
    assert resolve_max_tool_calls({"role": "EXECUTIVE_ASSISTANT", "maxToolCallsPerRun": 48}) == SAFE_CAP_MAX_TOOL_CALLS == 32


def test_deep_thinking_levels_resolve_cleanly():
    assert resolve_thinking_level({"reasoning_effort": "high"}, None) == "deep"
    assert resolve_thinking_level({"reasoning_effort": "xhigh"}, None) == "deep"
    assert resolve_thinking_level({"reasoning_effort": "max"}, None) == "deep"
    assert resolve_thinking_level({"reasoning_effort": "medium"}, None) == "low"
    assert apply_thinking_level("deepseek-v4.1-flash", "deep") == "deepseek-v4.1-flash"
    assert apply_thinking_level("deepseek-chat", "deep") == "deepseek-reasoner"


def test_evals_and_soul_compliance():
    with open(AGENT_DIR / "evals.json", encoding="utf-8") as f:
        evals = json.load(f)
    scenarios = evals.get("scenarios") or []
    assert len(scenarios) >= 4
    for scenario in scenarios:
        assert scenario.get("name")
        assert scenario.get("input")

    soul = (AGENT_DIR / "SOUL.md").read_text(encoding="utf-8")
    for banned in ("مسؤول عن", "مش شأن", "لا أفهم", "لا شأن لي", "فقط ولا"):
        assert banned not in soul, f"Banned negative constraint in SOUL.md: {banned}"
