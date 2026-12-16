from __future__ import annotations

import json
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from src.context.assembler import ContextAssembler
from src.pipeline.context import PipelineContext


def _session_with_public_messages(rows: list[tuple]) -> AsyncMock:
    session = AsyncMock(spec=AsyncSession)

    async def _execute(stmt, params=None):
        sql = str(stmt)
        res = MagicMock()
        if "public.messages" in sql:
            res.fetchall.return_value = rows
        else:
            res.fetchall.return_value = []
        return res

    session.execute.side_effect = _execute
    return session


@pytest.mark.asyncio
async def test_fetch_message_history_uses_audio_transcript_and_dedupes_current_voice_turn() -> None:
    ctx = PipelineContext(
        message="الأسعار عندكم بكام؟",
        thread_id="conv_voice_1",
        conversation_id="conv_voice_1",
        company_id="comp_1",
        customer_id="cust_1",
        external_memory_context={"isVoiceInput": True},
    )
    ctx.session = _session_with_public_messages([
        (
            "https://maxp.online/uploads/chat-media/2026-12-16/current.ogg",
            True,
            "AUDIO",
            None,
            json.dumps({"transcript": "الأسعار عندكم بكام؟", "sttProvider": "GOOGLE_GEMINI"}),
        ),
        (
            "أهلاً يا فندم، عندنا الأسود والألوان.",
            False,
            "TEXT",
            None,
            None,
        ),
        (
            "https://maxp.online/uploads/chat-media/2026-12-16/prev.ogg",
            True,
            "AUDIO",
            None,
            json.dumps({"transcript": "عندكم حجر خفاف؟", "sttProvider": "GOOGLE_GEMINI"}),
        ),
    ])

    assembler = ContextAssembler()
    history = await assembler.fetch_message_history(ctx, limit=10)

    assert history == [
        {"role": "user", "content": "[رسالة صوتية]: عندكم حجر خفاف؟"},
        {"role": "assistant", "content": "أهلاً يا فندم، عندنا الأسود والألوان."},
    ]


@pytest.mark.asyncio
async def test_fetch_message_history_drops_trailing_untranscribed_audio_url_on_voice_turn() -> None:
    ctx = PipelineContext(
        message="الأسعار عندكم بكام؟",
        thread_id="conv_voice_2",
        conversation_id="conv_voice_2",
        company_id="comp_1",
        customer_id="cust_1",
        external_memory_context={"isVoiceInput": True},
    )
    ctx.session = _session_with_public_messages([
        ("https://maxp.online/uploads/chat-media/2026-12-16/current.ogg", True, "AUDIO", None, "{}"),
        ("أهلاً بحضرتك يا فندم.", False, "TEXT", None, None),
    ])

    assembler = ContextAssembler()
    history = await assembler.fetch_message_history(ctx, limit=10)

    assert history == [{"role": "assistant", "content": "أهلاً بحضرتك يا فندم."}]
