from __future__ import annotations

import json
from pathlib import Path

from src.agents.loader import _discover_templates
from src.agents.role_registry import get_role, validate_all
from src.tools.names import canonical_tool_name
from src.tools.facts import TOOL_FACTS
from src.tools.registry import (
    ADVANCED_TOOL_NAMES,
    DIRECT_WRITE_TOOL_NAMES,
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
)

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "channel-listing-agent"
MANIFEST_PATH = AGENT_DIR / "agent.json"
SKILLS_DIR = Path(__file__).resolve().parents[2] / "skills"

CHANNEL_TOOLS = (
    "channel_products_check",
    "channel_category_search",
    "channel_category_fields",
    "channel_listing_read",
    "channel_listing_draft_save",
    "channel_listing_validate",
    "channel_listing_status_refresh",
    "channel_listing_draft_delete",
    "channel_listing_publish",
    "channel_listing_offer_update",
    "channel_template_save",
    "channel_template_read",
    "channel_template_export",
    "channel_listing_image_isolate",
    "channel_listing_image_use",
    "telegram_channel_posts_read",
    "telegram_products_import",
)
READ_TOOLS = (
    "channel_products_check",
    "channel_category_search",
    "channel_category_fields",
    "channel_listing_read",
    "channel_template_read",
    "telegram_channel_posts_read",
)
DIRECT_WRITE_TOOLS = (
    "channel_listing_draft_save",
    "channel_listing_draft_delete",
    "channel_listing_validate",
    "channel_listing_status_refresh",
    "channel_template_save",
    "channel_template_export",
    "channel_listing_image_isolate",
)
APPROVAL_WRITE_TOOLS = (
    "channel_listing_publish",
    "channel_listing_offer_update",
    "channel_listing_image_use",
    "telegram_products_import",
)


def _manifest() -> dict:
    return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))


def _skill() -> dict:
    return json.loads((SKILLS_DIR / "channel-listing" / "skill.json").read_text(encoding="utf-8"))


def test_contract_folder_has_all_files():
    for filename in ("agent.json", "SOUL.md", "PERSONA.md", "TOOLS.md", "AGENTS.md", "evals.json"):
        assert (AGENT_DIR / filename).exists(), filename


def test_discovered_by_loader_with_instructions():
    templates = {t["slug"]: t for t in _discover_templates(AGENT_DIR.parent)}
    template = templates.get("channel-listing-agent")
    assert template is not None, "channel-listing-agent must be discovered from backend/agents"
    assert template["role"] == "CHANNEL_LISTER"
    assert template["instructions_soul"], "SOUL.md must be attached"
    assert template["instructions_tools"], "TOOLS.md must be attached"
    assert template["instructions_persona"], "PERSONA.md must be attached"
    assert template["instructions_agents"], "AGENTS.md must be attached"


def test_role_is_registered_and_manifest_synced():
    errors = [e for e in validate_all() if "CHANNEL_LISTER" in e]
    assert errors == [], errors
    spec = get_role("CHANNEL_LISTER")
    assert spec.name == "CHANNEL_LISTER"
    assert spec.domain == "CATALOG"
    assert spec.capabilities["learning"] is True
    assert spec.capabilities["approvals"] is True
    assert get_tool_names_for_role("CHANNEL_LISTER"), "CHANNEL_LISTER role tools are empty"
    for alias in ("CHANNEL_LISTER", "نادر", "قنوات البيع", "أمازون ونون"):
        assert get_role(alias).name == "CHANNEL_LISTER", alias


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
    role_tools = set(get_tool_names_for_role("CHANNEL_LISTER"))
    assert role_tools == manifest_tools, (
        "role_tools.yaml CHANNEL_LISTER must mirror agent.json allowedTools; "
        f"yaml-only={sorted(role_tools - manifest_tools)}, "
        f"manifest-only={sorted(manifest_tools - role_tools)}"
    )


def test_channel_tools_are_granted_and_classified():
    manifest_tools = {canonical_tool_name(n) for n in _manifest()["allowedTools"]}
    assert set(CHANNEL_TOOLS) <= manifest_tools
    for name in CHANNEL_TOOLS:
        assert get_tool(name) is not None, name
    for name in READ_TOOLS:
        # The merchant's Telegram channel stays with Nader; no other agent can unlock it.
        assert (name in ADVANCED_TOOL_NAMES) == (name != "telegram_channel_posts_read"), name
        assert name not in WRITE_TOOL_NAMES and name not in DIRECT_WRITE_TOOL_NAMES, name
    for name in DIRECT_WRITE_TOOLS:
        assert name in DIRECT_WRITE_TOOL_NAMES, name
        assert name not in WRITE_TOOL_NAMES, name
    for name in APPROVAL_WRITE_TOOLS:
        assert name in WRITE_TOOL_NAMES, name
        assert name not in DIRECT_WRITE_TOOL_NAMES, name
    assert set(WRITE_TOOL_NAMES) & set(DIRECT_WRITE_TOOL_NAMES) == set()


def test_publish_requires_approval_but_drafts_do_not():
    for name in APPROVAL_WRITE_TOOLS:
        assert get_tool(name).approval_mode == "always_require", name
    for name in DIRECT_WRITE_TOOLS:
        assert get_tool(name).approval_mode == "never_require", name
    for name in READ_TOOLS:
        assert get_tool(name).approval_mode == "never_require", name


def test_chat_prevalidation_lists_publish_with_store_design_publish():
    pipeline_path = Path(__file__).resolve().parents[2] / "src" / "pipeline" / "stages" / "skills_pipeline.py"
    text = pipeline_path.read_text(encoding="utf-8")
    index = text.index('"channel_listing_publish"')
    window = text[max(0, index - 1000) : index + 200]
    assert '"store_design_publish"' in window
    assert '"channel_listing_offer_update"' in window
    assert '"channel_listing_image_use"' in window
    assert '"telegram_products_import"' in window
    assert "if func_name in (" in window


def test_budget_model_policy_and_skill_wiring():
    manifest = _manifest()
    assert manifest["allowedSkills"] == ["channel-listing"]
    assert manifest["channels"] == ["dashboard"]
    assert manifest["budget"] == {"dailyUsd": 3, "maxToolCallsPerRun": 12}
    assert manifest["modelPolicy"] == {
        "default": "deepseek-flash",
        "thinking": "adaptive",
        "allowModelFallback": False,
        "fallback": [],
    }
    marketplace = manifest["marketplace"]
    assert not marketplace.get("allowedCompanyIds")  # open to every company
    assert marketplace["tier"] == "free"
    assert marketplace["priceMonthly"] == 0
    assert marketplace["visible"] is True
    assert marketplace["requiredAppSlug"] == "marketplace-hub"
    skill = _skill()
    assert set(skill["allowedTools"]) == {*CHANNEL_TOOLS, "read_skill_resource"}
    assert skill["requiresHumanApproval"] is True
    assert skill["version"] == "1.4.0"
    assert skill["maxToolCount"] == 18
    assert manifest["version"] == "1.3.0"
    assert "appSlug" not in skill
    skill_md = (SKILLS_DIR / "channel-listing" / "SKILL.md").read_text(encoding="utf-8")
    assert len(skill_md.splitlines()) < 200
    assert "channel_listing_read" in skill_md and "channel_listing_publish" in skill_md
    assert "channel_template_save" in skill_md and "amazon-template.md" in skill_md
    assert "telegram_channel_posts_read" in skill_md and "telegram-source.md" in skill_md
    assert (SKILLS_DIR / "channel-listing" / "references" / "telegram-source.md").exists()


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


def test_soul_has_the_required_rules_and_no_negative_functional_constraints():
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
        "channel_listing_publish",
        "NOT_CONNECTED",
        "SELLER_ID_MISSING",
        "SKU_EXISTS",
        "DRAFT_CHANGED",
        "PLATFORM_UNAVAILABLE",
        "تحت المراجعة",
        "ربط المنصات",
        "telegram_channel_posts_read",
        "telegram_products_import",
        "TELEGRAM_SOURCE_NOT_SET",
        "TELEGRAM_NOT_CONNECTED",
    ):
        assert expected in soul, expected


def test_marketplace_catalog_entry_matches_contract():
    backend = Path(__file__).resolve().parents[3] / "backend"
    catalog = (backend / "services" / "agentMarketplaceCatalogService.js").read_text(encoding="utf-8")
    assert "'channel-listing-agent': {" in catalog
    start = catalog.index("'channel-listing-agent': {")
    block = catalog[start : catalog.index("},", start)]
    assert "category: 'operations'" in block
    assert "kind: 'solo'" in block
    assert "tier: 'free'" in block
    assert "priceMonthly: 0" in block
    assert "channels: ['dashboard']" in block
    assert "visible: true" in block
    assert "requiredAppSlug: 'marketplace-hub'" in block
    assert "prefix: 'channel_'" in catalog

    categories = (backend / "services" / "agentCategoryService.js").read_text(encoding="utf-8")
    assert "CHANNEL_LISTER: 'operations'" in categories
    approvals = (backend / "utils" / "agentApprovalText.js").read_text(encoding="utf-8")
    assert TOOL_FACTS["channel_listing_publish"].label == "نشر المنتج على منصة البيع"
    assert TOOL_FACTS["channel_listing_offer_update"].label == "تحديث السعر والمخزون على منصة البيع"
    assert TOOL_FACTS["channel_listing_image_isolate"].label == "عزل خلفية صورة المنتج"
    assert TOOL_FACTS["channel_listing_image_use"].label == "استخدام الصورة المعزولة في الإعلان"
    assert TOOL_FACTS["telegram_channel_posts_read"].label == "قراءة منشورات قناة تيليجرام"
    assert TOOL_FACTS["telegram_products_import"].label == "إضافة منتجات من قناة تيليجرام"
    assert "actionType === 'channel_listing_publish'" in approvals
    assert "actionType === 'channel_listing_offer_update'" in approvals
    assert "actionType === 'channel_listing_image_use'" in approvals


def test_policy_files_reach_the_agent_in_chat():
    """Without the reader in its own tool list the chat never offers it, and the policies stay unread."""
    import asyncio
    from types import SimpleNamespace

    from src.pipeline.stages.skills_pipeline import _execute_one_tool, _filter_skills_for_agent
    from src.tools.registry import get_skill_registry

    agent = SimpleNamespace(
        id="a", name="n", role="CHANNEL_LISTER", template_slug="channel-listing-agent", config={},
        allowed_tools=_manifest()["allowedTools"], allowed_skills=["channel-listing"],
    )
    ctx = SimpleNamespace(agent=agent, company_id="c", channel="dashboard", is_customer_channel=False, metadata={})
    offered = {t.name for t in _filter_skills_for_agent(ctx, get_skill_registry())}
    assert "read_skill_resource" in offered

    # The way the chat runs it: calling the function directly hid that the chat could not.
    for platform in ("amazon", "noon", "jumia"):
        call = {"function": {"name": "read_skill_resource", "arguments": json.dumps({"skill_id": "channel-listing", "resource_name": f"{platform}.md"})}}
        result = asyncio.run(_execute_one_tool(_chat_context(agent), get_skill_registry(), call))
        assert result["status"] == "success" and "ممنوع بيعه" in result["result"], platform


def _chat_context(agent):
    from src.pipeline.context import PipelineContext

    return PipelineContext(message="x", thread_id="t", company_id="c", customer_id="u", agent=agent, channel="dashboard")
