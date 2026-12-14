from __future__ import annotations

from src.pipeline.identity_sanitizer import is_customer_channel, scrub_ai_identity


def test_scrub_ai_identity_is_non_mutating_declarative_shim():
    """Identity compliance is governed declaratively (SOUL.md + Judge), never regex text-rewriting."""
    for text in (
        "بوت شتوي 2×1 متوفر مقاس 38 بـ650 جنيه",
        "الأوردر خرج للتوصيل مع الكابتن، رقمه 01012345678.",
        "Welcome to the clinic.",
    ):
        out, hits = scrub_ai_identity(text)
        assert out == text
        assert hits == []


def test_customer_channel_detection():
    assert is_customer_channel("whatsapp")
    assert is_customer_channel("WEB_CHAT")
    assert is_customer_channel("messenger")
    assert not is_customer_channel("dashboard")
    assert not is_customer_channel(None)
