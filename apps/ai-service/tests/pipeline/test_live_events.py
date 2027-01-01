"""Live chat turn: tools and text are shown as they happen, never unfiltered."""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace

import httpx
import openai
import pytest

from src.api.admin import agents as agents_api
from src.llm.client import LLMClient
from src.pipeline import live_events
from src.pipeline.context import PipelineContext
from src.pipeline.live_events import LiveReply, emit_live, live_listener
from src.pipeline.stages import skills_pipeline as sp

KEY = "sk-abcdefghijklmnop1234567890"


@pytest.fixture
def ctx() -> PipelineContext:
    return PipelineContext(message="hi", thread_id="t", company_id="c", customer_id="u", channel="dashboard")


@pytest.fixture(autouse=True)
def _publish_every_delta(monkeypatch):
    monkeypatch.setattr(live_events, "_PUBLISH_EVERY_S", 0)
    monkeypatch.setattr(live_events, "_COST_BACKOFF", 0)


def _watch(ctx: PipelineContext, text: str, *, tool_calls=None, step: int = 3) -> list[str]:
    """Feed ``text`` in small pieces and return every state the reader saw."""
    screens: list[str] = [""]

    def listener(_event, data):
        screens.append(data["delta"] if data.get("replace") else screens[-1] + data["delta"])

    with live_listener(listener):
        live = LiveReply.start(ctx)
        for i in range(0, len(text), step):
            live.feed(text[i : i + step])
        live.finish(SimpleNamespace(text=text, tool_calls=tool_calls))
    return screens


def test_text_grows_and_ends_complete(ctx):
    screens = _watch(ctx, "مبيعات الفترة 80,000 جنيه والهدف أعلى")
    assert screens[-1] == "مبيعات الفترة 80,000 جنيه والهدف أعلى"
    assert len(screens) > 4
    assert all(later.startswith(earlier) for earlier, later in zip(screens, screens[1:]))
    assert not any(s.endswith(("80", "80,", "80,0")) for s in screens)


@pytest.mark.parametrize("step", [1, 3, 7])
def test_secret_is_never_shown_even_in_part(ctx, step):
    screens = _watch(ctx, f"المفتاح هو {KEY} خلي بالك", step=step)
    assert not any("sk-" in s for s in screens)
    assert "••••••" in screens[-1]


@pytest.mark.parametrize(
    "text",
    [
        "<think>خطة داخلية سرية</think>أهلا بيك",
        "<think>خطة داخلية سرية لسه مخلصتش",
        '{"reply": "خطة داخلية سرية", "confidence": 1}',
        "<｜DSML｜tool_calls> خطة داخلية سرية",
        "<function=x> خطة داخلية سرية </function> ",
    ],
)
def test_internal_text_is_never_shown(ctx, text):
    assert not any("سرية" in s for s in _watch(ctx, text))


def test_table_rows_and_bold_never_show_raw_markup(ctx):
    screens = _watch(ctx, "**النتيجة هنا:** تمام\n\n| القناة | الحالة |\n|---|---|\n| فيسبوك | شغال |\n\nخلاص")
    assert not any("**" in s for s in screens)
    for screen in screens:
        rows = [line for line in screen.split("\n") if line.startswith("|")]
        assert len(rows) != 1, screen
        assert all(row.rstrip().endswith("|") for row in rows), screen
    assert "| فيسبوك | شغال |" in screens[-1]


def test_text_beside_a_tool_call_is_cleared(ctx):
    screens = _watch(ctx, "ثانية واحدة هراجع البيانات", tool_calls=[{"id": "1"}])
    assert any(screens) and screens[-1] == ""


def test_one_slow_update_does_not_hold_back_the_rest(ctx, monkeypatch):
    """The first update after a restart is slow once; the reply must keep flowing."""
    monkeypatch.undo()
    clock = SimpleNamespace(now=100.0)
    costs = iter([0.45])
    shown_at: list[float] = []

    def slow_once(_ctx, text, *, finished):
        clock.now += next(costs, 0.005)
        return text

    monkeypatch.setattr(live_events, "time", SimpleNamespace(monotonic=lambda: clock.now))
    monkeypatch.setattr(live_events, "_presentable", slow_once)
    with live_listener(lambda *_: shown_at.append(clock.now)):
        live = LiveReply.start(ctx)
        for _ in range(200):  # a four-second reply
            live.feed("كلمة ")
            clock.now += 0.02
    gaps = [b - a for a, b in zip(shown_at, shown_at[1:])]
    assert max(gaps) < 0.6
    assert len(shown_at) > 20


def test_nobody_watching_means_no_live_reply(ctx):
    assert LiveReply.start(ctx) is None


async def test_tools_report_start_and_end_but_cannot_publish(ctx, monkeypatch):
    events: list[tuple[str, dict]] = []

    async def fake_tool(_ctx, _registry, tc):
        emit_live("text_delta", delta="from a nested agent")
        await asyncio.sleep(0)
        return {"tool": tc["function"]["name"], "status": "success"}

    monkeypatch.setattr(sp, "_execute_one_tool", fake_tool)
    calls = [{"function": {"name": n}} for n in ("order_search", "inventory_check")]
    with live_listener(lambda event, data: events.append((event, data))):
        await sp._execute_tool_calls(ctx, None, calls)

    assert [(e, d["tool"]) for e, d in events] == [
        ("tool_call_start", "order_search"),
        ("tool_call_start", "inventory_check"),
        ("tool_call_end", "order_search"),
        ("tool_call_end", "inventory_check"),
    ]
    assert events[0][1]["call_id"] == events[2][1]["call_id"] != events[1][1]["call_id"]


# --- model client -----------------------------------------------------------

USAGE = {
    "prompt_tokens": 100, "completion_tokens": 9, "total_tokens": 109,
    "prompt_cache_hit_tokens": 80, "cost": 0.0012,
}
CASES = {
    "text": {"content": "أهلا بيك يا فندم", "reasoning_content": "فكرت شوية"},
    "tools": {
        "content": "ثانية",
        "tool_calls": [
            {"id": "a", "type": "function", "function": {"name": "order_search", "arguments": '{"q": "80,000"}'}},
            {"id": "b", "type": "function", "function": {"name": "inventory_check", "arguments": "{}"}},
        ],
    },
}


def _sse(message: dict, finish: str) -> bytes:
    deltas: list[dict] = [{"role": "assistant", "content": ""}]
    for field in ("reasoning_content", "content"):
        value = message.get(field) or ""
        deltas += [{field: value[i : i + 4]} for i in range(0, len(value), 4)]
    for index, call in enumerate(message.get("tool_calls") or []):
        fn = call["function"]
        deltas.append({"tool_calls": [{"index": index, "id": call["id"], "type": "function", "function": {"name": fn["name"], "arguments": ""}}]})
        deltas += [
            {"tool_calls": [{"index": index, "function": {"arguments": fn["arguments"][i : i + 5]}}]}
            for i in range(0, len(fn["arguments"]), 5)
        ]
    base = {"id": "x", "object": "chat.completion.chunk", "created": 1, "model": "deepseek-flash"}
    frames = [{**base, "choices": [{"index": 0, "delta": d, "finish_reason": None}]} for d in deltas]
    frames.append({**base, "choices": [{"index": 0, "delta": {}, "finish_reason": finish}]})
    frames.append({**base, "choices": [], "usage": USAGE})
    return "".join(f"data: {json.dumps(f)}\n\n" for f in frames).encode() + b"data: [DONE]\n\n"


def _client(monkeypatch, message: dict, *, reject_stream: bool = False) -> tuple[LLMClient, list[dict]]:
    sent: list[dict] = []
    finish = "tool_calls" if message.get("tool_calls") else "stop"

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        sent.append(body)
        if body.get("stream"):
            if reject_stream:
                return httpx.Response(400, json={"error": {"message": "stream_options not supported"}})
            return httpx.Response(200, content=_sse(message, finish), headers={"content-type": "text/event-stream"})
        return httpx.Response(200, json={
            "id": "x", "object": "chat.completion", "created": 1, "model": "deepseek-flash", "usage": USAGE,
            "choices": [{"index": 0, "finish_reason": finish, "message": {"role": "assistant", **message}}],
        })

    client = LLMClient(provider="DEEPSEEK", model="deepseek-flash", api_key="k", base_url="https://llm.test/v1")
    sdk = openai.AsyncOpenAI(
        api_key="k", base_url="https://llm.test/v1", max_retries=0,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
    )
    monkeypatch.setattr(client, "_get_pooled_openai_client", lambda: sdk)
    return client, sent


TOOLS = [{"type": "function", "function": {"name": "order_search", "description": "", "parameters": {"type": "object", "properties": {}}}}]
CALL = {"messages": [{"role": "user", "content": "hi"}], "tools": TOOLS, "temperature": 0.3,
        "tool_choice": "auto", "reasoning_effort": "medium"}


@pytest.mark.parametrize("case", CASES)
async def test_streamed_call_returns_the_same_response(monkeypatch, case):
    client, sent = _client(monkeypatch, CASES[case])
    plain = await client.generate(**CALL)
    heard: list[str] = []
    streamed = await client.generate(**CALL, on_text=heard.append)

    for field in ("text", "tool_calls", "usage", "model", "provider", "finish_reason", "reasoning_content"):
        assert getattr(streamed, field) == getattr(plain, field), field
    assert "".join(heard) == CASES[case]["content"] and len(heard) > 1
    assert {k: v for k, v in sent[1].items() if k not in ("stream", "stream_options")} == sent[0]


async def test_gateway_that_rejects_streaming_still_answers(monkeypatch):
    client, sent = _client(monkeypatch, CASES["text"], reject_stream=True)
    response = await client.generate(**CALL, on_text=lambda _: None)
    assert response.text == CASES["text"]["content"]
    assert [bool(b.get("stream")) for b in sent] == [True, False]


async def test_stalled_key_is_given_up_without_silent_repeats(monkeypatch):
    calls: list[httpx.Request] = []

    async def stall(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        await asyncio.sleep(30)
        raise AssertionError("the call must be abandoned")

    client = LLMClient(provider="DEEPSEEK", model="deepseek-flash", api_key="k", base_url="https://llm.test/v1")
    sdk = openai.AsyncOpenAI(
        api_key="k", base_url="https://llm.test/v1", http_client=httpx.AsyncClient(transport=httpx.MockTransport(stall))
    )
    monkeypatch.setattr(client, "_get_pooled_openai_client", lambda: sdk)
    monkeypatch.setattr("src.llm.client._STREAM_START_TIMEOUT_S", 0.2)
    with pytest.raises(TimeoutError, match="LLM timeout"):
        await client.generate(**CALL, on_text=lambda _: None)
    assert len(calls) == 1


# --- stream endpoint --------------------------------------------------------


@pytest.fixture
def stream(monkeypatch):
    class _Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

    monkeypatch.setattr(agents_api, "fresh_session", _Session)

    async def open_stream(turn):
        monkeypatch.setattr(agents_api, "chat_with_agent", turn)
        body = agents_api.AgentChatRequest(company_id="c", agent_id="a", message="hi", thread_id="t")
        return (await agents_api.chat_with_agent_stream(body)).body_iterator

    return open_stream


def _event(frame: str) -> dict:
    return json.loads(frame.split("data: ", 1)[1])


async def test_events_arrive_while_the_agent_is_still_working(stream):
    release = asyncio.Event()

    async def turn(_body, _session):
        emit_live("tool_call_start", tool="order_search", call_id="1")
        await release.wait()
        return agents_api.AgentChatResponse(
            status="awaiting_approval", thread_id="t", reply="تم", agent_id="a", agent_role="CEO", runtime="agent",
            tool_calls=[{"tool": "order_cancel", "status": "awaiting_approval", "draft_id": "d1"}],
        )

    frames = await stream(turn)
    assert _event(await anext(frames))["type"] == "run_started"
    assert _event(await asyncio.wait_for(anext(frames), 2))["tool"] == "order_search"
    release.set()
    rest = [_event(f) async for f in frames]
    assert [e["type"] for e in rest] == ["approval_required", "run_finished"]
    assert rest[0]["draft_id"] == "d1" and rest[1]["reply"] == "تم"


async def test_leaving_keeps_the_agent_working(stream):
    release, finished = asyncio.Event(), asyncio.Event()

    async def turn(_body, _session):
        emit_live("tool_call_start", tool="order_search", call_id="1")
        await release.wait()
        finished.set()
        return agents_api.AgentChatResponse(
            status="success", thread_id="t", reply="تم", agent_id="a", agent_role="CEO", runtime="agent",
        )

    frames = await stream(turn)
    await anext(frames)
    await anext(frames)
    await frames.aclose()
    release.set()
    await asyncio.wait_for(finished.wait(), 2)


def _stop(company_id="c", thread_id="t"):
    return agents_api.stop_agent_chat(agents_api.AgentChatStopRequest(company_id=company_id, thread_id=thread_id))


async def test_stop_ends_the_agent_and_keeps_what_was_done(stream):
    kept_working = False

    async def turn(_body, _session):
        nonlocal kept_working
        emit_live("tool_call_start", tool="order_search", call_id="1")
        emit_live("tool_call_end", tool="order_search", call_id="1", status="success")
        # Its approval card is only made when the turn completes, so it was not done.
        emit_live("tool_call_end", tool="order_cancel", call_id="2", status="awaiting_approval")
        emit_live("text_delta", delta="عندك طلب", replace=True)
        await asyncio.sleep(60)
        kept_working = True

    frames = await stream(turn)
    for _ in range(5):
        await anext(frames)
    assert await _stop(company_id="other") == {"stopped": False}
    assert await _stop() == {"stopped": True}
    (last,) = [_event(f) async for f in frames]
    assert (last["type"], last["status"]) == ("run_finished", "stopped")
    assert last["reply"] == "عندك طلب\n\nتم إيقاف الرد."
    assert last["tool_calls"] == [{"tool": "order_search", "status": "success"}]
    assert not kept_working
    assert await _stop() == {"stopped": False}
    assert agents_api._running_turns == {}


async def test_stop_before_any_text_still_says_so(stream):
    async def turn(_body, _session):
        await asyncio.sleep(60)

    frames = await stream(turn)
    await anext(frames)
    await _stop()
    assert [_event(f)["reply"] async for f in frames] == ["تم إيقاف الرد."]


@pytest.mark.parametrize(("tool", "finishes"), [("order_confirm", True), ("order_search", False)])
async def test_a_change_already_sent_is_finished_and_reported(ctx, monkeypatch, tool, finishes):
    """Through the real pipeline runtime: a started write completes, nothing after it runs."""
    from src.pipeline.runner import execute_pipeline

    ran: list[str] = []

    async def slow_tool(_ctx, _registry, tc):
        await asyncio.sleep(0.2)
        ran.append(tc["function"]["name"])
        return {"tool": tc["function"]["name"], "status": "success"}

    async def tools(c):
        await sp._execute_tool_calls(c, None, [{"function": {"name": tool}}, {"function": {"name": "order_confirm"}}])
        return c

    async def next_stage(c):
        ran.append("next stage")
        return c

    monkeypatch.setattr(sp, "_execute_one_tool", slow_tool)
    ended: list[str] = []
    with live_listener(lambda event, data: ended.append(data["tool"]) if event == "tool_call_end" else None):
        run = asyncio.create_task(execute_pipeline(ctx, [tools, next_stage]))
        await asyncio.sleep(0.1)
        run.cancel()
        with pytest.raises(asyncio.CancelledError):
            await run
    await asyncio.sleep(0.3)
    assert ran == ended == ([tool] if finishes else [])


async def test_failure_is_reported(stream):
    async def turn(_body, _session):
        raise agents_api.HTTPException(status_code=502, detail="boom")

    events = [_event(f) async for f in await stream(turn)]
    assert events[-1]["type"] == "run_error" and events[-1]["error"] == "boom"


async def test_events_cross_the_real_pipeline_runtime(ctx):
    """The workflow rebuilds the context between stages; the listener must survive it."""
    from src.pipeline.runner import execute_pipeline

    async def first(c):
        return c

    async def second(c):
        emit_live("text_delta", delta="وصل")
        return c

    heard: list[str] = []
    with live_listener(lambda _event, data: heard.append(data["delta"])):
        await execute_pipeline(ctx, [first, second])
    assert heard == ["وصل"]
