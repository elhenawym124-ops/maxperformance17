# Adaptive CAG & DeepSeek Flash KV Cache Hardening (2026-12-13)

## Summary

Hardens the `apps/ai-service` Adaptive Cache-Augmented Generation (CAG) and prompt caching pipeline for DeepSeek Flash (primary provider, automatic prefix KV caching) and Google Gemini fallback (`google.genai` explicit `CachedContent`).

## Key Changes

1. **Dynamic CAG Token Cap (`config.py`, `retrieve_knowledge.py`)**:
   - Lowered default `cag_token_threshold` from `16_000` to `6_000`.
   - Enforced per-request cap `min(cag_token_threshold, max(1_000, int(ctx.token_budget * 0.5)))` so static CAG never starves conversation history.
2. **Tenant-Invariant Prefix Hierarchy (`skills/integration.py`, `context/assembler.py`)**:
   - Split `get_skills_block_parts` into static skills (`<skills>`, `<available_skills>`, playbooks, `<available_app_skills>`) vs message-triggered JIT tenant skills (`mode="jit"`).
   - Placed per-customer `<customer_profile>`, `<conversation_context>`, and JIT skills after `<current_datetime>` in `dynamic_sections` so all customers of the same tenant share the exact same prefix KV cache on DeepSeek Flash and a single tenant-scoped Gemini `CachedContent`.
3. **DeepSeek Follow-Up & Tool Determinism (`pipeline/stages/skills_pipeline.py`)**:
   - Pinned `ctx._turn_time_ctx` in `_llm_call` and reused it in `_build_followup_messages` to eliminate minute-boundary prefix invalidation during tool loops.
   - Deterministically sorted `tool_dicts` by function name in `_build_skill_tool_dicts`.
   - Switched `_llm_call` budget estimation from `len // 4` to Arabic-aware `count_tokens`.
4. **Gemini Fallback Cache Safety (`services/prompt_cache_service.py`, `skills_pipeline.py`)**:
   - Added `api_key` fingerprint (`sha256[:12]`) to cache keys to prevent cross-key 403/404 failures on key rotation.
   - Added `MAX_CACHE_ENTRIES = 500` pruning, full canonical tool-schema hashing, and `is_valid_name(...)` guard on follow-up rounds.
