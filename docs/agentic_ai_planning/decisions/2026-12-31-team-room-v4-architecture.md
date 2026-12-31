# ADR: Team Room v4 — 2026 Multi-Agent Architecture Hardening

- **Date:** 2026-12-31
- **Status:** Accepted & Implementing
- **Scope:** `apps/ai-service`, `apps/backend`, `apps/frontend`, `apps/agent-desktop`

## Context & Diagnosed Gaps (v3 → v4)

1. **Cluster Split-Brain (`PM2 instances: 2`):** In-memory `activeRuns` breaks cross-worker `stop` and SSE `reconnect`.
2. **Static Plan-Once DAG:** Downstream waves still run when Wave 1 discovers blockers (e.g., zero inventory).
3. **No Mid-Run HITL Pause/Resume:** Wave 2 runs before Wave 1's approval drafts are approved/executed.
4. **String-Truncated Context Passing:** 1,500-char Markdown slicing corrupts SKUs/IDs/metrics between waves.
5. **Prompt-Only Peer Review:** No bounded agent-with-tools verification pass for numerical conflicts.
6. **Hardcoded E-commerce Fallback Roles:** Ignored MaxP's 40 manifest roles across Education, Dental Lab, Agency, Clinic, Hotel, HR.
7. **Unchecked Draft Conflicts:** Two agents proposing conflicting edits on the same entity could both be bulk-approved.
8. **Unbounded Token/Cost Spend:** No effort scaling (`fast`/`standard`/`deep`) or run-level token budget guard.
9. **Observability, Evals & i18n:** Missing unified `traceId` spans, missing Team Room golden eval suite, Arabic-only hardcoded UI labels.

## Decisions

1. **Distributed Event Bus (`teamRoomEventBus.js`):** Redis Streams (`XADD`/`XRANGE`) + Pub/Sub live fan-out & cross-worker `stop` signal with graceful in-memory fallback for single-node/unit tests.
2. **Dynamic Inter-Wave Gate (`POST /admin/team/wave-review`):** Bounded (`max_replans=1`) decision after each wave (`continue | adjust | spawn_agent | halt_early`) + deterministic skip when all upstream dependencies fail.
3. **Mid-Run HITL Checkpoints (`awaiting_approval`):** Optional `pauseForApprovals` pauses after any wave generating pending drafts and rehydrates saved `blackboard` + approved draft outcomes on `resumeCheckpointRunId`.
4. **Shared Typed Blackboard (`run.blackboard`):** Extracts structured tool artifacts, entity IDs, and key metrics per wave into PostgreSQL JSONB and injects compact JSON into downstream worker prompts.
5. **Bounded 1-Round Critic Verification (`POST /admin/team/peer-check`):** Detects concrete numerical/resource contradictions and dispatches at most 1 bounded specialist verification turn with tools before synthesis.
6. **Manifest-Driven Multi-Vertical Fallback:** Python `/admin/team/plan` uses `roles.manifest.yaml` + `role_tools.yaml` + tool `side_effects` across all 40 roles when the LLM planner falls back.
7. **Mutually-Exclusive Draft Conflict Grouping (`detectDraftConflicts`):** Groups competing drafts on the same `(actionFamily, entityKey)` with `conflictGroupId` and enforces single-choice selection in Web & Desktop UI.
8. **Effort Scaling & Run Budget (`run.telemetry`):** `fast` path skips redundant synthesizer for single-agent turns; enforces `budgetTokens` before each wave; tracks `traceId`, tokens, estimated USD cost, and per-step spans.
9. **Golden Evals & i18n:** Adds `tests/evals/test_team_room_eval_suite.py` and bilingual `ar`/`en` UI support via `react-i18next`.
