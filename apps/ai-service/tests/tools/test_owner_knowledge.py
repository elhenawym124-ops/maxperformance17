"""The owner's own WhatsApp can store business facts; nobody else can."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

import src.tools.registry  # noqa: F401 — registers every tool
from src.context.conversation_identity import build_conversation_context_block
from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _execute_one_tool, _filter_skills_for_agent
from src.skills.registry import get_skill_registry

TOOL = "save_owner_knowledge"
FACTS = "الوينتر كامب بيبدأ 16/1، وسعره 1500 جنيه لسن 6 لـ 11 سنة"


def _agent(**extra):
    base = {
        "id": "a1",
        "name": "نور",
        "role": "EDUCATION_CENTER",
        "allowed_tools": ["education_info", "knowledge_search"],
        "allowed_skills": [],
        "config": {},
        "forbidden_tools": None,
    }
    return SimpleNamespace(**{**base, **extra})


def _ctx(channel, *, message="احفظ المعلومة دي", memory=None, agent=None):
    return PipelineContext(
        message=message,
        thread_id="t1",
        company_id="comp1",
        customer_id="cust1",
        channel=channel,
        is_customer_channel=channel == "whatsapp",
        agent=agent or _agent(),
        external_memory_context=memory or {},
    )


def _call():
    return {"function": {"name": TOOL, "arguments": json.dumps({"topic": "الوينتر كامب", "facts": FACTS})}}


@pytest.fixture
def saved(monkeypatch):
    rows = []

    class _Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

    async def _fake_upsert(_session, company_id, title, content, source_id):
        rows.append({"company_id": company_id, "title": title, "content": content, "source_id": source_id})
        return "emb-1"

    monkeypatch.setattr("src.db.session.async_session", lambda: _Session())
    monkeypatch.setattr("src.api.knowledge_questions._upsert_faq_embedding", _fake_upsert)
    return rows


def _offered(ctx):
    return {s.name for s in _filter_skills_for_agent(ctx, get_skill_registry())}


def test_only_the_owner_whatsapp_is_offered_the_tool():
    assert TOOL in _offered(_ctx("WHATSAPP_ADMIN"))
    for channel in ("whatsapp", "messenger", "voice", "dashboard", "chat"):
        assert TOOL not in _offered(_ctx(channel)), channel


def test_owner_offer_survives_a_channel_tool_profile():
    agent = _agent(config={"channel_tool_profiles": {"dashboard": ["knowledge_search"]}})
    assert TOOL in _offered(_ctx("WHATSAPP_ADMIN", agent=agent))


def test_an_agent_without_an_allowlist_is_not_narrowed_to_the_owner_tool():
    agent = _agent(allowed_tools=[], role=None)
    assert len(_offered(_ctx("WHATSAPP_ADMIN", agent=agent))) > 1


@pytest.mark.asyncio
async def test_owner_text_is_saved_for_the_verified_company(saved):
    call = {"function": {"name": TOOL, "arguments": json.dumps({"topic": "الوينتر كامب", "facts": FACTS, "company_id": "other"})}}
    result = await _execute_one_tool(_ctx("WHATSAPP_ADMIN", message=FACTS), get_skill_registry(), call)
    assert result["status"] == "success", result
    assert saved[0]["company_id"] == "comp1"
    assert "1500" in saved[0]["content"]


@pytest.mark.asyncio
@pytest.mark.parametrize("channel", ["whatsapp", "messenger", "voice", "dashboard"])
async def test_other_channels_cannot_execute_it(saved, channel):
    agent = _agent(allowed_tools=[TOOL])
    result = await _execute_one_tool(_ctx(channel, agent=agent), get_skill_registry(), _call())
    assert result["status"] == "forbidden"
    assert saved == []


@pytest.mark.asyncio
async def test_voice_numbers_wait_for_a_confirmation(saved):
    voice = {"isVoiceInput": True}
    first = await _execute_one_tool(_ctx("WHATSAPP_ADMIN", message=FACTS, memory=voice), get_skill_registry(), _call())
    assert first["status"] == "error"
    assert "NOT SAVED" in first["error"]
    assert saved == []

    confirmed = await _execute_one_tool(
        _ctx("WHATSAPP_ADMIN", message="تمام احفظ", memory=voice), get_skill_registry(), _call()
    )
    assert confirmed["status"] == "success", confirmed
    assert len(saved) == 1


@pytest.mark.asyncio
async def test_a_rejected_write_is_not_reported_as_saved(saved, monkeypatch):
    async def _none(*_args, **_kwargs):
        return None

    monkeypatch.setattr("src.api.knowledge_questions._upsert_faq_embedding", _none)
    result = await _execute_one_tool(_ctx("WHATSAPP_ADMIN"), get_skill_registry(), _call())
    assert (result.get("result") or {}).get("success") is False


def test_the_owner_is_introduced_as_the_owner():
    block = build_conversation_context_block(
        channel="WHATSAPP_ADMIN", account_label=None, is_customer_channel=False
    )
    assert "Channel: واتساب" in block
    assert "NOT a customer" in block
    assert TOOL in block
