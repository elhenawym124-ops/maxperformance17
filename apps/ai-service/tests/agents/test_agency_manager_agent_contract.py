from __future__ import annotations

import json
from pathlib import Path

from src.agents.loader import _discover_templates
from src.agents.role_registry import validate_all
from src.tools.names import canonical_tool_name
from src.tools.registry import (
    DIRECT_WRITE_TOOL_NAMES,
    SELF_EDIT_ROLES,
    SELF_SERVICE_SKILL_ROLES,
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
)

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "agency-manager-agent"
MANIFEST_PATH = AGENT_DIR / "agent.json"
EVALS_PATH = AGENT_DIR / "evals.json"

# Money and destructive operations stay human-only until phase 2 registers a
# properly gated write tool. The deny-list is the contract, not a suggestion.
MUST_STAY_FORBIDDEN = {
    "agency.client.delete",
    "agency.archive.purge",
    "agency.settings.manage",
    "agency.finance.policy.update",
    "invoice.mark.paid",
    "payment.execute",
    "bank.transfer",
}


def _manifest() -> dict:
    with open(MANIFEST_PATH, encoding="utf-8") as f:
        return json.load(f)


def test_contract_folder_has_all_files():
    for filename in ("agent.json", "SOUL.md", "PERSONA.md", "TOOLS.md", "AGENTS.md", "evals.json"):
        assert (AGENT_DIR / filename).exists(), filename


def test_discovered_by_loader_with_instructions():
    templates = {t["slug"]: t for t in _discover_templates()}
    template = templates.get("agency-manager-agent")
    assert template is not None, "agency-manager-agent must be discovered from backend/agents"
    assert template["role"] == "AGENCY_MANAGER"
    assert template["instructions_soul"], "SOUL.md must be attached"
    assert template["instructions_tools"], "TOOLS.md must be attached"
    assert template["instructions_persona"], "PERSONA.md must be attached"
    assert template["instructions_agents"], "AGENTS.md must be attached"


def test_role_is_registered_in_manifest_and_role_tools():
    errors = [e for e in validate_all() if "AGENCY_MANAGER" in e]
    assert errors == [], errors
    assert get_tool_names_for_role("AGENCY_MANAGER"), "role_tools.yaml AGENCY_MANAGER is empty"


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


def test_manifest_tools_match_role_yaml():
    manifest_tools = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    role_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    derived_self_tools: set[str] = set()
    if "AGENCY_MANAGER" in SELF_SERVICE_SKILL_ROLES:
        derived_self_tools.add("manage_agent_skill")
    if "AGENCY_MANAGER" in SELF_EDIT_ROLES:
        derived_self_tools.update(
            {"read_agent_instructions", "update_agent_instructions", "update_agent_capabilities"}
        )
    assert (role_tools - derived_self_tools) == manifest_tools, (
        "role_tools.yaml AGENCY_MANAGER must mirror agent.json allowedTools; "
        f"yaml-only={sorted(role_tools - derived_self_tools - manifest_tools)}, "
        f"manifest-only={sorted(manifest_tools - role_tools)}"
    )


def test_agency_write_tools_are_approval_gated():
    allowed = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    # record_learned_rule is injected for every role (universal self-learning)
    # and already ships with approval_mode="always_require".
    for name in sorted(allowed & WRITE_TOOL_NAMES):
        if name in DIRECT_WRITE_TOOL_NAMES:
            continue
        tool = get_tool(name)
        assert tool is not None, name
        assert tool.approval_mode == "always_require", name


def test_money_and_destructive_tools_are_forbidden():
    forbidden = {canonical_tool_name(n) for n in _manifest()["forbiddenTools"]}
    missing = {canonical_tool_name(n) for n in MUST_STAY_FORBIDDEN} - forbidden
    assert missing == set(), f"forbiddenTools must deny: {sorted(missing)}"


def test_agency_write_tools_are_classified_for_approval():
    allowed = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    # Phase 2 writes exist, but only behind the merchant-approval gate.
    for name in ("agency_performance_record", "agency_payment_record"):
        assert name in allowed, f"{name} must be granted to the agency agent"
        assert name in WRITE_TOOL_NAMES, f"{name} must be classified as a write tool"
        assert name not in DIRECT_WRITE_TOOL_NAMES, f"{name} must never bypass approval"
    # Generating a share link touches no money and no ledger row.
    assert "agency_invoice_share_link" not in WRITE_TOOL_NAMES


def test_agency_tools_are_pydantic_typed():
    for name in _manifest()["allowedTools"]:
        tool = get_tool(canonical_tool_name(name))
        if tool is None:  # catalog-only capability, not a local FunctionTool
            continue
        assert getattr(tool, "input_model", None) is not None, name


def test_every_agency_input_accepts_company_id():
    """The approval executor injects company_id; a model without it breaks post-approval."""
    checked = 0
    for name in _manifest()["allowedTools"]:
        if name == "my.companies.read":
            continue  # Takes the company and the person from the sign-in; an input could be forged.
        tool = get_tool(canonical_tool_name(name))
        if tool is None or getattr(tool, "input_model", None) is None:
            continue
        fields = getattr(tool.input_model, "model_fields", {})
        if not fields:
            continue
        checked += 1
        assert "company_id" in fields, f"{name} input model must accept company_id"
    assert checked >= 6, "expected the agency tools to expose typed input models"


def test_evals_are_well_formed():
    with open(EVALS_PATH, encoding="utf-8") as f:
        scenarios = json.load(f)["scenarios"]
    assert len(scenarios) >= 5
    manifest_tools = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    for scenario in scenarios:
        for field in ("name", "input", "expected_tools", "must_contain", "forbidden"):
            assert field in scenario, f"{scenario.get('name')} missing {field}"
        for tool_name in scenario["expected_tools"]:
            assert tool_name in _manifest()["allowedTools"], (
                f"{scenario['name']} expects {tool_name}, which is not in allowedTools"
            )
            assert canonical_tool_name(tool_name) in manifest_tools


def test_soul_keeps_positive_dashboard_phrasing():
    soul = (AGENT_DIR / "SOUL.md").read_text(encoding="utf-8")
    assert "ماليش دعوة" not in soul and "ليس من اختصاصي" not in soul
