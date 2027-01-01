from __future__ import annotations

import json
from pathlib import Path

from src.agents.loader import _discover_templates
from src.agents.role_registry import get_role, validate_all
from src.tools.names import canonical_tool_name
from src.tools.registry import (
    ADVANCED_TOOL_NAMES,
    DIRECT_WRITE_TOOL_NAMES,
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
)

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "store-designer-agent"
MANIFEST_PATH = AGENT_DIR / "agent.json"
SKILLS_DIR = Path(__file__).resolve().parents[2] / "skills"

DESIGN_TOOLS = (
    "store_design_read",
    "store_theme_search",
    "store_section_catalog",
    "store_design_draft_save",
    "store_design_draft_discard",
    "store_design_publish",
    "store_design_restore",
)
READ_TOOLS = ("store_design_read", "store_theme_search", "store_section_catalog")
DIRECT_WRITE_TOOLS = ("store_design_draft_save", "store_design_draft_discard")
APPROVAL_WRITE_TOOLS = ("store_design_publish", "store_design_restore")


def _manifest() -> dict:
    return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))


def _skill() -> dict:
    return json.loads((SKILLS_DIR / "store-design" / "skill.json").read_text(encoding="utf-8"))


def test_contract_folder_has_all_files():
    for filename in ("agent.json", "SOUL.md", "PERSONA.md", "TOOLS.md", "AGENTS.md", "evals.json"):
        assert (AGENT_DIR / filename).exists(), filename


def test_discovered_by_loader_with_instructions():
    templates = {t["slug"]: t for t in _discover_templates(AGENT_DIR.parent)}
    template = templates.get("store-designer-agent")
    assert template is not None, "store-designer-agent must be discovered from backend/agents"
    assert template["role"] == "STORE_DESIGNER"
    assert template["instructions_soul"], "SOUL.md must be attached"
    assert template["instructions_tools"], "TOOLS.md must be attached"
    assert template["instructions_persona"], "PERSONA.md must be attached"
    assert template["instructions_agents"], "AGENTS.md must be attached"


def test_role_is_registered_and_manifest_synced():
    errors = [e for e in validate_all() if "STORE_DESIGNER" in e]
    assert errors == [], errors
    spec = get_role("STORE_DESIGNER")
    assert spec.name == "STORE_DESIGNER"
    assert spec.domain == "STOREFRONT"
    assert spec.capabilities["learning"] is True
    assert spec.capabilities["approvals"] is True
    assert get_tool_names_for_role("STORE_DESIGNER"), "STORE_DESIGNER role tools are empty"


def test_every_allowed_tool_resolves_in_registry():
    from src.tools.catalog_seed import CURATED_CAPABILITIES

    catalog_names = {str(c["name"]) for c in CURATED_CAPABILITIES}
    unresolved = [
        name
        for name in _manifest()["allowedTools"]
        if get_tool(canonical_tool_name(name)) is None
        and canonical_tool_name(name) not in catalog_names
    ]
    assert unresolved == [], f"allowedTools not found in registry: {unresolved}"


def test_manifest_tools_are_granted_to_the_role():
    """role_tools.yaml lists what the role may use; agent.json is the part a new hire starts with."""
    manifest_tools = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    role_tools = set(get_tool_names_for_role("STORE_DESIGNER"))
    assert manifest_tools <= role_tools, (
        f"role_tools.yaml STORE_DESIGNER lacks {sorted(manifest_tools - role_tools)}"
    )


def test_design_tools_are_granted_and_classified():
    manifest_tools = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    assert set(DESIGN_TOOLS) <= manifest_tools
    assert "generate_social_image" not in manifest_tools
    for name in DESIGN_TOOLS:
        assert get_tool(name) is not None, name
    for name in READ_TOOLS:
        assert name in ADVANCED_TOOL_NAMES, name
        assert name not in WRITE_TOOL_NAMES and name not in DIRECT_WRITE_TOOL_NAMES, name
    for name in DIRECT_WRITE_TOOLS:
        assert name in DIRECT_WRITE_TOOL_NAMES, name
        assert name not in WRITE_TOOL_NAMES, name
    for name in APPROVAL_WRITE_TOOLS:
        assert name in WRITE_TOOL_NAMES, name
        assert name not in DIRECT_WRITE_TOOL_NAMES, name
    assert set(WRITE_TOOL_NAMES) & set(DIRECT_WRITE_TOOL_NAMES) == set()


def test_publish_and_restore_require_approval_but_draft_save_does_not():
    for name in APPROVAL_WRITE_TOOLS:
        assert get_tool(name).approval_mode == "always_require", name
    for name in DIRECT_WRITE_TOOLS:
        assert get_tool(name).approval_mode == "never_require", name
    for name in READ_TOOLS:
        assert get_tool(name).approval_mode == "never_require", name


def test_budget_model_policy_and_skill_wiring():
    manifest = _manifest()
    assert manifest["allowedSkills"] == ["store-design"]
    assert manifest["channels"] == ["dashboard"]
    assert manifest["budget"] == {"dailyUsd": 3, "maxToolCallsPerRun": 12}
    assert manifest["modelPolicy"] == {
        "default": "deepseek-flash",
        "thinking": "adaptive",
        "allowModelFallback": False,
        "fallback": [],
    }
    skill = _skill()
    assert set(skill["allowedTools"]) == set(DESIGN_TOOLS)
    assert skill["requiresHumanApproval"] is True
    assert "appSlug" not in skill
    skill_md = (SKILLS_DIR / "store-design" / "SKILL.md").read_text(encoding="utf-8")
    assert len(skill_md.splitlines()) < 200
    assert "store_design_read" in skill_md and "store_design_publish" in skill_md


def test_evals_scenarios_are_valid():
    scenarios = json.loads((AGENT_DIR / "evals.json").read_text(encoding="utf-8")).get("scenarios") or []
    assert len(scenarios) >= 3
    allowed = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    for scenario in scenarios:
        assert scenario.get("name"), "each scenario needs a name"
        assert scenario.get("input"), "each scenario needs an input"
        assert isinstance(scenario.get("forbidden", []), list)
        for tool_name in scenario.get("expected_tools", []):
            assert canonical_tool_name(tool_name) in allowed, (scenario["name"], tool_name)


def test_soul_has_no_negative_functional_constraints():
    soul = (AGENT_DIR / "SOUL.md").read_text(encoding="utf-8")
    banned_patterns = [
        "مسؤول عن",
        "مش شأن",
        "لا أفهم",
        "لا شأن لي",
        "فقط ولا",
    ]
    hits = [p for p in banned_patterns if p in soul]
    assert hits == [], f"SOUL.md contains negative functional constraint phrasing: {hits}"
    for expected in (
        "المسودة",
        "الموبايل",
        "store_design_publish",
        "store_design_restore",
        "DRAFT_EXISTS",
        "LIVE_CHANGED",
        "DESIGN_INVALID",
    ):
        assert expected in soul, expected


def test_marketplace_catalog_entry_matches_contract():
    catalog_path = (
        Path(__file__).resolve().parents[3]
        / "backend"
        / "services"
        / "agentMarketplaceCatalogService.js"
    )
    catalog = catalog_path.read_text(encoding="utf-8")
    assert "'store-designer-agent': {" in catalog
    start = catalog.index("'store-designer-agent': {")
    block = catalog[start : catalog.index("},", start)]
    assert "category: 'marketing'" in block
    assert "kind: 'solo'" in block
    assert "tier: 'free'" in block
    assert "priceMonthly: 0" in block
    assert "channels: ['dashboard']" in block
    assert "visible: true" in block
