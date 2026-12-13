from __future__ import annotations

import structlog

from src.config import get_settings
from src.pipeline.context import DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL, PipelineContext
from src.rag.knowledge_evidence import get_knowledge_evidence, load_company_knowledge_corpus


logger = structlog.get_logger(__name__)

EMBEDDING_FREE_SOURCE_ORDER = ["FAQ_DB", "POLICY_DB", "PRODUCT_DB"]

NO_KNOWLEDGE_SENTINEL = "No specific internal knowledge found for this query."


async def retrieve_knowledge(ctx: PipelineContext) -> PipelineContext:
    """Inject the company's stored knowledge (FAQ / policies / embeddings) into
    the prompt as <company_knowledge>.

    Adaptive 2026 Routing (CAG vs Agentic RAG):
    - If the company's active FAQ + Policy corpus fits within ``cag_token_threshold``,
      load it deterministically into ``ctx.static_company_knowledge`` so it sits in
      the cacheable static prompt prefix with zero per-turn retrieval latency or misses.
    - Otherwise (or when no FAQ/Policy rows are found and dynamic sources may apply),
      fall back to ``CorrectiveRAGEngine`` in ``ctx.rag_evidence``.

    Retrieval failures must never break the conversation — the turn simply
    continues without knowledge evidence.
    """
    if not ctx.session or not (ctx.message or "").strip():
        return ctx

    ext_ctx = ctx.external_memory_context or {}
    disable_cag = bool(ext_ctx.get("disableCAG"))

    if not disable_cag and ctx.company_id:
        try:
            configured_threshold = get_settings().cag_token_threshold
            budget = getattr(ctx, "token_budget", 0) or 0
            threshold = (
                min(configured_threshold, max(1_000, int(budget * 0.5)))
                if budget > 0
                else configured_threshold
            )
            corpus = await load_company_knowledge_corpus(
                ctx.session,
                ctx.company_id,
                token_threshold=threshold,
            )
            if corpus.mode == "cag" and corpus.content:
                ctx.static_company_knowledge = corpus.content
                ctx.knowledge_mode = "cag"
                logger.info(
                    "retrieve_knowledge.cag_active",
                    company_id=ctx.company_id,
                    tokens=corpus.tokens,
                    items=corpus.item_count,
                )
                return ctx
            if corpus.mode == "rag":
                logger.info(
                    "retrieve_knowledge.cag_threshold_exceeded_using_rag",
                    company_id=ctx.company_id,
                    tokens=corpus.tokens,
                    threshold=threshold,
                )
        except Exception as exc:  # pragma: no cover - defensive
            logger.warning("retrieve_knowledge.cag_check_failed", error=str(exc))

    options = None
    if ext_ctx.get(DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL):
        options = {
            "disableVectorStore": True,
            "sourceOrder": EMBEDDING_FREE_SOURCE_ORDER,
        }

    try:
        evidence = await get_knowledge_evidence(
            session=ctx.session,
            company_id=ctx.company_id,
            message=ctx.message,
            options=options,
        )
    except Exception as exc:  # pragma: no cover - defensive
        logger.warning("retrieve_knowledge.failed", error=str(exc))
        return ctx

    ctx.knowledge_mode = "rag"

    # A miss returns a sentinel sentence; injecting it only adds prompt noise.
    if not evidence or evidence.strip() == NO_KNOWLEDGE_SENTINEL:
        return ctx

    # SOTA 2026: store RAG evidence in ctx.rag_evidence (not ctx.tool_context)
    # This keeps tool execution context separate from RAG context
    ctx.rag_evidence = evidence if not ctx.rag_evidence else f"{ctx.rag_evidence}\n{evidence}"

    return ctx
