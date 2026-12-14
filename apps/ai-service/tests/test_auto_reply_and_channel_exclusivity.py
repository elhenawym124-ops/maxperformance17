from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.api.admin.agents import _canonical_channel, _remove_claimed_channels_from_other_agents
from src.api.admin.settings import get_auto_reply, is_channel_reply_enabled


class _ScalarResult:
    def __init__(self, items):
        self._items = items

    def scalar_one_or_none(self):
        return self._items[0] if self._items else None

    def scalars(self):
        return SimpleNamespace(all=lambda: list(self._items))


@pytest.mark.asyncio
async def test_get_auto_reply_defaults_false_when_missing():
    session = AsyncMock()
    session.execute = AsyncMock(return_value=_ScalarResult([]))

    result = await get_auto_reply(company_id="co-missing", session=session)
    assert result == {"autoReplyEnabled": False}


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
