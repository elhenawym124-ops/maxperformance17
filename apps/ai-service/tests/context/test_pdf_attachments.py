"""PDF attachment handling: long text, cut note, request body, extracted_text."""

from __future__ import annotations

import asyncio

from src.context.multimodal import (
    OFFICE_TEXT_LIMIT,
    _transcribe_or_parse_via_gemini,
    _within_text_limit,
    ingest_audio_and_pdf_attachments,
)

CUT_NOTE = f"[تم اقتطاع بقية المحتوى عند الحد الأقصى ({OFFICE_TEXT_LIMIT} حرف)]"


async def _fake_key(_provider: str) -> str:
    return "test-key"


class _FakeResponse:
    def __init__(self, payload: dict):
        self._payload = payload
        self.is_success = True

    def json(self) -> dict:
        return self._payload


def _install_fake_httpx(monkeypatch, payload: dict, captured: list[dict]):
    import httpx

    class FakeAsyncClient:
        def __init__(self, **kwargs):
            captured.append({"client": kwargs})

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def post(self, url, headers=None, json=None):
            captured.append({"url": url, "headers": headers, "json": json})
            return _FakeResponse(payload)

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _fake_key)
    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)


def _pdf_attachment() -> dict:
    return {
        "type": "document",
        "filename": "invoice.pdf",
        "mime_type": "application/pdf",
        "base64_data": "AAAA",
    }


def _mock_pdf_text(monkeypatch, text: str):
    async def fake_transcribe(*args, **kwargs):
        return text

    monkeypatch.setattr(
        "src.context.multimodal._transcribe_or_parse_via_gemini", fake_transcribe
    )


def test_pdf_text_9000_arrives_whole(monkeypatch):
    text = "ن" * 9000
    _mock_pdf_text(monkeypatch, text)
    att = _pdf_attachment()

    message, remaining = asyncio.run(ingest_audio_and_pdf_attachments("", [att]))

    assert text in message
    assert CUT_NOTE not in message
    assert att["extracted_text"] == text
    assert remaining == []


def test_pdf_text_20000_is_cut_with_one_note(monkeypatch):
    text = "ن" * 20000
    _mock_pdf_text(monkeypatch, text)
    att = _pdf_attachment()

    message, _ = asyncio.run(ingest_audio_and_pdf_attachments("", [att]))

    assert message.count(CUT_NOTE) == 1
    assert att["extracted_text"].endswith("\n" + CUT_NOTE)
    assert len(att["extracted_text"]) == OFFICE_TEXT_LIMIT + 1 + len(CUT_NOTE)
    assert text[:OFFICE_TEXT_LIMIT] in message


def test_within_text_limit_keeps_existing_note_and_no_second(monkeypatch):
    once = _within_text_limit("س" * 20000)
    assert once.count(CUT_NOTE) == 1
    again = _within_text_limit(once)
    assert again == once
    assert again.count(CUT_NOTE) == 1


def test_default_request_body_unchanged_and_large_has_thinking_budget(monkeypatch):
    payload = {"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}
    captured: list[dict] = []
    _install_fake_httpx(monkeypatch, payload, captured)

    asyncio.run(_transcribe_or_parse_via_gemini("audio/ogg", "AAAA", "instr"))
    assert captured[0]["client"] == {"timeout": 30.0}
    assert captured[1]["json"] == {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"inlineData": {"mimeType": "audio/ogg", "data": "AAAA"}},
                    {"text": "instr"},
                ],
            }
        ],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1024},
    }

    asyncio.run(
        _transcribe_or_parse_via_gemini(
            "application/pdf", "BBBB", "instr", max_output_tokens=12288, timeout=90.0
        )
    )
    assert captured[2]["client"] == {"timeout": 90.0}
    config = captured[3]["json"]["generationConfig"]
    assert config["maxOutputTokens"] == 12288
    assert config["thinkingConfig"] == {"thinkingBudget": 0}


def test_max_tokens_adds_cut_note(monkeypatch):
    payload = {
        "candidates": [
            {
                "finishReason": "MAX_TOKENS",
                "content": {"parts": [{"text": "نص مقطوع"}]},
            }
        ]
    }
    captured: list[dict] = []
    _install_fake_httpx(monkeypatch, payload, captured)

    text = asyncio.run(
        _transcribe_or_parse_via_gemini(
            "application/pdf", "BBBB", "instr", max_output_tokens=12288
        )
    )

    assert text == "نص مقطوع\n" + CUT_NOTE


def test_extracted_text_set_for_word_pre_extracted_and_not_for_audio(monkeypatch):
    _mock_pdf_text(monkeypatch, "كلام")
    word = {
        "type": "word",
        "filename": "report.docx",
        "extracted_text": "تقرير " + "ن" * 20000,
    }
    audio = {"type": "audio", "mime_type": "audio/ogg", "base64_data": "AAAA"}

    _, remaining = asyncio.run(
        ingest_audio_and_pdf_attachments("", [word, audio])
    )

    assert word["extracted_text"].startswith("تقرير ")
    assert word["extracted_text"].endswith("\n" + CUT_NOTE)
    assert word["extracted_text"].count(CUT_NOTE) == 1
    assert "extracted_text" not in audio
    assert remaining == []


def test_the_agent_is_told_when_a_pdf_cannot_be_read(monkeypatch):
    _mock_pdf_text(monkeypatch, "")
    att = _pdf_attachment()

    message, remaining = asyncio.run(ingest_audio_and_pdf_attachments("شوف الفاتورة", [att]))

    assert "تعذر قراءة الملف المرفق (invoice.pdf)" in message
    assert "extracted_text" not in att
    assert remaining == []
