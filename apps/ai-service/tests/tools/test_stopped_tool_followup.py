"""An agent whose tool is switched off may promise a person only if a person is told."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.pipeline import stopped_tool
from src.pipeline.context import PipelineContext
from src.tools.controls import TOOL_BLOCKED_ERROR

STOPPED = {"tool": "product_search", "status": "forbidden", "result": {"success": False, "error": TOOL_BLOCKED_ERROR}}


@pytest.fixture
def flag(monkeypatch):
    mock = AsyncMock(return_value={"flagged": True})
    monkeypatch.setattr(stopped_tool, "get_backend_client", lambda: SimpleNamespace(flag_conversation_for_human=mock))
    return mock


def _ctx(reply, **extra):
    fields = {"is_customer_channel": True, "conversation_id": "conv1", **extra}
    ctx = PipelineContext(message="عندكم جزم سودا؟", company_id="c1", thread_id="t1", customer_id="u1", **fields)
    ctx.final_reply = reply
    return ctx


@pytest.mark.parametrize("reply", [
    "مش قادرة أجيب النتايج دلوقتي، هخلّي حد من الفريق يتابع معاك",
    "زميلي هيكلم حضرتك في أقرب وقت",
    "هنتواصل معاك أول ما نتأكد",
    "هبلغ الفريق بطلبك حالا",
    "A colleague will get back to you shortly",
])
def test_a_promise_of_a_person_is_recognised(reply):
    assert stopped_tool.promises_a_person(reply)


@pytest.mark.parametrize("reply", [
    "البحث مش متاح دلوقتي، تحب تبعتلي اسم المنتج؟",
    "التوصيل بياخد يومين لثلاثة",
    "الأوردر هيوصل بكرة إن شاء الله",
    "حد الشحن المجاني 500 جنيه",
    "فريقنا مكون من 20 شخص",
    "",
])
def test_an_ordinary_reply_is_not_a_promise(reply):
    assert not stopped_tool.promises_a_person(reply)


async def test_the_team_is_told_and_the_agent_goes_on(flag):
    await stopped_tool.hand_over_if_promised(_ctx("هخلي حد من الفريق يتابع معاك"), [STOPPED])
    sent = flag.await_args.kwargs
    assert (sent["company_id"], sent["conversation_id"], sent["keep_agent"]) == ("c1", "conv1", True)
    assert "product_search" in sent["reason"]


@pytest.mark.parametrize(("ctx", "executed"), [
    (_ctx("البحث مش متاح دلوقتي"), [STOPPED]),
    (_ctx("هخلي حد من الفريق يتابع معاك"), [{"tool": "product_search", "status": "success", "result": {}}]),
    (_ctx("هخلي حد من الفريق يتابع معاك"), [STOPPED, {"tool": "escalate_to_human", "status": "success", "result": {}}]),
    (_ctx("هخلي حد من الفريق يتابع معاك", is_customer_channel=False), [STOPPED]),
    (_ctx("هخلي حد من الفريق يتابع معاك", dry_run=True), [STOPPED]),
])
async def test_nobody_is_told_without_need(flag, ctx, executed):
    await stopped_tool.hand_over_if_promised(ctx, executed)
    flag.assert_not_awaited()


async def test_a_failed_hand_over_does_not_cost_the_reply(flag):
    flag.side_effect = RuntimeError("down")
    ctx = _ctx("هخلي حد من الفريق يتابع معاك")
    await stopped_tool.hand_over_if_promised(ctx, [STOPPED])
    assert ctx.final_reply


async def test_unbacked_human_promise_flags_inbox_even_without_stopped_tool(flag):
    ctx = _ctx("حقك عليّا يا فندم، هخلّي حد من الفريق يتابع معاك النهارده")
    flagged = await stopped_tool.flag_unbacked_human_promise(ctx, [{"tool": "order_lookup", "status": "success", "result": {}}])
    assert flagged is True
    sent = flag.await_args.kwargs
    assert (sent["company_id"], sent["conversation_id"], sent["keep_agent"]) == ("c1", "conv1", True)


@pytest.mark.parametrize("backed_tool", ["escalate_to_human", "knowledge_ask_merchant", "handoff_to_agent", "schedule_followup"])
async def test_unbacked_human_promise_skips_when_backed_by_tool(flag, backed_tool):
    ctx = _ctx("هخلّي حد من الفريق يتابع معاك")
    flagged = await stopped_tool.flag_unbacked_human_promise(ctx, [{"tool": backed_tool, "status": "success", "result": {}}])
    assert flagged is False
    flag.assert_not_awaited()
