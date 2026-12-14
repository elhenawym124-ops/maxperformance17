from __future__ import annotations

from types import SimpleNamespace

import pytest

from src.memory.structured_extractor import (
    ConversationConsolidationResult,
    extract_structured_memory,
)


class _FakeProvider:
    def __init__(self, text: str | None = None, exc: Exception | None = None):
        self._text = text
        self._exc = exc
        self.calls: list[dict] = []

    async def generate(self, **kwargs):
        self.calls.append(kwargs)
        if self._exc:
            raise self._exc
        return SimpleNamespace(text=self._text)


@pytest.mark.asyncio
async def test_structured_memory_extracts_validated_facts_and_custom_fields():
    provider = _FakeProvider(
        text="""```json
        {
          "facts": [
            {"type": "FACT", "content": "Guest prefers sea-view rooms", "confidence": 0.92, "field": "room_preference", "source": "EXPLICIT_CHAT"}
          ],
          "summary": "Guest inquired about sea-view suite availability.",
          "keyTopics": ["sea-view", "booking"],
          "sentiment": "POSITIVE"
        }
        ```"""
    )
    res = await extract_structured_memory(
        provider,
        [{"isFromCustomer": True, "content": "عايز أوضة بتبص على البحر"}],
        memory_fields=("room_preference", "guest_name", "dietary"),
    )
    assert isinstance(res, ConversationConsolidationResult)
    assert res.sentiment == "POSITIVE"
    assert len(res.facts) == 1
    assert res.facts[0].field == "room_preference"
    assert res.facts[0].to_storage_dict()["metadata"]["field"] == "room_preference"
    assert "room_preference" in provider.calls[0]["messages"][0]["content"]


@pytest.mark.asyncio
async def test_structured_memory_returns_none_without_provider_or_on_error():
    assert await extract_structured_memory(None, [{"isFromCustomer": True, "content": "hello"}]) is None

    broken = _FakeProvider(exc=RuntimeError("provider down"))
    assert await extract_structured_memory(broken, [{"isFromCustomer": True, "content": "hello"}]) is None


@pytest.mark.asyncio
async def test_structured_memory_handles_invalid_json_safely():
    bad = _FakeProvider(text="not json at all")
    assert await extract_structured_memory(bad, [{"isFromCustomer": True, "content": "hello"}]) is None
