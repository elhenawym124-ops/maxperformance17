from __future__ import annotations

import asyncio
import hashlib
import json
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import structlog
from agent_framework import Content, WorkflowCheckpoint
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import get_settings
from src.db.repo.approval_repo import APPROVAL_TTL_HOURS, ApprovalRepository
from src.pipeline.agent_scope import asking_user, asking_user_scope
from src.pipeline.context import PipelineContext
from src.pipeline.sdk_workflow import execute_pipeline_workflow
from src.tools.names import canonical_tool_name
from src.workflows.postgres_checkpoint import PostgresCheckpointStorage

logger = structlog.get_logger(__name__)
PIPELINE_WORKFLOW_NAME = "maxp-orchestration-pipeline"

# Pending-approval lifetime: the canonical constant is imported from
# approval_repo (A0.5 unification) — 24h everywhere; the old 7d drift let
# sensitive write drafts linger a week.

# Fields that vary between retries of the SAME business intent (actor identity,
# session/bookkeeping ids, timestamps). Excluded from the dedup fingerprint so a
# merchant asking twice for the same action reuses the pending draft instead of
# stacking identical copies (the Sep-2026 incident: 6 duplicate freeShippingBar
# drafts from one request because each attempt carried a different user_id).
_VOLATILE_ARG_KEYS = {
    "user_id",
    "customer_id",
    "thread_id",
    "session_id",
    "conversation_id",
    "company_id",
    "channel",
    "source",
    "draft_id",
    "request_id",
    "message_id",
    "attempt",
    "attempts",
    "nonce",
    "approved",
    "_db_session",
}


def _strip_volatile_args(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            key: _strip_volatile_args(item)
            for key, item in value.items()
            if key not in _VOLATILE_ARG_KEYS and not key.endswith(("_at", "_timestamp", "_time"))
        }
    if isinstance(value, list):
        return [_strip_volatile_args(item) for item in value]
    return value


def _stable_fingerprint(*, company_id: str, action_type: str, action_args: dict[str, Any]) -> str:
    intent = _strip_volatile_args(action_args or {})
    if action_type == "update_agent_capabilities" and intent.get("duration"):
        # A tool is lent to one conversation, so each has its own card; the agent wording its reason anew does not add one.
        intent = {**intent, "lent_to": action_args.get("thread_id"), "reason": None}
    payload = json.dumps(
        intent,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]
    return f"{company_id}:{action_type}:{digest}"


def _fire_created_notification(
    *,
    draft_id: str,
    action_type: str,
    action_args: dict[str, Any],
    company_id: str,
    thread_id: str,
    expires_at: str,
    agent_id: str | None = None,
) -> None:
    """Fire-and-forget: tell the Node backend so it can WhatsApp the merchant.

    Never blocks or fails draft creation — the notification is best-effort.
    """

    async def _post() -> None:
        # From the settings, never os.getenv: on the server both live only in the .env file.
        settings = get_settings()
        base = settings.maxp_api_url.rstrip("/")
        token = settings.maxp_service_token
        if not base or not token:
            logger.warning("approval_notification_backend_not_configured", draft_id=draft_id)
            return
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                await client.post(
                    f"{base}/api/v1/agent/approvals/internal/notify",
                    json={
                        "draftId": draft_id,
                        "actionType": action_type,
                        "actionArgs": action_args,
                        "threadId": thread_id,
                        "expiresAt": expires_at,
                        # Without it a trust policy saved for one agent never matches.
                        **({"agentId": agent_id} if agent_id else {}),
                    },
                    headers={
                        "Authorization": f"Bearer {token}",
                        "X-Company-Id": company_id,
                        "Content-Type": "application/json",
                    },
                )
        except Exception as exc:
            logger.warning("approval created notification failed", draft_id=draft_id, error=str(exc))

    try:
        loop = asyncio.get_running_loop()
        loop.create_task(_post())
    except RuntimeError:
        logger.debug("approval created notification skipped: no running loop", draft_id=draft_id)


def _request_key(
    *,
    company_id: str,
    thread_id: str,
    action_type: str,
    action_args: dict[str, Any],
) -> str:
    payload = json.dumps(action_args, sort_keys=True, separators=(",", ":"), default=str)
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]
    return f"{company_id}:{thread_id}:{action_type}:{digest}"


async def create_approval_draft(
    action_type: str,
    action_args: dict[str, Any],
    company_id: str,
    customer_id: str,
    thread_id: str,
    session: AsyncSession,
    sdk_approval_id: str | None = None,
    channel: str = "chat",
    agent_id: str | None = None,
    notify: bool = True,
) -> dict[str, Any]:
    """Create an approval draft in ai.approvals directly.

    Args:
        action_type: e.g. 'discount.create', 'order.cancel'
        action_args: arguments for the action
        company_id: tenant ID
        customer_id: customer ID
        thread_id: conversation thread ID
        session: DB session
        notify: False keeps the draft away from the created hook, where a trust policy may approve it unattended

    Returns:
        Dict with draft_id and status
    """
    repo = ApprovalRepository(session)
    request_key = _request_key(
        company_id=company_id,
        thread_id=thread_id,
        action_type=action_type,
        action_args=action_args,
    )

    # Idempotency: an identical pending request (same company/thread/action/args)
    # re-surfaces the existing draft instead of crashing on the unique key.
    existing = await repo.get_by_request_key(request_key)
    if existing is not None and str(existing.status or "") == "pending":
        return {"draft_id": str(existing.draft_id or existing.id or ""), "status": "pending"}
    if existing is not None:
        # Same action was already resolved (approved/rejected/executed) — the
        # merchant may legitimately ask again, so mint a fresh unique key.
        import uuid as _uuid

        request_key = f"{request_key}:{_uuid.uuid4().hex[:8]}"

    # Cross-thread dedup: the same business intent already pending → reuse that
    # draft instead of stacking an identical copy from a retried/parallel turn.
    fingerprint = _stable_fingerprint(
        company_id=company_id,
        action_type=action_type,
        action_args=action_args,
    )
    pending_twin = await repo.find_pending_by_fingerprint(company_id=company_id, fingerprint=fingerprint)
    if pending_twin is not None:
        twin_draft_id = str(pending_twin.draft_id or pending_twin.id or "")
        logger.info(
            "approval deduped by fingerprint",
            action_type=action_type,
            company_id=company_id,
            existing_draft_id=twin_draft_id,
        )
        return {"draft_id": twin_draft_id, "status": "pending"}

    # Supersede older pending campaign draft approvals in the same thread so
    # revising a draft across consecutive turns never stacks duplicate draft sets.
    if action_type == "facebook_ad_create_full_draft" and hasattr(repo, "supersede_pending_in_thread"):
        try:
            await repo.supersede_pending_in_thread(
                company_id=company_id,
                thread_id=thread_id,
                action_type=action_type,
            )
        except Exception as sup_err:
            logger.warning("supersede_pending_in_thread_failed", error=str(sup_err)[:200])

    expires_at = datetime.now(UTC) + timedelta(hours=APPROVAL_TTL_HOURS)
    metadata: dict[str, Any] = {"fingerprint": fingerprint}
    asker = asking_user()
    if asker and asker[0]:
        metadata["asking_user_id"] = asker[0]
    if sdk_approval_id:
        metadata["sdk_approval_id"] = sdk_approval_id
    if agent_id:
        metadata["agentId"] = str(agent_id)
    elif action_args and (action_args.get("agent_id") or action_args.get("agentId")):
        metadata["agentId"] = str(action_args.get("agent_id") or action_args.get("agentId"))

    approval = await repo.create(
        company_id=company_id,
        thread_id=thread_id,
        draft_id=request_key,
        request_key=request_key,
        action_type=action_type,
        action_args=action_args,
        channel=channel,
        expires_at=expires_at,
        metadata=metadata,
    )
    draft_id = str(approval.draft_id or approval.id or "")

    if notify:
        _fire_created_notification(
            draft_id=draft_id,
            action_type=action_type,
            action_args=action_args,
            company_id=company_id,
            thread_id=thread_id,
            expires_at=expires_at.isoformat(),
            agent_id=metadata.get("agentId"),
        )

    return {"draft_id": draft_id, "status": "pending", "expires_at": expires_at.isoformat()}


async def create_sdk_approval_response(
    draft_id: str,
    approved: bool,
    session: AsyncSession,
) -> Content:
    """Build an agent-framework approval response from a saved MaxP approval."""
    repo = ApprovalRepository(session)
    approval = await repo.get_by_draft_id(draft_id)

    if not approval:
        msg = f"Approval not found for draft {draft_id}"
        raise ValueError(msg)

    metadata = approval.approval_metadata or {}
    approval_id = metadata.get("sdk_approval_id") or approval.draft_id
    function_call = Content.from_function_call(
        call_id=str(approval_id),
        name=approval.action_type,
        arguments=approval.action_args,
    )
    return Content.from_function_approval_response(
        approved=approved,
        id=str(approval_id),
        function_call=function_call,
    )


def _content_ids(content: Any) -> set[str]:
    ids: set[str] = set()
    for attr in ("id", "call_id"):
        value = getattr(content, attr, None)
        if value:
            ids.add(str(value))

    function_call = getattr(content, "function_call", None)
    if function_call is not None:
        ids.update(_content_ids(function_call))

    additional = getattr(content, "additional_properties", None) or {}
    if isinstance(additional, dict):
        for key in ("request_id", "id", "call_id"):
            value = additional.get(key)
            if value:
                ids.add(str(value))

    return ids


def find_pending_sdk_approval_request_id(
    checkpoint: WorkflowCheckpoint,
    sdk_approval_id: str | None,
) -> str | None:
    """Map a MaxP saved SDK approval id to the SDK workflow request id."""
    if not sdk_approval_id:
        return None

    expected = str(sdk_approval_id)
    for request_id, event in checkpoint.pending_request_info_events.items():
        if str(request_id) == expected:
            return str(request_id)
        if expected in _content_ids(getattr(event, "data", None)):
            return str(request_id)
    return None


async def resume_sdk_approval_workflow(
    *,
    draft_id: str,
    approved: bool,
    thread_id: str,
    customer_id: str,
    session: AsyncSession,
    is_merchant: bool = False,
) -> PipelineContext | None:
    """Resume a paused SDK workflow from a saved approval, when SDK state exists."""
    repo = ApprovalRepository(session)
    approval = await repo.get_by_draft_id(draft_id)
    if not approval:
        return None

    metadata = approval.approval_metadata or {}
    sdk_approval_id = metadata.get("sdk_approval_id")
    if not sdk_approval_id:
        return None

    storage = PostgresCheckpointStorage(session)
    storage.default_thread_id = thread_id
    checkpoint = await storage.get_latest(
        workflow_name=PIPELINE_WORKFLOW_NAME,
        thread_id=thread_id,
    )
    if checkpoint is None:
        return None

    request_id = find_pending_sdk_approval_request_id(checkpoint, str(sdk_approval_id))
    if request_id is None:
        return None

    sdk_response = await create_sdk_approval_response(
        draft_id=draft_id,
        approved=approved,
        session=session,
    )

    from src.pipeline.stages.skills_pipeline import process_with_skills
    from src.pipeline.stages.validate_reply import validate_reply

    context = PipelineContext(
        message="",
        thread_id=thread_id,
        company_id=approval.company_id,
        customer_id=customer_id,
        channel="merchant" if is_merchant else "chat",
    )

    return await execute_pipeline_workflow(
        context,
        [
            process_with_skills,
            validate_reply,
        ],
        checkpoint_storage=storage,
        restore_checkpoint_id=checkpoint.checkpoint_id,
        responses={request_id: sdk_response},
    )


async def execute_approved_action(
    draft_id: str,
    session: AsyncSession,
) -> dict[str, Any]:
    """Execute an approved action via the Python tool registry directly.

    Args:
        draft_id: The draft ID to execute
        session: DB session

    Returns:
        Execution result
    """
    repo = ApprovalRepository(session)

    # 1. Atomically try to transition from 'approved' to 'executing'
    approval = await repo.transition_status(
        draft_id=draft_id,
        current_status="approved",
        next_status="executing"
    )
    if approval:
        transitioned_status = getattr(approval, "status", "executing")
        if transitioned_status == "approved":
            approval.status = "executing"
        elif transitioned_status != "executing":
            approval = None

    if not approval:
        # If it failed, it means it's either not 'approved' or already being executed/completed
        actual_approval = await repo.get_by_draft_id(draft_id)
        if not actual_approval:
             msg = f"Approval not found for draft {draft_id}"
             raise ValueError(msg)

        msg = f"Approval {draft_id} is not approved (current: {actual_approval.status})"
        raise ValueError(msg)

    if canonical_tool_name(approval.action_type).startswith("mcp_"):
        await repo.update_status(draft_id, status="approved")
        msg = f"MCP tool '{approval.action_type}' cannot run through approvals"
        raise ValueError(msg)

    from src.tools.gateway import ToolResultStatus, gateway

    # A0.5 (2026-12-13): the gateway re-checks app entitlements before
    # execution and injects `approved` from the trusted grant — an approval
    # never bypasses the licensing gate, and company_id comes from the
    # verified approval row, not stored args.
    meta = getattr(approval, "approval_metadata", None) or {}
    actor_user_id = str(getattr(approval, "decided_by", None) or "").strip()
    if actor_user_id.lower() in {"", "merchant", "system", "admin", "anonymous"}:
        actor_user_id = str(meta.get("asking_user_id") or "").strip()
    with asking_user_scope(actor_user_id or None, approval.company_id):
        gateway_result = await gateway.execute(
            approval.action_type,
            approval.company_id,
            input_data=dict(approval.action_args or {}),
            approval_granted=True,
        )
    gateway_status = gateway_result.get("status")

    if gateway_status == ToolResultStatus.SUCCESS:
        tool_result = gateway_result.get("result")
        # Composite tools catch backend errors and return {"success": False, "error": ...};
        # never mark an approval completed when the tool itself reported failure.
        if isinstance(tool_result, dict) and tool_result.get("success") is False:
            err_msg = str(
                tool_result.get("error")
                or tool_result.get("message")
                or "Tool reported failure."
            )
            await repo.update_status(draft_id, status="failed")
            logger.error(
                "approval execution tool returned success=false",
                draft_id=draft_id,
                action_type=approval.action_type,
                error=err_msg,
            )
            raise ValueError(err_msg)
        # 2. Successfully completed
        await repo.update_status(draft_id, status="completed")
        return tool_result

    message = str(
        gateway_result.get("error")
        or gateway_result.get("message")
        or "Execution failed."
    )
    terminal = "blocked" if gateway_status == ToolResultStatus.FORBIDDEN else "failed"
    if gateway_status == ToolResultStatus.FORBIDDEN:
        from src.tools.app_scope import (
            APP_INACTIVE_MESSAGE,
            APP_LOOKUP_UNAVAILABLE_MESSAGE,
            app_gate_refusal,
        )

        if await app_gate_refusal(approval.company_id, approval.action_type) == "unknown":
            # Transient lookup failure: re-open the draft so the merchant can
            # approve again once the activation lookup is back.
            await repo.update_status(draft_id, status="pending")
            raise ValueError(APP_LOOKUP_UNAVAILABLE_MESSAGE)
        message = APP_INACTIVE_MESSAGE
    await repo.update_status(draft_id, status=terminal)
    logger.error(
        "approval execution refused by gateway",
        draft_id=draft_id,
        gateway_status=str(gateway_status),
        error=message,
    )
    raise ValueError(message)
