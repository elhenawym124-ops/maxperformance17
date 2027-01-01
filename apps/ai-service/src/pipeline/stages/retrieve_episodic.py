from __future__ import annotations

import json
from contextlib import suppress

import structlog
from sqlalchemy import text

from src.config import get_settings
from src.context.public_comment import answers_in_public
from src.memory.episodic_memory import EpisodicMemoryService, episodic_memory_service
from src.memory.memory_hygiene import build_frozen_memory_snapshot, is_trivial_prompt
from src.memory.working_memory import working_memory_service
from src.pipeline.context import DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL, PipelineContext

logger = structlog.get_logger(__name__)

# Minimum similarity threshold to include a memory
SIMILARITY_THRESHOLD = 0.65
TOP_K = 5
# Rows written by the backend dreamer since it asks for durable customer facts only.
CUSTOMER_FACTS_SOURCE = "DREAMER_V2"
# The dreamer keeps at most this many live facts per customer (MAX_FACTS_PER_CUSTOMER).
CUSTOMER_FACTS_LIMIT = 20
CONVERSATION_SUMMARIES_LIMIT = 5


def resolve_episodic_entity_id(ctx: PipelineContext) -> str | None:
    """Resolve the entity identity (customer or merchant) for episodic memory lookup."""
    if ctx.customer_id and ctx.customer_id.strip():
        return ctx.customer_id.strip()

    ext = ctx.external_memory_context or {}
    merchant_id = ext.get("merchant_id") or ext.get("user_id") or ext.get("actor_id")
    if merchant_id and str(merchant_id).strip():
        return str(merchant_id).strip()

    if ctx.channel in ("merchant", "dashboard", "copilot", "admin") or not ctx.is_customer_channel:
        return f"merchant_{ctx.company_id}"

    return None


async def fetch_customer_facts(ctx: PipelineContext) -> list[dict]:
    """What earlier conversations taught us about this customer.

    The backend dreamer (apps/backend/workers/dreamerWorker.js) writes these rows to
    public.agentic_memory_facts. A customer has few of them, so the newest ones are
    read as they are instead of being ranked against the current message.
    """
    customer_id = (ctx.customer_id or "").strip()
    if not customer_id or not ctx.is_customer_channel:
        return []
    try:
        result = await ctx.session.execute(
            text(
                'SELECT id, content FROM public.agentic_memory_facts '
                'WHERE "companyId" = :company_id AND "customerId" = :customer_id '
                'AND metadata LIKE :source AND "validTo" IS NULL '
                'ORDER BY "createdAt" DESC LIMIT :limit'
            ),
            {
                "company_id": ctx.company_id,
                "customer_id": customer_id,
                "source": f'%"source":"{CUSTOMER_FACTS_SOURCE}"%',
                "limit": CUSTOMER_FACTS_LIMIT,
            },
        )
        return [
            {"id": row[0], "content": row[1], "similarity": 1.0, "metadata": {"source": "customer_facts"}}
            for row in result.fetchall()
            if row[1]
        ]
    except Exception as exc:
        logger.warning("customer_facts_fetch_failed", error=str(exc), company_id=ctx.company_id)
        # A failed statement leaves the transaction aborted for the stages that follow.
        with suppress(Exception):
            await ctx.session.rollback()
        return []


async def fetch_conversation_summaries(ctx: PipelineContext) -> list[dict]:
    """Short notes on this customer's earlier conversations, oldest first.

    The prompt carries only the last messages of a conversation. The dreamer leaves a
    note per pass in conversations.metadata ("dreamerSummaries"); they stand in for
    what is older than that window or happened on another channel.
    """
    customer_id = (ctx.customer_id or "").strip()
    if not customer_id or not ctx.is_customer_channel:
        return []
    try:
        result = await ctx.session.execute(
            text(
                'SELECT metadata FROM public.conversations '
                'WHERE "companyId" = :company_id AND "customerId" = :customer_id '
                "AND metadata LIKE :marker "
                'ORDER BY "lastMessageAt" DESC NULLS LAST LIMIT 3'
            ),
            {"company_id": ctx.company_id, "customer_id": customer_id, "marker": "%dreamerSummaries%"},
        )
        notes: list[tuple[str, str]] = []
        for (raw,) in result.fetchall():
            for item in (json.loads(raw) if isinstance(raw, str) else raw or {}).get("dreamerSummaries") or []:
                summary = str(item.get("summary") or "").strip()
                if summary:
                    notes.append((str(item.get("at") or ""), summary))
        notes.sort()
        return [
            {
                "id": f"summary:{at}",
                "content": f"{at[:10]}: {summary}",
                "similarity": 1.0,
                "metadata": {"source": "conversation_summary"},
            }
            for at, summary in notes[-CONVERSATION_SUMMARIES_LIMIT:]
        ]
    except Exception as exc:
        logger.warning("conversation_summaries_fetch_failed", error=str(exc), company_id=ctx.company_id)
        with suppress(Exception):
            await ctx.session.rollback()
        return []


async def retrieve_episodic_memory(ctx: PipelineContext) -> PipelineContext:
    """Retrieve relevant episodic memories for the current customer or merchant.

    Searches the vector store for past interactions similar to the current
    message and stores them in ctx.episodic_memories so the assembler can
    inject them as a <relevant_memories> block in the system prompt.
    """
    entity_id = resolve_episodic_entity_id(ctx)
    if not ctx.session or not entity_id or not ctx.company_id or answers_in_public(ctx):
        return ctx

    # Customer facts need no embedding, so they load even when vector retrieval is off.
    customer_facts = await fetch_customer_facts(ctx) + await fetch_conversation_summaries(ctx)
    if customer_facts:
        ctx.episodic_memories = customer_facts

    # Reuse already-frozen session snapshot immediately (0 DB calls on turn 2+).
    conv_key = ctx.conversation_id or ctx.thread_id
    if not ctx.is_customer_channel and ctx.company_id and conv_key:
        try:
            existing_frozen = await working_memory_service.get_or_freeze_memory_snapshot(ctx.company_id, conv_key)
            if existing_frozen:
                ctx.memory_frozen_snapshot = existing_frozen
        except Exception as snap_exc:
            logger.debug("curated_memory_snapshot_read_skipped", error=str(snap_exc))

    # Smart Prefetch Gate: skip lookup on trivial acknowledgements/greetings
    # ("تمام", "شكرا", "ok", "thanks") to save latency and avoid stale context derailing quick replies.
    if is_trivial_prompt(ctx.message):
        ctx.memory_recall_skipped = True
        ctx.memory_recalled_count = len(customer_facts)
        logger.debug(
            "episodic_memory_retrieval_skipped_trivial",
            company_id=ctx.company_id,
            customer_id=entity_id,
        )
        return ctx

    if (ctx.external_memory_context or {}).get(DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL):
        ctx.memory_recalled_count = len(customer_facts)
        logger.debug(
            "episodic_memory_retrieval_skipped",
            company_id=ctx.company_id,
            customer_id=entity_id,
            reason=DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL,
        )
        return ctx

    use_real_service = isinstance(episodic_memory_service, EpisodicMemoryService)
    if use_real_service:
        # Fast existence check: on companies with 0 legacy episodic rows, skip
        # both customer and __system__ lookups immediately (0ms, 0 external API calls).
        if not await episodic_memory_service.has_company_episodes(ctx.session, ctx.company_id):
            ctx.memory_recalled_count = len(customer_facts)
            return ctx

    use_lexical = use_real_service and not get_settings().enable_chat_vector_embeddings

    try:
        if use_lexical:
            memories = await episodic_memory_service.search_lexical(
                session=ctx.session,
                company_id=ctx.company_id,
                customer_id=entity_id,
                query_text=ctx.message,
                top_k=TOP_K,
            )
        else:
            memories = await episodic_memory_service.search_similar(
                session=ctx.session,
                company_id=ctx.company_id,
                customer_id=entity_id,
                query_text=ctx.message,
                top_k=TOP_K,
            )

        # Filter by similarity threshold
        min_sim = 0.25 if use_lexical else SIMILARITY_THRESHOLD
        relevant = [
            m for m in memories
            if m.get("similarity", 0) >= min_sim
        ]

        # For merchant/copilot, also include system-level learned episodes if capacity remains
        if entity_id != "__system__" and (ctx.channel in ("merchant", "dashboard", "copilot", "admin") or not ctx.is_customer_channel):
            try:
                if use_lexical:
                    system_memories = await episodic_memory_service.search_lexical(
                        session=ctx.session,
                        company_id=ctx.company_id,
                        customer_id="__system__",
                        query_text=ctx.message,
                        top_k=max(0, TOP_K - len(relevant)),
                    )
                else:
                    system_memories = await episodic_memory_service.search_similar(
                        session=ctx.session,
                        company_id=ctx.company_id,
                        customer_id="__system__",
                        query_text=ctx.message,
                        top_k=max(0, TOP_K - len(relevant)),
                    )
                existing_ids = {r.get("id") for r in relevant}
                for sm in system_memories:
                    if sm.get("similarity", 0) >= min_sim and sm.get("id") not in existing_ids:
                        relevant.append(sm)
            except Exception as sys_exc:
                logger.debug("system_episodic_search_skipped", error=str(sys_exc))

        if relevant:
            ctx.episodic_memories = customer_facts + relevant
            ctx.memory_recalled_count = len(ctx.episodic_memories)
            logger.info(
                "episodic_memories_retrieved",
                company_id=ctx.company_id,
                customer_id=entity_id,
                count=len(relevant),
                top_similarity=relevant[0]["similarity"] if relevant else 0,
            )
    except Exception as e:
        logger.warning(
            "episodic_memory_retrieval_failed",
            error=str(e),
            company_id=ctx.company_id,
            customer_id=entity_id,
        )

    # First-turn curated snapshot latch (AGENT_NOTE + USER_PROFILE): frozen per session
    # after episodic retrieval so prefix caching stays intact across subsequent turns.
    if not ctx.is_customer_channel and ctx.company_id and not ctx.memory_frozen_snapshot:
        try:
            curated = await episodic_memory_service.list_company_facts(
                session=ctx.session,
                company_id=ctx.company_id,
                limit=60,
            )
            agent_notes = [f["content"] for f in curated if f.get("type") == "AGENT_NOTE"]
            user_profile = [f["content"] for f in curated if f.get("type") == "USER_PROFILE"]
            snap = build_frozen_memory_snapshot(agent_notes, user_profile)
            if snap.prompt_block:
                ctx.memory_frozen_snapshot = (
                    await working_memory_service.get_or_freeze_memory_snapshot(
                        ctx.company_id, conv_key, snap.prompt_block
                    )
                    if conv_key
                    else snap.prompt_block
                )
        except Exception as snap_exc:
            logger.debug("curated_memory_snapshot_skipped", error=str(snap_exc))

    return ctx
