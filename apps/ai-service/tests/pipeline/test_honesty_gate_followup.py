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


def test_status_labels_explain_hold_states():
    assert "معلّق" in _status_label("ON_HOLD_PREP")
    assert _status_label("processing") == "قيد التجهيز"
    assert _status_label("CANCELLED") == "ملغي"
    assert _status_label(None) == ""
