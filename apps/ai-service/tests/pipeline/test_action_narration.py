from __future__ import annotations

from src.pipeline.action_narration import (
    ESCALATED_FALLBACK,
    GENERIC_FALLBACK,
    is_action_narration,
    narration_fallback,
    strip_action_narration,
)


def test_action_narration_helpers_are_non_mutating_declarative_shims():
    """Direct address is governed declaratively (SOUL.md + Judge), never regex fallbacks."""
    sample = "الأوردر خرج للتوصيل مع الكابتن، رقمه 01012345678."
    assert is_action_narration(sample) is False
    out, hits = strip_action_narration(sample)
    assert out == sample
    assert hits == []
    assert narration_fallback([]) == ""
    assert ESCALATED_FALLBACK == ""
    assert GENERIC_FALLBACK == ""
