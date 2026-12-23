"""2026 P2 hardening tests: output risk scrubbing, hierarchical history
compaction, and provider-safe reasoning_content handling."""

from __future__ import annotations

from types import SimpleNamespace

from src.llm.client import LLMClient
from src.pipeline.stages.skills_pipeline import _compact_history_for_budget, _history_message_tokens
from src.pipeline.stages.validate_reply import _scrub_output_risks


# ── Output risk scrubbing ─────────────────────────────────────────────

def test_api_keys_and_tokens_are_masked():
    text = "المفتاح بتاعك sk-ABCDEF1234567890abcdef غلط، وده التوكن Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload"
    scrubbed, risks = _scrub_output_risks(text)
    assert "sk-ABCDEF" not in scrubbed
    assert "••••••" in scrubbed
    assert "api_key" in risks or "bearer_token" in risks


def test_db_connection_string_masked():
    text = "جرّبت أوصل بقاعدة postgres://admin:S3cretPass@db.internal:5432/maxp وفشل"
    scrubbed, risks = _scrub_output_risks(text)
    assert "S3cretPass" not in scrubbed
    assert "db_connection_string" in risks
    # host/db kept for debugging context
    assert "db.internal" in scrubbed


def test_traceback_and_internal_exceptions_replaced():
    text = (
        "تمام! راجعت الطلب.\n"
        "Traceback (most recent call last):\n"
        '  File "/var/www/app.py", line 42, in handler\n'
        "    raise ValueError('boom')\n"
        "sqlalchemy.exc.OperationalError: connection refused"
    )
    scrubbed, risks = _scrub_output_risks(text)
    assert "Traceback" not in scrubbed
    assert "boom" not in scrubbed
    assert "OperationalError" not in scrubbed
    assert "temporary internal error" in scrubbed
    assert "traceback" in risks  # greedy block swallows the trailing exception line too


def test_normal_arabic_reply_with_phone_is_untouched():
    text = "طلبك 38124937 اتشحن وهيوصل بكرة، ورقم المندوب 01012345678."
    scrubbed, risks = _scrub_output_risks(text)
    assert scrubbed == text
    assert risks == []


# ── Hierarchical history compaction ──────────────────────────────────

def _history_with_filler(n: int) -> list[dict]:
    msgs = [{"role": "system", "content": "أنت مساعد المتجر."}]
    for i in range(n):
        msgs.append({"role": "user", "content": f"رسالة عميل رقم {i} " + "تفاصيل " * 30})
        msgs.append({"role": "assistant", "content": f"رد المساعد على {i} " + "شرح " * 30})
    msgs.append({"role": "user", "content": "الرسالة الأخيرة"})
    return msgs


def test_compaction_keeps_summary_and_last_turn():
    messages = _history_with_filler(12)
    budget = len("أنت مساعد المتجر.") // 4 + 40  # force heavy compaction
    compacted, tokens = _compact_history_for_budget(messages, budget, 10_000)

    contents = [m.get("content", "") for m in compacted]
    assert any("<conversation_summary>" in c for c in contents), "summary block missing"
    assert contents[-1] == "الرسالة الأخيرة", "latest user turn must survive"
    assert contents[0].startswith("أنت مساعد المتجر"), "system prompt must survive"
    # dropped turns live inside the summary, not vanished
    summary = next(c for c in contents if "<conversation_summary>" in c)
    assert "User:" in summary and "Assistant:" in summary


def test_compaction_noop_under_budget():
    messages = [
        {"role": "system", "content": "sys"},
        {"role": "user", "content": "أهلاً"},
    ]
    compacted, tokens = _compact_history_for_budget([list(m.items()) and dict(m) for m in messages], 10_000, 10)
    assert compacted == messages
    assert tokens == 10


def test_compaction_keeps_the_latest_image_turn_for_follow_up_questions():
    image_turn = {
        "role": "user",
        "content": [
            {"type": "text", "text": "شوف الصورة"},
            {"type": "image_url", "image_url": {"url": "data:image/png;base64,AAAA"}},
        ],
    }
    messages = [
        {"role": "system", "content": "sys"},
        {"role": "user", "content": "كلام قديم " * 80},
        {"role": "assistant", "content": "رد قديم " * 80},
        image_turn,
        {"role": "assistant", "content": "الصورة فيها جدول."},
        {"role": "user", "content": "سؤال وسيط " * 80},
        {"role": "assistant", "content": "رد وسيط " * 80},
        {"role": "user", "content": "إيه الأرقام اللي في الصورة؟"},
    ]
    total = sum(_history_message_tokens(message) for message in messages)

    compacted, _ = _compact_history_for_budget(messages, 10, total)

    contents = [m["content"] for m in compacted]
    assert contents[-1] == "إيه الأرقام اللي في الصورة؟"
    assert any(content is image_turn["content"] for content in contents)
    assert "الصورة فيها جدول." in contents
    assert any("<conversation_summary>" in c and "قديم" in c for c in contents if isinstance(c, str))
    assert not any(isinstance(c, str) and c.startswith("سؤال وسيط") for c in contents)


# ── Provider-safe reasoning_content ──────────────────────────────────

def _msg_with_reasoning() -> list[dict]:
    return [
        {"role": "assistant", "content": "", "reasoning_content": "سلسلة تفكير داخلية", "tool_calls": None},
    ]


def test_reasoning_content_kept_for_deepseek():
    normalized = LLMClient._normalize_openai_messages(
        SimpleNamespace(provider="deepseek", model="deepseek-v4-flash"),
        _msg_with_reasoning(),
    )
    assert normalized[0].get("reasoning_content") == "سلسلة تفكير داخلية"


def test_reasoning_content_stripped_for_other_providers():
    for provider in ("groq", "openai", "ollama"):
        normalized = LLMClient._normalize_openai_messages(
            SimpleNamespace(provider=provider, model="llama-3.3-70b-versatile"),
            _msg_with_reasoning(),
        )
        assert "reasoning_content" not in normalized[0], provider
        assert normalized[0]["content"] == ""


# ── Stray Chinese words in an Arabic reply ────────────────────────────

async def _clean(monkeypatch, reply, answer, message="إيه أهم خطوة؟", evidence=()):
    from src.pipeline.stages import validate_reply as vr

    asked = []

    async def model(ctx, messages):
        asked.append(messages[-1]["content"])
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(vr, "_raw_llm_call", model)
    ctx = SimpleNamespace(message=message, tool_evidence=list(evidence))
    return await vr._replace_stray_cjk(ctx, reply), asked


async def test_only_the_lines_with_stray_chinese_are_rewritten(monkeypatch):
    reply = "1. راجع السعر 900\n2. اعمل إعلان 去打 المنافس\n3. تابع"
    fixed, asked = await _clean(monkeypatch, reply, "2. اعمل إعلان ينافس المنافس")
    assert fixed == "1. راجع السعر 900\n2. اعمل إعلان ينافس المنافس\n3. تابع"
    assert asked == ["2. اعمل إعلان 去打 المنافس"]


async def test_stray_chinese_is_removed_when_the_rewrite_fails(monkeypatch):
    for answer in (RuntimeError("down"), "سطر\nزيادة", "لسه 去打 موجودة"):
        fixed, _ = await _clean(monkeypatch, "اعمل إعلان 去打 المنافس", answer)
        assert fixed == "اعمل إعلان المنافس"


async def test_chinese_that_belongs_in_the_reply_stays(monkeypatch):
    for reply, extra in (
        ("你好，价格是 900", {}),
        ("معنى 你好 هو أهلًا", {"message": "يعني إيه 你好"}),
        ("المنتج اسمه 小米", {"evidence": [{"tool": "web_fetch", "result": {"name": "小米"}}]}),
    ):
        fixed, asked = await _clean(monkeypatch, reply, "x", **extra)
        assert (fixed, asked) == (reply, [])
