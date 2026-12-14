import inspect
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from src.api import chat as chat_api
from src.api.admin import agents as agents_api
from src.db import session as db_session
from src.pipeline.action_narration import narration_fallback, strip_action_narration
from src.pipeline.identity_sanitizer import is_customer_channel
from src.workflows.postgres_checkpoint import PostgresCheckpointStorage


@pytest.mark.asyncio
async def test_chat_with_agent_rolls_back_idle_tx_before_approval_drafts(monkeypatch):
    rollback_calls = []

    class _FakeSession:
        def __init__(self):
            self.invalid = False

        async def rollback(self):
            rollback_calls.append("rollback")
            self.invalid = False

    session = _FakeSession()

    class _FakeAgent:
        id = "agent_cdtreps_nour_01"
        role = "EDUCATION_CENTER"
        config = SimpleNamespace(provider="DEEPSEEK")

        async def ensure_client(self):
            return None

        async def process_task(self, _task):
            # Simulate a dropped/invalidated DB transaction during a long LLM run
            session.invalid = True
            return {
                "status": "OK",
                "result": {
                    "reply": "جهزتلك التعديلات المطلوبة ومستنية موافقتك.",
                    "tools": [
                        {
                            "tool": "update_agent_instructions",
                            "status": "awaiting_approval",
                            "action_type": "update_agent_instructions",
                            "action_args": {"target": "SOUL", "mode": "patch"},
                            "company_id": "co-1",
                        }
                    ],
                },
            }

    async def _fake_ensure_thread(**kwargs):
        assert kwargs["session"].invalid is False
        return "11111111-1111-1111-1111-111111111111"

    async def _fake_create_draft(**kwargs):
        assert kwargs["session"].invalid is False
        return {"draft_id": "draft_ok_1"}

    monkeypatch.setattr(agents_api, "_load_chat_agent", AsyncMock(return_value=_FakeAgent()))
    monkeypatch.setattr(agents_api, "_ensure_approval_thread_id", _fake_ensure_thread)
    monkeypatch.setattr(agents_api, "create_approval_draft", _fake_create_draft)

    req = agents_api.AgentChatRequest(
        company_id="co-1",
        agent_id="agent_cdtreps_nour_01",
        message="راجع واعمل التعديلات المناسبة",
        thread_id="agentchat_test_1",
        channel="dashboard",
    )
    resp = await agents_api.chat_with_agent(req, session)

    assert resp.status == "awaiting_approval"
    assert resp.draft_id == "draft_ok_1"
    assert len(rollback_calls) >= 2


def test_action_narration_helpers_importable_with_identity_sanitizer():
    assert is_customer_channel("facebook") is True
    assert is_customer_channel("dashboard") is False
    assert callable(strip_action_narration)
    assert callable(narration_fallback)


def test_streaming_endpoints_do_not_hold_request_scoped_db_sessions():
    assert "session" not in inspect.signature(agents_api.chat_with_agent_stream).parameters
    assert "session" not in inspect.signature(chat_api.chat_stream).parameters


@pytest.mark.asyncio
async def test_fresh_session_opens_closes_and_rolls_back_on_error(monkeypatch):
    events = []

    class _ManagedSession:
        async def rollback(self):
            events.append("rollback")

        async def close(self):
            events.append("close")

    monkeypatch.setattr(db_session, "async_session", lambda: _ManagedSession())

    async with db_session.fresh_session() as s:
        assert isinstance(s, _ManagedSession)
    assert events == ["close"]

    events.clear()
    with pytest.raises(RuntimeError, match="boom"):
        async with db_session.fresh_session():
            raise RuntimeError("boom")
    assert events == ["rollback", "close"]


@pytest.mark.asyncio
async def test_fresh_session_falls_back_when_pool_uninitialized(monkeypatch):
    monkeypatch.setattr(db_session, "async_session", None)
    fb = SimpleNamespace(name="fallback")
    async with db_session.fresh_session(fallback=fb) as s:
        assert s is fb


@pytest.mark.asyncio
async def test_postgres_checkpoint_save_uses_isolated_fresh_session(monkeypatch):
    caller_session = AsyncMock()
    isolated_session = AsyncMock()
    isolated_session.add = MagicMock()
    isolated_session.execute = AsyncMock(
        return_value=SimpleNamespace(scalar_one_or_none=lambda: None)
    )
    closed = []

    async def _close():
        closed.append(True)

    isolated_session.close = _close
    monkeypatch.setattr(db_session, "async_session", lambda: isolated_session)

    storage = PostgresCheckpointStorage(session=caller_session)
    cp = SimpleNamespace(
        checkpoint_id="cp_1",
        workflow_name="wf_test",
        iteration_count=1,
        to_dict=lambda: {"workflow_name": "wf_test", "iteration_count": 1},
    )
    cp_id = await storage.save(cp)

    assert cp_id == "cp_1"
    isolated_session.commit.assert_awaited_once()
    caller_session.commit.assert_not_awaited()
    assert closed == [True]


@pytest.mark.asyncio
async def test_load_chat_agent_handles_multiple_templates_for_same_role(monkeypatch):
    class _ScalarResult:
        def __init__(self, items):
            self._items = items

        def first(self):
            return self._items[0] if self._items else None

    class _MappingsResult:
        def one_or_none(self):
            return {"name": "Test Co", "specialty_en": "Education", "specialty_ar": "تعليم"}

    class _ExecResult:
        def __init__(self, items=None, single=None, is_company=False):
            self._items = items or []
            self._single = single
            self._is_company = is_company

        def mappings(self):
            return _MappingsResult()

        def scalars(self):
            return _ScalarResult(self._items)

        def scalar_one_or_none(self):
            if self._items:
                raise AssertionError(
                    "Must not call scalar_one_or_none on non-unique AgentTemplate.role lookup"
                )
            return self._single

    db_agent = SimpleNamespace(
        id="agent_x",
        company_id="co-1",
        name="Sales Agent",
        role="SALES_REP",
        model="deepseek-chat",
        template_slug=None,
        model_policy={"default": "deepseek-chat"},
        persona={},
        policies={},
        allowed_tools=["search_products"],
        allowed_skills=[],
        channels=[],
        guardrails={},
        budget={},
        config={},
        status="ACTIVE",
        version=1,
        parent_id=None,
    )
    tpl1 = SimpleNamespace(slug="sales-a", instructions_soul="", instructions_tools="", instructions_agents="", allowed_tools=[])
    tpl2 = SimpleNamespace(slug="sales-b", instructions_soul="", instructions_tools="", instructions_agents="", allowed_tools=[])

    call_idx = {"n": 0}

    class _Session:
        async def execute(self, _stmt, _params=None):
            call_idx["n"] += 1
            if call_idx["n"] == 1:
                return _ExecResult(is_company=True)
            if call_idx["n"] == 2:
                return _ExecResult(single=db_agent)
            return _ExecResult(items=[tpl1, tpl2])

    monkeypatch.setattr(agents_api, "get_template", AsyncMock(return_value=tpl1))

    captured = {}

    async def _fake_from_template(slug, company_id, overrides=None, session=None):
        captured["slug"] = slug
        captured["role"] = (overrides or {}).get("role")
        return SimpleNamespace(id="agent_x", role=captured["role"], config=SimpleNamespace(provider="DEEPSEEK"))

    monkeypatch.setattr(agents_api.BaseAgent, "from_template", staticmethod(_fake_from_template))

    req = agents_api.AgentChatRequest(
        company_id="co-1",
        agent_id="agent_x",
        message="hello",
        channel="dashboard",
    )
    agent = await agents_api._load_chat_agent(req, _Session())
    assert agent is not None
    assert captured["slug"] == "sales-a"
    assert captured["role"] == "SALES_REP"
