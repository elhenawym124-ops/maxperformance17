from __future__ import annotations

import datetime
from dataclasses import dataclass
from typing import Any

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.context.compressor import count_tokens
from src.rag.corrective_rag import corrective_rag_engine

logger = structlog.get_logger(__name__)


@dataclass(frozen=True)
class KnowledgeCorpusResult:
    """Result of loading a company's active FAQ + Policy corpus for adaptive CAG vs RAG."""

    mode: str  # "cag" | "rag" | "empty"
    content: str
    tokens: int
    item_count: int


async def load_company_knowledge_corpus(
    session: AsyncSession,
    company_id: str,
    *,
    token_threshold: int = 16_000,
) -> KnowledgeCorpusResult:
    """Load all active FAQs and effective Policies deterministically for a tenant.

    Returns mode='cag' with invariant formatted text when total tokens <= token_threshold,
    mode='rag' when the corpus exceeds the threshold, or mode='empty' if no records exist.
    """
    if not session or not company_id:
        return KnowledgeCorpusResult(mode="empty", content="", tokens=0, item_count=0)

    faqs: list[Any] = []
    policies: list[Any] = []

    try:
        from src.db.models.faq import FAQ

        faq_stmt = (
            select(FAQ)
            .where(FAQ.company_id == company_id, FAQ.isActive)
            .order_by(FAQ.order.asc(), FAQ.id.asc())
        )
        faq_res = await session.execute(faq_stmt)
        raw_faqs = faq_res.scalars().all()
        if isinstance(raw_faqs, (list, tuple)):
            faqs = list(raw_faqs)
    except Exception as exc:
        logger.debug("cag_faq_load_skipped", company_id=company_id, error=str(exc))

    try:
        from src.db.models.policy import Policy

        now = datetime.datetime.now(datetime.UTC)
        pol_stmt = (
            select(Policy)
            .where(
                Policy.company_id == company_id,
                Policy.isActive,
                Policy.effectiveAt <= now,
                (Policy.expiresAt.is_(None)) | (Policy.expiresAt > now),
            )
            .order_by(Policy.order.asc(), Policy.id.asc())
        )
        pol_res = await session.execute(pol_stmt)
        raw_pols = pol_res.scalars().all()
        if isinstance(raw_pols, (list, tuple)):
            policies = list(raw_pols)
    except Exception as exc:
        logger.debug("cag_policy_load_skipped", company_id=company_id, error=str(exc))

    item_count = len(faqs) + len(policies)
    if item_count == 0:
        return KnowledgeCorpusResult(mode="empty", content="", tokens=0, item_count=0)

    sections: list[str] = []
    if faqs:
        faq_lines = ["[FAQs]"]
        for f in faqs:
            q = str(getattr(f, "question", "") or "").strip()
            a = str(getattr(f, "answer", "") or "").strip()
            cat = str(getattr(f, "category", "") or "general").strip()
            if q or a:
                faq_lines.append(f"- Q ({cat}): {q}\n  A: {a}")
        if len(faq_lines) > 1:
            sections.append("\n".join(faq_lines))

    if policies:
        pol_lines = ["[Policies]"]
        for p in policies:
            title = str(getattr(p, "title", "") or "").strip()
            content = str(getattr(p, "content", "") or "").strip()
            cat = str(getattr(p, "category", "") or "general").strip()
            if title or content:
                pol_lines.append(f"- {title} ({cat}): {content}")
        if len(pol_lines) > 1:
            sections.append("\n".join(pol_lines))

    corpus = "\n\n".join(sections).strip()
    if not corpus:
        return KnowledgeCorpusResult(mode="empty", content="", tokens=0, item_count=0)

    tokens = count_tokens(corpus)
    if tokens <= token_threshold:
        return KnowledgeCorpusResult(mode="cag", content=corpus, tokens=tokens, item_count=item_count)

    return KnowledgeCorpusResult(mode="rag", content="", tokens=tokens, item_count=item_count)


async def get_knowledge_evidence(
    session: AsyncSession,
    company_id: str,
    message: str,
    options: dict[str, Any] | None = None,
) -> str:
    """
    Query the RAG engine and format the results as evidence for the LLM.
    """
    options = options or {}
    rag_response = await corrective_rag_engine.query(
        session=session,
        company_id=company_id,
        query=message,
        options=options
    )

    if not rag_response.sources:
        return "No specific internal knowledge found for this query."

    evidence_parts = []
    for doc in rag_response.sources:
        evidence_parts.append(f"Source [{doc.source}] (Rel: {doc.relevance:.2f}): {doc.content}")

    return "\n".join(evidence_parts)
