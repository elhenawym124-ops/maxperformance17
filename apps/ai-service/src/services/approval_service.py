from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.repo.approval_repo import APPROVAL_TTL_HOURS, ApprovalRepository
from src.tools.controls import TOOL_BLOCKED_ERROR
from src.tools.names import canonical_tool_name
from src.tools.registry import get_tool

logger = structlog.get_logger(__name__)

# Kept as the public alias; the canonical constant lives in approval_repo so
# service and workflow can never drift again.
DEFAULT_APPROVAL_TTL_HOURS = APPROVAL_TTL_HOURS

# Arabic labels for self-edit approvals — the agent-profile change log shows
# exactly what ran, so an approval without a follow-up execution trace is a bug.
_ACTION_LABELS = {
    "record_learned_rule": "تثبيت قاعدة تشغيلية",
    "manage_agent_skill": "تعديل مهارة الوكيل",
    "update_agent_identity": "تعديل هوية الوكيل",
    "update_agent_instructions": "تعديل ملفات تعليمات الوكيل",
    "update_agent_capabilities": "تعديل قدرات الوكيل",
    "unlock_advanced_tools": "فتح أدوات متقدمة",
}

# Only these argument keys are worth keeping in the audit row (never whole blobs).
_AUDIT_ARG_KEYS = (
    "action",
    "skill_id",
    "name",
    "title",
    "old_name",
    "new_name",
    "rule_title",
    "rule_category",
    "role",
    "agent_role",
)

_AUDIT_RESULT_KEYS = (
    "success",
    "skill_id",
    "skill_name",
    "rule_title",
    "total_rules",
    "name",
    "agent_id",
)


def _approval_agent_id(approval: Any) -> str | None:
    args = getattr(approval, "action_args", None) or {}
    meta = getattr(approval, "approval_metadata", None) or {}
    value = args.get("agent_id") or meta.get("agentId") or meta.get("agent_id")
    return str(value) if value else None


def _execution_audit_metadata(
    approval: Any,
    *,
    result: Any = None,
    error: str | None = None,
) -> dict[str, Any]:
    args = getattr(approval, "action_args", None) or {}
    metadata: dict[str, Any] = {
        "draft_id": getattr(approval, "draft_id", None),
        "action_type": getattr(approval, "action_type", None),
        "agent_id": _approval_agent_id(approval),
        "args": {key: str(args.get(key))[:400] for key in _AUDIT_ARG_KEYS if args.get(key) not in (None, "")},
    }
    if isinstance(result, dict):
        metadata["result"] = {
            key: result.get(key)
            for key in _AUDIT_RESULT_KEYS
            if result.get(key) is not None
        }
    if error:
        metadata["error"] = str(error)[:600]
    return metadata


async def _log_approval_execution(
    approval: Any,
    *,
    company_id: str,
    executed: bool,
    result: Any = None,
    error: str | None = None,
) -> None:
    """Append the execution outcome to activity_logs (best-effort).

    Only self-edit actions are traced here: the agent-profile change log is the
    place where "approved but nothing changed" must be provable, and every other
    approval already has its own domain log (orders, shipping, …).
    """
    try:
        from src.tools.repositories.audit_repository import log_agent_audit_event

        action_type = str(getattr(approval, "action_type", "") or "")
        canonical = canonical_tool_name(action_type)
        if canonical not in _ACTION_LABELS:
            return
        label = _ACTION_LABELS[canonical]
        description = (
            f"تم تنفيذ الإجراء المعتمد «{label}» بنجاح"
            if executed
            else f"فشل تنفيذ الإجراء المعتمد «{label}»"
        )
        if error:
            description = f"{description}: {error[:300]}"
        await log_agent_audit_event(
            company_id=company_id,
            action="AGENT_APPROVAL_EXECUTED" if executed else "AGENT_APPROVAL_EXECUTION_FAILED",
            description=description,
            category="AI_AGENT",
            severity="INFO" if executed else "HIGH",
            metadata=_execution_audit_metadata(approval, result=result, error=error),
            is_success=executed,
        )
    except Exception as exc:  # never block execution because of the audit log
        logger.warning("approval_execution_audit_failed", error=str(exc)[:200])



class ApprovalService:
    """Service layer for the approval lifecycle.

    Responsibilities:
    - Create approval requests (with persistence guaranteed)
    - Approve / reject with atomic status transitions
    - Execute approved actions via the tool registry
    - Mark expired approvals (timeout handling)
    - Dispatch notifications when approvals are created / resolved
    """

    def __init__(
        self,
        session: AsyncSession,
        notification_handler: Any | None = None,
        approval_ttl_hours: int = DEFAULT_APPROVAL_TTL_HOURS,
    ) -> None:
        self._repo = ApprovalRepository(session)
        self._session = session
        self._notification_handler = notification_handler
        self._approval_ttl_hours = approval_ttl_hours

    # ── Create ────────────────────────────────────────────────────────

    async def request_approval(
        self,
        *,
        action_type: str,
        action_args: dict[str, Any],
        company_id: str,
        customer_id: str,
        thread_id: str,
        channel: str = "chat",
        source: str = "system",
        side_effects: str = "write",
        approval_mode: str = "required",
        sdk_approval_id: str | None = None,
        reason: str | None = None,
        input_snapshot: dict[str, Any] | None = None,
        preview_snapshot: dict[str, Any] | None = None,
        continuation: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Create an approval request and persist it.

        This is the single entry point for creating approvals.
        It guarantees persistence regardless of the caller.
        """
        expires_at = datetime.now(UTC) + timedelta(hours=self._approval_ttl_hours)

        import hashlib
        import json as _json
        import uuid as _uuid

        args_digest = hashlib.sha256(
            _json.dumps(action_args or {}, sort_keys=True, default=str).encode("utf-8")
        ).hexdigest()[:8]
        unique_draft_id = f"{company_id}:{thread_id}:{canonical_tool_name(action_type)}:{args_digest}:{_uuid.uuid4().hex[:6]}"

        meta: dict[str, Any] = {}
        if sdk_approval_id:
            meta["sdk_approval_id"] = sdk_approval_id
        if customer_id:
            meta["customer_id"] = customer_id
        if reason:
            meta["reason"] = reason
        if continuation and isinstance(continuation, dict):
            meta["continuation"] = continuation

        approval = await self._repo.create(
            company_id=company_id,
            thread_id=thread_id,
            draft_id=unique_draft_id,
            action_type=action_type,
            action_args=action_args,
            channel=channel,
            source=source,
            side_effects=side_effects,
            approval_mode=approval_mode,
            expires_at=expires_at,
            input_snapshot=input_snapshot,
            preview_snapshot=preview_snapshot,
            metadata=meta or None,
        )

        draft_id = str(approval.draft_id or approval.id or "")

        logger.info(
            "approval requested",
            draft_id=draft_id,
            action_type=action_type,
            company_id=company_id,
        )

        # Dispatch notification (fire-and-forget)
        await self._notify("approval.created", {
            "draft_id": draft_id,
            "action_type": action_type,
            "action_args": action_args,
            "company_id": company_id,
            "thread_id": str(approval.thread_id),
            "expires_at": expires_at.isoformat(),
        })

        return {
            "draft_id": draft_id,
            "status": "pending",
            "expires_at": expires_at.isoformat(),
        }

    # ── Approve / Reject ───────────────────────────────────────────────

    async def approve(
        self,
        draft_id: str,
        *,
        decided_by: str = "merchant",
    ) -> dict[str, Any]:
        """Approve a pending request and execute the action.

        Uses atomic status transition (pending → approved → executing → completed).
        """
        approval = await self._repo.transition_status(
            draft_id=draft_id,
            current_status="pending",
            next_status="approved",
            decided_by=decided_by,
        )
        if not approval:
            # Already approved or not found — try fetching current state
            existing = await self._repo.get_by_draft_id(draft_id)
            if existing and existing.status == "approved":
                return {
                    "draft_id": draft_id,
                    "status": "already_approved",
                    "message": "This approval has already been approved.",
                }
            return {
                "draft_id": draft_id,
                "status": "error",
                "message": f"Approval not found or cannot be approved (current status: {existing.status if existing else 'unknown'}).",
            }

        logger.info("approval approved", draft_id=draft_id, decided_by=decided_by)

        # Dispatch notification
        await self._notify("approval.approved", {
            "draft_id": draft_id,
            "action_type": approval.action_type,
            "company_id": approval.company_id,
            "decided_by": decided_by,
        })

        # Execute the approved action
        result = await self._execute_action(approval)
        return result

    async def reject(
        self,
        draft_id: str,
        *,
        decided_by: str = "merchant",
        reason: str | None = None,
    ) -> dict[str, Any]:
        """Reject a pending approval request."""
        approval = await self._repo.transition_status(
            draft_id=draft_id,
            current_status="pending",
            next_status="rejected",
            decided_by=decided_by,
        )
        if not approval:
            existing = await self._repo.get_by_draft_id(draft_id)
            return {
                "draft_id": draft_id,
                "status": existing.status if existing else "not_found",
                "message": "Approval not found or already resolved.",
            }

        logger.info("approval rejected", draft_id=draft_id, decided_by=decided_by)

        # Update reason if provided
        if reason and approval:
            approval.reason = reason
            await self._session.commit()

        # Dispatch notification
        await self._notify("approval.rejected", {
            "draft_id": draft_id,
            "action_type": approval.action_type,
            "company_id": approval.company_id,
            "decided_by": decided_by,
            "reason": reason,
        })

        return {
            "draft_id": draft_id,
            "status": "rejected",
        }

    # ── Execute ────────────────────────────────────────────────────────

    async def _execute_action(self, approval: Any) -> dict[str, Any]:
        """Execute an approved action via the tool registry."""
        # Atomically transition: approved → executing (preserve decided_by)
        executing = await self._repo.transition_status(
            draft_id=approval.draft_id,
            current_status="approved",
            next_status="executing",
            decided_by=getattr(approval, "decided_by", None),
        )
        if not executing:
            logger.error("could not transition to executing", draft_id=approval.draft_id)
            return {
                "draft_id": approval.draft_id,
                "status": "error",
                "message": "Could not start execution — approval may have been processed already.",
            }

        tool = get_tool(canonical_tool_name(approval.action_type))
        if not tool:
            # Revert to approved so it's not stuck in executing
            await self._repo.update_status(approval.draft_id, status="approved")
            logger.error("tool not found for approved action", action_type=approval.action_type)
            return {
                "draft_id": approval.draft_id,
                "status": "error",
                "message": f"No tool handler found for '{approval.action_type}'.",
            }

        # A0.5 (2026-12-13): execution goes through the ToolGateway so an
        # approval can never bypass the app-entitlement gate the live path
        # enforces. `approved` is re-injected by the gateway from
        # approval_granted — never from stored args.
        if canonical_tool_name(approval.action_type).startswith("mcp_"):
            await self._repo.update_status(approval.draft_id, status="approved")
            logger.warning(
                "approval mcp action not executable",
                action_type=approval.action_type,
                draft_id=approval.draft_id,
            )
            return {
                "draft_id": approval.draft_id,
                "status": "error",
                "message": f"MCP tool '{approval.action_type}' cannot run through approvals.",
            }

        from src.tools.gateway import ToolResultStatus, gateway

        try:
            gateway_result = await gateway.execute(
                approval.action_type,
                approval.company_id,
                input_data=dict(approval.action_args or {}),
                approval_granted=True,
            )
            gateway_status = gateway_result.get("status")

            if gateway_status != ToolResultStatus.SUCCESS:
                terminal = "blocked" if gateway_status == ToolResultStatus.FORBIDDEN else "failed"
                message = str(
                    gateway_result.get("error")
                    or gateway_result.get("message")
                    or "Execution failed."
                )
                if gateway_result.get("code") == TOOL_BLOCKED_ERROR:
                    # Switched off for a fault, not refused: the approval stays open
                    # and can be approved again once the tool is back.
                    terminal = "error"
                    message = "الأداة متوقفة مؤقتًا من فريق المنصة، الطلب لسه مستني موافقتك"
                    await self._repo.update_status(approval.draft_id, status="pending")
                elif gateway_status == ToolResultStatus.FORBIDDEN:
                    from src.tools.app_scope import (
                        APP_INACTIVE_MESSAGE,
                        APP_LOOKUP_UNAVAILABLE_MESSAGE,
                        app_gate_refusal,
                    )

                    if await app_gate_refusal(approval.company_id, approval.action_type) == "unknown":
                        # The activation lookup itself failed — a transient
                        # condition, not a licensing decision. Re-open the draft
                        # instead of burying an action the merchant approved.
                        terminal = "error"
                        message = APP_LOOKUP_UNAVAILABLE_MESSAGE
                        await self._repo.update_status(approval.draft_id, status="pending")
                    else:
                        message = APP_INACTIVE_MESSAGE
                if terminal != "error":
                    await self._repo.update_status(approval.draft_id, status=terminal)
                logger.warning(
                    "approval execution refused by gateway",
                    draft_id=approval.draft_id,
                    gateway_status=str(gateway_status),
                )

                await _log_approval_execution(
                    approval,
                    company_id=approval.company_id,
                    executed=False,
                    error=message,
                )

                await self._notify("approval.execution_failed", {
                    "draft_id": approval.draft_id,
                    "action_type": approval.action_type,
                    "company_id": approval.company_id,
                    "error": message,
                })

                return {
                    "draft_id": approval.draft_id,
                    "status": terminal,
                    "message": message,
                }

            result = gateway_result.get("result")

            # Composite tools catch backend errors and return {"success": False, "error": ...}.
            # Never mark an approval completed or report success when the tool itself failed.
            if isinstance(result, dict) and result.get("success") is False:
                err_msg = str(
                    result.get("error")
                    or result.get("message")
                    or "Execution failed."
                )
                await self._repo.update_status(approval.draft_id, status="failed")
                logger.error(
                    "approval execution tool returned success=false",
                    draft_id=approval.draft_id,
                    action_type=approval.action_type,
                    error=err_msg,
                )
                await _log_approval_execution(
                    approval,
                    company_id=approval.company_id,
                    executed=False,
                    error=err_msg,
                )
                await self._notify("approval.execution_failed", {
                    "draft_id": approval.draft_id,
                    "action_type": approval.action_type,
                    "company_id": approval.company_id,
                    "error": err_msg,
                })
                return {
                    "draft_id": approval.draft_id,
                    "status": "failed",
                    "message": err_msg,
                    "result": result,
                }

            await self._repo.update_status(approval.draft_id, status="completed")
            logger.info("approval executed successfully", draft_id=approval.draft_id)

            # Execution trace: the agent-profile change log reads activity_logs,
            # so an approval without this row looks like it never ran.
            await _log_approval_execution(
                approval,
                company_id=approval.company_id,
                executed=True,
                result=result,
            )

            # Dispatch notification
            await self._notify("approval.executed", {
                "draft_id": approval.draft_id,
                "action_type": approval.action_type,
                "company_id": approval.company_id,
            })

            return {
                "draft_id": approval.draft_id,
                "status": "completed",
                "result": result,
            }
        except Exception as e:
            await self._repo.update_status(approval.draft_id, status="failed")
            logger.error("approval execution failed", draft_id=approval.draft_id, error=str(e))

            await _log_approval_execution(
                approval,
                company_id=approval.company_id,
                executed=False,
                error=str(e),
            )

            await self._notify("approval.execution_failed", {
                "draft_id": approval.draft_id,
                "action_type": approval.action_type,
                "company_id": approval.company_id,
                "error": str(e),
            })

            return {
                "draft_id": approval.draft_id,
                "status": "failed",
                "message": str(e),
            }

    # ── Timeout ────────────────────────────────────────────────────────

    async def expire_stale_approvals(self, company_id: str | None = None) -> int:
        """Mark pending approvals past their expires_at as expired.

        Returns the count of newly expired approvals.
        """
        now = datetime.now(UTC)
        expired_count = 0

        # List all pending approvals for company (or all companies)
        companies = [company_id] if company_id else []
        target_companies = companies or await self._get_all_active_companies()

        for cid in target_companies:
            approvals = await self._repo.list_by_company(cid, status="pending")
            for approval in approvals:
                exp = approval.expires_at
                if exp is not None and exp.tzinfo is None:
                    exp = exp.replace(tzinfo=UTC)
                if exp and exp <= now:
                    await self._repo.transition_status(
                        draft_id=approval.draft_id,
                        current_status="pending",
                        next_status="expired",
                    )
                    expired_count += 1

                    await self._notify("approval.expired", {
                        "draft_id": approval.draft_id,
                        "action_type": approval.action_type,
                        "company_id": approval.company_id,
                    })

        if expired_count:
            logger.info("expired stale approvals", count=expired_count)
        return expired_count

    async def _get_all_active_companies(self) -> list[str]:
        """Get distinct company IDs that have pending approvals."""
        from sqlalchemy import select, distinct
        from src.db.models.approval import Approval

        stmt = (
            select(Approval.company_id)
            .where(Approval.status == "pending")
            .distinct()
        )
        result = await self._session.execute(stmt)
        return [row[0] for row in result.all()]

    # ── Notifications ──────────────────────────────────────────────────

    async def _notify(self, event_type: str, payload: dict[str, Any]) -> None:
        """Dispatch a notification event.

        Currently logs the event. In production, this can be wired to:
        - WebSocket push to merchant dashboard
        - Webhook to external systems
        - Redis pub/sub for real-time updates
        - QueueService for background processing
        """
        logger.info(
            "approval_notification",
            event_type=event_type,
            **payload,
        )

        if self._notification_handler and callable(self._notification_handler):
            try:
                await self._notification_handler(event_type, payload)
            except Exception as exc:
                logger.warning("notification handler failed", event_type=event_type, error=str(exc))

    # ── Query helpers ──────────────────────────────────────────────────

    async def get_approval(self, draft_id: str) -> Any | None:
        """Get an approval by draft ID."""
        return await self._repo.get_by_draft_id(draft_id)

    async def list_approvals(
        self,
        company_id: str,
        status: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Any]:
        """List approvals for a company."""
        return await self._repo.list_by_company(company_id, status, limit, offset)
