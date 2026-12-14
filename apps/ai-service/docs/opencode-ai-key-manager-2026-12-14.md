# OpenCode Live Model Catalog & AI Key Manager Upgrade (2026-12-14)

## Summary
- Added live provider model catalog discovery (`POST/GET /admin/providers/{provider}/models`) with 10-minute in-memory TTL cache and curated offline fallbacks (`src/llm/provider_models_catalog.py`), including live OpenCode Console model fetching (`https://opencode.ai/inference/v1/models`) with OpenAI `chat-completions` compatibility and free-tier badges.
- Exposed key `models` in `AiKeyRead`, added `models` replacement support in `PATCH /admin/keys/{id}`, invalidated key resolver caches on mutations, and upgraded `POST /admin/keys/{id}/test` to execute real completion probes.
- Registered `OPENCODE` in `ModelManager.SUPPORTED_PROVIDER_ORDER`, SQLAlchemy `AiKey.provider` enum, Prisma `AiKeysProvider` enum, and idempotent Alembic migration `0030_opencode_enum_value.py`.
- Upgraded `/super-admin/ai-key-manager` dialogs (`AddKeyDialog`, `EditKeyDialog`, `KeyDetailDrawer`, `ProviderModelPicker`) with live searchable model selection, Base URL & priority fields, conditional Company ID, pre-save connection testing, browser autofill protection, RTL logical alignment, and Arabic typography compliance.

## Verification
- Backend pytest: 31 passed (`tests/llm/test_provider_models_catalog.py`, `tests/llm/test_opencode_provider.py`, `tests/api/test_admin_service_providers.py`).
- Frontend Vitest: 21 passed (`aiAdminService.test.ts`, `SuperAdminAIKeyManager.test.tsx`).
- Playwright browser check: verified desktop (1280px) and mobile (390px, zero overflow, zero page errors).
