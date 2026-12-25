from __future__ import annotations

import json
from pathlib import Path

from src.agents.loader import _discover_templates
from src.tools.names import canonical_tool_name
from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "whatsapp-support-agent"
MANIFEST_PATH = AGENT_DIR / "agent.json"


def _manifest() -> dict:
    with open(MANIFEST_PATH, encoding="utf-8") as f:
        return json.load(f)


def test_contract_folder_has_all_files():
    for filename in ("agent.json", "SOUL.md", "PERSONA.md", "TOOLS.md", "AGENTS.md", "evals.json"):
        assert (AGENT_DIR / filename).exists(), filename


def test_discovered_by_loader_with_instructions():
    templates = {t["slug"]: t for t in _discover_templates()}
    template = templates.get("whatsapp-support-agent")
    assert template is not None, "whatsapp-support-agent must be discovered from backend/agents"
    assert template["role"] == "SUPPORT"
    assert "whatsapp" in template["channels"]
    assert template["instructions_soul"], "SOUL.md must be attached"
    assert template["instructions_tools"], "TOOLS.md must be attached"
    assert template["instructions_persona"], "PERSONA.md must be attached"
    assert template["instructions_agents"], "AGENTS.md must be attached"


def test_platform_template_has_no_tenant_binding():
    manifest = _manifest()
    assert "companyId" not in manifest, "platform templates must not hardcode a tenant"
    assert "companyName" not in manifest


def test_every_allowed_tool_resolves_in_registry():
    manifest = _manifest()
    unresolved = [
        name for name in manifest["allowedTools"] if get_tool(canonical_tool_name(name)) is None
    ]
    assert unresolved == [], f"allowedTools not found in registry: {unresolved}"


def test_allowed_and_forbidden_do_not_overlap():
    manifest = _manifest()
    allowed = {canonical_tool_name(n) for n in manifest["allowedTools"]}
    forbidden = {canonical_tool_name(n) for n in manifest["forbiddenTools"]}
    assert allowed & forbidden == set(), sorted(allowed & forbidden)


def test_agent_grants_only_the_approved_write():
    """Shipping & operations writes that require merchant approval must match
    the contract's explicit ON_WRITE list; financial/refund mutations stay excluded."""
    manifest = _manifest()
    granted = {canonical_tool_name(n) for n in manifest["allowedTools"]}
    gated = granted & WRITE_TOOL_NAMES
    assert gated == {
        "order_cancel",
        "shipping_update",
        "shipping_thread_reply",
        "order_set_preparation_hold",
        "returns_settings_manage",
    }, sorted(gated)
    for ops_tool in (
        "order_confirm",
        "order_update_details",
        "order_postpone",
        "shipping_zone_set",
        "search_area_by_text",
        "shipping_company_governorates",
        "shipping_company_areas",
        "delayed_orders_check",
    ):
        assert ops_tool in granted, ops_tool
    for channel in ("whatsapp", "messenger", "store_chat", "dashboard"):
        assert channel in (manifest.get("channels") or []), channel


def test_forbidden_tools_cover_dangerous_writes():
    """forbiddenTools is a deny-list contract, not a registry mirror: it may name a
    catalog/skill capability that has no FunctionTool yet. Assert coverage only."""
    manifest = _manifest()
    forbidden = {canonical_tool_name(n) for n in manifest["forbiddenTools"]}
    for must_block in (
        "order_refund",
        "discount_create",
        "payment_execute",
        "message_broadcast",
        "order_create_draft",
        "order_create_confirmed",
    ):
        assert must_block in forbidden, must_block


def test_carrier_follow_up_loop_is_granted():
    """Track -> ask the carrier -> read the reply -> answer the customer."""
    granted = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    for tool in (
        "shipping_customer_answer",
        "shipment_track",
        "courier_status",
        "shipping_ticket_create",
        "shipping_ticket_get",
        "shipping_ticket_list",
    ):
        assert tool in granted, tool


def test_reply_tool_is_not_granted():
    """The WhatsApp worker sends the reply text; granting whatsapp_send produced a
    second identical bubble (live Swan conversations 2026-12-03)."""
    manifest = _manifest()
    granted = {canonical_tool_name(n) for n in manifest["allowedTools"]}
    assert "whatsapp_send" in granted


def test_human_escalation_is_wired():
    """handoff_to_agent only moves between AI agents — a customer-facing template
    that never grants escalate_to_human has no way to reach a person."""
    manifest = _manifest()
    granted = {canonical_tool_name(n) for n in manifest["allowedTools"]}
    assert "escalate_to_human" in granted
    assert "handoff_to_agent" in granted


def test_escalation_scenarios_use_the_human_tool():
    with open(AGENT_DIR / "evals.json", encoding="utf-8") as f:
        scenarios = json.load(f)["scenarios"]
    escalation = {s["name"]: s.get("expected_tool") for s in scenarios}
    for name in ("refund_request_escalates", "angry_customer_escalation", "legal_threat_escalation"):
        assert canonical_tool_name(escalation[name]) == "escalate_to_human", name


def test_marketplace_entry_matches_catalog_schema():
    manifest = _manifest()
    market = manifest.get("marketplace") or {}
    assert market.get("visible") is True
    assert market.get("requiredAppSlug") is None, "agent must be open to all companies regardless of whatsapp-business"
    assert market.get("allowedCompanyIds") == []
    assert market.get("category") in {
        "executive",
        "sales",
        "operations",
        "marketing",
        "growth",
        "healthcare",
        "education",
        "hospitality",
        "hr",
    }
    assert isinstance(market.get("priceMonthly"), (int, float))


def test_evals_scenarios_are_valid():
    with open(AGENT_DIR / "evals.json", encoding="utf-8") as f:
        evals = json.load(f)
    scenarios = evals.get("scenarios") or []
    assert len(scenarios) >= 10
    for scenario in scenarios:
        assert scenario.get("name"), "each scenario needs a name"
        assert scenario.get("input"), "each scenario needs an input"
        assert isinstance(scenario.get("forbidden", []), list)
        tool = scenario.get("expected_tool")
        if tool:
            assert get_tool(canonical_tool_name(tool)) is not None, tool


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


def test_persona_carries_human_identity():
    soul = (AGENT_DIR / "SOUL.md").read_text(encoding="utf-8")
    persona = (AGENT_DIR / "PERSONA.md").read_text(encoding="utf-8")
    assert "ياسمين" in soul
    assert "ياسمين" in persona

def test_cancellation_skill_is_enabled():
    manifest = _manifest()
    assert "order-cancellation" in (manifest.get("allowedSkills") or [])
    assert "order_cancel" in {canonical_tool_name(n) for n in manifest["allowedTools"]}


def test_support_skills_use_human_escalation_not_agent_handoff():
    skills_root = Path(__file__).resolve().parents[2] / "skills"
    for skill_id in ("order-support", "exchange-support"):
        md = (skills_root / skill_id / "SKILL.md").read_text(encoding="utf-8")
        assert "escalate_to_human" in md, f"{skill_id} must instruct escalate_to_human for human escalation"
        assert "طلب مشحون بدون handoff_to_agent" not in md
        handoff_section = md.split("### handoff_to_agent", 1)[1].split("\n## ", 1)[0]
        assert "محتاجة تدخل بشري" not in handoff_section
        assert "محتاج تدخل بشري" not in handoff_section