# AI Auto-Reply Default Unification & Channel Exclusivity Fix (2026-12-13)

## Root Cause
1. `apps/ai-service/src/api/admin/settings.py` returned `autoReplyEnabled: True` when no `ai.ai_settings` row existed, while `apps/backend/services/aiSettingsResolver.js` and the PostgreSQL schema default returned `false`. The dashboard appeared enabled while inbound Messenger/IG/Telegram/TikTok webhooks dropped messages with `AI auto-reply disabled for company`.
2. `_remove_claimed_channels_from_other_agents` in `apps/ai-service/src/api/admin/agents.py` only ran on `PUT /admin/agents/{id}`, leaving channel conflicts on agent creation, reactivation (`PATCH /status`), template reconcile (`POST /reconcile`), and config bundle saves, and did not canonicalize `facebook`/`messenger` aliases.
3. Skipped Messenger auto-replies only logged to stdout without recording skip reasons or surfacing conflicts in `ChannelRoutingPage`.
4. `PostgresCheckpointStorage.save()` fell back to `"unknown"` (`2cdc5048-31e5-565f-8577-2a8a2d4cb178`) when iteration-0 checkpoints omitted `state.thread_id`, triggering `ForeignKeyViolationError` on `checkpoints_thread_id_fkey` without calling `session.rollback()`, which poisoned the shared SQLAlchemy `AsyncSession` and crashed customer chats with `PendingRollbackError`.

## Changes
- Unified default `autoReplyEnabled` to `False` across `ai_setting.py`, `settings.py`, and `GET /api/v1/agent-manager/auto-reply` (now backed directly by `getEffectiveAiAutoReplySetting`).
- Added `GET /api/v1/agent-manager/readiness` for unified auto-reply, pause, key, and channel-conflict diagnostics.
- Enforced single-active-agent channel exclusivity (with `facebook`/`messenger` alias canonicalization) across create, update, status reactivation, reconcile, and config bundle mutations in `agents.py`.
- Added non-blocking `lastAiSkipReason` metadata telemetry in `allFunctions.js` for skipped Facebook auto-replies.
- Passed `default_thread_id = thread_id` to `PostgresCheckpointStorage` from `orchestration_flow.py` and `approval.py`, and added `session.rollback()` on commit failure in `postgres_checkpoint.py` so checkpoint failures can never poison the request session.
- Added off-state quick-enable alert and channel-conflict alert in `ChannelRoutingPage.tsx`, and fixed `handleSave` to strip all conflicting agents rather than only `.find()`.
