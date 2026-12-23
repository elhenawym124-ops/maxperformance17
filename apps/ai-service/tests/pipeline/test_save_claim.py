"""A reply may not say competitor data was saved when no save was requested."""
from __future__ import annotations

from types import SimpleNamespace

import pytest

from src.llm.client import ProviderResponse
from src.pipeline.context import PipelineContext
from src.pipeline.save_claim import claims_unsent_save
from src.pipeline.stages import skills_pipeline as sp

SAVE_TOOL = [{"type": "function", "function": {"name": "competitor_save"}}]
SAVE_CALL = [{"id": "c9", "type": "function", "function": {"name": "competitor_save", "arguments": "{}"}}]
READ_CALL = [{"id": "c1", "type": "function", "function": {"name": "web_fetch", "arguments": "{}"}}]


@pytest.mark.parametrize("reply", [
    "سجّلت إنوفا بأسعار ما بعد الخصم.", "حفظتهالك.", "تم حفظ المنافس بنجاح", "تمّ تسجيله عندك", "إنوفا اتسجلت في حسابك",
])
def test_save_claims_are_caught(reply):
    assert claims_unsent_save(reply, [{"tool": "web_fetch", "status": "success"}], SAVE_TOOL)
    assert claims_unsent_save(reply, [{"tool": "competitor_save", "status": "failed"}], SAVE_TOOL)
    assert not claims_unsent_save(reply, [{"tool": "competitor_save", "status": "awaiting_approval"}], SAVE_TOOL)
    assert not claims_unsent_save(reply, [], [])  # an agent that cannot save competitors


@pytest.mark.parametrize("reply", [
    "ماسجلتش حاجة لسه", "لم يتم حفظ أي بيانات", "الإعلان اتسجل مرة واحدة يوم 24 نوفمبر", "المنافس مسجل عندك", "أسجلهم لك؟",
])
def test_other_replies_are_left_alone(reply):
    assert not claims_unsent_save(reply, [], SAVE_TOOL)


@pytest.fixture
def drive(monkeypatch):
    """Run the reply loop with scripted model turns; returns the context and what the model was sent."""
    async def run(first, then):
        sent = []
        turns = iter(then)

        async def first_call(ctx, system_prompt, skills):
            return first

        async def next_call(ctx, messages, tools=None, tool_choice=None):
            sent.append((list(messages), tools))
            return next(turns)

        async def execute(ctx, registry, calls):
            names = [call["function"]["name"] for call in calls]
            return [
                {"tool": n, "status": "awaiting_approval" if n == "competitor_save" else "success", "result": {}} for n in names
            ]

        async def no_guard(ctx):
            return ""

        async def no_history(self, ctx, limit=50):
            return []

        monkeypatch.setattr("src.context.assembler.ContextAssembler.fetch_message_history", no_history)
        monkeypatch.setattr(sp, "_llm_call", first_call)
        monkeypatch.setattr(sp, "_raw_llm_call", next_call)
        monkeypatch.setattr(sp, "_execute_tool_calls", execute)
        monkeypatch.setattr(sp, "_build_conversation_guard", no_guard)
        monkeypatch.setattr(sp, "_filter_skills_for_agent", lambda ctx, registry: [SimpleNamespace(name="competitor_save")])
        monkeypatch.setattr(sp, "_build_skill_tool_dicts", lambda skills, ctx: SAVE_TOOL)
        ctx = PipelineContext(message="احفظ إنوفا", thread_id="t", company_id="c", customer_id="u")
        return await sp.process_with_skills(ctx), sent

    return run


def _turn(text="", calls=None):
    return ProviderResponse(text=text, tool_calls=calls)


async def test_a_false_claim_after_reading_becomes_a_real_save_request(drive):
    ctx, sent = await drive(_turn(calls=READ_CALL), [_turn("سجّلت إنوفا."), _turn(calls=SAVE_CALL), _turn("البطاقة جاهزة لموافقتك.")])
    assert ctx.final_reply == "البطاقة جاهزة لموافقتك."
    assert [e["tool"] for e in ctx.executed_tools] == ["web_fetch", "competitor_save"]
    assert "[Check]" in sent[1][0][-1]["content"]


async def test_a_false_claim_without_any_tool_is_corrected_too(drive):
    ctx, sent = await drive(_turn("سجّلت إنوفا."), [_turn(calls=SAVE_CALL), _turn("البطاقة جاهزة لموافقتك.")])
    assert ctx.final_reply == "البطاقة جاهزة لموافقتك."
    assert [m["role"] for m in sent[0][0][-3:]] == ["user", "assistant", "system"]


async def test_the_correction_is_asked_once(drive):
    ctx, sent = await drive(_turn(calls=READ_CALL), [_turn("سجّلت إنوفا."), _turn("سجّلت إنوفا امبارح بموافقتك.")])
    assert ctx.final_reply == "سجّلت إنوفا امبارح بموافقتك."
    assert len(sent) == 2
