"""Regression tests for size-aware progressive skill disclosure, playbook deduplication,
and Single-Source-of-Truth live model_policy inheritance."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

from src.agents.loader import resolve_effective_model_policy
from src.skills.integration import (
    clear_skills_cache,
    dedupe_playbook_instructions,
    get_skills_block_parts,
    register_tenant_skill_in_cache,
)
from src.skills.learner import AutonomousSkillLearner
from src.workflows.orchestration_flow import _build_runtime_agent_from_db


def test_resolve_effective_model_policy_inherits_live_template_unless_overridden():
    tpl_policy = {
        "default": "deepseek-flash",
        "thinking": "adaptive",
        "allowModelFallback": False,
        "fallback": [],
    }
    # 1. Empty agent policy inherits live template
    assert resolve_effective_model_policy({}, tpl_policy) == tpl_policy
    assert resolve_effective_model_policy(None, tpl_policy) == tpl_policy

    # 2. Stale spawn-time snapshot (no _override marker) inherits updated live template
    stale_snapshot = {
        "default": "deepseek-v4.1-flash",
        "fallback": "gemma-4-31b-it",
        "allowModelFallback": True,
    }
    assert resolve_effective_model_policy(stale_snapshot, tpl_policy) == tpl_policy

    # 3. Explicit admin PUT override (_override=True) wins and strips internal flag
    explicit_override = {
        "default": "deepseek-flash",
        "thinking": "medium",
        "allowModelFallback": False,
        "fallback": [],
        "_override": True,
    }
    resolved = resolve_effective_model_policy(explicit_override, tpl_policy)
    assert resolved["thinking"] == "medium"
    assert "_override" not in resolved

    # 4. Fallback to agent policy when template has no policy
    assert resolve_effective_model_policy(stale_snapshot, {}) == stale_snapshot


def test_build_runtime_agent_from_db_inherits_template_model_policy():
    tpl_policy = {
        "default": "deepseek-flash",
        "thinking": "adaptive",
        "allowModelFallback": False,
        "fallback": [],
    }
    fake_agent = SimpleNamespace(
        id="ag_test",
        name="مدحت",
        role="MEDIA_BUYER",
        company_id="comp_1",
        template_slug="facebook-media-buyer-agent",
        model="deepseek-flash",
        model_policy={"default": "deepseek-flash", "fallback": "gemma-4-31b-it", "allowModelFallback": True},
        allowed_tools=["facebook_ad_account_info"],
        allowed_skills=[],
        channels=["dashboard"],
        skills=None,
        config={},
        persona={},
        soul="",
        rules="",
        guardrails={},
    )
    runtime_agent, _ = _build_runtime_agent_from_db(
        fake_agent,
        model="deepseek-flash",
        template_model_policy=tpl_policy,
    )
    assert runtime_agent.policies["model_policy"] == tpl_policy


def test_oversized_allowed_skills_auto_switch_to_progressive_l0_even_when_count_le_4():
    """Even with <= 4 skills (e.g. Media Buyer with catalog-search 8.4K + campaign-report),
    exceeding MAX_INLINE_ALLOWED_SKILLS_CHARS must switch to compact L0 + JIT."""
    huge_skills = {
        "catalog-search": {
            "id": "catalog-search",
            "name": "Catalog Search",
            "description": "Search store catalog.",
            "allowed_tools": ["product_search"],
            "trigger_phrases": ["منتج", "كوتشي"],
            "instructions": "DETAILED CATALOG MANUAL " * 300,  # ~7,200 chars
            "requires_human_approval": False,
            "max_tool_count": 0,
        },
        "campaign-report": {
            "id": "campaign-report",
            "name": "Campaign Report",
            "description": "Summarize ad campaigns.",
            "allowed_tools": ["audit_read"],
            "trigger_phrases": ["حملة", "إعلان"],
            "instructions": "DETAILED CAMPAIGN MANUAL " * 150,  # ~3,750 chars
            "requires_human_approval": False,
            "max_tool_count": 0,
        },
    }

    with patch("src.skills.integration._get_skill_meta", side_effect=lambda sid: huge_skills.get(sid)):
        static_a, dyn_a = get_skills_block_parts(set(huge_skills.keys()), user_message="إيه الأخبار؟")
        static_b, dyn_b = get_skills_block_parts(set(huge_skills.keys()), user_message="راجع أداء حملة فيسبوك")

    assert "<skills_available>" in static_a
    assert "DETAILED CATALOG MANUAL" not in static_a
    assert "DETAILED CAMPAIGN MANUAL" not in static_a
    assert len(static_a) < 1500
    assert static_a == static_b  # KV-cache prefix invariance preserved
    assert dyn_a == ""
    assert '<skills mode="jit">' in dyn_b
    assert "DETAILED CAMPAIGN MANUAL" in dyn_b
    assert "DETAILED CATALOG MANUAL" not in dyn_b


def test_dedupe_playbook_instructions_collapses_duplicates_and_keeps_latest():
    raw = (
        "# كتيب استراتيجيات إعلانات المتجر (comp_swan)\n"
        "> مهارة متعلمة\n\n"
        "## القواعد والدروس التشغيلية المعتمدة:\n\n"
        "- [إدارة الميزانيات] الميزانية القديمة 300 جنيه\n"
        "  1) تفاصيل قديمة\n\n"
        "- [زاوية الستايل] ركز على الكاجوال\n\n"
        "- [إدارة الميزانيات] الميزانية الجديدة 500 جنيه\n"
        "  1) تفاصيل جديدة\n\n"
        "- [إدارة الميزانيات] الميزانية الجديدة 500 جنيه\n"
        "  1) تفاصيل جديدة\n"
    )
    cleaned = dedupe_playbook_instructions(raw)
    assert cleaned.count("- [إدارة الميزانيات]") == 1
    assert "500 جنيه" in cleaned
    assert "300 جنيه" not in cleaned
    assert "- [زاوية الستايل]" in cleaned

    # Also verify get_skills_block_parts deduplicates tenant playbooks automatically
    clear_skills_cache(company_id="comp_dedupe_test")
    register_tenant_skill_in_cache("comp_dedupe_test", {
        "id": "media_buyer_playbook_comp_dedupe_test",
        "name": "كتيب استراتيجيات إعلانات المتجر",
        "description": "كتيب الميديا باير.",
        "instructions": raw,
        "enabled": True,
        "skill_metadata": {"status": "ACTIVE", "skill_type": "MEDIA_BUYER"},
    })
    static_block, _ = get_skills_block_parts(None, company_id="comp_dedupe_test", agent_role="MEDIA_BUYER")
    clear_skills_cache(company_id="comp_dedupe_test")

    assert static_block.count("- [إدارة الميزانيات]") == 1
    assert "500 جنيه" in static_block
    assert "300 جنيه" not in static_block


def test_consolidate_playbook_rules_never_multiplies_existing_duplicates():
    existing = (
        "# كتيب (c1)\n\n"
        "## القواعد والدروس التشغيلية المعتمدة:\n\n"
        "- [تحديث الميزانية] نسخة 1\n\n"
        "- [تحديث الميزانية] نسخة 2\n"
    )
    out = AutonomousSkillLearner._consolidate_playbook_rules(
        existing,
        "- [تحديث الميزانية] نسخة 3 النهائية",
        "تحديث الميزانية",
        "# كتيب (c1)\n\n## القواعد والدروس التشغيلية المعتمدة:\n",
    )
    assert out.count("- [تحديث الميزانية]") == 1
    assert "نسخة 3 النهائية" in out
