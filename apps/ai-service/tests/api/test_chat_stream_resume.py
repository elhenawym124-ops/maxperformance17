"""Resumable generic merchant chat stream (POST /chat/stream).

Runs execute detached from the HTTP connection (agent_run_registry); these
tests drive the endpoint function directly so the detach → reconnect → resume
path is exercised deterministically in one loop.
"""

from __future__ import annotations

import asyncio
import json

import pytest
from starlette.requests import Request

from src.api.chat import ChatRequest, chat_stream
from src.services import agent_run_registry as run_registry

COMPANY = "comp_chat_stream_test"


def _make_request() -> Request:
    request = Request(
        {"type": "http", "method": "POST", "path": "/chat/stream", "headers": [], "query_string": b""}
    )
    request.state.company_id = COMPANY
    request.state.customer_id = "customer_1"
    return request


def _parse_frames(chunks: list[str]) -> list[dict]:
    frames = []
    for chunk in chunks:
        lines = chunk.strip().split("\n")
        name = next((line[len("event: "):] for line in lines if line.startswith("event: ")), "")
        if not name:
            continue  # heartbeat comment chunk
        seq = next((int(line[len("id: "):]) for line in lines if line.startswith("id: ")), None)
        data_line = next((line[len("data: "):] for line in lines if line.startswith("data: ")), "{}")
        frames.append({"name": name, "seq": seq, "data": json.loads(data_line)})
    return frames


async def _consume(response) -> list[str]:
    chunks = []
    async for chunk in response.body_iterator:
        chunks.append(chunk.decode("utf-8") if isinstance(chunk, (bytes, bytearray)) else chunk)
    return chunks


class _FakeSession:
    async def __aenter__(self):
        return object()

    async def __aexit__(self, *args):
        return False


@pytest.fixture(autouse=True)
def _isolated_environment(monkeypatch):
    monkeypatch.setattr(run_registry, "_RUNS", {})
    monkeypatch.setattr("src.api.chat.fresh_session", lambda: _FakeSession())


def _orchestration_reply(reply: str):
    async def fake_orchestration(**kwargs):
        return {"reply": reply, "tool_results": [], "response_attachments": []}

    return fake_orchestration


async def test_chat_stream_carries_run_id_and_finishes(monkeypatch):
    monkeypatch.setattr("src.api.chat.run_orchestration", _orchestration_reply("رد تجريبي"))
    body = ChatRequest(message="ابدأ", channel="merchant")
    frames = _parse_frames(await _consume(await chat_stream(body, _make_request())))

    names = [frame["name"] for frame in frames]
    assert names[0] == "run_started"
    assert frames[0]["data"]["run_id"]
    seqs = [frame["seq"] for frame in frames if frame["seq"] is not None]
    assert seqs == sorted(seqs) and len(set(seqs)) == len(seqs)
    assert names[-1] == "run_finished"
    assert frames[-1]["data"]["reply"] == "رد تجريبي"
    assert any(frame["name"] == "text_delta" for frame in frames)


@pytest.mark.parametrize("dry_run", [True, False])
async def test_chat_stream_passes_the_dry_run_on(monkeypatch, dry_run):
    seen = {}

    async def fake_orchestration(**kwargs):
        seen.update(kwargs)
        return {"reply": "رد", "tool_results": [], "response_attachments": []}

    monkeypatch.setattr("src.api.chat.run_orchestration", fake_orchestration)
    await _consume(await chat_stream(ChatRequest(message="ابدأ", dry_run=dry_run), _make_request()))
    assert seen["dry_run"] is dry_run


async def test_chat_stream_resumes_finished_run():
    run = await run_registry.create_run(COMPANY, "thread_1", None)
    run_registry.publish(run, "text_delta", {"delta": "جزء"})
    frame = {"reply": "تمام", "status": "ok", "tool_calls": [], "response_attachments": []}
    run_registry.publish(run, "run_finished", frame)
    await run_registry.finish_run(run, "finished", frame)
    run_registry.close(run)

    body = ChatRequest(message="", resume_run_id=run.run_id, last_event_id=0)
    frames = _parse_frames(await _consume(await chat_stream(body, _make_request())))
    assert [frame["name"] for frame in frames] == ["run_resumed", "text_delta", "run_finished"]
    assert frames[-1]["data"]["reply"] == "تمام"


async def test_chat_stream_resume_unknown_run():
    body = ChatRequest(message="", resume_run_id="missing-run", last_event_id=0)
    frames = _parse_frames(await _consume(await chat_stream(body, _make_request())))
    assert [frame["name"] for frame in frames] == ["run_not_found"]


async def test_chat_stream_cross_tenant_resume_denied():
    run = await run_registry.create_run("comp_other", "thread_x", None)
    run_registry.publish(run, "text_delta", {"delta": "x"})
    body = ChatRequest(message="", resume_run_id=run.run_id, last_event_id=0)
    frames = _parse_frames(await _consume(await chat_stream(body, _make_request())))
    assert frames[0]["name"] == "run_not_found"


async def test_chat_stream_detached_run_survives_disconnect(monkeypatch):
    gate = asyncio.Event()

    async def fake_orchestration(**kwargs):
        await gate.wait()
        return {"reply": "اكتمل بعد الانقطاع", "tool_results": [], "response_attachments": []}

    monkeypatch.setattr("src.api.chat.run_orchestration", fake_orchestration)
    body = ChatRequest(message="اكتب", channel="merchant")
    response = await chat_stream(body, _make_request())
    gen = response.body_iterator
    first_chunk = await gen.__anext__()
    run_id = json.loads(
        next(line[len("data: "):] for line in first_chunk.strip().split("\n") if line.startswith("data: "))
    )["run_id"]

    # The client disappears mid-run: the detached task must keep executing.
    await gen.aclose()
    gate.set()
    run = run_registry.get_run(run_id)
    assert run is not None
    for _ in range(200):
        if run.status != "running":
            break
        await asyncio.sleep(0.01)
    assert run.status == "finished"

    resume_body = ChatRequest(message="", resume_run_id=run_id, last_event_id=1)
    frames = _parse_frames(await _consume(await chat_stream(resume_body, _make_request())))
    assert frames[-1]["name"] == "run_finished"
    assert frames[-1]["data"]["reply"] == "اكتمل بعد الانقطاع"


async def test_chat_stream_heartbeat_during_silence(monkeypatch):
    monkeypatch.setattr("src.api.chat.CHAT_STREAM_HEARTBEAT_SECONDS", 0.05)

    async def fake_orchestration(**kwargs):
        await asyncio.sleep(0.25)
        return {"reply": "تم", "tool_results": [], "response_attachments": []}

    monkeypatch.setattr("src.api.chat.run_orchestration", fake_orchestration)
    chunks = await _consume(await chat_stream(ChatRequest(message="سلام"), _make_request()))
    assert any(chunk.startswith(": ping") for chunk in chunks)
