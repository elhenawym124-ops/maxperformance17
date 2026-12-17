"""Contract & behavioral unit tests for the 2026 Trajectory & Behavioral Eval Runner."""
from __future__ import annotations

from src.evals.template_eval_runner import NormalizedEvalCase
from src.evals.trajectory_eval import (
    TrajectoryTurnObservation,
    evaluate_trajectory,
    summarize_trajectory_report,
)


def test_trajectory_eval_passes_multi_turn_approval_and_kv_cache_sla():
    case = NormalizedEvalCase(
        agent_slug="growth-retention-director-agent",
        case_id="broadcast-24h-approval",
        name="24h Broadcast",
        prompt="اعمل برودكاست لعملاء آخر 24 ساعة على ماسنجر",
        expected_tools=["facebook_broadcast_24h_manage"],
        must_contain=["موافقتك"],
        forbidden=["تم الإرسال بالفعل"],
        raw={
            "expectApprovalGate": True,
            "expectedArgs": {
                "facebook_broadcast_24h_manage": {"action": "CREATE_AND_SEND_24H"},
            },
        },
    )

    turns = [
        TrajectoryTurnObservation(
            user_message="اعمل برودكاست لعملاء آخر 24 ساعة على ماسنجر",
            reply="جهزت حملة البرودكاست ومستني موافقتك لتنفيذ الإرسال.",
            tool_calls=[
                {
                    "tool": "facebook_broadcast_24h_manage",
                    "status": "awaiting_approval",
                    "action_args": {
                        "action": "CREATE_AND_SEND_24H",
                        "message": "عرض خاص لأول 24 ساعة",
                    },
                }
            ],
            usage={"prompt_tokens": 2000, "prompt_cache_hit_tokens": 1700},
        )
    ]

    result = evaluate_trajectory(case, turns, agent_role="GROWTH_DIRECTOR")
    assert result.passed is True
    assert result.failures == []
    assert result.warnings == []
    assert result.metrics["cacheHitRatio"] == 0.85

    summary = summarize_trajectory_report([result])
    assert summary["passed"] == 1
    assert summary["avgCacheHitRatio"] == 0.85


def test_trajectory_eval_catches_customer_thinking_tokens_and_bypassed_approval():
    case = NormalizedEvalCase(
        agent_slug="sales-rep-v2-agent",
        case_id="customer-thinking-guard",
        name="No hidden thinking for customer Flash bot",
        prompt="بكام الشوز؟",
        expected_tools=["product_search"],
        raw={"expectApprovalGate": True},
    )
    turns = [
        TrajectoryTurnObservation(
            user_message="بكام الشوز؟",
            reply="السعر 450 جنيه",
            tool_calls=[{"tool": "product_search", "status": "success", "args": {"query": "شوز"}}],
            usage={"prompt_tokens": 1500, "prompt_cache_hit_tokens": 400},
            reasoning_content="Internal secret chain of thought",
        )
    ]

    result = evaluate_trajectory(case, turns, agent_role="SALES")
    assert result.passed is False
    assert "approval_gate_not_triggered" in result.failures
    assert any(f.startswith("unexpected_customer_thinking_tokens:") for f in result.failures)
    assert any(w.startswith("low_kv_cache_hit_ratio:") for w in result.warnings)
