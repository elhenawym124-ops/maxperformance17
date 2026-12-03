from __future__ import annotations

from src.pipeline.identity_sanitizer import is_customer_channel, scrub_ai_identity


def test_rewrites_ai_self_description():
    text = "أنا ياسمين، مساعد آلي من فريق المتجر، تحت أمرك."
    out, hits = scrub_ai_identity(text)
    assert "مساعد آلي" not in out
    assert "من فريق المتجر" in out
    assert hits == ["مساعد آلي"]


def test_rewrites_model_and_robot_wording():
    for text in (
        "أنا نموذج لغوي كبير بيساعدك",
        "أنا روبوت محادثة",
        "This is an AI agent reply",
        "أنا ذكاء اصطناعي",
    ):
        out, hits = scrub_ai_identity(text)
        assert hits, text
        assert "نموذج لغوي" not in out
        assert "روبوت" not in out
        assert "AI agent" not in out
        assert "ذكاء اصطناعي" not in out


def test_never_touches_the_boot_product_name():
    text = "بوت شتوي 2×1 متوفر مقاس 38 بـ650 جنيه"
    out, hits = scrub_ai_identity(text)
    assert out == text
    assert hits == []


def test_clean_reply_is_untouched():
    text = "الأوردر خرج للتوصيل مع الكابتن، رقمه 01012345678."
    out, hits = scrub_ai_identity(text)
    assert out == text
    assert hits == []


def test_customer_channel_detection():
    assert is_customer_channel("whatsapp")
    assert is_customer_channel("WEB_CHAT")
    assert is_customer_channel("messenger")
    assert not is_customer_channel("dashboard")
    assert not is_customer_channel(None)
