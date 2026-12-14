# Agent Chat Stream Transaction Recovery Fix (2026-12-14)

## Root Cause
During long multi-turn tool calls in `POST /admin/agents/chat/stream` (e.g., an agent calling `read_agent_instructions` + live tools + multiple `update_agent_instructions` approval proposals over 30-40s), the SQLAlchemy session opened before `agent.process_task` became invalidated (`Can't reconnect until invalid transaction is rolled back`, SQLAlchemy `8s2b`). Persisting approval drafts right after `process_task` then crashed the stream and returned `"تعذر توليد رد من الوكيل — أعد المحاولة."`.

Additionally, `validate_reply.py` imported `is_customer_channel` from `src.pipeline.action_narration` (where it does not exist) instead of using the already-imported `is_customer_channel` from `src.pipeline.identity_sanitizer`.

## Changes
- `apps/ai-service/src/api/admin/agents.py`:
  - Roll back any open read-only transaction before `agent.process_task(...)` and before persisting `awaiting_tools` approval drafts.
  - Scope `chat_with_agent_stream` generator `_gen()` to its own `async_session()` with safe `finally: close()` instead of holding FastAPI's request-scoped `SessionDep` across SSE streaming.
- `apps/ai-service/src/pipeline/stages/validate_reply.py`: fixed `is_customer_channel` import in action-narration guard.
- `apps/ai-service/tests/test_agent_chat_tx_recovery.py`: added regression tests.
