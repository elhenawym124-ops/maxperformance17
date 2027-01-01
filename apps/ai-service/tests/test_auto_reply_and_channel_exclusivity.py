from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.api.admin.agents import _canonical_channel, _remove_claimed_channels_from_other_agents
from src.api.admin.settings import agent_pause_state, is_channel_reply_enabled
from src.workflows.orchestration_flow import run_orchestration


class _ScalarResult:
    def __init__(self, items):
        self._items = items

    def scalar_one_or_none(self):
        return self._items[0] if self._items else None

    def scalars(self):
        return SimpleNamespace(all=lambda: list(self._items))


@pytest.mark.asyncio
async def test_is_channel_reply_enabled_defaults_false_when_missing():
    session = AsyncMock()
    session.execute = AsyncMock(return_value=_ScalarResult([]))

    enabled = await is_channel_reply_enabled("co-missing", "facebook", session)
    assert enabled is False


@pytest.mark.asyncio
async def test_remove_claimed_channels_strips_messenger_and_facebook_aliases():
    other = SimpleNamespace(
        id="agent-2",
        company_id="co-1",
        status="ACTIVE",
        channels=["dashboard", "facebook", "whatsapp"],
    )
    session = AsyncMock()
    session.execute = AsyncMock(return_value=_ScalarResult([other]))

    assert _canonical_channel("facebook") == "messenger"
    assert _canonical_channel("FACEBOOK_MESSENGER") == "messenger"

    await _remove_claimed_channels_from_other_agents(
        session=session,
        company_id="co-1",
        agent_id="agent-1",
        claimed_channels=["messenger"],
    )
    assert other.channels == ["dashboard", "whatsapp"]


@pytest.mark.asyncio
@pytest.mark.parametrize("stored, expected", [
    ((True, "Holiday"), (True, "Holiday")),
    ((True, None), (True, None)),
    ((True, ""), (True, None)),
    ((False, "Holiday"), (False, None)),
])
async def test_agent_pause_state(stored, expected):
    row = SimpleNamespace(agentPaused=stored[0], pauseReason=stored[1])
    session = AsyncMock()
    session.execute = AsyncMock(return_value=_ScalarResult([row]))

    assert await agent_pause_state("co-1", session) == expected


@pytest.mark.asyncio
async def test_a_pause_with_a_written_reason_stops_the_agent():
    row = SimpleNamespace(agentPaused=True, pauseReason="Holiday")
    session = AsyncMock()
    session.execute = AsyncMock(return_value=_ScalarResult([row]))

    outcome = await run_orchestration(
        message="hi", thread_id="t-1", company_id="co-1", customer_id="cu-1",
        session=session, channel="whatsapp",
    )

    assert outcome["paused"] is True
    assert outcome["reply"] == ""
    assert outcome["reply_hint"] == "Holiday"


@pytest.mark.asyncio
@pytest.mark.parametrize(("memory", "asked"), [({"publicComment": {"post": "x"}}, True), ({}, False), (None, False)])
async def test_the_message_switch_does_not_stop_comment_replies(monkeypatch, memory, asked):
    """A page set to answer its comments does so even while replies to messages are switched off."""
    from src.api.admin import settings
    from src.workflows import orchestration_flow

    monkeypatch.setattr(settings, "agent_pause_state", AsyncMock(return_value=(False, None)))
    monkeypatch.setattr(settings, "is_channel_reply_enabled", AsyncMock(return_value=False))
    resolve = AsyncMock(return_value=(None, None, "db"))
    monkeypatch.setattr(orchestration_flow, "_resolve_channel_agent", resolve)

    await run_orchestration(
        message="بكام؟", thread_id="t-1", company_id="co-1", customer_id="cu-1",
        session=AsyncMock(), channel="FACEBOOK", memory_context=memory,
    )
    assert resolve.called is asked
