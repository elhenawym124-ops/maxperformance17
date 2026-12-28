"""Customer facts written by the backend dreamer reach the agent's prompt."""
from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.api.admin.dreamer import _build_prompt
from src.pipeline.context import DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL, PipelineContext
from src.pipeline.stages.retrieve_episodic import (
    CUSTOMER_FACTS_SOURCE,
    fetch_conversation_summaries,
    fetch_customer_facts,
    retrieve_episodic_memory,
)


def _session(rows, conversations=()):
    def _result(found):
        result = MagicMock()
        result.fetchall.return_value = list(found)
        return result

    async def _execute(sql, params=None):
        return _result(conversations if "public.conversations" in str(sql) else rows)

    session = MagicMock()
    session.execute = AsyncMock(side_effect=_execute)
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
    sql, params = session.execute.call_args_list[0].args
    assert '"companyId" = :company_id' in str(sql)
    assert '"customerId" = :customer_id' in str(sql)
    assert params["company_id"] == "c1"
    assert params["customer_id"] == "cust1"
    assert CUSTOMER_FACTS_SOURCE in params["source"]
    assert '"validTo" IS NULL' in str(sql)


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
    assert "outdated_ids" in prompt and "known_facts" in prompt


@pytest.mark.asyncio
async def test_prompt_presents_customer_facts_as_facts_about_the_customer():
    from src.context.assembler import ContextAssembler

    ctx = _ctx(_session([]))
    ctx.episodic_memories = [
        {"id": "f1", "content": "مدينتها الإسكندرية", "similarity": 1.0, "metadata": {"source": "customer_facts"}},
        {"id": "m1", "content": "سألت عن الشحن", "similarity": 0.9},
    ]

    prompt = await ContextAssembler().build_system_prompt(ctx)

    block = prompt[prompt.index("<relevant_memories>"):prompt.index("</relevant_memories>")]
    assert "facts about the customer, not about the store" in block
    assert "  - مدينتها الإسكندرية" in block
    assert "  [0.90] سألت عن الشحن" in block


@pytest.mark.asyncio
async def test_earlier_conversation_notes_come_oldest_first_and_capped():
    import json

    older = json.dumps({"dreamerSummaries": [{"at": f"2026-12-0{d}T10:00:00.000Z", "summary": f"زيارة {d}"} for d in range(1, 6)]})
    newer = json.dumps({"dreamerSummaries": [{"at": "2026-12-20T10:00:00.000Z", "summary": "طلبت فستان ومستنية الشحن"}]})
    session = _session([], conversations=[(newer,), (older,), ("not json",)][:2])

    notes = await fetch_conversation_summaries(_ctx(session))

    assert len(notes) == 5
    assert notes[0]["content"] == "2026-12-02: زيارة 2"
    assert notes[-1]["content"] == "2026-12-20: طلبت فستان ومستنية الشحن"
    assert all(n["metadata"]["source"] == "conversation_summary" for n in notes)


@pytest.mark.asyncio
async def test_unreadable_conversation_metadata_gives_no_notes():
    session = _session([], conversations=[("not json",)])

    assert await fetch_conversation_summaries(_ctx(session)) == []


@pytest.mark.asyncio
async def test_prompt_names_the_customer_and_says_when_nothing_is_stored():
    from src.context.assembler import ContextAssembler

    ctx = _ctx(_session([]))
    ctx.episodic_memories = [
        {"id": "f1", "content": "اسمها منى", "similarity": 1.0, "metadata": {"source": "customer_facts"}},
    ]
    prompt = await ContextAssembler().build_system_prompt(ctx)
    assert "call them by it" in prompt
    assert "instead of asking again" in prompt and "before any script" in prompt
    assert "these count as already given" in prompt

    ctx.episodic_memories = []
    prompt = await ContextAssembler().build_system_prompt(ctx)
    block = prompt[prompt.index("<relevant_memories>"):prompt.index("</relevant_memories>")]
    assert "No notes from earlier conversations are stored" in block
    assert "never say you cannot reach" in block
    assert "customer record and this conversation still apply" in block

    ctx.is_customer_channel = False
    assert "No notes from earlier conversations are stored" not in await ContextAssembler().build_system_prompt(ctx)


def test_known_facts_are_repeated_next_to_the_customer_message():
    from src.pipeline.stages.skills_pipeline import _known_customer_facts_block

    ctx = _ctx(_session([]))
    ctx.episodic_memories = [
        {"id": "f1", "content": "مقاسها 38", "metadata": {"source": "customer_facts"}},
        {"id": "s1", "content": "طلبت كوتشي", "metadata": {"source": "conversation_summary"}},
        {"id": "m1", "content": "سألت عن الشحن", "similarity": 0.9},
    ]
    block = _known_customer_facts_block(ctx)
    assert "count it as given" in block and "- مقاسها 38" in block
    assert "طلبت كوتشي" not in block and "سألت عن الشحن" not in block

    ctx.is_customer_channel = False
    assert _known_customer_facts_block(ctx) == ""
    ctx.is_customer_channel = True
    ctx.episodic_memories = []
    assert _known_customer_facts_block(ctx) == ""
