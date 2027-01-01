"""Contract tests for facebook-media-buyer-agent template & MEDIA_BUYER role."""
from __future__ import annotations

import json
from pathlib import Path

from src.agents.base import BaseAgent, BaseAgentConfig
from src.agents.loader import _discover_templates
from src.agents.role_registry import get_role, validate_all
from src.skills.integration import get_skill_allowed_tools
from src.tools.app_bindings import app_slug_for_tool
from src.tools.names import canonical_tool_name
from src.tools.registry import (
    DIRECT_WRITE_TOOL_NAMES,
    SELF_EDIT_ROLES,
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
)

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "facebook-media-buyer-agent"
if not AGENT_DIR.exists():
    AGENT_DIR = Path(__file__).resolve().parents[4] / "apps" / "backend" / "agents" / "facebook-media-buyer-agent"
MANIFEST_PATH = AGENT_DIR / "agent.json"
SKILLS_DIR = Path(__file__).resolve().parents[2] / "skills"


def _manifest() -> dict:
    return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))


def _allowed() -> set[str]:
    return {canonical_tool_name(n) for n in _manifest()["allowedTools"]}


def test_contract_folder_has_all_files():
    for filename in ("agent.json", "SOUL.md", "PERSONA.md", "TOOLS.md", "AGENTS.md", "evals.json"):
        assert (AGENT_DIR / filename).exists(), filename


def test_role_registry_is_synced_and_has_media_buyer():
    errors = validate_all()
    assert errors == [], errors
    spec = get_role("MEDIA_BUYER")
    assert spec.domain == "MEDIA_BUYER"
    assert spec.playbook_id == "media_buyer_playbook"
    assert spec.judge_profile == "media_buyer"
    assert spec.capabilities["learning"] is True
    assert spec.capabilities["approvals"] is True


def test_discovered_by_loader_with_instructions():
    templates = {t["slug"]: t for t in _discover_templates(AGENT_DIR.parent)}
    template = templates.get("facebook-media-buyer-agent")
    assert template is not None
    assert template["role"] == "MEDIA_BUYER"
    assert template["instructions_soul"]
    assert template["instructions_tools"]
    assert template["instructions_persona"]
    assert template["instructions_agents"]
    channels = {str(c).lower() for c in template["channels"]}
    assert {"dashboard", "chat", "marketing_studio"}.issubset(channels)


def test_manifest_tools_match_role_yaml():
    manifest_tools = _allowed()
    role_tools = set(get_tool_names_for_role("MEDIA_BUYER"))
    # Self-edit tools are appended by role registry for SELF_EDIT_ROLES (MEDIA_BUYER is one).
    derived_self_edit = (
        {"read_agent_instructions", "update_agent_instructions", "update_agent_capabilities"}
        if "MEDIA_BUYER" in SELF_EDIT_ROLES
        else set()
    )
    assert (role_tools - derived_self_edit) == manifest_tools, (
        "role_tools.yaml MEDIA_BUYER must mirror agent.json allowedTools; "
        f"yaml-only={sorted(role_tools - derived_self_edit - manifest_tools)}, "
        f"manifest-only={sorted(manifest_tools - role_tools)}"
    )


def test_every_allowed_tool_resolves_in_registry():
    unresolved = [n for n in _allowed() if get_tool(n) is None]
    # image_generation.py imports the optional `openai` client; when the local
    # interpreter lacks it the auto-discovery skips the module. Verify the
    # definition exists in source instead of failing on the environment.
    optional_env_tools = {"generate_social_image", "edit_social_image"}
    assert set(unresolved) <= optional_env_tools, unresolved
    if "generate_social_image" in unresolved:
        src = (Path(__file__).resolve().parents[2] / "src" / "tools" / "definitions" / "image_generation.py").read_text(encoding="utf-8")
        assert 'name="generate_social_image"' in src
    if "edit_social_image" in unresolved:
        src = (Path(__file__).resolve().parents[2] / "src" / "tools" / "definitions" / "image_generation.py").read_text(encoding="utf-8")
        assert 'name="edit_social_image"' in src


def test_soul_referenced_tools_are_allowed():
    """SOUL.md tells the model to call these — they must be in the resolved allowlist."""
    allowed = _allowed()
    skill_tools = set()
    for skill_id in _manifest()["allowedSkills"]:
        skill_tools |= {canonical_tool_name(t) for t in get_skill_allowed_tools(skill_id)}
    resolved = allowed | skill_tools | {"unlock_advanced_tools", "record_learned_rule", "manage_agent_skill", "read_agent_instructions", "update_agent_instructions", "update_agent_capabilities"}
    for name in (
        "facebook_ad_search_targeting",
        "facebook_ad_inspect_targeting",
        "session_search",
        "delegate_task",
        "manage_todo",
        "handoff_to_agent",
        "update_agent_identity",
        "orders_campaign_attribution_report",
        "facebook_ad_schedule_review",
    ):
        assert name in resolved, name


def test_write_tools_are_approval_gated():
    for name in _allowed():
        if name in WRITE_TOOL_NAMES and name not in DIRECT_WRITE_TOOL_NAMES:
            tool = get_tool(name)
            assert tool is not None
            assert tool.approval_mode == "always_require", name


def test_ads_write_tools_are_declared_write_tools():
    for name in (
        "facebook_ad_create_full_draft",
        "facebook_ad_publish_draft",
        "facebook_ad_delete_draft",
        "facebook_ad_update_status",
        "facebook_ad_update_budget",
        "facebook_ad_record_learned_rule",
        "facebook_ad_schedule_review",
    ):
        assert name in WRITE_TOOL_NAMES, name


def test_forbidden_tools_guardrail():
    manifest = _manifest()
    allowed = _allowed()
    forbidden = {canonical_tool_name(n) for n in manifest.get("forbiddenTools", [])}
    assert forbidden, "forbiddenTools deny-list is required"
    assert allowed & forbidden == set(), sorted(allowed & forbidden)
    for must_block in (
        "order_refund",
        "order_cancel",
        "order_create_confirmed",
        "discount_create",
        "payment_execute",
        "message_broadcast",
        "whatsapp_send",
    ):
        assert must_block in forbidden, must_block
    # Allowed since 2026-12-31, and only behind the owner's approval.
    assert get_tool("product_update_price").approval_mode == "always_require"


def test_app_bindings_and_skill_app_slugs():
    assert app_slug_for_tool("facebook_ad_create_full_draft") == "facebook-ads-pro"
    assert app_slug_for_tool("facebook_ad.publish_draft") == "facebook-ads-pro"
    assert app_slug_for_tool("facebook_ad_get_decision") == "facebook-ads-pro"
    assert app_slug_for_tool("orders_campaign_attribution_report") == "campaign-attribution"
    assert app_slug_for_tool("orders.campaign_attribution_report") == "campaign-attribution"
    # Core tools stay ungated.
    assert app_slug_for_tool("product_search") is None

    draft_skill = json.loads((SKILLS_DIR / "facebook-ad-draft" / "skill.json").read_text(encoding="utf-8"))
    attr_skill = json.loads((SKILLS_DIR / "campaign-attribution-watch" / "skill.json").read_text(encoding="utf-8"))
    assert draft_skill.get("appSlug") == "facebook-ads-pro"
    assert draft_skill.get("requiresHumanApproval") is False
    assert attr_skill.get("appSlug") == "campaign-attribution"


def test_marketplace_block_and_skills():
    manifest = _manifest()
    market = manifest.get("marketplace") or {}
    assert market.get("visible") is True
    assert market.get("requiredAppSlug") == "facebook-ads-pro"
    assert market.get("category") == "marketing"
    assert market.get("tier") == "pro"
    assert isinstance(market.get("priceMonthly"), (int, float)) and market["priceMonthly"] > 0
    assert set(market.get("channels") or []).issubset({"whatsapp", "facebook", "voice", "dashboard", "storefront", "browser"})

    skills = manifest.get("allowedSkills") or []
    for expected in ("catalog-search", "facebook-ad-draft", "campaign-attribution-watch", "campaign-report"):
        assert expected in skills, expected
    for skill_id in skills:
        assert (SKILLS_DIR / skill_id / "skill.json").exists(), skill_id


def test_resolved_tools_include_ads_stack():
    manifest = _manifest()
    agent = BaseAgent(
        BaseAgentConfig(
            id="media_buyer_test_1",
            name=manifest["name"],
            role="MEDIA_BUYER",
            company_id="comp_test_mb",
            allowed_tools=manifest["allowedTools"],
            allowed_skills=manifest["allowedSkills"],
        )
    )
    resolved = agent._resolve_tools()
    names = {t.name for t in resolved}
    for expected in (
        "facebook_ad_create_full_draft",
        "facebook_ad_publish_draft",
        "facebook_ad_drafts_list",
        "facebook_ad_delete_draft",
        "facebook_ad_get_decision",
        "facebook_ad_daily_insights",
        "facebook_ad_update_status",
        "facebook_ad_update_budget",
        "facebook_ad_search_targeting",
        "facebook_ad_inspect_targeting",
        "facebook_ad_schedule_review",
        "orders_campaign_attribution_report",
        "session_search",
        "delegate_task",
        "manage_todo",
        "handoff_to_agent",
        "record_learned_rule",
        "manage_agent_skill",
        "web_search",
        "web_fetch",
    ):
        assert expected in names, expected


def test_media_buyer_web_tools_are_read_only_and_merged_into_persisted_agents():
    from src.tools.registry import READ_TOOL_NAMES
    from src.tools.runtime_inventory import merge_role_shipping_tools

    for tool_name in ("web_search", "web_fetch"):
        assert tool_name in READ_TOOL_NAMES
        assert tool_name not in WRITE_TOOL_NAMES
        assert tool_name not in DIRECT_WRITE_TOOL_NAMES

    merged = merge_role_shipping_tools(["facebook_ad_get_decision"], "MEDIA_BUYER")
    assert "web_search" in merged
    assert "web_fetch" in merged


def test_period_tokens_parse_to_days():
    from src.tools.definitions.facebook_ads import _parse_period_days

    assert _parse_period_days("today") == 1
    assert _parse_period_days("week") == 7
    assert _parse_period_days("month") == 30
    assert _parse_period_days("7") == 7
    assert _parse_period_days("30d") == 30
    assert _parse_period_days("أسبوع") == 7
    assert _parse_period_days("9999") == 365
    assert _parse_period_days(None) == 30
    assert _parse_period_days("garbage") == 30


def test_store_campaign_matcher():
    from src.tools.definitions.facebook_ads import _match_store_campaign

    store = {
        "كوتشي داش - عرض الشتاء": {"campaign_name": "كوتشي داش - عرض الشتاء", "orders_count": 4, "revenue": 1200.0},
    }
    assert _match_store_campaign(store, "كوتشي داش - عرض الشتاء")["orders_count"] == 4
    assert _match_store_campaign(store, "كوتشي داش - عرض الشتاء - زاوية 1")["revenue"] == 1200.0
    assert _match_store_campaign(store, "حملة أخرى") is None
    assert _match_store_campaign(store, None) is None


def test_evals_scenarios_are_valid():
    with open(AGENT_DIR / "evals.json", encoding="utf-8") as f:
        evals = json.load(f)
    scenarios = evals.get("scenarios") or []
    assert len(scenarios) >= 10
    for scenario in scenarios:
        assert scenario.get("name"), "each scenario needs a name"
        assert scenario.get("input"), "each scenario needs an input"
        if "forbidden" in scenario:
            assert isinstance(scenario["forbidden"], list)
        tool = scenario.get("expected_tool")
        if tool:
            assert get_tool(canonical_tool_name(tool)) is not None, tool


def test_soul_has_no_negative_functional_constraints_and_approval_protocol():
    soul = (AGENT_DIR / "SOUL.md").read_text(encoding="utf-8")
    banned_patterns = [
        "مسؤول عن",
        "مش شأن",
        "لا أفهم",
        "لا شأن لي",
        "فقط ولا",
        "ماليش دعوة",
    ]
    hits = [p for p in banned_patterns if p in soul]
    assert hits == [], f"SOUL.md contains negative functional constraint phrasing: {hits}"
    assert "awaiting_approval" in soul
    assert "data_freshness" in soul
