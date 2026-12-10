from __future__ import annotations

import pytest

from src.db.models.agent import Agent as AgentModel
from src.db.models.agent_channel import AgentChannelBinding
from src.services.channel_routing import (
    BindingValidationError,
    _mirror_agent_channels,
    _validate_entries,
    canonical_channel,
    channel_lookup_variants,
    normalize_account_id,
    resolve_channel_binding,
)


class _FakeResult:
    def __init__(self, value):
        self._value = value

    def scalar_one_or_none(self):
        return self._value


class _FakeSession:
    """Returns the queued rows in order, one per execute() call."""

    def __init__(self, values):
        self._values = list(values)
        self.calls = 0

    async def execute(self, _stmt):
        self.calls += 1
        return _FakeResult(self._values.pop(0) if self._values else None)


class _BrokenSession:
    async def execute(self, _stmt):
        raise RuntimeError("database is down")


class _MirrorResult:
    def __init__(self, rows):
        self._rows = rows

    def scalars(self):
        return self

    def all(self):
        return list(self._rows)


class _MirrorSession:
    def __init__(self, agents):
        self._agents = agents
        self.commits = 0

    async def execute(self, _stmt):
        return _MirrorResult(self._agents)


def _agent(agent_id: str, channels):
    return AgentModel(id=agent_id, company_id="company-1", name=agent_id, role="AGENT", status="ACTIVE", channels=channels)


def _binding(channel: str, agent_id: str, is_active: bool = True):
    return AgentChannelBinding(
        id=f"acb-{channel}-{agent_id}",
        company_id="company-1",
        channel=channel,
        account_id="*",
        agent_id=agent_id,
        is_active=is_active,
        settings={},
    )


def test_canonical_channel_merges_facebook_into_messenger():
    assert canonical_channel("FACEBOOK") == "messenger"
    assert canonical_channel(" messenger ") == "messenger"
    assert canonical_channel("WhatsApp") == "whatsapp"
    assert canonical_channel("tg") == "telegram"


def test_canonical_channel_keeps_unknown_keys_lowercased():
    # A brand-new channel must route without a code change.
    assert canonical_channel("My_New_Channel") == "my_new_channel"
    assert canonical_channel(None) == ""


def test_lookup_variants_cover_the_facebook_alias():
    assert channel_lookup_variants("facebook") == ("messenger", "facebook")
    assert channel_lookup_variants("whatsapp") == ("whatsapp",)


def test_account_id_defaults_to_any_account():
    assert normalize_account_id(None) == "*"
    assert normalize_account_id("   ") == "*"
    assert normalize_account_id(" session-1 ") == "session-1"


def test_validate_entries_canonicalizes_and_dedupes():
    entries = _validate_entries([
        {"channel": "facebook", "account_id": "", "agent_id": "agent-1"},
        {"channel": "telegram", "account_id": "bot-1", "agent_id": "agent-2", "is_active": False},
    ])

    assert entries[("messenger", "*")]["agent_id"] == "agent-1"
    assert entries[("messenger", "*")]["is_active"] is True
    assert entries[("telegram", "bot-1")]["is_active"] is False


def test_validate_entries_rejects_bad_payloads():
    with pytest.raises(BindingValidationError):
        _validate_entries([{"channel": "", "agent_id": "agent-1"}])

    with pytest.raises(BindingValidationError):
        _validate_entries([{"channel": "whatsapp", "agent_id": "  "}])

    with pytest.raises(BindingValidationError):
        _validate_entries([
            {"channel": "whatsapp", "agent_id": "agent-1"},
            {"channel": "WHATSAPP", "agent_id": "agent-2"},
        ])


def test_validate_entries_rejects_duplicate_accounts_on_one_channel():
    with pytest.raises(BindingValidationError):
        _validate_entries([
            {"channel": "whatsapp", "account_id": "s1", "agent_id": "agent-1"},
            {"channel": "whatsapp", "account_id": "s1", "agent_id": "agent-2"},
        ])


@pytest.mark.asyncio
async def test_resolve_returns_the_exact_account_binding_first():
    exact = object()
    session = _FakeSession([exact])

    resolved = await resolve_channel_binding(
        session, company_id="company-1", channel="whatsapp", account_id="session-1"
    )

    assert resolved is exact
    assert session.calls == 1


@pytest.mark.asyncio
async def test_resolve_falls_back_to_the_channel_default():
    default = object()
    session = _FakeSession([None, default])

    resolved = await resolve_channel_binding(
        session, company_id="company-1", channel="whatsapp", account_id="session-9"
    )

    assert resolved is default
    assert session.calls == 2


@pytest.mark.asyncio
async def test_resolve_queries_once_for_the_default_account():
    session = _FakeSession([None])

    resolved = await resolve_channel_binding(
        session, company_id="company-1", channel="whatsapp", account_id="*"
    )

    assert resolved is None
    assert session.calls == 1


@pytest.mark.asyncio
async def test_resolve_returns_none_when_nothing_is_bound():
    session = _FakeSession([None, None])

    resolved = await resolve_channel_binding(
        session, company_id="company-1", channel="telegram", account_id="bot-1"
    )

    assert resolved is None


@pytest.mark.asyncio
async def test_resolve_never_raises_on_a_database_failure():
    # A routing lookup failing must degrade to the legacy array, never break a reply.
    resolved = await resolve_channel_binding(
        _BrokenSession(), company_id="company-1", channel="whatsapp", account_id="session-1"
    )

    assert resolved is None


@pytest.mark.asyncio
async def test_resolve_skips_empty_input():
    session = _FakeSession([])

    assert await resolve_channel_binding(session, company_id="", channel="whatsapp") is None
    assert await resolve_channel_binding(session, company_id="company-1", channel="") is None
    assert session.calls == 0


@pytest.mark.asyncio
async def test_mirror_moves_a_claimed_channel_to_the_binding_owner():
    agent_a = _agent("agent-a", ["telegram", "whatsapp"])
    agent_b = _agent("agent-b", ["telegram", "instagram"])
    session = _MirrorSession([agent_a, agent_b])

    released = await _mirror_agent_channels(
        session,
        company_id="company-1",
        bindings=[_binding("telegram", "agent-a"), _binding("instagram", "agent-a")],
    )

    # agent-a keeps whatsapp (unclaimed) and gains the channels it owns now
    assert agent_a.channels == ["whatsapp", "instagram", "telegram"]
    # agent-b loses every channel that is now bound to someone else
    assert agent_b.channels == []
    assert released == [{"agent_id": "agent-b", "agent_name": "agent-b", "channels": "telegram,instagram"}]


@pytest.mark.asyncio
async def test_mirror_keeps_unbound_channels_untouched():
    agent_a = _agent("agent-a", ["whatsapp", "dashboard"])
    session = _MirrorSession([agent_a])

    await _mirror_agent_channels(
        session,
        company_id="company-1",
        bindings=[_binding("dashboard", "agent-a")],
    )

    assert agent_a.channels == ["whatsapp", "dashboard"]


@pytest.mark.asyncio
async def test_mirror_ignores_inactive_bindings():
    agent_a = _agent("agent-a", ["whatsapp"])
    agent_b = _agent("agent-b", ["whatsapp"])
    session = _MirrorSession([agent_a, agent_b])

    released = await _mirror_agent_channels(
        session,
        company_id="company-1",
        bindings=[_binding("whatsapp", "agent-a", is_active=False)],
    )

    assert agent_a.channels == ["whatsapp"]
    assert agent_b.channels == ["whatsapp"]
    assert released == []
