"""Resumable agent chat streaming: run ids, sequence ids, heartbeats, resume.

The endpoint (POST /admin/agents/chat/stream) executes runs detached from the
HTTP connection; these tests drive the endpoint function directly so the
detach → reconnect → resume path is exercised deterministically in one loop.
"""

from __future__ import annotations

import asyncio
import json

import pytest

from src.api.admin.agents import chat_with_agent_stream
from src.api.admin.agents_schemas import AgentChatRequest, AgentChatResponse
from src.pipeline.live_events import emit_live
from src.services import agent_run_registry as run_registry

COMPANY = "comp_stream_test"
AGENT = "agent_stream_test"


def _make_agent_response(reply: str = "الرد الكامل") -> AgentChatResponse:
    return AgentChatResponse(
        status="ok",
        thread_id="thread_1",
        reply=reply,
        agent_id=AGENT,
        agent_role="EXECUTIVE_ASSISTANT",
    )


class _FakeSession:
    async def __aenter__(self):
        return object()

    async def __aexit__(self, *args):
        return False


def _parse_frames(chunks: list[str]) -> list[dict]:
    frames = []
    for chunk in chunks:
        lines = chunk.strip().split("\n")
        if not lines:
            continue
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


async def _wait_finished(run_id: str, timeout: float = 5.0) -> None:
    run = run_registry.get_run(run_id)
    assert run is not None
    for _ in range(int(timeout / 0.01)):
        if run.status != "running":
            return
        await asyncio.sleep(0.01)
    assert run.status != "running", "run never finished"


@pytest.fixture(autouse=True)
def _isolated_environment(monkeypatch):
    monkeypatch.setattr(run_registry, "_RUNS", {})
    monkeypatch.setattr("src.api.admin.agents.fresh_session", lambda: _FakeSession())


async def test_stream_carries_run_id_and_sequence_ids(monkeypatch):
    async def fake_chat(body, session):
        emit_live("text_delta", delta="مرحبا")
        emit_live("tool_call_end", tool="order_lookup", status="success", call_id="c1")
        return _make_agent_response()

    monkeypatch.setattr("src.api.admin.agents.chat_with_agent", fake_chat)
    body = AgentChatRequest(company_id=COMPANY, agent_id=AGENT, message="ابدأ")
    frames = _parse_frames(await _consume(await chat_with_agent_stream(body)))

    names = [frame["name"] for frame in frames]
    assert names[0] == "run_started"
    run_id = frames[0]["data"]["run_id"]
    assert run_id
    seqs = [frame["seq"] for frame in frames if frame["seq"] is not None]
    assert seqs == sorted(seqs)
    assert len(set(seqs)) == len(seqs)
    assert names[-1] == "run_finished"
    assert frames[-1]["data"]["reply"] == "الرد الكامل"
    assert any(frame["name"] == "text_delta" for frame in frames)
    run = run_registry.get_run(run_id)
    assert run is not None and run.status == "finished"


async def test_dropped_connection_resumes_and_finishes(monkeypatch):
    gate = asyncio.Event()

    async def fake_chat(body, session):
        emit_live("text_delta", delta="جزء أول")
        await gate.wait()
        return _make_agent_response("الرد الكامل بعد الانقطاع")

    monkeypatch.setattr("src.api.admin.agents.chat_with_agent", fake_chat)
    body = AgentChatRequest(company_id=COMPANY, agent_id=AGENT, message="اكتب")
    response = await chat_with_agent_stream(body)
    gen = response.body_iterator
    first_chunk = await gen.__anext__()
    assert "run_started" in first_chunk
    run_id = json.loads(
        next(line[len("data: "):] for line in first_chunk.strip().split("\n") if line.startswith("data: "))
    )["run_id"]

    # The client disappears mid-run: the detached task must keep executing.
    await gen.aclose()
    gate.set()
    await _wait_finished(run_id)

    resume_body = AgentChatRequest(
        company_id=COMPANY, agent_id=AGENT, message="", resume_run_id=run_id, last_event_id=1
    )
    frames = _parse_frames(await _consume(await chat_with_agent_stream(resume_body)))
    names = [frame["name"] for frame in frames]
    assert names[0] == "run_resumed"
    assert names[-1] == "run_finished"
    assert frames[-1]["data"]["reply"] == "الرد الكامل بعد الانقطاع"


async def test_heartbeat_ping_during_silence(monkeypatch):
    monkeypatch.setattr("src.api.admin.agents.STREAM_HEARTBEAT_SECONDS", 0.05)

    async def fake_chat(body, session):
        await asyncio.sleep(0.25)
        return _make_agent_response()

    monkeypatch.setattr("src.api.admin.agents.chat_with_agent", fake_chat)
    body = AgentChatRequest(company_id=COMPANY, agent_id=AGENT, message="سلام")
    chunks = await _consume(await chat_with_agent_stream(body))
    assert any(chunk.startswith(": ping") for chunk in chunks)


async def test_resume_unknown_run_reports_not_found():
    body = AgentChatRequest(
        company_id=COMPANY, agent_id=AGENT, message="", resume_run_id="missing-run", last_event_id=0
    )
    frames = _parse_frames(await _consume(await chat_with_agent_stream(body)))
    assert [frame["name"] for frame in frames] == ["run_not_found"]


async def test_resume_rejects_other_company_runs():
    run = await run_registry.create_run("comp_other", "thread_x", AGENT)
    run_registry.publish(run, "text_delta", {"delta": "x"})
    body = AgentChatRequest(
        company_id=COMPANY, agent_id=AGENT, message="", resume_run_id=run.run_id, last_event_id=0
    )
    frames = _parse_frames(await _consume(await chat_with_agent_stream(body)))
    assert frames[0]["name"] == "run_not_found"


async def test_finished_run_replays_without_live_tail():
    run = await run_registry.create_run(COMPANY, "thread_f", AGENT)
    run_registry.publish(run, "text_delta", {"delta": "شغل"})
    frame = {"status": "ok", "reply": "تمام", "agent_id": AGENT, "tool_calls": []}
    run_registry.publish(run, "run_finished", frame)
    await run_registry.finish_run(run, "finished", frame)
    run_registry.close(run)

    body = AgentChatRequest(
        company_id=COMPANY, agent_id=AGENT, message="", resume_run_id=run.run_id, last_event_id=0
    )
    frames = _parse_frames(await _consume(await chat_with_agent_stream(body)))
    assert [frame["name"] for frame in frames] == ["run_resumed", "text_delta", "run_finished"]
    assert frames[-1]["data"]["reply"] == "تمام"
