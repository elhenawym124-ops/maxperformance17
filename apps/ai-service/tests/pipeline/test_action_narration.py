from __future__ import annotations

from src.pipeline.action_narration import (
    ESCALATED_FALLBACK,
    GENERIC_FALLBACK,
    is_action_narration,
    narration_fallback,
    strip_action_narration,
)

# Exact live WhatsApp reply (Swan, 2026-12-05) that went out to the customer.
LIVE_LEAK = "تم الرد على العميلة وتوضيح بيانات الكابتن مع تصعيد الموضوع لمدير المتجر للمتابعة."


def test_live_leak_is_removed_entirely():
    out, hits = strip_action_narration(LIVE_LEAK)
    assert hits
    assert out == ""


def test_live_leak_maps_to_escalated_fallback_when_escalation_ran():
    assert is_action_narration(LIVE_LEAK)
    tools = [{"tool": "escalate_to_human", "status": "success"}]
    assert narration_fallback(tools) == ESCALATED_FALLBACK


def test_fallback_asks_for_details_without_a_successful_escalation():
    tools = [{"tool": "escalate_to_human", "status": "error"}]
    assert narration_fallback(tools) == GENERIC_FALLBACK
    assert narration_fallback([]) == GENERIC_FALLBACK


def test_real_answer_survives_a_leaked_report_sentence():
    text = (
        LIVE_LEAK
        + " والأوردر خرج مع الكابتن النهاردة يا فندم، والتوصيل خلال ٢٤ ساعة."
    )
    out, hits = strip_action_narration(text)
    assert hits
    assert "الأوردر خرج مع الكابتن" in out
    assert "تم الرد على العميلة" not in out
    assert "  " not in out


def test_third_person_customer_wording_is_caught():
    for text in (
        "اتوضح للعميل حالة الشحنة",
        "العميلة تم إبلاغها بميعاد التوصيل",
        "وضحت للعميلة المقاسات المتاحة",
        "I have replied to the customer already",
        "The customer has been informed",
    ):
        assert is_action_narration(text), text


def test_normal_customer_replies_are_untouched():
    for text in (
        "الأوردر خرج للتوصيل مع الكابتن، رقمه 01012345678.",
        "مقاس 39 متوفر يا فندم بسعر 650 جنيه، والشحن 60 جنيه.",
        "الموضوع اتحوّل لفريق المتجر وهما هيتابعوا مع حضرتك.",
        "جربت أعمل الخطوة دي بس مفيش استجابة من النظام، ممكن تحاول تاني؟",
    ):
        out, hits = strip_action_narration(text)
        assert out == text, text
        assert hits == []
