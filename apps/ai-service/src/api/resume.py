from __future__ import annotations

from typing import Any, Literal

import structlog
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.session import get_session
from src.deps import get_company_id
from src.i18n import t
from src.services.approval_service import ApprovalService
from src.workflows.approval import (
    create_sdk_approval_response,
    resume_sdk_approval_workflow,
)

logger = structlog.get_logger(__name__)
router = APIRouter()


class ResumeRequest(BaseModel):
    thread_id: str | None = None
    draft_id: str
    approved: bool
    reason: str | None = None
    decided_by: str | None = None
    auto_continue: bool = True
    # For a tool request only: lend it to the conversation, or add it for good.
    duration: Literal["task", "always"] | None = None


class ResumeResponse(BaseModel):
    status: Literal["ok", "error"]
    reply: str
    thread_id: str
    action_type: str | None = None
    result_summary: str | None = None
    # Some of the approved items were done and some were refused; result_summary says which.
    partial: bool = False
    # Ad drafts an approval created, so the chat can offer to publish them.
    drafts: list[dict[str, Any]] | None = None
    # Post-approval continuation fields when multi-step tasks auto-resume.
    continuation_reply: str | None = None
    continuation_tool_calls: list[dict[str, Any]] | None = None
    next_draft_id: str | None = None


async def _run_post_approval_continuation(
    *,
    approval: Any,
    action_type: str | None,
    result_summary: str | None,
    thread_id: str,
    session: AsyncSession,
) -> dict[str, Any] | None:
    """Automatically resume remaining steps of a multi-step merchant task after approval.

    Bounded by `max_depth` (default 3) and marked `dispatched=True` in approval metadata
    so an approval can never trigger infinite continuation loops. Failures are non-fatal
    so the executed approval itself is always reported cleanly.
    """
    meta = getattr(approval, "approval_metadata", None) or {}
    cont = meta.get("continuation") if isinstance(meta, dict) else None
    if not isinstance(cont, dict):
        return None
    if cont.get("dispatched"):
        return None
    original_message = str(cont.get("original_message") or "").strip()
    if not original_message:
        return None
    depth = int(cont.get("depth") or 0)
    max_depth = min(int(cont.get("max_depth") or 3), 5)
    if depth >= max_depth:
        logger.info("post_approval_continuation_max_depth", draft_id=approval.draft_id, depth=depth)
        return None

    # Mark dispatched before invoking orchestration to guarantee at-most-once execution.
    try:
        updated_meta = dict(meta)
        updated_meta["continuation"] = {**cont, "dispatched": True}
        approval.approval_metadata = updated_meta
        await session.commit()
    except Exception:
        pass

    channel = str(cont.get("channel") or "merchant")
    customer_id = str(cont.get("customer_id") or meta.get("customer_id") or "merchant")
    agent_id = cont.get("agent_id")
    company_id = str(approval.company_id)

    followup_prompt = (
        f"[استئناف تلقائي بعد موافقة المالك — خطوة {depth + 1}/{max_depth}]\n"
        f"الطلب الأصلي: {original_message}\n"
        f"الخطوة التي تم اعتمادها وتنفيذها للتو: {action_type or 'action'}\n"
        f"نتيجة التنفيذ المؤكدة: {result_summary or 'تم التنفيذ بنجاح'}\n\n"
        "التعليمات: لا تكرر الخطوة المنفذة أعلاه. إذا كانت هناك خطوات متبقية في الطلب الأصلي، نفّذها الآن حتى الاكتمال. "
        "وإذا اكتملت كل الخطوات، قدّم ملخصاً واضحاً ومختصراً لما تم تنفيذه."
    )

    try:
        from src.api.chat import _handle_approval, sanitize_model_reply
        from src.workflows.orchestration_flow import run_orchestration

        outcome = await run_orchestration(
            message=followup_prompt,
            thread_id=thread_id,
            company_id=company_id,
            customer_id=customer_id,
            session=session,
            is_merchant=channel.lower() in (
                "merchant",
                "dashboard",
                "admin",
                "studio",
                "copilot",
                "desktop",
                "agent_studio",
                "agent-studio",
                "whatsapp_admin",
                "telegram_admin",
            ),
            channel=channel,
            agent_id=agent_id,
        )
        tool_results = outcome.get("tool_results") or []
        next_draft_id: str | None = None
        for tr in tool_results:
            if isinstance(tr, dict) and tr.get("status") == "awaiting_approval":
                next_resp = await _handle_approval(
                    tr,
                    company_id,
                    customer_id,
                    thread_id,
                    session,
                    channel,
                    original_message=original_message,
                    agent_id=agent_id,
                    continuation_depth=depth + 1,
                )
                if next_resp and next_resp.draft_id:
                    next_draft_id = next_resp.draft_id
                    break
        reply_text = sanitize_model_reply(str(outcome.get("reply") or ""))
        return {
            "reply": reply_text or None,
            "tool_calls": tool_results or None,
            "next_draft_id": next_draft_id,
        }
    except Exception as exc:
        logger.warning(
            "post_approval_continuation_failed",
            draft_id=getattr(approval, "draft_id", None),
            error=str(exc)[:200],
        )
        return None


def _created_drafts(approve_result: dict[str, Any]) -> list[dict[str, Any]] | None:
    result = approve_result.get("result")
    drafts = result.get("drafts") if isinstance(result, dict) else None
    return drafts if isinstance(drafts, list) and drafts else None


def _execution_result_summary(action_type: str | None, approve_result: dict[str, Any]) -> str | None:
    """Human-readable summary of an executed approval, for session mirroring."""
    if approve_result.get("status") != "completed":
        return str(approve_result.get("message") or "")[:500] or None

    result = approve_result.get("result")
    if not isinstance(result, dict):
        return None

    if result.get("message"):
        # A bulk change names every item it touched.
        return str(result["message"])[: 4000 if "partial" in result else 500]

    try:
        from src.tools.names import canonical_tool_name
        from src.tools.registry import get_tool

        tool = get_tool(canonical_tool_name(action_type)) if action_type else None
        formatter = getattr(tool, "format_result", None)
        if callable(formatter):
            formatted = formatter(result)
            if formatted:
                return str(formatted)[:500]
    except Exception as exc:
        logger.warning("approval result formatting failed", error=str(exc))
    return None


@router.post("/resume", response_model=ResumeResponse)
async def resume(
    body: ResumeRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),  # noqa: B008
) -> ResumeResponse:
    """Resume a paused workflow with an approval decision.

    Uses ApprovalService for persistence and execution,
    with SDK workflow resume as a fallback for checkpointed workflows.
    """
    company_id = get_company_id(request)
    svc = ApprovalService(session)

    approval = await svc.get_approval(body.draft_id)

    if not approval:
        raise HTTPException(status_code=404, detail=f"Draft {body.draft_id} not found")

    if approval.company_id != company_id:
        raise HTTPException(status_code=403, detail="Cross-tenant access denied")

    # Expired guard: a pending draft past its expires_at can no longer be acted on.
    if str(approval.status or "") == "pending" and approval.expires_at is not None:
        from datetime import UTC as _UTC, datetime as _datetime

        _expires = approval.expires_at
        if isinstance(_expires, _datetime):
            if _expires.tzinfo is None:
                _expires = _expires.replace(tzinfo=_UTC)
            if _expires <= _datetime.now(_UTC):
                from src.db.repo.approval_repo import ApprovalRepository as _ApprovalRepo

                await _ApprovalRepo(session).transition_status(
                    draft_id=body.draft_id,
                    current_status="pending",
                    next_status="expired",
                )
                raise HTTPException(
                    status_code=410,
                    detail="انتهت صلاحية مسودة الموافقة (7 أيام) — اطلب الإجراء من جديد وسيتم إنشاء مسودة حالية",
                )

    resolved_thread_id = body.thread_id or str(approval.thread_id)
    action_type = str(getattr(approval, "action_type", "") or "") or None

    if body.approved:
        if (
            body.duration
            and str(approval.status or "") == "pending"
            and action_type == "update_agent_capabilities"
            and (approval.action_args or {}).get("duration")
        ):
            approval.action_args = {**approval.action_args, "duration": body.duration}
            await session.commit()
        result = await svc.approve(
            draft_id=body.draft_id,
            decided_by=body.decided_by or "merchant",
        )

        # Try SDK workflow resume first (for checkpointed agent workflows).
        # "error" = nothing executed (transient); "blocked" = the entitlement
        # gate refused the action terminally — neither has anything to resume.
        if result.get("status") not in ("error", "blocked"):
            try:
                sdk_response = await create_sdk_approval_response(
                    draft_id=body.draft_id,
                    approved=True,
                    session=session,
                )
                logger.info(
                    "sdk approval response created",
                    draft_id=body.draft_id,
                    sdk_approval_id=getattr(sdk_response, "id", None),
                    approved=True,
                )

                sdk_result = await resume_sdk_approval_workflow(
                    draft_id=body.draft_id,
                    approved=True,
                    thread_id=resolved_thread_id,
                    customer_id=str(getattr(approval, "customer_id", "") or ""),
                    session=session,
                    is_merchant=False,
                )
                if sdk_result is not None:
                    logger.info("sdk approval workflow resumed", draft_id=body.draft_id)
            except Exception as exc:
                logger.warning(
                    "sdk approval workflow resume failed; approval already executed via service",
                    draft_id=body.draft_id,
                    error=str(exc),
                )

        if result.get("status") == "completed":
            summary = _execution_result_summary(action_type, result)
            cont_result = None
            if body.auto_continue:
                cont_result = await _run_post_approval_continuation(
                    approval=approval,
                    action_type=action_type,
                    result_summary=summary,
                    thread_id=resolved_thread_id,
                    session=session,
                )
            final_reply = (cont_result or {}).get("reply") or t("approval.executed", locale="ar")
            return ResumeResponse(
                status="ok",
                reply=final_reply,
                thread_id=resolved_thread_id,
                action_type=action_type,
                result_summary=summary,
                partial=isinstance(result.get("result"), dict) and bool(result["result"].get("partial")),
                drafts=_created_drafts(result),
                continuation_reply=(cont_result or {}).get("reply"),
                continuation_tool_calls=(cont_result or {}).get("tool_calls"),
                next_draft_id=(cont_result or {}).get("next_draft_id"),
            )
        elif result.get("status") == "already_approved":
            return ResumeResponse(
                status="ok",
                reply=t("approval.executed", locale="ar"),
                thread_id=resolved_thread_id,
                action_type=action_type,
                result_summary=_execution_result_summary(action_type, result),
            )
        else:
            return ResumeResponse(
                status="error",
                reply=t("approval.execution_failed", locale="ar"),
                thread_id=resolved_thread_id,
                action_type=action_type,
                result_summary=str(result.get("message") or "")[:4000 if action_type == "facebook_ad_bulk_action" else 500] or None,
            )
    else:
        await svc.reject(
            draft_id=body.draft_id,
            decided_by=body.decided_by or "merchant",
            reason=body.reason,
        )

        try:
            await create_sdk_approval_response(
                draft_id=body.draft_id,
                approved=False,
                session=session,
            )
            await resume_sdk_approval_workflow(
                draft_id=body.draft_id,
                approved=False,
                thread_id=resolved_thread_id,
                customer_id=str(getattr(approval, "customer_id", "") or ""),
                session=session,
                is_merchant=False,
            )
        except Exception as exc:
            logger.warning(
                "sdk approval rejection resume failed",
                draft_id=body.draft_id,
                error=str(exc),
            )

        return ResumeResponse(
            status="ok",
            reply=t("approval.rejected", locale="ar"),
            thread_id=resolved_thread_id,
            action_type=action_type,
        )
