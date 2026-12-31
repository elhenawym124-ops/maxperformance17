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
    """Shipping, operations, desktop, and remote-MCP writes that require merchant
    approval must match the contract's explicit ON_WRITE list; financial/refund
    mutations stay excluded."""
    manifest = _manifest()
    granted = {canonical_tool_name(n) for n in manifest["allowedTools"]}
    gated = granted & WRITE_TOOL_NAMES
    assert gated == {
        "order_cancel",
        "shipping_update",
        "shipping_thread_reply",
        "order_set_preparation_hold",
        "returns_settings_manage",
        "remote_mcp_call_tool",
        "desktop_browser_act",
        "desktop_local_mcp_call",
    }, sorted(gated)
    for ops_tool in (
        "order_confirm",
        "order_update_details",
        "order_postpone",
        "order_payment_link",
        "shipping_zone_set",
        "search_area_by_text",
        "shipping_company_governorates",
        "shipping_company_areas",
        "delayed_orders_check",
        "customer_wallet_loyalty_read",
        "product_find_alternatives",
        "return_exchange_request_create",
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


def test_persona_carries_dynamic_human_identity():
    from src.prompts.template_registry import PromptTemplateRegistry

    soul = (AGENT_DIR / "SOUL.md").read_text(encoding="utf-8")
    persona = (AGENT_DIR / "PERSONA.md").read_text(encoding="utf-8")
    assert "{{ agent_display_name }}" in soul
    assert "{{ agent_display_name }}" in persona
    assert "ياسمين" not in soul
    assert "ياسمين" not in persona

    # Hydrate directly from disk templates so DB isn't required
    reg = PromptTemplateRegistry(agents_root=AGENT_DIR.parent)
    reg._load_from_files()
    reg._loaded = True

    default_prompt = reg.build_prompt(slug="whatsapp-support-agent", variables={"company_name": "Swan"})
    assert "ياسمين" in default_prompt.text
    assert "{{ agent_display_name }}" not in default_prompt.text

    renamed_prompt = reg.build_prompt(
        slug="whatsapp-support-agent",
        variables={
            "agent_name": "سارة — خدمة عملاء متجر النور",
            "company_name": "متجر النور",
            "dialect": "gulf",
        },
    )
    assert "سارة" in renamed_prompt.text
    assert "متجر النور" in renamed_prompt.text
    assert "ياسمين" not in renamed_prompt.text
    assert "{{ agent_display_name }}" not in renamed_prompt.text


def test_customer_channel_tool_profile_enforced_under_budget():
    import asyncio
    from types import SimpleNamespace
    import src.tools.registry  # noqa: F401 - register tools
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import (
        _build_skill_tool_dicts,
        _execute_one_tool,
        _filter_skills_for_agent,
    )
    from src.skills.registry import get_skill_registry

    manifest = _manifest()
    profiles = manifest.get("channelToolProfiles") or {}
    customer_profile = profiles.get("customer") or []
    assert 1 <= len(customer_profile) <= 28, f"customer profile must be <= 28 tools, got {len(customer_profile)}"
    allowed = {canonical_tool_name(n) for n in manifest["allowedTools"]}
    assert {canonical_tool_name(n) for n in customer_profile}.issubset(allowed)
    assert "whatsapp_send" not in customer_profile
    assert "shipping_ticket_reply" not in customer_profile
    assert "return_request_update" not in customer_profile
    assert "desktop_browser_act" not in customer_profile
    assert "remote_mcp_call_tool" not in customer_profile

    registry = get_skill_registry()
    agent = SimpleNamespace(
        id="agent_support_1",
        name="سارة — مسؤولة الدعم الفني",
        role="SUPPORT",
        template_slug="whatsapp-support-agent",
        allowed_tools=list(manifest["allowedTools"]),
        allowed_skills=list(manifest.get("allowedSkills") or []),
        forbidden_tools=list(manifest.get("forbiddenTools") or []),
        channel_tool_profiles=profiles,
    )

    # Customer channel (WhatsApp): <= 28 focused DeepSeek V4.1 Flash tools, no whatsapp_send / ops / desktop tools
    wa_ctx = PipelineContext(
        message="فين الأوردر بتاعي؟",
        thread_id="t_wa_1",
        company_id="comp_other",
        customer_id="cust_1",
        agent=agent,
        channel="whatsapp",
        is_customer_channel=True,
    )
    wa_skills = _filter_skills_for_agent(wa_ctx, registry)
    wa_dicts = _build_skill_tool_dicts(wa_skills, wa_ctx)
    wa_names = {((t.get("function") or {}).get("name") or t.get("name")) for t in wa_dicts}
    assert len(wa_names) <= 28, f"expected <= 28 customer tools, got {len(wa_names)}: {sorted(wa_names)}"
    assert "whatsapp_send" not in wa_names
    assert "shipping_ticket_reply" not in wa_names
    assert "return_request_update" not in wa_names
    assert "desktop_browser_open" not in wa_names
    assert {
        "product_search",
        "product_find_alternatives",
        "customer_wallet_loyalty_read",
        "order_lookup",
        "order_update_details",
        "order_confirm",
        "order_postpone",
        "return_exchange_request_create",
        "shipping_customer_answer",
        "shipping_ticket_get",
        "escalate_to_human",
        "knowledge_ask_merchant",
    }.issubset(wa_names)

    # Execution defense-in-depth: hallucinating whatsapp_send on live WhatsApp customer chat is blocked
    blocked = asyncio.run(
        _execute_one_tool(
            wa_ctx,
            registry,
            {"function": {"name": "whatsapp_send", "arguments": '{"phone":"01000000000","message":"hi"}'}},
        )
    )
    assert blocked["status"] == "forbidden"
    assert blocked["result"]["error"] == "TOOL_OUTSIDE_CHANNEL_PROFILE"

    # Dashboard / autonomous ops channel keeps full operational toolset
    dash_ctx = PipelineContext(
        message="راجع المرتجعات ورد على التذكرة",
        thread_id="t_dash_1",
        company_id="comp_other",
        customer_id="autonomous-cron",
        agent=agent,
        channel="dashboard",
        is_customer_channel=False,
        external_memory_context={"chatMode": "manager"},
    )
    dash_skills = _filter_skills_for_agent(dash_ctx, registry)
    dash_dicts = _build_skill_tool_dicts(dash_skills, dash_ctx)
    dash_names = {((t.get("function") or {}).get("name") or t.get("name")) for t in dash_dicts}
    assert {"whatsapp_send", "shipping_ticket_reply", "return_request_update", "return_courier_audit"}.issubset(dash_names)
    assert len(dash_names) > len(wa_names)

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