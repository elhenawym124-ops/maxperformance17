from __future__ import annotations

import pytest

from src.context.conversation_identity import (
    build_conversation_context_block,
    channel_label_ar,
    fetch_channel_account_label,
    fetch_customer_channels,
)


class _Result:
    def __init__(self, row):
        self._row = row

    def fetchone(self):
        return self._row


class _Session:
    def __init__(self, rows):
        self._rows = list(rows)
        self.queries = []

    async def execute(self, stmt, params=None):
        self.queries.append((str(stmt), params))
        return _Result(self._rows.pop(0) if self._rows else None)


class _BrokenSession:
    async def execute(self, stmt, params=None):
        raise RuntimeError("column does not exist")


def test_channel_label_ar_maps_known_channels():
    assert channel_label_ar("whatsapp") == "واتساب"
    assert channel_label_ar("FACEBOOK") == "ماسنجر"
    assert channel_label_ar("web_chat") == "شات الموقع"


def test_channel_label_ar_keeps_unknown_keys_and_handles_empty():
    assert channel_label_ar("carrier_pigeon") == "carrier_pigeon"
    assert channel_label_ar(None) == "غير معروف"


def test_block_carries_channel_account_and_sender():
    block = build_conversation_context_block(
        channel="whatsapp",
        account_label="الرقم الأساسي — 0501234567",
        is_customer_channel=True,
    )

    assert "<conversation_context>" in block
    assert "Channel: واتساب" in block
    assert "Account: الرقم الأساسي — 0501234567" in block
    assert "Sender: customer" in block


def test_block_marks_merchant_senders_and_omits_missing_account():
    block = build_conversation_context_block(
        channel="dashboard",
        account_label=None,
        is_customer_channel=False,
    )

    assert "Channel: لوحة التحكم" in block
    assert "Account:" not in block
    assert "Sender: merchant / team member" in block


def test_block_lists_other_known_channels_once():
    block = build_conversation_context_block(
        channel="whatsapp",
        account_label=None,
        is_customer_channel=True,
        known_channels=["whatsapp", "telegram", "facebook", "telegram"],
    )

    assert "Also reached the company on: تليجرام، ماسنجر" in block
    assert "واتساب،" not in block


@pytest.mark.asyncio
async def test_account_label_for_whatsapp_session():
    session = _Session([("الرقم الأساسي", "0501234567")])

    label = await fetch_channel_account_label(
        session, company_id="company-1", channel="whatsapp", account_id="session-1"
    )

    assert label == "الرقم الأساسي — 0501234567"
    assert session.queries[0][1] == {"aid": "session-1", "cid": "company-1"}


@pytest.mark.asyncio
async def test_account_label_for_telegram_bot():
    session = _Session([("بوت الدعم", "maxp_support_bot")])

    label = await fetch_channel_account_label(
        session, company_id="company-1", channel="telegram", account_id="bot-1"
    )

    assert label == "بوت الدعم — @maxp_support_bot"


@pytest.mark.asyncio
async def test_account_label_for_instagram_prefers_the_ig_account():
    session = _Session([("MaxP Store", "maxp.store")])

    label = await fetch_channel_account_label(
        session, company_id="company-1", channel="instagram", account_id="page-1"
    )

    assert label == "maxp.store"


@pytest.mark.asyncio
async def test_account_label_is_none_without_an_account_id():
    session = _Session([])

    assert await fetch_channel_account_label(
        session, company_id="company-1", channel="whatsapp", account_id=None
    ) is None


@pytest.mark.asyncio
async def test_account_label_survives_a_broken_query():
    assert await fetch_channel_account_label(
        _BrokenSession(), company_id="company-1", channel="whatsapp", account_id="session-1"
    ) is None


@pytest.mark.asyncio
async def test_customer_channels_lists_only_filled_identities():
    session = _Session([("201012345678", None, "psid-1", None)])

    channels = await fetch_customer_channels(
        session, company_id="company-1", customer_id="customer-1"
    )

    assert channels == ["whatsapp", "messenger"]


@pytest.mark.asyncio
async def test_customer_channels_returns_empty_on_failure():
    assert await fetch_customer_channels(
        _BrokenSession(), company_id="company-1", customer_id="customer-1"
    ) == []


@pytest.mark.asyncio
async def test_customer_channels_returns_empty_without_a_customer():
    session = _Session([])

    assert await fetch_customer_channels(
        session, company_id="company-1", customer_id=""
    ) == []
