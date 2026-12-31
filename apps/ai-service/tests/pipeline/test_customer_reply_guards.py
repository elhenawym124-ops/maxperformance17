"""Unit tests for Yasmine v2.1 customer-channel reliability guards."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.pipeline import customer_reply_guards as guards
from src.pipeline.context import PipelineContext
from src.tools.controls import TOOL_BLOCKED_ERROR


def _ctx(reply: str = "", **extra) -> PipelineContext:
    defaults = {
        "message": "فين الأوردر؟",
        "company_id": "c1",
        "thread_id": "t1",
        "customer_id": "u1",
        "conversation_id": "conv1",
        "is_customer_channel": True,
    }
    defaults.update(extra)
    ctx = PipelineContext(**defaults)
    ctx.final_reply = reply
    return ctx


# 1) Duplicate outbound reply guard
def test_duplicate_reply_detects_exact_and_near_duplicate():
    prev = "أهلاً بحضرتك يا فندم، تم تسجيل طلب الاستبدال والفريق هيراجع المقاس ويرجعلك قريباً."
    ctx = _ctx(
        message="تمام شكراً",
        messages=[
            {"role": "user", "content": "عايزة أبدل المقاس"},
            {"role": "assistant", "content": prev},
            {"role": "user", "content": "تمام شكراً"},
        ],
    )
    is_dup, matched = guards.is_duplicate_customer_reply(ctx, prev)
    assert is_dup is True
    assert matched == prev

    near_dup = "أهلاً بحضرتك يا فندم، تم تسجيل طلب الاستبدال والفريق هيراجع المقاس ويرجعلك قريبا!"
    assert guards.is_duplicate_customer_reply(ctx, near_dup)[0] is True


def test_duplicate_reply_allows_distinct_or_write_backed_reply():
    prev = "أهلاً بحضرتك يا فندم، تم تسجيل طلب الاستبدال والفريق هيراجع المقاس ويرجعلك قريباً."
    ctx = _ctx(
        message="تمام شكراً",
        messages=[{"role": "assistant", "content": prev}],
    )
    assert guards.is_duplicate_customer_reply(ctx, "العفو يا فندم، تحت أمرك في أي وقت.")[0] is False

    # If a new write tool succeeded in this turn, do not flag as duplicate.
    ctx.executed_tools = [{"tool": "order_confirm", "status": "success", "result": {"success": True}}]
    assert guards.is_duplicate_customer_reply(ctx, prev)[0] is False


# 2) Unverified policy window & unverified shipment status guard
def test_unverified_policy_window_blocks_invented_days_and_allows_grounded():
    ctx_no_kb = _ctx(message="أقدر أبدل المقاس؟")
    violations = guards.check_unverified_customer_claims(
        ctx_no_kb,
        "أيوه يا فندم، الاستبدال متاح خلال 14 يوم من الاستلام.",
    )
    assert any("UNVERIFIED_POLICY_WINDOW" in v for v in violations)

    # Arabic numerals should also be caught when absent from KB
    violations_ar = guards.check_unverified_customer_claims(
        ctx_no_kb,
        "الاستبدال متاح خلال ١٤ يوم يا فندم.",
    )
    assert any("UNVERIFIED_POLICY_WINDOW" in v for v in violations_ar)

    # When store KB/FAQ actually states 14 days, it MUST pass cleanly!
    ctx_with_kb = _ctx(
        message="أقدر أبدل المقاس؟",
        rag_evidence="سياسة الاستبدال والاسترجاع: تبديل المقاس أو استرجاع المنتج متاح خلال 14 يوم من الاستلام.",
    )
    assert guards.check_unverified_customer_claims(
        ctx_with_kb,
        "أيوه يا فندم، الاستبدال متاح خلال ١٤ يوم من الاستلام.",
    ) == []


def test_unverified_shipped_status_blocks_guess_and_allows_tool_backed_or_conditional():
    ctx_no_tool = _ctx(message="عايزة أغير المقاس من 38 لـ 39")
    violations = guards.check_unverified_customer_claims(
        ctx_no_tool,
        "للأسف يا فندم الأوردر اتشحن بالفعل ومش هينفع نعدل المقاس.",
    )
    assert any("UNVERIFIED_SHIPMENT_STATUS" in v for v in violations)

    # Conditional ("لو الأوردر لسه متشحنش") must NOT false-positive
    assert guards.check_unverified_customer_claims(
        ctx_no_tool,
        "لو الأوردر لسه متشحنش نقدر نعدّل المقاس فوراً، ابعتيلي رقم الأوردر.",
    ) == []

    # When order_lookup actually ran in this turn, stating shipped is allowed
    ctx_with_tool = _ctx(
        message="عايزة أغير المقاس",
        executed_tools=[{"tool": "order_lookup", "status": "success", "result": {"status": "SHIPPED"}}],
    )
    assert guards.check_unverified_customer_claims(
        ctx_with_tool,
        "للأسف يا فندم الأوردر اتشحن بالفعل ومع شركة الشحن.",
    ) == []


# 3) Unbacked human follow-up promise auto-escalation guard
@pytest.mark.asyncio
async def test_unbacked_followup_promise_flags_conversation_and_keeps_agent(monkeypatch):
    mock_flag = AsyncMock(return_value={"flagged": True})
    monkeypatch.setattr(guards, "get_backend_client", lambda: SimpleNamespace(flag_conversation_for_human=mock_flag))

    ctx = _ctx(reply="حقك عليّا يا فندم، هخلّي حد من الفريق يتابع معاك لحد ما تتحل.")
    await guards.hand_over_unbacked_followup_promise(ctx, [])

    mock_flag.assert_awaited_once()
    kwargs = mock_flag.await_args.kwargs
    assert (kwargs["company_id"], kwargs["conversation_id"], kwargs["keep_agent"]) == ("c1", "conv1", True)
    assert kwargs["target_role"] == "human_store_manager"
    assert any(e.get("tool") == "escalate_to_human" for e in ctx.executed_tools)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("reply", "executed", "extra"),
    [
        # Already escalated properly
        (
            "حقك عليّا يا فندم، هخلّي حد من الفريق يتابع معاك.",
            [{"tool": "escalate_to_human", "status": "success", "result": {"flagged": True}}],
            {},
        ),
        # Backed by self-service exchange request
        (
            "سجلتلك طلب الاستبدال والفريق هيتواصل معاكي قريباً.",
            [{"tool": "return_exchange_request_create", "status": "success", "result": {"success": True}}],
            {},
        ),
        # Backed by knowledge_ask_merchant
        (
            "هتأكد لك من الفريق وأرجعلك بالتفاصيل بالظبط.",
            [{"tool": "knowledge_ask_merchant", "status": "success", "result": {"status": "pending"}}],
            {},
        ),
        # Conditional FAQ wording waiting for customer to send photo/details first
        (
            "أيوه يا فندم في استبدال، ابعتلنا صورة المنتج والمقاس المطلوب وفريقنا هيكمل معاك الإجراء.",
            [],
            {},
        ),
        # Stopped-tool path is handled by stopped_tool.hand_over_if_promised
        (
            "هخلّي حد من الفريق يتابع معاك.",
            [{"tool": "product_search", "status": "forbidden", "result": {"error": TOOL_BLOCKED_ERROR}}],
            {},
        ),
        # Non-customer or dry-run channel
        ("هخلّي حد من الفريق يتابع معاك.", [], {"is_customer_channel": False}),
        ("هخلّي حد من الفريق يتابع معاك.", [], {"dry_run": True}),
    ],
)
async def test_unbacked_followup_promise_does_not_false_positive(monkeypatch, reply, executed, extra):
    mock_flag = AsyncMock(return_value={"flagged": True})
    monkeypatch.setattr(guards, "get_backend_client", lambda: SimpleNamespace(flag_conversation_for_human=mock_flag))

    ctx = _ctx(reply=reply, **extra)
    await guards.hand_over_unbacked_followup_promise(ctx, executed)
    mock_flag.assert_not_awaited()
