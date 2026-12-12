"""A price the agent says out loud must exist in a tool result from this turn."""

from __future__ import annotations

from src.pipeline.stages.validate_reply import (
    _currency_amounts,
    _scrub_unsupported_amounts,
    _unsupported_currency_amounts,
)

EVIDENCE = [
    {
        "tool": "education_info",
        "status": "success",
        "result": {
            "price_range": {"from": 800, "to": 1000, "currency": "EGP"},
            "levels": [
                {"level": "Level 1", "ages": "6-9", "price": 800},
                {"level": "Level 6", "ages": "12-15", "price": 900},
                {"level": "Level 10", "ages": "15-17", "price": 1000},
            ],
        },
    }
]


def test_currency_amounts_reads_suffix_and_prefix_forms():
    assert _currency_amounts("الاشتراك 800 جنيه شهرياً") == {800}
    assert _currency_amounts("السعر EGP 900") == {900}
    assert _currency_amounts("من 1,000 جنيه") == {1000}


def test_currency_amounts_ignores_bare_numbers():
    # "8 حصص" is a quantity, not a price — the guard must not touch it.
    assert _currency_amounts("4 حصص شهرياً — 8 ساعات") == set()


def test_currency_amounts_normalizes_arabic_indic_digits():
    assert _currency_amounts("بـ ٨٠٠ جنيه") == {800}


def test_prices_backed_by_evidence_pass():
    reply = "الأسعار بتبدأ من 800 جنيه، وبعدين 900، و1000 جنيه للفئة الأكبر."
    assert _unsupported_currency_amounts(reply, EVIDENCE) == []


def test_invented_price_is_flagged():
    reply = "الاشتراك 750 جنيه شهرياً."
    assert _unsupported_currency_amounts(reply, EVIDENCE) == [750]


def test_partial_violation_flags_only_the_invented_number():
    reply = "من 800 جنيه لـ 950 جنيه."
    assert _unsupported_currency_amounts(reply, EVIDENCE) == [950]


def test_no_tool_evidence_means_no_guard():
    # Merchant chat with no tool call: never scrub, the model may be quoting rules.
    assert _unsupported_currency_amounts("السعر 750 جنيه", []) == []


def test_scrub_removes_only_the_unverified_sentence():
    reply = "الاشتراك 750 جنيه. الديمو داي مجاني كل جمعة الساعة 4."
    scrubbed = _scrub_unsupported_amounts(reply, [750])
    assert "750" not in scrubbed
    assert "الديمو داي مجاني" in scrubbed


def test_scrub_can_leave_nothing_behind():
    assert _scrub_unsupported_amounts("الاشتراك 750 جنيه.", [750]) == ""
