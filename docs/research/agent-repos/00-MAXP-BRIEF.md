# MaxP Agent Platform — Brief for Repo Analysts (as of 2026-12-12)

Source of truth: `.agents/skills/maxp-agent-builder/SKILL.md` + `references/2026-gap-register.md`, verified against `apps/ai-service` / `apps/backend/agents` on `origin/main` 2026-12-12.

## 1. What MaxP is
Arabic-first multi-tenant commerce/business OS. Motors: `apps/ai-service` (Python, **Microsoft Agent Framework 1.8.1 pinned**, latest available 1.27.0), contracts in `apps/backend/agents/<slug>/`, Node/Express backend, Postgres, pgvector optional.

## 2. Agent contract model (dev-time, file-first)
`apps/backend/agents/<agent-slug>/`:
- `agent.json` — `modelPolicy{default,fallback}`, `allowedTools` (dotted), `forbiddenTools` (**deny-list with contract tests**), `allowedSkills`, `guardrails{strictNoHallucination,singleResponsePerMessage,...}`, `budget{dailyUsd,maxToolCallsPerRun=10,maxRounds}`, `humanApproval`, `marketplace{allowedCompanyIds→403}`, `channels`, `requiredAppSlug`.
- `SOUL.md` / `PERSONA.md` / `TOOLS.md` / `AGENTS.md` / `evals.json` (structure-checked only, **no runtime runner**).

## 3. Runtime pipeline (`apps/ai-service/src/`)
`process_with_skills` → stages: `visual_match` (Stage 0) → `retrieve_knowledge` (`<company_knowledge>`) → `retrieve_episodic` → `skills_pipeline` (tool execution + approval gateway + budget) → `validate_reply`.
Support: `base.py` `_system_prompt_cache` TTL 300s, `compactor.py` ToolResultCompactor, `stall_guard.py` ToolLoopGuard, `identity_sanitizer.py`, `reply_policy.py` (audience-aware customer/merchant/internal + evidence requirement), `thinking_level.py` (6 levels), `conflict_detector.py`, `mcp_integration/` (MCP as skills source only).

## 4. Tools (43 files) & skills (43 dirs)
Non-negotiables:
- Pydantic input model per tool + `format_result` localized Arabic. No silent fallback (`ORDER BY ... LIMIT 1` banned → explicit `*_REQUIRED`).
- Permissions drive behavior: tool in allow-list = authorization; no prompt patching when a tool activates (cache-safe).
- **Approval gateway:** write tools classified fail-closed in `WRITE_TOOL_NAMES` / `DIRECT_WRITE_TOOL_NAMES`; return `awaiting_approval` + idempotent draft on `request_key`; no execution.
- Exchange `ToolResultCompactor`; `ToolLoopGuard` kills loops; budget enforcement per run.
- `app_scope.py`/`app_bindings.py`/`skill_scope.py`: a tool/skill bound to `appSlug` is invisible unless the company activated that app. `allowedSkills` alone does NOT enable an app-bound skill.
- `escalate_to_human` vs `agent_handoff_to`: topology-aware handoff; blind handoff = dead conversation.

## 5. Memory (3 levels)
1. Working memory block `<session_working_memory>` (active_entity, objective, last_outcome, next_step).
2. Episodic: `retrieve_episodic.py` cross-session by entity, optional pgvector.
3. Semantic: Postgres facts + learned-rules ledger (`record_learned_rule` → `ai.skills`, `hydrate_tenant_skills_from_db`).

## 6. Governance / multi-tenancy
Template owned by platform; company clones persona (JSONB). RBAC gate `agentRBACGate.js` + `dataMaskingService.js` for employee agents. Marketplace allowlist. Approval codes for merchant channels. `evals.json` scenarios are structurally tested in `tests/agents/test_*_contract.py` (3 templates), plus `src/evals/` manual runs + `swanAgentWorker.js` shadow simulation (20 red-line checks).

## 7. Known gaps (condensed gap register — use these as the comparison axes)
| # | Axis | MaxP today | Severity |
|:--|:---|:---|:--|
| 1 | Agent evals | `must_contain` fragile, no scheduled runner, judges not calibrated | P1 |
| 2 | Memory consolidation | 3 layers exist, no scheduled sleep-time consolidation | P2 |
| 3 | Protocols | MCP client only (skills source), no A2A; internal catalog covers tool-search role | P2 |
| 4 | Security | regex injection defense + approval as last barrier; **no code sandbox** (ASI05) | P1 |
| 5 | Transparency (EU AI Act Art.50) | OPEN decision: identity denial when user asks "are you a bot?" | **P0** |
| 6 | Observability | no OpenTelemetry GenAI spans; activity_logs only | P1 |
| 7 | Long-running agents | `Checkpoint` model + `resume.py` exist, no heartbeat/general resume across restarts | P1 |
| 8 | Framework version | 1.8.1 vs 1.27.0 (Agent Skills, middleware, OTel, checkpoints, DevUI) | P1 |
| 9 | HITL/UX | approval gateway strong, **no streaming/SSE** to UI | P1 |
| 10 | Skills | already restructured to ≤500-line base + on-demand refs (2026-12-04) | done |
| 11 | Harness | compaction + working memory + todo + cloud sessions | done |
| 12 | Thinking level | wired end-to-end, no calibration sweeps | P2 |

## 8. How to judge a repo idea for MaxP
Score each idea on: (a) solves a **real registered gap** or a new pain; (b) fits Python 3.11+/MS Agent Framework or Node; (c) respects tenant isolation, approval gateway, cache-safe prompt layout; (d) cost to implement in ≤2 weeks by one dev; (e) license compatibility (Apache/MIT preferred); (f) does **not** violate "no AI keys in filesystem" / "prompt patching banned" / "deny-list is the enforcement".
Then answer explicitly: **is this the best available option for that gap, or is there a cheaper/better one?** Name the alternative you compared against.
