"""Regression tests for language-agnostic scratchpad leak stripping in validate_reply."""

from __future__ import annotations

from src.pipeline.stages.validate_reply import _strip_internal_tags


def test_strips_warning_scratchpad_before_hr_divider():
    raw = (
        "⚠ ملاحظة مهمة قبل الرد: إجمالي الأوردر = 525.00 والرقمين دول مش مسموحين "
        "--- الرد المعدّل للعميل: > الأوردر المسجل يا فندم جاهز للمراجعة."
    )
    assert _strip_internal_tags(raw) == "الأوردر المسجل يا فندم جاهز للمراجعة."


def test_strips_multiline_warning_scratchpad_with_html_gt():
    raw = (
        "⚠️ internal note: verify price\n"
        "---\n"
        "Final reply: &gt; Hello, your order is confirmed."
    )
    assert _strip_internal_tags(raw) == "Hello, your order is confirmed."


def test_preserves_normal_replies_unchanged():
    normal = "تمام يا فندم، الأوردر قيد المراجعة وهنتابع مع حضرتك."
    assert _strip_internal_tags(normal) == normal
