"""Customer facts written by the backend dreamer reach the agent's prompt."""
from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.api.admin.dreamer import _build_prompt
from src.pipeline.context import DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL, PipelineContext
from src.pipeline.stages.retrieve_episodic import (
    CUSTOMER_FACTS_SOURCE,
    fetch_customer_facts,
    retrieve_episodic_memory,
)


def _session(rows):
    result = MagicMock()
    result.fetchall.return_value = rows
    session = MagicMock()
    session.execute = AsyncMock(return_value=result)
    session.rollback = AsyncMock()
    return session


def _ctx(session, **overrides):
    values = {
        "message": "عايزة أطلب تاني",
        "thread_id": "t1",
        "company_id": "c1",
        "customer_id": "cust1",
        "session": session,
        "is_customer_channel": True,
    }
    values.update(overrides)
    return PipelineContext(**values)


@pytest.mark.asyncio
async def test_reads_only_this_customers_dreamer_facts():
    session = _session([("f1", "مقاسها 40"), ("f2", "")])

    facts = await fetch_customer_facts(_ctx(session))

    assert [f["content"] for f in facts] == ["مقاسها 40"]
    sql, params = session.execute.call_args.args
    assert '"companyId" = :company_id' in str(sql)
    assert '"customerId" = :customer_id' in str(sql)
    assert params["company_id"] == "c1"
    assert params["customer_id"] == "cust1"
    assert CUSTOMER_FACTS_SOURCE in params["source"]


@pytest.mark.asyncio
async def test_no_customer_facts_outside_customer_channels():
    session = _session([("f1", "مقاسها 40")])

    assert await fetch_customer_facts(_ctx(session, is_customer_channel=False)) == []
    assert await fetch_customer_facts(_ctx(session, customer_id=None)) == []
    session.execute.assert_not_called()


@pytest.mark.asyncio
async def test_failed_read_rolls_back_and_returns_nothing():
    session = _session([])
    session.execute = AsyncMock(side_effect=RuntimeError("relation does not exist"))

    assert await fetch_customer_facts(_ctx(session)) == []
    session.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_facts_load_even_when_vector_retrieval_is_off():
    session = _session([("f1", "تفضل التوصيل بعد 6 مساء")])
    ctx = _ctx(session, external_memory_context={DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL: True})

    with patch("src.pipeline.stages.retrieve_episodic.episodic_memory_service") as svc:
        svc.search_similar = AsyncMock(return_value=[])
        result = await retrieve_episodic_memory(ctx)

    svc.search_similar.assert_not_called()
    assert [m["content"] for m in result.episodic_memories] == ["تفضل التوصيل بعد 6 مساء"]


@pytest.mark.asyncio
async def test_facts_come_before_query_matched_memories():
    session = _session([("f1", "اسمها منى")])
    ctx = _ctx(session)

    with patch("src.pipeline.stages.retrieve_episodic.episodic_memory_service") as svc:
        svc.search_similar = AsyncMock(return_value=[{"id": "m1", "content": "سألت عن الشحن", "similarity": 0.9}])
        result = await retrieve_episodic_memory(ctx)

    assert [m["id"] for m in result.episodic_memories] == ["f1", "m1"]


def test_customer_facts_prompt_formats_with_the_conversations():
    prompt = _build_prompt(
        [{"conversation_id": "conv1", "messages": [{"content": "انا منى", "is_from_customer": True}]}],
        "customer_facts",
    )

    assert '"conversation_id": "conv1"' in prompt
    assert '{"type": "FACT" or "PREFERENCE", "content": "..."}' in prompt
