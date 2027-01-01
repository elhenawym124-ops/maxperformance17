"""Regression tests for the knowledge-question loop.

Covers the three holes that made a merchant's answer unreachable by the agent:
1. duplicate queue entries for the same customer question,
2. answered questions never reaching the prompt (embeddings were tool-only),
3. answers marked as trained while no embedding was ever created.
"""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException

from src.api.knowledge_questions import (
    AnswerKnowledgeQuestionRequest,
    answer_knowledge_question,
)
from src.pipeline.context import PipelineContext
from src.pipeline.stages.retrieve_knowledge import NO_KNOWLEDGE_SENTINEL, retrieve_knowledge
from src.tools.definitions.knowledge_question import (
    KnowledgeAskMerchantInput,
    knowledge_ask_merchant,
)

# strict: the day one of these is built, its test fails until the mark is removed.
not_built = pytest.mark.xfail(
    strict=True,
    reason="Not built: reusing an open question, and putting merchant answers in the prompt without knowledge_search",
)

QUESTION = "الشحن للقاهرة بكام؟"
ANSWER = "الشحن 60 جنيه داخل القاهرة"


# ------------------------------------------------------------------
# Fakes
# ------------------------------------------------------------------


class _Result:
    def __init__(self, rows=None):
        self._rows = rows or []

    def fetchall(self):
        return self._rows

    def fetchone(self):
        return self._rows[0] if self._rows else None


class _FakeSession:
    def __init__(self, rows=None, fail_select=False):
        self.statements: list[str] = []
        self.commits = 0
        self._rows = rows or []
        self._fail_select = fail_select

    async def execute(self, statement, params=None):
        sql = str(statement)
        self.statements.append(sql)
        if self._fail_select and "select" in sql.lower():
            raise RuntimeError("db down")
        if sql.lstrip().lower().startswith("select"):
            return _Result(self._rows)
        return _Result()

    async def commit(self):
        self.commits += 1

    async def rollback(self):
        pass

    @property
    def inserts(self) -> list[str]:
        return [s for s in self.statements if "INSERT INTO ai.knowledge_questions" in s]


def _question_row(status: str, merchant_answer: str | None = None):
    return SimpleNamespace(
        _mapping={
            "id": "q-1",
            "status": status,
            "customer_question": QUESTION,
            "merchant_answer": merchant_answer,
        }
    )


def _session_patch(session):
    async def _gen():
        yield session

    return patch("src.db.session.get_session", _gen)


def _ctx(**overrides) -> PipelineContext:
    defaults = dict(
        message=QUESTION,
        thread_id="t1",
        company_id="c1",
        customer_id="cu1",
        session=object(),
    )
    defaults.update(overrides)
    return PipelineContext(**defaults)


# ------------------------------------------------------------------
# 1. Dedupe: no second queue entry for the same question
# ------------------------------------------------------------------


@not_built
@pytest.mark.asyncio
async def test_pending_duplicate_is_reused_not_reinserted():
    session = _FakeSession(rows=[_question_row("pending")])
    notify = AsyncMock()

    with _session_patch(session), patch(
        "src.tools.backend_client.get_backend_client",
        return_value=SimpleNamespace(notify_knowledge_question=notify),
    ):
        result = await knowledge_ask_merchant(
            KnowledgeAskMerchantInput(customer_question=QUESTION, company_id="c1")
        )

    assert result["reused"] is True
    assert result["question_id"] == "q-1"
    assert result["status"] == "success"
    assert session.inserts == []
    notify.assert_not_awaited()


@not_built
@pytest.mark.asyncio
async def test_answered_duplicate_returns_the_stored_answer():
    session = _FakeSession(rows=[_question_row("answered", ANSWER)])

    with _session_patch(session):
        result = await knowledge_ask_merchant(
            KnowledgeAskMerchantInput(customer_question=QUESTION, company_id="c1")
        )

    assert result["answer"] == ANSWER
    assert result["reused"] is True
    assert session.inserts == []


@pytest.mark.asyncio
async def test_new_question_is_inserted_and_notified():
    session = _FakeSession(rows=[])
    notify = AsyncMock()

    with _session_patch(session), patch(
        "src.tools.backend_client.get_backend_client",
        return_value=SimpleNamespace(notify_knowledge_question=notify),
    ):
        result = await knowledge_ask_merchant(
            KnowledgeAskMerchantInput(customer_question=QUESTION, company_id="c1")
        )

    assert result.get("reused") is None
    assert len(session.inserts) == 1
    assert session.commits == 1
    notify.assert_awaited_once()


@pytest.mark.asyncio
async def test_dedupe_lookup_failure_still_records_the_question():
    session = _FakeSession(fail_select=True)
    notify = AsyncMock()

    with _session_patch(session), patch(
        "src.tools.backend_client.get_backend_client",
        return_value=SimpleNamespace(notify_knowledge_question=notify),
    ):
        result = await knowledge_ask_merchant(
            KnowledgeAskMerchantInput(customer_question=QUESTION, company_id="c1")
        )

    assert result["status"] == "success"
    assert len(session.inserts) == 1


# ------------------------------------------------------------------
# 2. Prompt injection: answered knowledge reaches the LLM, not only the tool
# ------------------------------------------------------------------


@not_built
@pytest.mark.asyncio
async def test_answered_question_is_injected_without_a_tool_call():
    hit = {"source_type": "faq", "content": ANSWER, "score": 0.82}

    with patch(
        "src.pipeline.stages.retrieve_knowledge.get_knowledge_evidence",
        AsyncMock(return_value=NO_KNOWLEDGE_SENTINEL),
    ), patch(
        "src.pipeline.stages.retrieve_knowledge.knowledge_search",
        AsyncMock(return_value=[hit]),
    ):
        ctx = await retrieve_knowledge(_ctx())

    assert ANSWER in ctx.rag_evidence
    assert "Rel: 0.82" in ctx.rag_evidence


@not_built
@pytest.mark.asyncio
async def test_answer_already_in_rag_block_is_not_injected_twice():
    rag_block = f"Source [FAQ_DB] (Rel: 0.90): FAQ answer: {ANSWER}"
    hit = {"source_type": "faq", "content": ANSWER, "score": 0.89}

    with patch(
        "src.pipeline.stages.retrieve_knowledge.get_knowledge_evidence",
        AsyncMock(return_value=rag_block),
    ), patch(
        "src.pipeline.stages.retrieve_knowledge.knowledge_search",
        AsyncMock(return_value=[hit]),
    ):
        ctx = await retrieve_knowledge(_ctx())

    assert ctx.rag_evidence == rag_block


@not_built
@pytest.mark.asyncio
async def test_greeting_skips_embedding_search():
    search = AsyncMock(return_value=[])

    with patch(
        "src.pipeline.stages.retrieve_knowledge.get_knowledge_evidence",
        AsyncMock(return_value=NO_KNOWLEDGE_SENTINEL),
    ), patch(
        "src.pipeline.stages.retrieve_knowledge.knowledge_search",
        search,
    ):
        ctx = await retrieve_knowledge(_ctx(message="شكرا"))

    search.assert_not_awaited()
    assert ctx.rag_evidence == ""


@not_built
@pytest.mark.asyncio
async def test_embedding_search_failure_keeps_the_turn_alive():
    with patch(
        "src.pipeline.stages.retrieve_knowledge.get_knowledge_evidence",
        AsyncMock(return_value=NO_KNOWLEDGE_SENTINEL),
    ), patch(
        "src.pipeline.stages.retrieve_knowledge.knowledge_search",
        AsyncMock(side_effect=RuntimeError("pgvector down")),
    ):
        ctx = await retrieve_knowledge(_ctx())

    assert ctx.rag_evidence == ""


# ------------------------------------------------------------------
# 3. Answering without an embedding must fail loudly
# ------------------------------------------------------------------


def _answer_request():
    return SimpleNamespace(state=SimpleNamespace(company_id="c1"))


def _pending_row():
    return SimpleNamespace(
        id="q-1",
        customer_question=QUESTION,
        context=None,
        channel="chat",
        status="pending",
    )


@pytest.mark.asyncio
async def test_answer_is_rejected_when_embedding_fails():
    session = _FakeSession(rows=[_pending_row()])

    with patch(
        "src.memory.episodic_memory.EpisodicMemoryService.generate_embedding_with_provider",
        new_callable=AsyncMock,
    ) as embed:
        embed.return_value = {"vector": [0.1] * 100}  # wrong dimension → no embedding

        with pytest.raises(HTTPException) as exc:
            await answer_knowledge_question(
                _answer_request(),
                "q-1",
                AnswerKnowledgeQuestionRequest(answer=ANSWER),
                session,
            )

    assert exc.value.status_code == 502
    assert not any("UPDATE ai.knowledge_questions" in s for s in session.statements)


@pytest.mark.asyncio
async def test_answer_stays_open_when_the_knowledge_row_is_not_written():
    class _NoInsert(_FakeSession):
        async def execute(self, statement, params=None):
            result = await super().execute(statement, params)
            if "INSERT INTO ai.knowledge_embeddings" in str(statement):
                raise RuntimeError("insert failed")
            return result

    session = _NoInsert(rows=[_pending_row()])
    with patch(
        "src.memory.episodic_memory.EpisodicMemoryService.generate_embedding_with_provider",
        AsyncMock(return_value={"vector": [0.1] * 768}),
    ), pytest.raises(HTTPException) as exc:
        await answer_knowledge_question(
            _answer_request(), "q-1", AnswerKnowledgeQuestionRequest(answer=ANSWER), session
        )

    assert exc.value.status_code == 502
    assert not any("UPDATE ai.knowledge_questions" in s for s in session.statements)


@pytest.mark.asyncio
async def test_answer_is_saved_when_embedding_is_created():
    session = _FakeSession(rows=[_pending_row()])

    with patch(
        "src.memory.episodic_memory.EpisodicMemoryService.generate_embedding_with_provider",
        new_callable=AsyncMock,
    ) as embed:
        embed.return_value = {"vector": [0.1] * 768}

        result = await answer_knowledge_question(
            _answer_request(),
            "q-1",
            AnswerKnowledgeQuestionRequest(answer=ANSWER),
            session,
        )

    assert result["status"] == "answered"
    assert result["knowledge_embedding_id"]
    assert any("INSERT INTO ai.knowledge_embeddings" in s for s in session.statements)
    assert any("UPDATE ai.knowledge_questions" in s for s in session.statements)
