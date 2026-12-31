"""Regression tests for 2026 Embedding-Free Chat Retrieval & 429 Quota Circuit Breaker.

Verifies that routine chat stages never waste Google Embedding Free-Tier quota:
1. Default config keeps CAG at 16k tokens and `enable_chat_vector_embeddings=False`.
2. `knowledge_search` ranks Arabic FAQs/policies natively via Postgres without any
   external embedding call (immune to Google 429 quota exhaustion).
3. `MerchantRuleGuardrail` injects small rule sets directly (CAG) and ranks larger
   sets with Arabic lexical+trigram matching without calling external embeddings.
4. `retrieve_episodic_memory` short-circuits on empty `ai.agentic_memory_fact`
   (while preserving Dreamer `public.agentic_memory_facts`) and uses lexical search
   when episodes exist and chat vector embeddings are off.
5. `EpisodicMemoryService` activates a module-level 429 quota cooldown so upstream
   HTTP calls pause immediately instead of spamming failing requests.
6. `CorrectiveRAGEngine._retrieve_vector_store` skips external vector queries when
   `enable_chat_vector_embeddings=False`.
"""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.config import Settings
from src.guardrails.merchant_rules import MerchantRuleGuardrail
from src.memory import embedding_cache
from src.memory.episodic_memory import (
    EMBEDDING_PROVIDER_PSEUDO,
    EpisodicMemoryService,
    episodic_memory_service,
    lexical_arabic_score,
    normalize_arabic_text,
    reset_quota_backoff,
)
from src.pipeline.context import PipelineContext
from src.pipeline.stages.retrieve_episodic import retrieve_episodic_memory
from src.rag.corrective_rag import CorrectiveRAGEngine
from src.tools.knowledge_search import knowledge_search


def _default_settings(**overrides) -> Settings:
    return Settings(
        database_url="postgresql+asyncpg://test:test@localhost:5432/test",
        maxp_api_url="http://localhost:3007",
        maxp_service_token="test-token",
        **overrides,
    )


def test_default_settings_are_embedding_free_for_chat():
    s = _default_settings()
    assert s.cag_token_threshold == 16_000
    assert s.enable_chat_vector_embeddings is False


def test_arabic_normalization_and_lexical_scoring_handles_dialect_variants():
    assert normalize_arabic_text("إستبدال وتوصيل القاهرة") == "استبدال وتوصيل القاهره"
    s_hit = lexical_arabic_score(
        "الشحن للقاهرة بكام؟",
        "تكلفة الشحن للقاهرة والجيزة 70 جنيه خلال 3 أيام عمل",
        title="اسعار الشحن والتوصيل",
    )
    s_miss = lexical_arabic_score(
        "الشحن للقاهرة بكام؟",
        "مواعيد عمل الفرع في الإسكندرية يوم الجمعة",
        title="مواعيد الفروع",
    )
    assert s_hit >= 0.45
    assert s_hit > s_miss


@pytest.mark.asyncio
async def test_knowledge_search_works_natively_with_zero_embedding_calls():
    fake_rows = [
        SimpleNamespace(
            _mapping={
                "source_type": "faq",
                "title": "سياسة الاستبدال والاسترجاع",
                "content": "يمكن الاستبدال خلال 14 يوم من تاريخ الاستلام بنفس الحالة.",
                "category": "returns",
                "tags": ["استبدال", "مرتجع"],
                "pg_sim": 0.42,
            }
        ),
        SimpleNamespace(
            _mapping={
                "source_type": "faq",
                "title": "مواعيد الشحن",
                "content": "التوصيل للقاهرة خلال 3 أيام عمل.",
                "category": "shipping",
                "tags": ["شحن"],
                "pg_sim": 0.05,
            }
        ),
    ]
    fake_result = MagicMock()
    fake_result.fetchall.return_value = fake_rows

    fake_sess = AsyncMock()
    fake_sess.execute = AsyncMock(return_value=fake_result)

    fake_cm = MagicMock()
    fake_cm.__aenter__ = AsyncMock(return_value=fake_sess)
    fake_cm.__aexit__ = AsyncMock(return_value=None)

    with (
        patch("src.tools.knowledge_search.get_settings", return_value=_default_settings()),
        patch("src.db.session.async_session", return_value=fake_cm),
        patch.object(
            EpisodicMemoryService,
            "generate_embedding_with_provider",
            new_callable=AsyncMock,
        ) as mock_embed,
    ):
        results = await knowledge_search("comp_swan", "عايز أبدل المقاس وسياسة الاستبدال")

    mock_embed.assert_not_awaited()
    assert len(results) >= 1
    assert results[0]["title"] == "سياسة الاستبدال والاسترجاع"
    assert results[0]["score"] >= 0.30


@pytest.mark.asyncio
async def test_merchant_rules_small_set_uses_direct_cag_and_large_set_uses_lexical():
    guardrail = MerchantRuleGuardrail()
    small_rules = [
        {"id": "r1", "excuse": "خصم إضافي", "rebuttal": "الأسعار ثابتة", "action": "اعتذر بلطف", "source": "merchant", "embedding": None},
        {"id": "r2", "excuse": "شحن مجاني", "rebuttal": "الشحن 70 جنيه", "action": "وضح السعر", "source": "merchant", "embedding": None},
    ]
    large_rules = small_rules + [
        {"id": f"r{i}", "excuse": f"قاعدة عامة {i}", "rebuttal": "رد عام", "action": "تنفيذ عام", "source": "merchant", "embedding": None}
        for i in range(3, 9)
    ]

    with (
        patch("src.guardrails.merchant_rules.get_settings", return_value=_default_settings()),
        patch("src.guardrails.merchant_rules.redis_client") as fake_redis,
        patch.object(
            episodic_memory_service,
            "generate_embedding_with_provider",
            new_callable=AsyncMock,
        ) as mock_embed,
    ):
        fake_redis.available = True
        fake_redis.get = AsyncMock(return_value=__import__("json").dumps(small_rules))

        # <= top_k -> returns all rules directly without embedding
        matched_small = await guardrail.get_relevant_rules(AsyncMock(), "ag_1", "ممكن خصم؟", top_k=5)
        assert len(matched_small) == 2

        # > top_k -> ranks lexically without calling Google embeddings
        fake_redis.get = AsyncMock(return_value=__import__("json").dumps(large_rules))
        matched_large = await guardrail.get_relevant_rules(AsyncMock(), "ag_1", "عايز شحن مجاني للطلب", top_k=3)
        assert len(matched_large) >= 1
        assert matched_large[0]["id"] == "r2"

    mock_embed.assert_not_awaited()


@pytest.mark.asyncio
async def test_retrieve_episodic_short_circuits_on_empty_table_and_uses_lexical_when_present():
    reset_quota_backoff()
    session = AsyncMock()
    empty_res = MagicMock()
    empty_res.scalar.return_value = None
    empty_res.fetchall.return_value = []
    session.execute = AsyncMock(return_value=empty_res)

    ctx = PipelineContext(
        message="فين طلبي؟",
        thread_id="t1",
        company_id="comp_empty",
        customer_id="cust_1",
        channel="dashboard",
        is_customer_channel=False,
        session=session,
    )

    with (
        patch("src.pipeline.stages.retrieve_episodic.get_settings", return_value=_default_settings()),
        patch.object(
            EpisodicMemoryService,
            "generate_embedding_with_provider",
            new_callable=AsyncMock,
        ) as mock_embed,
    ):
        out = await retrieve_episodic_memory(ctx)

    assert out.episodic_memories == []
    mock_embed.assert_not_awaited()

    # Now simulate a company that DOES have episodic rows -> lexical match, still 0 embedding calls
    reset_quota_backoff()
    exists_res = MagicMock()
    exists_res.scalar.return_value = 1

    fact = SimpleNamespace(
        id="ep_1",
        content="العميلة بتفضل مقاس 41 ولون أسود في الكوتشي",
        metadata_json={"source": "chat"},
    )
    facts_res = MagicMock()
    facts_res.scalars.return_value.all.return_value = [fact]
    empty_sys = MagicMock()
    empty_sys.scalars.return_value.all.return_value = []

    session2 = AsyncMock()
    session2.execute = AsyncMock(side_effect=[exists_res, facts_res, empty_sys])
    ctx2 = PipelineContext(
        message="عايزة كوتشي أسود مقاس 41",
        thread_id="t2",
        company_id="comp_with_rows",
        customer_id="cust_1",
        channel="dashboard",
        is_customer_channel=False,
        session=session2,
    )

    with (
        patch("src.pipeline.stages.retrieve_episodic.get_settings", return_value=_default_settings()),
        patch.object(
            EpisodicMemoryService,
            "generate_embedding_with_provider",
            new_callable=AsyncMock,
        ) as mock_embed2,
    ):
        out2 = await retrieve_episodic_memory(ctx2)

    mock_embed2.assert_not_awaited()
    assert len(out2.episodic_memories) == 1
    assert out2.episodic_memories[0]["id"] == "ep_1"
    reset_quota_backoff()


@pytest.mark.asyncio
async def test_embedding_429_activates_shared_quota_cooldown_across_instances():
    reset_quota_backoff()
    resp_429 = MagicMock(is_success=False, status_code=429, text="Quota exceeded")

    fake_client = MagicMock()
    fake_client.__aenter__ = AsyncMock(return_value=fake_client)
    fake_client.__aexit__ = AsyncMock(return_value=None)
    fake_client.post = AsyncMock(return_value=resp_429)

    with (
        patch("src.memory.episodic_memory._get_google_api_key", new=AsyncMock(return_value="AIza_dummy")),
        patch.object(embedding_cache, "redis_client") as fake_redis,
        patch("httpx.AsyncClient", return_value=fake_client),
    ):
        fake_redis.available = False
        svc1 = EpisodicMemoryService()
        svc2 = EpisodicMemoryService()

        first = await svc1.generate_embedding_with_provider(text="first call")
        second = await svc2.generate_embedding_with_provider(text="second call during cooldown")

    assert first["provider"] == EMBEDDING_PROVIDER_PSEUDO
    assert second["provider"] == EMBEDDING_PROVIDER_PSEUDO
    assert second.get("cooldown") is True
    # Only ONE upstream HTTP call happened; second instance honored shared cooldown
    assert fake_client.post.await_count == 1
    reset_quota_backoff()


@pytest.mark.asyncio
async def test_corrective_rag_skips_vector_store_when_chat_embeddings_disabled():
    engine = CorrectiveRAGEngine()
    with (
        patch("src.config.get_settings", return_value=_default_settings()),
        patch.object(
            episodic_memory_service,
            "search_similar",
            new_callable=AsyncMock,
        ) as mock_search,
    ):
        docs = await engine._retrieve_vector_store(AsyncMock(), "comp_1", "الشحن بكام؟", {})

    assert docs == []
    mock_search.assert_not_awaited()
