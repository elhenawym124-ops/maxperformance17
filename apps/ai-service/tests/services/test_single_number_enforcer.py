"""Contract tests for the single_number_enforcer no-op compatibility shim."""

from __future__ import annotations

from src.services.single_number_enforcer import enforce_single_authoritative_number


def test_returns_reply_unchanged_with_live_values():
    reply = "الاشتراك 750 جنيه شهرياً — الديمو داي مجاني."
    live_values = {
        "education_info": {
            "price_range": {"from": 800, "to": 1000, "currency": "EGP"},
        }
    }
    result = enforce_single_authoritative_number(reply, live_values)
    assert result == reply
    assert result.encode("utf-8") == reply.encode("utf-8")


def test_returns_reply_unchanged_with_empty_live_values_and_arabic_digits():
    reply = "السعر بـ ٨٠٠ جنيه أو EGP 1,000 شامل الشحن."
    result = enforce_single_authoritative_number(reply, {})
    assert result == reply
    assert result.encode("utf-8") == reply.encode("utf-8")
