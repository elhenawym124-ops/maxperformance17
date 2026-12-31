"""
Company knowledge base search (FAQs + policies).

2026 Embedding-Free Primary Path:
- Searches `ai.knowledge_embeddings` directly inside PostgreSQL using `pg_trgm`
  similarity + Arabic-normalized token/trigram re-ranking (zero external API
  calls, zero 429 quota failures, <10ms latency).
- Optionally fuses pgvector cosine similarity via RRF ONLY when
  `enable_chat_vector_embeddings` is explicitly enabled and a real non-pseudo
  embedding is returned.
"""
from __future__ import annotations

import math
from typing import Any

import structlog

from src.config import get_settings
from src.memory.episodic_memory import (
    extract_meaningful_tokens,
    lexical_arabic_score,
    normalize_arabic_text,
)

logger = structlog.get_logger(__name__)

_RRF_K = 60


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(x * x for x in b))
    return dot / (na * nb) if na and nb else 0.0


def _format_tags(raw_tags: Any) -> str:
    if not raw_tags:
        return ""
    if isinstance(raw_tags, (list, tuple)):
        return " ".join(str(t) for t in raw_tags if t)
    return str(raw_tags)


def _rank_knowledge_rows(
    rows: list[dict[str, Any]],
    query: str,
    *,
    limit: int,
    min_score: float,
) -> list[dict[str, Any]]:
    scored: list[dict[str, Any]] = []
    # Lexical scores use [0,1] coverage+trigram scale; avoid dropping strong Arabic
    # matches when callers pass a vector-tuned default like 0.35.
    effective_min = min(min_score, 0.18)

    for row in rows:
        title = str(row.get("title") or "")
        content = str(row.get("content") or "")
        category = str(row.get("category") or "")
        tags_str = _format_tags(row.get("tags"))
        body = f"{content} {category} {tags_str}".strip()

        lex = lexical_arabic_score(query, body, title=title)
        pg_sim = float(row.get("pg_sim") or 0.0)
        score = round(min(1.0, max(lex, 0.75 * lex + 0.35 * pg_sim)), 4)
        if score < effective_min:
            continue

        scored.append({
            "source_type": row.get("source_type"),
            "title": title,
            "content": content[:600],
            "category": row.get("category"),
            "score": score,
        })

    scored.sort(key=lambda item: item["score"], reverse=True)
    return scored[:limit]


async def _search_knowledge_native(
    company_id: str,
    query: str,
    *,
    source_type: str | None,
    limit: int,
    min_score: float,
) -> list[dict[str, Any]]:
    """Query ai.knowledge_embeddings directly via Postgres pg_trgm + token filters."""
    import src.db.session as _db_mod
    from sqlalchemy import text

    type_filter = "AND source_type = :stype" if source_type else ""
    tokens = sorted(extract_meaningful_tokens(query))[:6]
    norm_q = normalize_arabic_text(query)

    base_params: dict[str, Any] = {
        "cid": company_id,
        "raw_q": query.strip()[:200],
        "norm_q": norm_q[:200],
        "lim": max(limit * 12, 60),
    }
    if source_type:
        base_params["stype"] = source_type

    like_clauses: list[str] = []
    for idx, tok in enumerate(tokens):
        pkey = f"tok_{idx}"
        base_params[pkey] = f"%{tok}%"
        like_clauses.append(
            f"(title ILIKE :{pkey} OR content ILIKE :{pkey} OR COALESCE(embed_text, '') ILIKE :{pkey})"
        )

    token_filter = f"({' OR '.join(like_clauses)})" if like_clauses else "TRUE"

    raw_rows: list[dict[str, Any]] = []
    async with _db_mod.async_session() as sess:
        # Primary: Postgres pg_trgm + token pre-filter (<10ms even on 1,000+ rows).
        try:
            trgm_sql = text(f"""
                SELECT source_type, title, content, category, tags,
                       GREATEST(
                           similarity(COALESCE(title, ''), :raw_q),
                           similarity(COALESCE(embed_text, COALESCE(title, '') || ' ' || COALESCE(content, '')), :raw_q)
                       ) AS pg_sim
                FROM ai.knowledge_embeddings
                WHERE company_id = :cid
                  {type_filter}
                  AND (
                    {token_filter}
                    OR similarity(COALESCE(title, ''), :raw_q) >= 0.12
                    OR similarity(COALESCE(embed_text, ''), :raw_q) >= 0.10
                  )
                ORDER BY pg_sim DESC
                LIMIT :lim
            """)
            rows = await sess.execute(trgm_sql, base_params)
            raw_rows = [dict(r._mapping) for r in rows.fetchall()]
        except Exception as exc:
            logger.debug("knowledge_search: pg_trgm path unavailable, using SQL fallback", error=str(exc))
            try:
                await sess.rollback()
            except Exception:
                pass

        # Fallback: plain SQL scan (works without pg_trgm or when dialect spelling
        # differs from raw ILIKE tokens, e.g. ة/ه or أ/ا mismatches).
        if not raw_rows:
            fallback_sql = text(f"""
                SELECT source_type, title, content, category, tags, 0.0 AS pg_sim
                FROM ai.knowledge_embeddings
                WHERE company_id = :cid
                  {type_filter}
                ORDER BY updated_at DESC
                LIMIT 300
            """)
            fb_params: dict[str, Any] = {"cid": company_id}
            if source_type:
                fb_params["stype"] = source_type
            rows = await sess.execute(fallback_sql, fb_params)
            raw_rows = [dict(r._mapping) for r in rows.fetchall()]

    return _rank_knowledge_rows(raw_rows, query, limit=limit, min_score=min_score)


async def _search_knowledge_pgvector(
    company_id: str,
    query: str,
    *,
    source_type: str | None,
    limit: int,
    min_score: float,
) -> list[dict[str, Any]]:
    """Optional legacy pgvector search used only when enable_chat_vector_embeddings=True."""
    try:
        from src.memory.episodic_memory import episodic_memory_service

        res = await episodic_memory_service.generate_embedding_with_provider(text=query)
        q_emb = res.get("vector")
        if res.get("is_pseudo") or not q_emb or len(q_emb) != 768:
            return []
        norm = math.sqrt(sum(x * x for x in q_emb))
        if norm < 0.01:
            return []
    except Exception as exc:
        logger.debug("knowledge_search: vector embedding skipped", error=str(exc))
        return []

    q_vec_str = "[" + ",".join(str(x) for x in q_emb) + "]"

    import src.db.session as _db_mod
    from sqlalchemy import text

    type_filter = "AND source_type = :stype" if source_type else ""
    params: dict[str, Any] = {"cid": company_id, "q_vec": q_vec_str, "lim": limit * 3}
    if source_type:
        params["stype"] = source_type

    try:
        sql = text(f"""
            SELECT source_type, title, content, category, tags,
                   1 - (text_embedding <=> CAST(:q_vec AS vector)) AS score
            FROM ai.knowledge_embeddings
            WHERE company_id = :cid
              AND text_embedding IS NOT NULL
              {type_filter}
            ORDER BY text_embedding <=> CAST(:q_vec AS vector)
            LIMIT :lim
        """)
        async with _db_mod.async_session() as sess:
            rows = await sess.execute(sql, params)
            raw = [dict(r._mapping) for r in rows.fetchall()]

        return [
            {
                "source_type": r["source_type"],
                "title": r["title"],
                "content": (r["content"] or "")[:600],
                "category": r["category"],
                "score": round(float(r["score"]), 4),
            }
            for r in raw
            if float(r["score"]) >= min_score
        ][:limit]
    except Exception as exc:
        logger.warning("knowledge_search: pgvector query failed", error=str(exc))
        return []


def _rrf_fuse(
    native_results: list[dict[str, Any]],
    vector_results: list[dict[str, Any]],
    *,
    limit: int,
) -> list[dict[str, Any]]:
    if not vector_results:
        return native_results[:limit]
    if not native_results:
        return vector_results[:limit]

    merged: dict[tuple[str, str], dict[str, Any]] = {}
    rrf: dict[tuple[str, str], float] = {}
    for ranked in (native_results, vector_results):
        for rank, item in enumerate(ranked):
            key = (str(item.get("source_type") or ""), str(item.get("title") or ""))
            if key not in merged:
                merged[key] = dict(item)
            else:
                merged[key]["score"] = max(float(merged[key]["score"]), float(item["score"]))
            rrf[key] = rrf.get(key, 0.0) + 1.0 / (_RRF_K + rank)

    ordered = sorted(merged.keys(), key=lambda k: rrf[k], reverse=True)
    return [merged[k] for k in ordered[:limit]]


async def knowledge_search(
    company_id: str,
    query: str,
    source_type: str | None = None,  # 'faq' | 'policy' | None = both
    limit: int = 5,
    min_score: float = 0.35,
) -> list[dict[str, Any]]:
    """
    Returns top-k knowledge entries (FAQs or policies) for the tenant.

    Uses embedding-free Postgres native Arabic search by default so queries stay
    fast (<10ms) and immune to external embedding API quota limits.

    Args:
        company_id:  Tenant ID
        query:       Natural-language question or topic
        source_type: Filter to 'faq', 'policy', or None for both
        limit:       Max results
        min_score:   Minimum similarity score (0–1)

    Returns:
        List of {source_type, title, content, category, score}
    """
    if not company_id or not query:
        return []

    try:
        native_results = await _search_knowledge_native(
            company_id,
            query,
            source_type=source_type,
            limit=limit,
            min_score=min_score,
        )
    except Exception as exc:
        logger.warning("knowledge_search: native search failed", error=str(exc))
        native_results = []

    vector_results: list[dict[str, Any]] = []
    if get_settings().enable_chat_vector_embeddings:
        vector_results = await _search_knowledge_pgvector(
            company_id,
            query,
            source_type=source_type,
            limit=limit,
            min_score=min_score,
        )

    results = _rrf_fuse(native_results, vector_results, limit=limit)
    logger.info(
        "knowledge_search results",
        query=query,
        company=company_id,
        mode="hybrid" if vector_results else "native_arabic",
        count=len(results),
        top=results[0]["title"] if results else None,
    )
    return results
