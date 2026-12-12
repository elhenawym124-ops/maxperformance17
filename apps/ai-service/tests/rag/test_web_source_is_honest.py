"""The RAG 'WEB' source must never fabricate evidence.

Regression: `_retrieve_web` used to build a synthetic "Web Search Results"
document from AiSetting rows. It scored above the grading threshold and injected
made-up evidence into merchant replies.
"""

from __future__ import annotations

from src.rag.corrective_rag import DEFAULT_SOURCE_ORDER, CorrectiveRAGEngine


def test_default_source_order_excludes_unbacked_web_source():
    assert "WEB" not in DEFAULT_SOURCE_ORDER
    assert DEFAULT_SOURCE_ORDER == [
        "HYBRID_KNOWLEDGE",
        "FAQ_DB",
        "POLICY_DB",
        "VECTOR_STORE",
        "PRODUCT_DB",
    ]


async def test_retrieve_web_returns_nothing_instead_of_fake_docs():
    engine = CorrectiveRAGEngine()
    docs = await engine._retrieve_web(None, "company-1", "سياسة الاستبدال", {})
    assert docs == []
