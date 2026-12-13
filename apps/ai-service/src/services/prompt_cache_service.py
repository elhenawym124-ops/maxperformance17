from __future__ import annotations

import asyncio
import hashlib
import time
from typing import Any

import structlog

from src.config import get_settings
from src.context.compressor import count_tokens

logger = structlog.get_logger(__name__)


MAX_CACHE_ENTRIES = 500


class PromptCacheService:
    """Manages explicit prompt caching for Google Gemini (google.genai).

    Caches invariant system_instruction (+ optional tool declarations) per
    (company_id, model, api_key_fingerprint, prompt_type, content_hash) so repeated
    turns and customers reuse precomputed KV state via ``GenerateContentConfig.cached_content``.
    """

    def __init__(self) -> None:
        self._cache: dict[str, CachedEntry] = {}
        self._settings = get_settings()
        self._default_ttl = 1800

    def _hash_key(
        self,
        company_id: str,
        prompt_type: str,
        instructions: str,
        model: str = "",
        tools_signature: str = "",
        api_key: str = "",
    ) -> str:
        key_fp = hashlib.sha256(api_key.encode()).hexdigest()[:12] if api_key else "default"
        digest = hashlib.sha256(
            f"{model}:{key_fp}:{instructions}:{tools_signature}".encode()
        ).hexdigest()[:32]
        return f"{company_id}:{prompt_type}:{digest}"

    def _prune_cache(self, now: int) -> None:
        expired = [k for k, entry in self._cache.items() if now >= entry.expires_at or not entry.cached_content_name]
        for k in expired:
            self._cache.pop(k, None)
        if len(self._cache) >= MAX_CACHE_ENTRIES:
            overflow = len(self._cache) - MAX_CACHE_ENTRIES + 1
            oldest = sorted(self._cache.items(), key=lambda kv: kv[1].created_at)[:overflow]
            for k, _ in oldest:
                self._cache.pop(k, None)

    async def get_or_create_cached_prompt(
        self,
        company_id: str,
        prompt_type: str,
        instructions: str,
        ttl: int | None = None,
        *,
        model: str | None = None,
        api_key: str | None = None,
        tools: list[Any] | None = None,
        tools_signature: str = "",
    ) -> CachedPrompt:
        resolved_model = (model or self._settings.google_gemini_model or "gemini-2.5-flash").strip()
        cache_key = self._hash_key(
            company_id,
            prompt_type,
            instructions,
            model=resolved_model,
            tools_signature=tools_signature,
            api_key=api_key or "",
        )

        # Skip explicit cache API for small prefixes (implicit caching handles them without 400 errors)
        min_tokens = getattr(self._settings, "prompt_cache_min_tokens", 2048)
        if count_tokens(instructions) < min_tokens:
            return CachedPrompt(
                cache_key=cache_key,
                cached_content_name="",
                is_fresh=False,
                instructions=instructions,
            )

        now = int(time.time())
        existing = self._cache.get(cache_key)
        if existing and existing.cached_content_name and now < existing.expires_at:
            logger.debug("prompt cache hit", cache_key=cache_key)
            return CachedPrompt(
                cache_key=cache_key,
                cached_content_name=existing.cached_content_name,
                is_fresh=True,
                instructions=instructions,
            )

        effective_ttl = ttl or self._default_ttl
        cached_name = await self._create_cached_content(
            instructions=instructions,
            ttl=effective_ttl,
            model=resolved_model,
            api_key=api_key,
            tools=tools,
        )

        if cached_name:
            self._prune_cache(now)
            self._cache[cache_key] = CachedEntry(
                cached_content_name=cached_name,
                expires_at=now + effective_ttl,
                created_at=now,
            )
            logger.info("prompt cache created", cache_key=cache_key, name=cached_name, model=resolved_model)

        return CachedPrompt(
            cache_key=cache_key,
            cached_content_name=cached_name,
            is_fresh=False,
            instructions=instructions,
        )

    async def _create_cached_content(
        self,
        instructions: str,
        ttl: int,
        *,
        model: str | None = None,
        api_key: str | None = None,
        tools: list[Any] | None = None,
    ) -> str:
        resolved_key = api_key
        if not resolved_key:
            from src.llm.key_resolver import get_active_key

            resolved_key = await get_active_key("GOOGLE")
        if not resolved_key:
            return ""

        target_model = (model or self._settings.google_gemini_model or "gemini-2.5-flash").strip()
        if not target_model.startswith("models/"):
            target_model = f"models/{target_model}"

        try:
            import google.genai as genai
            from google.genai import types

            client = genai.Client(api_key=resolved_key)
            cfg_kwargs: dict[str, Any] = {
                "system_instruction": instructions,
                "ttl": f"{ttl}s",
            }
            if tools:
                cfg_kwargs["tools"] = tools

            def _create() -> str:
                cached = client.caches.create(
                    model=target_model,
                    config=types.CreateCachedContentConfig(**cfg_kwargs),
                )
                return str(getattr(cached, "name", "") or "")

            return await asyncio.to_thread(_create)
        except Exception as exc:
            logger.warning("failed to create cached content", model=target_model, error=str(exc))
            return ""

    def invalidate(self, company_id: str, prompt_type: str | None = None) -> None:
        prefix = f"{company_id}:{prompt_type}:" if prompt_type else f"{company_id}:"
        keys_to_remove = [k for k in self._cache if k.startswith(prefix)]
        for k in keys_to_remove:
            self._cache.pop(k, None)
        logger.info("prompt cache invalidated", company_id=company_id, prompt_type=prompt_type)

    def invalidate_by_name(self, cached_content_name: str) -> None:
        if not cached_content_name:
            return
        keys_to_remove = [
            k for k, entry in self._cache.items()
            if entry.cached_content_name == cached_content_name
        ]
        for k in keys_to_remove:
            self._cache.pop(k, None)

    def is_valid_name(self, cached_content_name: str) -> bool:
        if not cached_content_name:
            return False
        now = int(time.time())
        return any(
            entry.cached_content_name == cached_content_name and now < entry.expires_at
            for entry in self._cache.values()
        )


class CachedPrompt:
    def __init__(
        self,
        cache_key: str,
        cached_content_name: str,
        is_fresh: bool,
        instructions: str,
    ) -> None:
        self.cache_key = cache_key
        self.cached_content_name = cached_content_name
        self.is_fresh = is_fresh
        self.instructions = instructions


class CachedEntry:
    def __init__(self, cached_content_name: str, expires_at: int, created_at: int) -> None:
        self.cached_content_name = cached_content_name
        self.expires_at = expires_at
        self.created_at = created_at


prompt_cache_service = PromptCacheService()
