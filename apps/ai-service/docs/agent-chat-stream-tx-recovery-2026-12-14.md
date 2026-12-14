# Agent Chat Stream Transaction Recovery & DB Session Isolation (2026-12-14)

## Root Causes
1. **SQLAlchemy `8s2b` (`Can't reconnect until invalid transaction is rolled back`):**
   During long multi-turn tool calls in `POST /admin/agents/chat/stream` and `POST /chat/stream` (30–60s LLM runs + tool loops), a request-scoped `SessionDep` held open across the run became invalidated by idle/pool disconnects. Subsequent writes (approval drafts, checkpoints, shipping runs) then crashed the stream and returned `"تعذر توليد رد من الوكيل — أعد المحاولة."`.
2. **`MultipleResultsFound` (`Multiple rows were found when one or none was required`):**
   - `agents.py::_load_chat_agent` queried `AgentTemplate` by `role` with `scalar_one_or_none()`, crashing whenever multiple templates shared a role (e.g. `SALES_REP`, `CEO`).
   - `agents.py::_ensure_approval_thread_id` and `chat.py` thread lookups queried `(company_id, customer_id, channel)` with `scalar_one_or_none()`.
   - `model_resolver.py` queried `GlobalAiConfig` with `scalar_one_or_none()`.
3. **Broken import in `validate_reply.py`:**
   `is_customer_channel` was imported from `src.pipeline.action_narration` instead of `src.pipeline.identity_sanitizer`.
4. **Dead Google Embedding Key (`HTTP 401 ACCOUNT_STATE_INVALID`):**
   Production key `cmu6f17nf0000jug3x3oubrp4` (`priority=0`) failed embedding calls; deactivated in `public.ai_keys` so the verified active key `cmos7nszb000yjupwzkk6bhv3` handles requests cleanly.

## Architectural Changes
- `apps/ai-service/src/db/session.py`:
  - Added `fresh_session(fallback=None)` async context manager that opens an isolated short-lived `AsyncSession` with rollback-on-error and `finally: close()`, falling back cleanly in unit tests when `async_session is None`.
- `apps/ai-service/src/api/admin/agents.py`:
  - Removed `SessionDep` from `chat_with_agent_stream`; stream generator runs inside `fresh_session()`.
  - Isolated post-LLM approval draft persistence (`_ensure_approval_thread_id`, `create_approval_draft`) and `_record_shipping_agent_run` inside `fresh_session(fallback=session)`.
  - Replaced `scalar_one_or_none()` with ordered `.limit(1)` + `.scalars().first()` in `_load_chat_agent` (`AgentTemplate.role`) and `_ensure_approval_thread_id`.
- `apps/ai-service/src/api/chat.py`:
  - Removed `Depends(get_session)` from `chat_stream`; orchestration and each `_handle_approval` run in isolated `fresh_session()` scopes.
  - Wrapped `_handle_approval` in `chat` and `merchant_chat` with `fresh_session(fallback=session)`.
  - Replaced `scalar_one_or_none()` on `(company_id, customer_id, channel)` `Thread` lookups with ordered `.limit(1)` + `.scalars().first()`.
- `apps/ai-service/src/workflows/postgres_checkpoint.py`:
  - Wrapped `PostgresCheckpointStorage.save()` inside `fresh_session(fallback=self._session)` so checkpoint writes never share or poison a caller's transaction.
- `apps/ai-service/src/services/model_resolver.py`:
  - Hardened `GlobalAiConfig` lookup with `.limit(1)` + `.scalars().first()`.
- `apps/ai-service/src/pipeline/stages/validate_reply.py`:
  - Fixed `is_customer_channel` import in action-narration guard.
- `apps/ai-service/tests/test_agent_chat_tx_recovery.py`:
  - Added regression tests covering `fresh_session`, streaming endpoint signatures, `MultipleResultsFound` resistance, and checkpoint session isolation.
