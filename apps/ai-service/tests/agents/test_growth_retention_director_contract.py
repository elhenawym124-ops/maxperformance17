"""Contract tests for growth-retention-director-agent template & GROWTH_DIRECTOR role."""
from __future__ import annotations

import json
from pathlib import Path

from src.agents.base import BaseAgent, BaseAgentConfig
from src.agents.loader import _discover_templates
from src.agents.role_registry import get_role, validate_all
from src.skills.integration import get_skills_block_parts
from src.tools.names import canonical_tool_name
from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool, get_tool_names_for_role

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "growth-retention-director-agent"
if not AGENT_DIR.exists():
    AGENT_DIR = Path(__file__).resolve().parents[4] / "apps" / "backend" / "agents" / "growth-retention-director-agent"
MANIFEST_PATH = AGENT_DIR / "agent.json"


def _manifest() -> dict:
    return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))


def test_contract_folder_has_all_files():
    for filename in ("agent.json", "SOUL.md", "PERSONA.md", "TOOLS.md", "AGENTS.md", "evals.json"):
        assert (AGENT_DIR / filename).exists(), filename


def test_role_registry_is_synced_and_has_growth_director():
    errors = validate_all()
    assert errors == [], errors
    spec = get_role("GROWTH_DIRECTOR")
    assert spec.domain == "GROWTH"
    assert spec.capabilities["learning"] is True
    assert spec.capabilities["approvals"] is True


def test_discovered_by_loader_with_instructions():
    templates = {t["slug"]: t for t in _discover_templates(AGENT_DIR.parent)}
    template = templates.get("growth-retention-director-agent")
    assert template is not None
    assert template["role"] == "GROWTH_DIRECTOR"
    assert template["instructions_soul"]
    assert template["instructions_tools"]
    assert template["instructions_persona"]
    assert template["instructions_agents"]


def test_manifest_tools_resolve_and_match_role_yaml():
    manifest = _manifest()
    manifest_tools = {canonical_tool_name(n) for n in manifest["allowedTools"]}
    role_tools = set(get_tool_names_for_role("GROWTH_DIRECTOR"))
    assert manifest_tools <= role_tools, sorted(manifest_tools - role_tools)

    unresolved = [n for n in manifest_tools if get_tool(n) is None]
    assert unresolved == [], unresolved

    for name in manifest_tools:
        if name in WRITE_TOOL_NAMES and name not in DIRECT_WRITE_TOOL_NAMES:
            assert get_tool(name).approval_mode == "always_require", name


def test_growth_director_tool_budget_and_progressive_skills():
    manifest = _manifest()
    agent = BaseAgent(
        BaseAgentConfig(
            id="growth_test_1",
            name=manifest["name"],
            role="GROWTH_DIRECTOR",
            company_id="comp_swan",
            allowed_tools=manifest["allowedTools"],
            allowed_skills=manifest["allowedSkills"],
        )
    )
    resolved = agent._resolve_tools()
    resolved_names = {t.name for t in resolved}
    assert "facebook_broadcast_24h_manage" in resolved_names
    assert "loyalty_retention_manage" in resolved_names
    assert "growth_automation_manage" in resolved_names
    assert "record_learned_rule" in resolved_names
    assert "manage_agent_skill" in resolved_names
    # Compact composite tools keep the list short enough for reliable tool choice.
    assert len(resolved) <= 40

    static_block, _ = get_skills_block_parts(set(manifest["allowedSkills"]), user_message="الأداء عامل إيه؟")
    assert "<skills_available>" in static_block  # >4 skills activates progressive L0 disclosure


def test_soul_has_no_negative_functional_constraints():
    soul = (AGENT_DIR / "SOUL.md").read_text(encoding="utf-8")
    for banned in ("مسؤول عن", "أنا مسؤول فقط عن", "لا شأن لي ب", "أنا غير معني ب"):
        assert banned not in soul, banned
