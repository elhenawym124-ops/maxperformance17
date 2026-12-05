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

def test_strips_search_and_catalogue_meta_language():
    for text in (
        "اللي ظهر في البحث إن النعل عريض وثابت",
        "النعل بتاعه موصوف بأنه نعل منصّة سميك",
        "حسب الوصف، المقاس مظبوط",
        "من نتائج البحث، الموديل ده متوفر",
        "الكتالوج بيقول إن الخامة جلد",
    ):
        out, hits = scrub_ai_identity(text)
        assert hits, text
        assert "البحث" not in out
        assert "موصوف بأنه" not in out
        assert "حسب الوصف" not in out
        assert "الكتالوج" not in out
        assert "  " not in out


def test_product_sentence_survives_meta_stripping():
    out, hits = scrub_ai_identity("النعل بتاعه موصوف بأنه نعل منصّة سميك وثابت")
    assert hits
    assert "نعل منصّة سميك وثابت" in out


def test_strips_agent_self_reports():
    from src.pipeline.identity_sanitizer import strip_self_reports

    live = "تم الرد على العميلة وتصعيد الموضوع لمدير المتجر لمتابعة إلغاء الشحنة بعد الشحن مع شركة الشحن."
    cleaned, hits = strip_self_reports(live)
    assert hits
    assert cleaned == ""

    mixed = "الأوردر ملغي يا فندم. تم تصعيد الموضوع للفريق. هنرجّع الشحنة."
    cleaned, hits = strip_self_reports(mixed)
    assert hits
    assert "تصعيد" not in cleaned
    assert "هنرجّع الشحنة" in cleaned


def test_keeps_legitimate_order_status_claims():
    from src.pipeline.identity_sanitizer import strip_self_reports

    text = "تم إلغاء الأوردر يا فندم ومفيش مبلغ هيتحسب."
    assert strip_self_reports(text) == (text, [])
