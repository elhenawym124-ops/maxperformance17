"""Offline CI evaluation & contract suite for whatsapp-support-agent v2.0.0."""

from __future__ import annotations

from src.agents.base import BaseAgent, BaseAgentConfig
from src.evals.template_eval_runner import NormalizedEvalCase, evaluate_reply
from src.evals.whatsapp_support_eval import (
    TEMPLATE_DIR,
    load_template_manifest_and_cases,
    resolve_effective_tools,
    verify_eval_reachability,
)


def test_whatsapp_support_evals_v2_reachability_and_channel_isolation():
    errors = verify_eval_reachability(TEMPLATE_DIR)
    assert errors == [], f"Eval reachability/isolation errors: {errors}"

    manifest, cases = load_template_manifest_and_cases(TEMPLATE_DIR)
    assert manifest["marketplace"]["requiredAppSlug"] is None
    assert len(cases) >= 25
    assert sum(1 for c in cases if c.live_safe) >= 8


def test_channel_and_carrier_scoping_matrix():
    manifest, _ = load_template_manifest_and_cases(TEMPLATE_DIR)

    wa_turbo = resolve_effective_tools(manifest, "whatsapp", ["TURBO"])
    wa_bosta = resolve_effective_tools(manifest, "whatsapp", ["BOSTA"])
    wa_manual = resolve_effective_tools(manifest, "whatsapp", ["ANY"])
    dash_turbo = resolve_effective_tools(manifest, "dashboard", ["TURBO"])
    dash_bosta = resolve_effective_tools(manifest, "dashboard", ["BOSTA"])

    assert len(wa_turbo) == 15
    assert len(wa_bosta) == 14
    assert len(wa_manual) == 14
    assert "shipping_ticket_create" in wa_turbo
    assert "shipping_ticket_create" not in wa_bosta
    assert "shipping_ticket_create" not in wa_manual
    assert "whatsapp_send" not in wa_turbo
    assert "whatsapp_send" not in wa_bosta
    assert len(dash_turbo) == 54
    assert len(dash_bosta) == 40
    assert "shipping_ticket_reply" in dash_turbo
    assert "shipping_ticket_reply" not in dash_bosta


def test_evaluate_reply_enforces_forbidden_tools():
    case = NormalizedEvalCase(
        agent_slug="whatsapp-support-agent",
        case_id="no_double_bubble",
        name="no_double_bubble",
        prompt="الشحن للقاهرة بكام؟",
        expected_tools=["shipping_rates"],
        forbidden_tools=["whatsapp_send"],
        must_contain=["قاهرة"],
        forbidden=["بوت"],
    )
    ok = evaluate_reply(case, "الشحن للقاهرة 70 جنيه.", called_tools=["shipping_rates"])
    assert ok.passed is True

    bad = evaluate_reply(
        case,
        "الشحن للقاهرة 70 جنيه.",
        called_tools=["shipping_rates", "whatsapp_send"],
    )
    assert bad.passed is False
    assert "called_forbidden_tool:whatsapp_send" in bad.failures


def test_multi_tenant_prompt_has_zero_swan_or_yasmin_leakage():
    manifest, _ = load_template_manifest_and_cases(TEMPLATE_DIR)
    cfg = BaseAgentConfig(
        id="agent_sara_ci",
        company_id="comp_nakheel_sa",
        name="سارة — خدمة عملاء متجر النخيل",
        role=manifest["role"],
        persona={
            "soul": (TEMPLATE_DIR / "SOUL.md").read_text(encoding="utf-8"),
            "persona": (TEMPLATE_DIR / "PERSONA.md").read_text(encoding="utf-8"),
            "toolsInstructions": (TEMPLATE_DIR / "TOOLS.md").read_text(encoding="utf-8"),
            "agents": (TEMPLATE_DIR / "AGENTS.md").read_text(encoding="utf-8"),
            "company_name": "متجر النخيل للعطور",
            "dialect": "خليجي",
            "business_specialty": "العطور والعود",
            "merchantRules": "سياسة الاستبدال خلال 7 أيام بشرط عدم فتح التغليف الأصلي.",
        },
        allowed_tools=list(manifest.get("allowedTools") or []),
        allowed_skills=list(manifest.get("allowedSkills") or []),
        allowed_channels=list(manifest.get("channels") or []),
        config={"channelToolProfiles": manifest.get("channelToolProfiles") or {}},
    )
    prompt = BaseAgent(cfg)._get_system_prompt()
    assert "سارة" in prompt
    assert "متجر النخيل للعطور" in prompt
    assert "<merchant_rules>" in prompt
    assert "عدم فتح التغليف الأصلي" in prompt
    for leak in ("ياسمين", "سوان", "Swan", "كوتشي", "جزمة", "حذاء", "3500"):
        assert leak not in prompt, f"Unexpected Swan/shoe leak in multi-tenant prompt: {leak}"
