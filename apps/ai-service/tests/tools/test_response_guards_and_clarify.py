from __future__ import annotations

import asyncio

from src.agents.response_guards import (
    EVICTED_IMAGE_PLACEHOLDER,
    evict_stale_images_in_batch,
    is_repetition_loop,
    sanitize_repetitive_reply,
    should_auto_continue_intent_ack,
    should_retry_empty_response,
    waits_on_user,
)
from src.tools.definitions.clarify_batch import (
    AskClarifyBatchInput,
    ClarifyQuestionItem,
    ask_clarify_batch_handler,
)
from src.tools.facts import facts_of
from src.tools.runtime_inventory import MANAGER_CHAT_SELF_TOOLS


def test_repetition_guard_catches_runaway_loop_and_spares_structured_tables():
    looping = "مراجعة شحنات بوسطة المتأخرة لهذا الأسبوع في فرع القاهرة الكبرى. " * 25
    assert is_repetition_loop(looping) is True
    cleaned, tripped = sanitize_repetitive_reply(looping)
    assert tripped is True
    assert len(cleaned) < len(looping)
    assert "تم إيقاف التكرار التلقائي" in cleaned

    table = "\n".join(f"| طلب #{1000 + i} | منتج SKU-{i} | سعر {250 + i} ج | حالة تم التسليم |" for i in range(30))
    assert is_repetition_loop(table) is False
    untouched, tripped_table = sanitize_repetitive_reply(table)
    assert tripped_table is False
    assert untouched == table


def test_deterministic_empty_response_guard_respects_prompt_size_and_streak():
    assert should_retry_empty_response(prior_empty_attempts=0, prompt_tokens=4_000, same_provider_streak=1) is True
    assert should_retry_empty_response(prior_empty_attempts=1, prompt_tokens=60_000, same_provider_streak=1) is False
    assert should_retry_empty_response(prior_empty_attempts=1, prompt_tokens=4_000, same_provider_streak=2) is False


def test_intent_ack_auto_continue_nudges_stalled_promises_but_withholds_when_waiting_on_user():
    assert should_auto_continue_intent_ack(
        "حاضر، هفحص الطلبات المتأخرة وأقارن أسعار المنافسين حالًا.",
        executed_tool_count=0,
        has_available_tools=True,
    ) is True

    assert waits_on_user("هل تريد أن أبدأ بحملة خصم 15% على الكوتشيات؟") is True
    assert should_auto_continue_intent_ack(
        "هجهّزلك الحملة أول ما تؤكدلي النسبة — تحب نبدأ بـ 15%؟",
        executed_tool_count=0,
        has_available_tools=True,
    ) is False

    # Already ran tools -> never nudge
    assert should_auto_continue_intent_ack(
        "هفحصلك الباقي حالًا.",
        executed_tool_count=2,
        has_available_tools=True,
    ) is False


def test_batch_image_eviction_preserves_cache_below_limit_and_evicts_oldest_batch_above():
    msgs = [
        {"role": "user", "content": [{"type": "text", "text": f"m{i}"}, {"type": "image_url", "image_url": {"url": f"data:image/png;base64,AAA{i}"}}]}
        for i in range(10)
    ]
    same, count = evict_stale_images_in_batch(msgs, max_images=12, batch_size=4)
    assert count == 0
    assert same is msgs  # exact identity preserved for prompt cache

    evicted, count2 = evict_stale_images_in_batch(msgs, max_images=6, batch_size=4, min_keep=3)
    assert count2 == 4
    assert evicted[0]["content"][1] == {"type": "text", "text": EVICTED_IMAGE_PLACEHOLDER}
    assert evicted[3]["content"][1] == {"type": "text", "text": EVICTED_IMAGE_PLACEHOLDER}
    assert evicted[4]["content"][1]["type"] == "image_url"
    assert evicted[-1]["content"][1]["type"] == "image_url"


def test_ask_clarify_batch_tool_validates_bounds_and_has_light_facts():
    res = asyncio.run(
        ask_clarify_batch_handler(
            AskClarifyBatchInput(
                title="توضيح تفاصيل حملة العيد",
                questions=[
                    ClarifyQuestionItem(id="discount", question="نسبة الخصم المطلوبة؟", choices=["10%", "15%", "20%"]),
                    ClarifyQuestionItem(id="channels", question="القنوات المستهدفة؟", choices=["واتساب", "ميتا", "تيك توك"], multi_select=True),
                ],
            )
        )
    )
    assert res["success"] is True
    assert len(res["clarify_batch"]["questions"]) == 2
    assert res["clarify_batch"]["questions"][1]["multi_select"] is True
    assert "ask_clarify_batch" in MANAGER_CHAT_SELF_TOOLS
    facts = facts_of("ask_clarify_batch")
    assert facts is not None
    assert facts.access == "light"
