"""Unit tests for ai.tool_calls trajectory telemetry in skills_pipeline."""

from __future__ import annotations

import json
import uuid
from types import SimpleNamespace

import pytest

from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _record_tool_call_telemetry


class _FakeSession:
    def __init__(self, fail: bool = False):
        self.fail = fail
        self.executed: list[tuple[str, dict]] = []
        self.committed = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def execute(self, stmt, params=None):
        if self.fail:
            raise RuntimeError("db unavailable")
        self.executed.append((str(stmt), dict(params or {})))

    async def commit(self):
        self.committed = True


@pytest.mark.asyncio
async def test_records_tool_call_telemetry_for_valid_uuid_thread(monkeypatch):
    import src.db.session as db_session

    sess = _FakeSession()
    monkeypatch.setattr(db_session, "async_session", lambda: sess)

    tid = str(uuid.uuid4())
    ctx = PipelineContext(message="check order", thread_id=tid, company_id="comp_1", customer_id="u1", agent=SimpleNamespace(id="agent_7"))

    await _record_tool_call_telemetry(
        ctx=ctx,
        tool_name="order_lookup",
        arguments={"order_number": "130", "api_key": "sk-secret"},
        output={"found": True, "status": "PENDING"},
        status="success",
        error_message=None,
        latency_ms=42,
    )

    assert sess.committed is True
    assert len(sess.executed) == 1
    sql, params = sess.executed[0]
    assert "INSERT INTO ai.tool_calls" in sql
    assert "WHERE EXISTS (SELECT 1 FROM ai.threads" in sql
    assert params["tool_name"] == "order_lookup"
    assert params["agent_id"] == "agent_7"
    assert params["status"] == "success"
    assert params["latency_ms"] == 42
    parsed_in = json.loads(params["input"])
    assert parsed_in["order_number"] == "130"
    assert "api_key" not in parsed_in


@pytest.mark.asyncio
async def test_skips_non_uuid_thread_without_touching_db(monkeypatch):
    import src.db.session as db_session

    def _boom():
        raise AssertionError("DB should not be opened for non-UUID thread_id")

    monkeypatch.setattr(db_session, "async_session", _boom)
    ctx = PipelineContext(message="hi", thread_id="non-uuid-thread", company_id="comp_1", customer_id="u1")

    await _record_tool_call_telemetry(
        ctx=ctx,
        tool_name="product_search",
        arguments={"q": "shoe"},
        output={"results": []},
        status="success",
        error_message=None,
        latency_ms=10,
    )


@pytest.mark.asyncio
async def test_db_failure_is_non_fatal(monkeypatch):
    import src.db.session as db_session

    sess = _FakeSession(fail=True)
    monkeypatch.setattr(db_session, "async_session", lambda: sess)
    ctx = PipelineContext(message="hi", thread_id=str(uuid.uuid4()), company_id="comp_1", customer_id="u1")

    # Must not raise
    await _record_tool_call_telemetry(
        ctx=ctx,
        tool_name="product_search",
        arguments={"q": "shoe"},
        output={"results": []},
        status="error",
        error_message="timeout",
        latency_ms=100,
    )
    assert sess.committed is False
