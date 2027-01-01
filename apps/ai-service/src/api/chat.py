from __future__ import annotations

import asyncio
import hashlib
import re
import time
import uuid
from contextlib import asynccontextmanager, suppress
from typing import Any, AsyncIterator, Literal

import structlog
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sqlalchemy.exc import IntegrityError

from src.db.models.thread import Thread
from src.db.session import fresh_session, get_session
from src.deps import get_company_id, get_customer_id
from src.i18n import t
from src.services.approval_service import ApprovalService
from src.services import agent_run_registry as run_registry
from src.services.redis_client import redis_client
from src.workflows.orchestration_flow import run_orchestration

logger = structlog.get_logger(__name__)
# SSE keep-alive cadence: proxies (nginx) cut idle streams; a comment frame
# every 15s keeps the pipe open without touching any parser.
CHAT_STREAM_HEARTBEAT_SECONDS = 15
_MAXP_NAMESPACE = uuid.UUID("e4b0113c-411a-4d24-912f-6825a0720448")
_THREAD_LOCK_TTL_SECONDS = 90
_THREAD_LOCK_WAIT_SECONDS = 45.0
_THREAD_LOCK_POLL_SECONDS = 0.1
_local_thread_locks: dict[str, tuple[asyncio.Lock, int]] = {}


@asynccontextmanager
async def _thread_turn_lock(company_id: str, thread_id: str) -> AsyncIterator[None]:
    """Serialize orchestration turns per (company_id, thread_id) to prevent double-text races."""
    key = f"chat_turn:{company_id}:{thread_id}"
    entry = _local_thread_locks.get(key)
    if entry is None:
        lock = asyncio.Lock()
        _local_thread_locks[key] = (lock, 1)
    else:
        lock, refs = entry
        _local_thread_locks[key] = (lock, refs + 1)
    token = uuid.uuid4().hex
    redis_acquired = False
    try:
        async with lock:
            if redis_client.available:
                deadline = time.monotonic() + _THREAD_LOCK_WAIT_SECONDS
                while time.monotonic() < deadline:
                    if await redis_client.acquire_token_lock(key, token, ttl=_THREAD_LOCK_TTL_SECONDS):
                        redis_acquired = True
                        break
                    await asyncio.sleep(_THREAD_LOCK_POLL_SECONDS)
                if not redis_acquired:
                    logger.warning("chat_thread_lock_timeout", thread_id=thread_id, company_id=company_id)
            try:
                yield
            finally:
                if redis_acquired:
                    with suppress(Exception):
                        await asyncio.shield(redis_client.release_token_lock(key, token))
    finally:
        cur = _local_thread_locks.get(key)
        if cur is not None:
            cur_lock, cur_refs = cur
            if cur_refs <= 1:
                _local_thread_locks.pop(key, None)
            else:
                _local_thread_locks[key] = (cur_lock, cur_refs - 1)

def _safe_thread_uuid(tid: str | uuid.UUID | None) -> uuid.UUID:
    if not tid:
        return uuid.uuid4()
    if isinstance(tid, uuid.UUID):
        return tid
    try:
        return uuid.UUID(str(tid))
    except ValueError:
        return uuid.uuid5(_MAXP_NAMESPACE, str(tid))

router = APIRouter()

SAFE_FALLBACK_REPLY = ""
THOUGHT_BLOCK_RE = re.compile(r"<thought\b[^>]*>.*?</thought>\s*", re.IGNORECASE | re.DOTALL)
THOUGHT_TAG_RE = re.compile(r"</?thought\b[^>]*>", re.IGNORECASE)
THINK_BLOCK_RE = re.compile(r"<think\b[^>]*>.*?</think>\s*", re.IGNORECASE | re.DOTALL)
THINK_TAG_RE = re.compile(r"</?think\b[^>]*>", re.IGNORECASE)


class ChatRequest(BaseModel):
    message: str = ""
    thread_id: str | None = None
    channel: str | None = None
    agent_id: str | None = None
    channel_account_id: str | None = None
    memory_context: dict[str, Any] | None = None
    attachments: list[dict[str, Any]] | None = None
    request_id: str | None = None
    # Merchant-side preview (unified inbox "generate reply"): runs the same
    # agent/persona/RAG pipeline but binds no tools and writes no memory, no
    # checkpoints, no approval drafts. The text is a suggestion the merchant
    # may edit before anything reaches the customer.
    dry_run: bool = False
    # Stream resume: replay a dropped run's events from last_event_id onward.
    resume_run_id: str | None = None
    last_event_id: int | None = None

    @model_validator(mode="after")
    def _message_required_unless_resuming(self) -> ChatRequest:
        if not self.resume_run_id and not (self.message or "").strip() and not self.attachments:
            raise ValueError("message is required unless resuming a run")
        return self


class ChatResponse(BaseModel):
    status: Literal["ok", "awaiting_approval", "error", "escalated"]
    thread_id: str
    reply: str | None = None
    draft_id: str | None = None
    tool_calls: list[dict[str, Any]] = []
    response_attachments: list[dict[str, Any]] = []  # Media attachments (e.g. branch landmark images)
    escalation: dict[str, Any] | None = None  # Silent escalation metadata
    request_id: str | None = None
    prompt_hash: str | None = None


def sanitize_model_reply(reply: Any) -> str:
    """Strip internal reasoning markers before returning model output to MaxP."""
    text = str(reply or "").strip()
    if not text:
        return ""

    text = THOUGHT_BLOCK_RE.sub("", text).strip()
    if THOUGHT_TAG_RE.search(text):
        text = THOUGHT_TAG_RE.split(text, maxsplit=1)[0].strip()

    text = THINK_BLOCK_RE.sub("", text).strip()
    if THINK_TAG_RE.search(text):
        text = THINK_TAG_RE.split(text, maxsplit=1)[0].strip()

    # Humanize output: strip markdown asterisks (**bold** / *italic*)
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    text = re.sub(r"(?<!\w)\*([^*]+)\*(?!\w)", r"\1", text)

    # Strip robotic list bullets at line starts
    text = re.sub(r"^\s*[-*•]\s+", "", text, flags=re.MULTILINE)

    # Strip marketing/bot spam emojis
    text = re.sub(r"[💰👇🛍️✨🔥🚀🎯🛒📦]", "", text)

    # Clean multiple consecutive blank lines
    text = re.sub(r"\n{3,}", "\n\n", text).strip()

    return text


async def _handle_approval(
    tool_result: dict[str, Any],
    company_id: str,
    customer_id: str,
    thread_id: str,
    session: AsyncSession,
    channel: str = "chat",
    *,
    original_message: str | None = None,
    agent_id: str | None = None,
    continuation_depth: int = 0,
) -> ChatResponse | None:
    """Process an awaiting_approval tool result through the ApprovalService.

    Returns a ChatResponse if an approval was created, None otherwise.
    """
    if not isinstance(tool_result, dict) or tool_result.get("status") != "awaiting_approval":
        return None

    continuation: dict[str, Any] | None = None
    if original_message and channel.lower() in ("merchant", "dashboard", "admin", "studio", "copilot"):
        continuation = {
            "original_message": original_message[:2000],
            "agent_id": agent_id,
            "channel": channel,
            "customer_id": customer_id,
            "depth": int(continuation_depth),
            "max_depth": 3,
            "dispatched": False,
        }

    svc = ApprovalService(session)
    approval_info = await svc.request_approval(
        action_type=tool_result["action_type"],
        action_args=tool_result["action_args"],
        company_id=tool_result.get("company_id", company_id),
        customer_id=customer_id,
        thread_id=thread_id,
        channel=channel,
        sdk_approval_id=tool_result.get("sdk_approval_id"),
        continuation=continuation,
    )
    return ChatResponse(
        status="awaiting_approval",
        thread_id=thread_id,
        draft_id=approval_info["draft_id"],
        tool_calls=[{
            "tool": tool_result.get("tool", ""),
            "status": "awaiting_approval",
            "action_type": tool_result.get("action_type", ""),
        }],
    )


@router.post("/chat", response_model=ChatResponse)
async def chat(
    body: ChatRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),  # noqa: B008
) -> ChatResponse:
    """Handle a customer chat message."""
    company_id = get_company_id(request)
    customer_id = get_customer_id(request)
    channel = body.channel or "chat"
    prompt_hash = hashlib.sha256((body.message or "").encode("utf-8")).hexdigest()[:12]
    req_id = body.request_id or request.headers.get("x-request-id") or f"req_{uuid.uuid4().hex[:12]}"

    thread = None
    if body.thread_id:
        try:
            thread_uuid = _safe_thread_uuid(body.thread_id)
            stmt = select(Thread).where(
                Thread.id == thread_uuid,
                Thread.company_id == company_id,
            )
            result = await session.execute(stmt)
            thread = result.scalar_one_or_none()
            if not thread:
                # (company_id, customer_id, channel) is unique — the requested
                # thread_id may belong to a superseded conversation while an
                # older thread row for the same customer already exists.
                # Reuse it instead of violating the unique constraint.
                stmt = (
                    select(Thread)
                    .where(
                        Thread.company_id == company_id,
                        Thread.customer_id == customer_id,
                        Thread.channel == channel,
                    )
                    .order_by(Thread.created_at.desc())
                    .limit(1)
                )
                result = await session.execute(stmt)
                thread = result.scalars().first()
        except Exception as exc:
            logger.warning("thread_lookup_failed", error=str(exc))
            await session.rollback()

    if thread is None:
        try:
            stmt = (
                select(Thread)
                .where(
                    Thread.company_id == company_id,
                    Thread.customer_id == customer_id,
                    Thread.channel == channel,
                )
                .order_by(Thread.created_at.desc())
                .limit(1)
            )
            result = await session.execute(stmt)
            thread = result.scalars().first()
        except Exception as exc:
            logger.warning("thread_triple_lookup_failed", error=str(exc))
            await session.rollback()

    if thread is None and not body.dry_run:
        new_thread_id = thread_uuid if body.thread_id else uuid.uuid4()
        try:
            thread = Thread(
                id=new_thread_id,
                company_id=company_id,
                customer_id=customer_id,
                channel=channel,
                status="active",
            )
            session.add(thread)
            await session.commit()
            await session.refresh(thread)
        except IntegrityError:
            # Concurrent creation raced us — roll back the poisoned session
            # and reuse whichever thread won the race.
            await session.rollback()
            try:
                stmt = (
                    select(Thread)
                    .where(
                        Thread.company_id == company_id,
                        Thread.customer_id == customer_id,
                        Thread.channel == channel,
                    )
                    .order_by(Thread.created_at.desc())
                    .limit(1)
                )
                result = await session.execute(stmt)
                thread = result.scalars().first()
            except Exception as exc:
                logger.warning("thread_race_reselect_failed", error=str(exc))
                await session.rollback()
        except Exception as exc:
            logger.warning("thread_create_failed", error=str(exc))
            await session.rollback()

    thread_id = str(thread.id) if thread is not None else str(
        _safe_thread_uuid(body.thread_id or f"{company_id}:{customer_id}:{channel}")
    )
    from src.observability.pii import redact_pii_deep
    logger.info(
        "chat_request_received",
        request_id=req_id,
        session_id=thread_id,
        prompt_hash=prompt_hash,
        message=str(redact_pii_deep((body.message or "")[:80])),
    )

    try:
        from src.context.multimodal import ingest_audio_and_pdf_attachments
        effective_msg, remaining_atts = await ingest_audio_and_pdf_attachments(
            body.message, body.attachments or []
        )
        async with _thread_turn_lock(company_id, thread_id):
            outcome = await run_orchestration(
                message=effective_msg,
                thread_id=thread_id,
                company_id=company_id,
                customer_id=customer_id,
                session=session,
                channel=channel,
                agent_id=body.agent_id,
                channel_account_id=body.channel_account_id,
                memory_context=body.memory_context,
                conversation_id=body.thread_id,
                attachments=remaining_atts,
                dry_run=body.dry_run,
                asking_user_id=request.headers.get("X-Asking-User-Id") or None,
            )

        # Attribute the thread to the agent that answered, so per-agent volume is
        # measured instead of inferred. Best-effort: a failed stamp never costs a reply.
        resolved_agent_id = outcome.get("agent_id") if isinstance(outcome, dict) else None
        if resolved_agent_id and thread is not None and not body.dry_run:
            try:
                meta = dict(thread.metadata_ or {})
                if meta.get("agent_id") != resolved_agent_id:
                    meta["agent_id"] = resolved_agent_id
                    thread.metadata_ = meta
                    await session.commit()
            except Exception:
                logger.warning("thread_agent_stamp_failed", exc_info=True)
                with suppress(Exception):
                    await session.rollback()

        # Paused agent → return a friendly notice instead of an empty reply.
        if outcome.get("paused") and (body.memory_context or {}).get("publicComment"):
            # The notice is for somebody in a chat, never for everybody under a post.
            return ChatResponse(
                status="escalated",
                thread_id=thread_id,
                reply=None,
                escalation={"reason": "agent_paused"},
                request_id=req_id,
                prompt_hash=prompt_hash,
            )
        if outcome.get("paused"):
            reason = outcome.get("reply_hint")
            locale = "ar"
            if reason:
                pause_msg = f"{t('chat.agent_paused', locale=locale)} ({reason})"
            else:
                pause_msg = t("chat.agent_paused", locale=locale)
            return ChatResponse(
                status="ok",
                thread_id=thread_id,
                reply=pause_msg,
                tool_calls=[],
                response_attachments=[],
                request_id=req_id,
                prompt_hash=prompt_hash,
            )

        reply = sanitize_model_reply(outcome.get("reply", ""))
        tool_results = outcome.get("tool_results") or []
        response_attachments = outcome.get("response_attachments") or []

        # Silent Escalation: AI failed, return escalated status with no reply
        if outcome.get("escalation_requested"):
            logger.warning(
                "silent_escalation_triggered",
                thread_id=thread_id,
                reason=outcome.get("escalation_meta", {}).get("reason", "unknown"),
            )
            return ChatResponse(
                status="escalated",
                thread_id=thread_id,
                reply=None,
                escalation=outcome.get("escalation_meta"),
                request_id=req_id,
                prompt_hash=prompt_hash,
            )

        # Build tool_calls summary for the response
        tool_calls = []
        for tr in tool_results:
            if isinstance(tr, dict):
                info = {
                    "tool": tr.get("tool", ""),
                    "status": tr.get("status", ""),
                    "success": tr.get("success", False),
                }
                params = tr.get("params", {})
                if params:
                    # Include params for visibility but redact large values
                    safe_params = {}
                    for k, v in params.items():
                        if isinstance(v, str) and len(v) > 200:
                            safe_params[k] = v[:200] + "..."
                        else:
                            safe_params[k] = v
                    info["params"] = safe_params
                tool_calls.append(info)

        for tr in tool_results:
            if not (isinstance(tr, dict) and tr.get("status") == "awaiting_approval"):
                continue
            async with fresh_session(fallback=session) as approval_session:
                approval_response = await _handle_approval(
                    tr,
                    company_id,
                    customer_id,
                    thread_id,
                    approval_session,
                    channel,
                    original_message=body.message,
                    agent_id=body.agent_id,
                )
            if approval_response:
                approval_response.reply = reply
                return approval_response

        logger.info(
            "chat_response_ready",
            thread_id=thread_id,
            reply_length=len(reply or ""),
            tool_calls=len(tool_calls),
            response_attachments=len(response_attachments),
        )
        return ChatResponse(
            status="ok",
            thread_id=thread_id,
            reply=reply,
            tool_calls=tool_calls,
            response_attachments=response_attachments,
            request_id=req_id,
            prompt_hash=prompt_hash,
        )
    except Exception as e:
        logger.error("chat failed", error=str(e), thread_id=thread_id)
        # Silent Escalation on unhandled exception: never expose AI errors to customer
        return ChatResponse(
            status="escalated",
            thread_id=thread_id,
            reply=None,
            escalation={"reason": f"unhandled_exception: {str(e)}", "channel": channel},
            request_id=req_id,
            prompt_hash=prompt_hash,
        )


@router.post("/chat/stream")
async def chat_stream(
    body: ChatRequest,
    request: Request,
):
    """AG-UI compatible Server-Sent Events (SSE) chat endpoint.

    Runs execute detached from the HTTP connection (agent_run_registry): a
    dropped client no longer kills the turn, every frame carries an ``id:``
    sequence, silence is bridged with ``: ping`` comments, and ``resume_run_id``
    + ``last_event_id`` replay missed events — including runs that finished
    while nobody was listening.

    Emits structured lifecycle events:
      run_started -> tool_call_start/tool_call_end -> text_delta -> approval_required -> run_finished
    """
    import json as _json
    from fastapi.responses import StreamingResponse
    from src.context.multimodal import ingest_audio_and_pdf_attachments

    company_id = get_company_id(request)
    customer_id = getattr(request.state, "customer_id", None) or "anonymous"
    channel = body.channel or "chat"
    thread_uuid = _safe_thread_uuid(body.thread_id or f"{company_id}:{customer_id}:{channel}")
    thread_id = str(thread_uuid)

    def _sse(event_type: str, data: dict, seq: int | None = None) -> str:
        payload = {"type": event_type, "thread_id": thread_id, **data}
        lines = [f"event: {event_type}"]
        if seq is not None:
            lines.append(f"id: {seq}")
        lines.append(f"data: {_json.dumps(payload, ensure_ascii=False, default=str)}")
        return "\n".join(lines) + "\n\n"

    sse_headers = {
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    }

    # --- Resume path: replay missed events, then tail the run live. ---
    if body.resume_run_id:
        handle = await run_registry.resolve_resume(body.resume_run_id, company_id, body.last_event_id or 0)
        if handle.kind == "not_found":

            def _not_found_gen():
                yield _sse("run_not_found", {"resume_run_id": body.resume_run_id})

            return StreamingResponse(_not_found_gen(), media_type="text/event-stream", headers=sse_headers)

        async def _resume_gen():
            yield _sse("run_resumed", {"run_id": body.resume_run_id, "replayed": len(handle.replay)})
            last_sent = body.last_event_id or 0
            for event in handle.replay:
                yield _sse(event.name, event.data, event.seq)
                last_sent = max(last_sent, event.seq)
                if event.name in run_registry.TERMINAL_EVENTS:
                    return
            if handle.finished:
                if handle.final:
                    yield _sse("run_finished", handle.final)
                return
            run = handle.run
            if run is not None:
                # Same-process live run: subscribe first (no gap), flush by seq.
                queue = run_registry.subscribe(run)
                getter = asyncio.ensure_future(queue.get())
                try:
                    while True:
                        done, _ = await asyncio.wait({getter}, timeout=CHAT_STREAM_HEARTBEAT_SECONDS)
                        if not done:
                            for event in run.events:
                                if event.seq > last_sent:
                                    yield _sse(event.name, event.data, event.seq)
                                    last_sent = event.seq
                                    if event.name in run_registry.TERMINAL_EVENTS:
                                        return
                            yield ": ping\n\n"
                            continue
                        item = getter.result()
                        getter = asyncio.ensure_future(queue.get())
                        if item is None:
                            for event in run.events:
                                if event.seq > last_sent and event.name not in run_registry.TERMINAL_EVENTS:
                                    yield _sse(event.name, event.data, event.seq)
                                    last_sent = event.seq
                            if run.final and not any(
                                e.name in run_registry.TERMINAL_EVENTS for e in run.events
                            ):
                                yield _sse("run_finished", run.final)
                            return
                        if item.seq > last_sent:
                            last_sent = item.seq
                            yield _sse(item.name, item.data, item.seq)
                finally:
                    getter.cancel()
                    run_registry.unsubscribe(run, queue)
            else:
                # Redis-mirrored run executing in another worker.
                async for event in run_registry.tail_redis(body.resume_run_id, handle.last_entry_id or "$"):
                    if event is None:
                        yield ": ping\n\n"
                        continue
                    yield _sse(event.name, event.data, event.seq)
                    if event.name in run_registry.TERMINAL_EVENTS:
                        return

        return StreamingResponse(_resume_gen(), media_type="text/event-stream", headers=sse_headers)

    # --- New-run path: execute detached, record every event, stream live. ---
    run_state = await run_registry.create_run(company_id, thread_id, body.agent_id)

    def _redact_preview(raw_args: Any) -> dict[str, Any]:
        if not isinstance(raw_args, dict):
            return {}
        safe: dict[str, Any] = {}
        for k, v in list(raw_args.items())[:6]:
            key = str(k)
            if any(tok in key.lower() for tok in ("pass", "secret", "token", "key", "phone")):
                safe[key] = "••••"
            else:
                safe[key] = str(v)[:90]
        return safe

    async def _execute() -> None:
        def _publish(name: str, data: dict) -> None:
            run_registry.publish(run_state, name, data)

        try:
            _publish("run_started", {
                "run_id": run_state.run_id,
                "channel": channel,
                "agent_id": body.agent_id,
            })
            effective_msg, remaining_atts = await ingest_audio_and_pdf_attachments(
                body.message, body.attachments or []
            )
            is_merchant_stream = channel.lower() in ("merchant", "dashboard", "admin", "studio", "copilot")
            async with fresh_session() as stream_session:
                outcome = await run_orchestration(
                    message=effective_msg,
                    thread_id=thread_id,
                    company_id=company_id,
                    customer_id=customer_id,
                    session=stream_session,
                    is_merchant=is_merchant_stream,
                    channel=channel,
                    agent_id=body.agent_id,
                    memory_context=body.memory_context,
                    conversation_id=body.thread_id,
                    attachments=remaining_atts,
                    dry_run=body.dry_run,
                )
            tool_results = outcome.get("tool_results") or []
            for idx, tr in enumerate(tool_results):
                t_name = str(tr.get("tool") or tr.get("action_type") or f"tool_{idx}")
                call_id = str(tr.get("call_id") or f"call_{idx}")
                args_preview = _redact_preview(tr.get("args") or tr.get("action_args") or {})
                _publish("tool_call_start", {
                    "call_id": call_id,
                    "tool": t_name,
                    "index": idx,
                    "args_preview": args_preview,
                })
                raw_out = tr.get("summary") or tr.get("result") or tr.get("output") or ""
                result_summary = str(raw_out)[:180] if raw_out else ""
                todo_plan = (
                    tr.get("result", {}).get("plan")
                    if t_name == "manage_todo" and isinstance(tr.get("result"), dict) and "plan" in tr.get("result", {})
                    else None
                )
                clarify_batch = (
                    tr.get("result", {}).get("clarify_batch")
                    if t_name == "ask_clarify_batch" and isinstance(tr.get("result"), dict) and isinstance(tr.get("result", {}).get("clarify_batch"), dict)
                    else None
                )
                _publish("tool_call_end", {
                    "call_id": call_id,
                    "tool": t_name,
                    "index": idx,
                    "status": tr.get("status", "success"),
                    "duration_ms": tr.get("duration_ms"),
                    "result_summary": result_summary,
                    **({"todo_plan": todo_plan} if todo_plan is not None else {}),
                    **({"clarify_batch": clarify_batch} if clarify_batch is not None else {}),
                })
                if tr.get("status") == "awaiting_approval":
                    async with fresh_session() as approval_session:
                        approval_resp = await _handle_approval(
                            tr,
                            company_id,
                            customer_id,
                            thread_id,
                            approval_session,
                            channel,
                            original_message=body.message,
                            agent_id=body.agent_id,
                        )
                    if approval_resp:
                        _publish("approval_required", {
                            "draft_id": approval_resp.draft_id,
                            "action_type": approval_resp.action_type,
                            "action_args": approval_resp.action_args,
                        })

            reply = sanitize_model_reply(outcome.get("reply") or "")
            # Stream incremental text chunks for responsive UI rendering
            chunk_size = 48
            for pos in range(0, len(reply), chunk_size):
                _publish("text_delta", {"delta": reply[pos : pos + chunk_size]})

            frame = {
                "reply": reply,
                "status": "escalated" if outcome.get("escalation_requested") else "ok",
                "tool_calls": tool_results,
                "response_attachments": outcome.get("response_attachments") or [],
            }
            _publish("run_finished", frame)
            await run_registry.finish_run(run_state, "finished", frame)
        except Exception as exc:
            logger.error("chat_stream_failed", error=str(exc), thread_id=thread_id)
            frame = {"error": "stream_execution_failed"}
            _publish("run_error", frame)
            await run_registry.finish_run(run_state, "error", frame)
        finally:
            run_registry.close(run_state)

    async def _event_generator():
        run_registry.spawn(_execute())
        queue = run_registry.subscribe(run_state)
        getter = asyncio.ensure_future(queue.get())
        try:
            while True:
                done, _ = await asyncio.wait({getter}, timeout=CHAT_STREAM_HEARTBEAT_SECONDS)
                if not done:
                    yield ": ping\n\n"
                    continue
                item = getter.result()
                getter = asyncio.ensure_future(queue.get())
                if item is None:
                    return
                yield _sse(item.name, item.data, item.seq)
        except GeneratorExit:
            # Client dropped mid-run: the task keeps executing; resume covers the rest.
            raise
        finally:
            getter.cancel()
            run_registry.unsubscribe(run_state, queue)

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers=sse_headers,
    )
