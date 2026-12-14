from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.api.admin import agents as agents_api
from src.pipeline.action_narration import narration_fallback, strip_action_narration
from src.pipeline.identity_sanitizer import is_customer_channel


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
