from __future__ import annotations

import math
import re
import time
import uuid

import requests
import structlog
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import get_settings
from src.db.models.memory import AgenticMemoryFact
from src.memory import embedding_cache
from src.memory.memory_hygiene import mask_memory_secrets, scan_memory_injection

logger = structlog.get_logger(__name__)

DEFAULT_EMBEDDING_MODEL = "gemini-embedding-2"
EMBEDDING_PROVIDER_GEMINI = "gemini"
EMBEDDING_PROVIDER_PSEUDO = "pseudo"

# Module-level circuit breaker shared across all EpisodicMemoryService instances
# so a Google 429 quota exhaustion pauses upstream calls once instead of spamming
# every turn with failing HTTP requests and warning logs.
_QUOTA_BACKOFF_UNTIL: float = 0.0
_QUOTA_BACKOFF_SECONDS: float = 900.0  # 15 minutes
_COMPANY_EPISODES_CACHE: dict[str, tuple[bool, float]] = {}
_COMPANY_EPISODES_TTL_SECONDS: float = 60.0

_ARABIC_STOPWORDS = frozenset({
    "في", "من", "على", "الي", "عن", "مع", "هل", "ما", "هو", "هي", "هم",
    "انا", "انت", "نحن", "هذا", "هذه", "ان", "او", "لا", "لم", "لن",
    "كان", "كانت", "ال", "ايه", "عايز", "عاوز", "ممكن", "لو", "سمحت",
    "بس", "كده", "دلوقتي", "the", "and", "for", "with", "this", "that",
})


def reset_quota_backoff() -> None:
    """Reset module-level embedding circuit breaker & existence cache (for tests)."""
    global _QUOTA_BACKOFF_UNTIL
    _QUOTA_BACKOFF_UNTIL = 0.0
    _COMPANY_EPISODES_CACHE.clear()


def normalize_arabic_text(raw: str | None) -> str:
    """Normalize Arabic text for deterministic lexical + trigram matching."""
    text_val = str(raw or "").lower()
    text_val = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", text_val)
    text_val = re.sub(r"[أإآ]", "ا", text_val)
    text_val = text_val.replace("ى", "ي").replace("ة", "ه")
    text_val = re.sub(r"[^\w\s]", " ", text_val)
    return re.sub(r"\s+", " ", text_val).strip()


def extract_meaningful_tokens(raw: str | None) -> set[str]:
    norm = normalize_arabic_text(raw)
    tokens: set[str] = set()
    for w in norm.split():
        if len(w) <= 1 or w in _ARABIC_STOPWORDS:
            continue
        tokens.add(w)
        # Strip Arabic definite article 'ال' to match 'الشحن' <-> 'شحن'
        if w.startswith("ال") and len(w) > 3:
            tokens.add(w[2:])
    return tokens


def char_trigrams(norm_text: str) -> set[str]:
    compact = norm_text.replace(" ", "")
    if len(compact) < 3:
        return {compact} if compact else set()
    return {compact[i : i + 3] for i in range(len(compact) - 2)}


def lexical_arabic_score(query: str, target: str, *, title: str = "") -> float:
    """Zero-API Arabic-aware similarity score in [0.0, 1.0]."""
    q_norm = normalize_arabic_text(query)
    if not q_norm:
        return 0.0
    t_norm = normalize_arabic_text(target)
    title_norm = normalize_arabic_text(title)
    combined_norm = f"{title_norm} {t_norm}".strip()
    if not combined_norm:
        return 0.0

    q_tokens = extract_meaningful_tokens(q_norm)
    title_tokens = extract_meaningful_tokens(title_norm)
    body_tokens = extract_meaningful_tokens(t_norm)
    all_target_tokens = title_tokens | body_tokens

    score = 0.0
    if len(q_norm) >= 3:
        if title_norm and q_norm in title_norm:
            score += 0.55
        elif q_norm in combined_norm:
            score += 0.35

    if q_tokens and all_target_tokens:
        title_cov = len(q_tokens & title_tokens) / len(q_tokens) if title_tokens else 0.0
        all_cov = len(q_tokens & all_target_tokens) / len(q_tokens)
        score += 0.50 * all_cov + 0.25 * title_cov

    q_tri = char_trigrams(q_norm)
    t_tri = char_trigrams(title_norm or combined_norm[:300])
    if q_tri and t_tri:
        tri_overlap = len(q_tri & t_tri) / len(q_tri)
        score += 0.20 * tri_overlap

    return round(min(1.0, score), 4)


async def _get_google_api_key() -> str | None:
    """Return Google API key from the DB (ai_keys table)."""
    from src.llm.key_resolver import get_active_key

    return await get_active_key("GOOGLE")


class EpisodicMemoryService:
    def __init__(self) -> None:
        self._embedding_failure_state: dict[str, int] = {}
        self._pgvector_search_available: bool | None = None

    def _generate_pseudo_embedding(self, text: str, dims: int = 768) -> list[float]:
        vec = [0.0] * dims
        if not text:
            return vec
        normalized = text.lower().strip()
        for i, char in enumerate(normalized):
            idx = (ord(char) * (i + 1)) % dims
            vec[idx] += 1.0 / (1 + i * 0.1)
        mag = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / mag for v in vec]

    async def generate_embedding_async(
        self,
        text: str | None = None,
        image_bytes: str | None = None,
        mime_type: str | None = None,
        dimension: int = 768,
        task_type: str | None = None,
    ) -> list[float]:
        """Backwards-compatible wrapper that returns only the vector."""
        result = await self.generate_embedding_with_provider(
            text=text,
            image_bytes=image_bytes,
            mime_type=mime_type,
            dimension=dimension,
            task_type=task_type,
        )
        return result["vector"]

    async def generate_embedding_with_provider(
        self,
        text: str | None = None,
        image_bytes: str | None = None,
        mime_type: str | None = None,
        dimension: int = 768,
        skip_cache: bool = False,
        task_type: str | None = None,
    ) -> dict:
        """Generate an embedding and return provenance metadata.

        The text-only and multimodal paths now use the same model
        ('gemini-embedding-2') so vectors live in the same vector space and
        can be compared reliably.

        Args:
            task_type: Optional Gemini task type hint (e.g. "RETRIEVAL_DOCUMENT",
                      "RETRIEVAL_QUERY"). Improves retrieval accuracy by
                      specializing the embedding space for the task.
        """
        api_key = await _get_google_api_key()
        model_name = DEFAULT_EMBEDDING_MODEL

        cache_text = text or ""
        if cache_text:
            import re as _re
            cache_text = _re.sub(r'[\u064B-\u065F\u0670]', '', cache_text)
            cache_text = _re.sub(r'[أإآ]', 'ا', cache_text)
            cache_text = _re.sub(r'[ى]', 'ي', cache_text)
            cache_text = _re.sub(r'[ة]', 'ه', cache_text)
            cache_text = _re.sub(r'[\u0640]', '', cache_text)
            cache_text = _re.sub(r'\s+', ' ', cache_text).strip()
        cacheable = (cache_text or image_bytes) and not skip_cache
        if cacheable:
            cached = await embedding_cache.get_cached_embedding(
                text=cache_text,
                model=model_name,
                dimension=dimension,
                image_bytes=image_bytes,
                mime_type=mime_type,
            )
            if cached and cached.get("vector"):
                cached_provider = cached.get("provider", EMBEDDING_PROVIDER_GEMINI)
                return {
                    "vector": cached["vector"],
                    "provider": cached_provider,
                    "model": model_name,
                    "dimension": dimension,
                    "cached": True,
                    "is_pseudo": cached_provider == EMBEDDING_PROVIDER_PSEUDO,
                }

        if not api_key:
            logger.warning("GenerativeLanguage API key not configured. Generating positional hash pseudo embedding fallback.")
            return {
                "vector": self._generate_pseudo_embedding(cache_text, dimension),
                "provider": EMBEDDING_PROVIDER_PSEUDO,
                "model": model_name,
                "dimension": dimension,
                "cached": False,
                "is_pseudo": True,
            }

        global _QUOTA_BACKOFF_UNTIL
        now_mono = time.monotonic()
        if now_mono < _QUOTA_BACKOFF_UNTIL:
            return {
                "vector": self._generate_pseudo_embedding(cache_text, dimension),
                "provider": EMBEDDING_PROVIDER_PSEUDO,
                "model": model_name,
                "dimension": dimension,
                "cached": False,
                "is_pseudo": True,
                "cooldown": True,
            }

        try:
            parts = []
            if cache_text:
                parts.append({"text": cache_text})
            if image_bytes:
                parts.append({
                    "inlineData": {
                        "mimeType": mime_type or "image/jpeg",
                        "data": image_bytes,
                    }
                })

            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:embedContent"
            payload = {
                "model": f"models/{model_name}",
                "content": {"parts": parts},
                "outputDimensionality": dimension,
            }
            if task_type:
                payload["taskType"] = task_type
            headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
            import httpx
            async with httpx.AsyncClient(timeout=10.0) as _hc:
                response = await _hc.post(url, json=payload, headers=headers)
            if response.is_success:
                data = response.json()
                vec = data.get("embedding", {}).get("values")
                if isinstance(vec, list) and len(vec) > 0:
                    if cacheable:
                        await embedding_cache.set_cached_embedding(
                            text=cache_text,
                            model=model_name,
                            dimension=dimension,
                            vector=vec,
                            provider=EMBEDDING_PROVIDER_GEMINI,
                            image_bytes=image_bytes,
                            mime_type=mime_type,
                        )
                    return {
                        "vector": vec,
                        "provider": EMBEDDING_PROVIDER_GEMINI,
                        "model": model_name,
                        "dimension": dimension,
                        "cached": False,
                        "is_pseudo": False,
                    }
                else:
                    logger.warning("GenerativeLanguage API response empty or invalid. Falling back to pseudo embedding.")
            else:
                if response.status_code == 429:
                    _QUOTA_BACKOFF_UNTIL = time.monotonic() + _QUOTA_BACKOFF_SECONDS
                    logger.warning(
                        "embedding_api_quota_cooldown_activated",
                        status_code=429,
                        cooldown_seconds=int(_QUOTA_BACKOFF_SECONDS),
                        model=model_name,
                    )
                else:
                    logger.warning(
                        "GenerativeLanguage API request failed. Falling back to pseudo embedding.",
                        status_code=response.status_code,
                        body=response.text[:500]
                    )
        except Exception as exc:
            logger.warning("GenerativeLanguage embedding API call failed. Generating positional hash pseudo embedding fallback.", error=str(exc))

        return {
            "vector": self._generate_pseudo_embedding(cache_text, dimension),
            "provider": EMBEDDING_PROVIDER_PSEUDO,
            "model": model_name,
            "dimension": dimension,
            "cached": False,
            "is_pseudo": True,
        }

    def cosine_similarity(self, vec_a: list[float], vec_b: list[float]) -> float:
        dot = sum(a * b for a, b in zip(vec_a, vec_b, strict=False))
        mag_a = math.sqrt(sum(a * a for a in vec_a))
        mag_b = math.sqrt(sum(b * b for b in vec_b))
        denom = mag_a * mag_b
        return dot / denom if denom != 0 else 0.0

    async def _is_pgvector_search_available(self, session: AsyncSession) -> bool:
        if self._pgvector_search_available is not None:
            return self._pgvector_search_available

        if not get_settings().enable_pgvector:
            self._pgvector_search_available = False
            return False

        try:
            result = await session.execute(text("""
                SELECT
                    EXISTS (
                        SELECT 1 FROM pg_extension WHERE extname = 'vector'
                    )
                    AND EXISTS (
                        SELECT 1
                        FROM information_schema.columns
                        WHERE table_schema = 'ai'
                          AND table_name = 'agentic_memory_fact'
                          AND column_name = 'embedding'
                          AND udt_name = 'vector'
                    ) AS available
            """))
            self._pgvector_search_available = bool(result.scalar())
        except Exception as exc:
            logger.warning("pgvector_capability_check_failed", error=str(exc))
            try:
                await session.rollback()
            except Exception as rollback_exc:
                logger.warning("pgvector_capability_rollback_failed", error=str(rollback_exc))
            self._pgvector_search_available = False

        return self._pgvector_search_available

    async def store_episode(
        self,
        session: AsyncSession,
        company_id: str,
        customer_id: str,
        content: str,
        metadata: dict | None = None,
        fact_type: str = "EPISODIC",
    ) -> dict:
        threat = scan_memory_injection(content)
        if threat:
            logger.warning("memory_store_injection_blocked", company_id=company_id, reason=threat)
            return {"id": "", "content": "", "blocked": True, "reason": threat}

        safe_content = mask_memory_secrets(content).strip()
        if not safe_content:
            return {"id": "", "content": "", "blocked": True, "reason": "EMPTY_CONTENT"}

        result = await self.generate_embedding_with_provider(text=safe_content)
        metadata = metadata or {}
        stored_metadata = {
            **metadata,
            "_embedding_provider": result["provider"],
            "_embedding_model": result["model"],
            "_embedding_dimension": result["dimension"],
        }

        fact = AgenticMemoryFact(
            id=str(uuid.uuid4()),
            company_id=company_id,
            customer_id=customer_id,
            type=fact_type,
            content=safe_content,
            embedding=result["vector"],
            embedding_provider=result["provider"],
            metadata_json=stored_metadata,
        )
        session.add(fact)
        await session.commit()
        _COMPANY_EPISODES_CACHE[company_id] = (True, time.monotonic() + _COMPANY_EPISODES_TTL_SECONDS)

        return {
            "id": fact.id,
            "content": safe_content,
            "type": fact_type,
            "embedding": result["vector"],
            "embedding_provider": result["provider"],
            "metadata": metadata,
        }

    async def store_fact(
        self,
        company_id: str,
        customer_id: str,
        text: str,
        metadata: dict | None = None,
        session: AsyncSession | None = None,
    ) -> dict:
        """Convenience alias for store_episode, handling session creation if omitted."""
        if session is not None:
            return await self.store_episode(session, company_id, customer_id, text, metadata)

        import src.db.session as _db_mod
        sf = _db_mod.async_session
        if not sf:
            return {"id": "", "content": text, "error": "Database session unavailable"}
        async with sf() as new_session:
            return await self.store_episode(new_session, company_id, customer_id, text, metadata)

    async def has_company_episodes(
        self,
        session: AsyncSession,
        company_id: str,
    ) -> bool:
        """Fast 60s-cached existence check so empty ai.agentic_memory_fact skips all embedding calls."""
        if not company_id:
            return False
        now_mono = time.monotonic()
        cached = _COMPANY_EPISODES_CACHE.get(company_id)
        if cached is not None and now_mono < cached[1]:
            return cached[0]
        try:
            res = await session.execute(
                text(
                    "SELECT 1 FROM ai.agentic_memory_fact "
                    "WHERE company_id = :company_id AND type = 'EPISODIC' LIMIT 1"
                ),
                {"company_id": company_id},
            )
            exists = res.scalar() is not None
        except Exception as exc:
            logger.debug("episodic_existence_check_failed", company_id=company_id, error=str(exc))
            try:
                await session.rollback()
            except Exception:
                pass
            return False
        _COMPANY_EPISODES_CACHE[company_id] = (exists, now_mono + _COMPANY_EPISODES_TTL_SECONDS)
        return exists

    async def search_lexical(
        self,
        session: AsyncSession,
        company_id: str,
        customer_id: str,
        query_text: str,
        top_k: int = 5,
    ) -> list[dict]:
        """Embedding-free lexical + trigram search over ai.agentic_memory_fact."""
        stmt = (
            select(AgenticMemoryFact)
            .where(
                AgenticMemoryFact.company_id == company_id,
                AgenticMemoryFact.customer_id == customer_id,
                AgenticMemoryFact.type == "EPISODIC",
            )
            .limit(100)
        )
        result = await session.execute(stmt)
        facts = result.scalars().all()
        if not facts:
            return []

        scored: list[dict] = []
        for fact in facts:
            sim = lexical_arabic_score(query_text, fact.content or "")
            if sim <= 0.0:
                continue
            meta = fact.metadata_json or {}
            scored.append({
                "id": fact.id,
                "content": fact.content,
                "similarity": sim,
                "embedding_provider": "lexical",
                "metadata": {k: v for k, v in meta.items() if not k.startswith("_embedding_")},
            })
        scored.sort(key=lambda x: x["similarity"], reverse=True)
        return scored[:top_k]

    async def search_similar(
        self,
        session: AsyncSession,
        company_id: str,
        customer_id: str,
        query_text: str,
        top_k: int = 5,
        include_pseudo: bool = False,
    ) -> list[dict]:
        query_result = await self.generate_embedding_with_provider(text=query_text)
        if query_result["provider"] == EMBEDDING_PROVIDER_PSEUDO and not include_pseudo:
            return []

        query_vec = query_result["vector"]
        vec_literal = "[" + ",".join(str(v) for v in query_vec) + "]"

        rows = []
        if await self._is_pgvector_search_available(session):
            sql = text("""
                SELECT id, content, metadata_json, embedding_provider,
                       1 - (embedding <=> CAST(:query_vec AS vector)) AS similarity
                FROM ai.agentic_memory_fact
                WHERE company_id = :company_id
                  AND customer_id = :customer_id
                  AND type = 'EPISODIC'
                  AND embedding IS NOT NULL
                  AND (:include_pseudo = TRUE OR embedding_provider = :gemini_provider)
                ORDER BY embedding <=> CAST(:query_vec2 AS vector)
                LIMIT :top_k
            """)
            try:
                result = await session.execute(
                    sql,
                    {
                        "query_vec": vec_literal,
                        "query_vec2": vec_literal,
                        "company_id": company_id,
                        "customer_id": customer_id,
                        "top_k": top_k,
                        "include_pseudo": include_pseudo,
                        "gemini_provider": EMBEDDING_PROVIDER_GEMINI,
                    },
                )
                rows = result.fetchall()
            except Exception as exc:
                self._pgvector_search_available = False
                logger.warning("pgvector_search_unavailable", error=str(exc))
                try:
                    await session.rollback()
                except Exception as rollback_exc:
                    logger.warning("pgvector_search_rollback_failed", error=str(rollback_exc))

        if rows:
            scored = []
            for row in rows:
                meta = row[2] or {}
                provider = row[3] or meta.get("_embedding_provider", EMBEDDING_PROVIDER_GEMINI)
                scored.append({
                    "id": row[0],
                    "content": row[1],
                    "similarity": float(row[4]),
                    "embedding_provider": provider,
                    "metadata": {k: v for k, v in meta.items() if not k.startswith("_embedding_")},
                })
            return scored

        stmt = select(AgenticMemoryFact).where(
            AgenticMemoryFact.company_id == company_id,
            AgenticMemoryFact.customer_id == customer_id,
            AgenticMemoryFact.type == "EPISODIC",
        )
        if not include_pseudo:
            stmt = stmt.where(AgenticMemoryFact.embedding_provider == EMBEDDING_PROVIDER_GEMINI)
        result = await session.execute(stmt)
        facts = result.scalars().all()

        scored = []
        for fact in facts:
            embedding = fact.embedding or []
            meta = fact.metadata_json or {}
            provider = fact.embedding_provider or meta.get("_embedding_provider", EMBEDDING_PROVIDER_GEMINI if embedding else EMBEDDING_PROVIDER_PSEUDO)
            similarity = self.cosine_similarity(query_vec, embedding) if embedding else 0.0
            scored.append({
                "id": fact.id,
                "content": fact.content,
                "similarity": similarity,
                "embedding_provider": provider,
                "metadata": {k: v for k, v in meta.items() if not k.startswith("_embedding_")},
            })

        scored.sort(key=lambda x: x["similarity"], reverse=True)
        return scored[:top_k]

    async def delete_customer_episodes(
        self,
        session: AsyncSession,
        company_id: str,
        customer_id: str,
    ) -> None:
        stmt = delete(AgenticMemoryFact).where(
            AgenticMemoryFact.company_id == company_id,
            AgenticMemoryFact.customer_id == customer_id,
        )
        await session.execute(stmt)
        await session.commit()
        _COMPANY_EPISODES_CACHE.pop(company_id, None)

    async def get_episode_count(
        self,
        session: AsyncSession,
        company_id: str,
    ) -> int:
        stmt = select(AgenticMemoryFact).where(
            AgenticMemoryFact.company_id == company_id,
        )
        result = await session.execute(stmt)
        return len(result.all())

    async def list_company_facts(
        self,
        session: AsyncSession,
        company_id: str,
        *,
        fact_type: str | None = None,
        query: str | None = None,
        limit: int = 80,
    ) -> list[dict]:
        stmt = (
            select(AgenticMemoryFact)
            .where(AgenticMemoryFact.company_id == company_id)
            .order_by(AgenticMemoryFact.updated_at.desc())
            .limit(min(max(limit, 1), 200))
        )
        if fact_type:
            stmt = stmt.where(AgenticMemoryFact.type == fact_type)
        result = await session.execute(stmt)
        rows = result.scalars().all()
        needle = (query or "").strip().lower()
        items: list[dict] = []
        for row in rows:
            content = str(row.content or "")
            if needle and needle not in content.lower():
                continue
            meta = row.metadata_json or {}
            items.append({
                "id": row.id,
                "companyId": row.company_id,
                "customerId": row.customer_id,
                "type": row.type,
                "content": content,
                "confidence": float(row.confidence or 1.0),
                "importance": int(row.importance or 3),
                "metadata": {k: v for k, v in meta.items() if not k.startswith("_embedding_")},
                "createdAt": row.created_at.isoformat() if row.created_at else None,
                "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
            })
        return items

    async def update_fact(
        self,
        session: AsyncSession,
        company_id: str,
        fact_id: str,
        new_content: str,
        *,
        old_text: str | None = None,
    ) -> dict | None:
        stmt = select(AgenticMemoryFact).where(
            AgenticMemoryFact.id == fact_id,
            AgenticMemoryFact.company_id == company_id,
        )
        fact = (await session.execute(stmt)).scalar_one_or_none()
        if fact is None:
            return None
        before = str(fact.content or "")
        if old_text:
            if old_text not in before:
                return {"error": "OLD_TEXT_NOT_FOUND", "before": before}
            candidate = before.replace(old_text, new_content, 1)
        else:
            candidate = new_content
        threat = scan_memory_injection(candidate)
        if threat:
            return {"error": threat, "blocked": True}
        safe = mask_memory_secrets(candidate).strip()
        if not safe:
            return {"error": "EMPTY_CONTENT", "blocked": True}
        emb = await self.generate_embedding_with_provider(text=safe)
        fact.content = safe
        fact.embedding = emb["vector"]
        fact.embedding_provider = emb["provider"]
        await session.commit()
        return {
            "id": fact.id,
            "type": fact.type,
            "before": before,
            "content": safe,
            "updatedAt": fact.updated_at.isoformat() if fact.updated_at else None,
        }

    async def delete_fact(
        self,
        session: AsyncSession,
        company_id: str,
        fact_id: str,
    ) -> bool:
        stmt = select(AgenticMemoryFact).where(
            AgenticMemoryFact.id == fact_id,
            AgenticMemoryFact.company_id == company_id,
        )
        fact = (await session.execute(stmt)).scalar_one_or_none()
        if fact is None:
            return False
        await session.delete(fact)
        await session.commit()
        return True


episodic_memory_service = EpisodicMemoryService()
