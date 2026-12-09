from __future__ import annotations

from src.pipeline.stages.validate_reply import (
    _PROACTIVE_FOLLOWUP_FALLBACK,
    _enforce_honesty_gate,
)
from src.tools.definitions.order import _status_label


def test_blocks_proactive_followup_promise():
    text = "أنا متابعة مع حضرتك وهقولك أول ما حالته تتغير."
    assert _enforce_honesty_gate(text, []) == _PROACTIVE_FOLLOWUP_FALLBACK


def test_blocks_third_person_followup_promise():
    text = "أول ما يتحرك من المخزن هقولك على طول."
    assert _enforce_honesty_gate(text, []) == _PROACTIVE_FOLLOWUP_FALLBACK


def test_keeps_a_reply_without_followup_promise():
    text = "الأوردر لسه قيد التجهيز، ومدة التوصيل حوالي 4 أيام عمل."
    assert _enforce_honesty_gate(text, []) == text


def test_customer_channel_strips_followup_promise():
    text = "أنا متابعة مع حضرتك وهقولك أول ما حالته تتغير."
    assert (
        _enforce_honesty_gate(text, [], channel="whatsapp") == _PROACTIVE_FOLLOWUP_FALLBACK
    )


def test_dashboard_channel_keeps_followup_promise():
    """A dashboard/merchant agent CAN follow up — no customer-channel stripping."""
    text = "أنا متابعة مع حضرتك وهقولك أول ما حالته تتغير."
    assert _enforce_honesty_gate(text, [], channel="dashboard") == text


def test_scheduled_followup_legitimises_the_promise():
    text = "أنا متابعة مع حضرتك وهقولك أول ما حالته تتغير."
    tools = [{"tool": "schedule_followup", "status": "success", "result": {"success": True}}]
    assert _enforce_honesty_gate(text, tools) == text


def test_failed_scheduled_followup_does_not_legitimise_the_promise():
    text = "أنا متابعة مع حضرتك وهقولك أول ما حالته تتغير."
    tools = [{"tool": "schedule_followup", "status": "failed", "result": {"success": False}}]
    assert _enforce_honesty_gate(text, tools) == _PROACTIVE_FOLLOWUP_FALLBACK


def test_status_labels_explain_hold_states():
    assert "معلّق" in _status_label("ON_HOLD_PREP")
    assert _status_label("processing") == "قيد التجهيز"
    assert _status_label("CANCELLED") == "ملغي"
    assert _status_label(None) == ""


def test_awaiting_approval_status_does_not_legitimise_the_promise():
    text = "تمام يا فندم. هبعتلك أول ما المخزون يوصل."
    result = _enforce_honesty_gate(
        text,
        [{"tool": "schedule_followup", "status": "awaiting_approval"}],
        channel="whatsapp",
    )
    assert "هبعتلك" not in result


def test_successful_schedule_still_legitimises_the_promise():
    text = "تمام يا فندم. هبعتلك أول ما المخزون يوصل."
    result = _enforce_honesty_gate(
        text,
        [{"tool": "schedule_followup", "status": "success"}],
        channel="whatsapp",
    )
    assert "هبعتلك" in result
