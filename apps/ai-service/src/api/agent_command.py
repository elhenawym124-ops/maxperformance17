"""Merchant command addressed to an agent, scoped to one conversation.

The inbox can already *judge* a conversation (``agent_review.py``) but it cannot
ask the agent to **do** something on a specific thread. This endpoint is that
missing path: the merchant's instruction runs through the normal orchestration
pipeline with the conversation id attached, so the agent sees the real
transcript and every write tool still goes through the approval gate exactly
like a live customer turn.
"""

from __future__ import annotations

import uuid
from typing import Any

import structlog
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.repo.agent_repo import AgentRepository
from src.db.session import get_session
from src.deps import get_company_id
from src.services.approval_service import ApprovalService

logger = structlog.get_logger(__name__)
router = APIRouter()


async def _run_orchestration(**kwargs: Any) -> dict[str, Any]:
    """Indirection so tests can stub the pipeline without importing it."""
    from src.workflows.orchestration_flow import run_orchestration

    return await run_orchestration(**kwargs)



# Roles that own record/order writes and may act on a merchant instruction.
# Order matters: the first matching ACTIVE agent is picked.
COMMAND_AGENT_ROLES: tuple[str, ...] = (
    "ORDER",
    "ORDER_CONFIRMATION",
    "SALES",
    "SALES_REP",
    "STORE_MANAGER",
    "SMART_SELLER",
)


class ConversationCommandRequest(BaseModel):
    conversation_id: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=2, max_length=2000)
    customer_id: str = Field(default="merchant_admin", max_length=120)
    channel: str = Field(default="merchant", max_length=32)
    agent_id: str | None = Field(default=None, max_length=120)


async def _resolve_command_agent_id(
    company_id: str,
    session: AsyncSession,
    requested: str | None,
) -> str | None:
    """Pick the agent that can actually execute a merchant instruction."""
    if requested:
        return requested

    try:
        agents = await AgentRepository(session).list_active_agents(company_id)
    except Exception as exc:  # noqa: BLE001 — resolution is best-effort
        logger.warning("command_agent_lookup_failed", company_id=company_id, error=str(exc))
        return None

    ranked = {role: index for index, role in enumerate(COMMAND_AGENT_ROLES)}
    candidates = [
        agent for agent in agents if str(getattr(agent, "role", "")).upper() in ranked
    ]
    if not candidates:
        return None
    candidates.sort(key=lambda agent: ranked[str(agent.role).upper()])
    return str(candidates[0].id)


def _serialize_tool_calls(tool_results: list[Any]) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []
    for result in tool_results:
        if not isinstance(result, dict):
            continue
        calls.append(
            {
                "tool": result.get("tool", ""),
                "status": result.get("status", ""),
                "success": bool(result.get("success", False)),
            }
        )
    return calls


@router.post("/agents/command")
async def conversation_command(
    body: ConversationCommandRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),  # noqa: B008
) -> dict[str, Any]:
    """Run a merchant instruction against one conversation's transcript."""
    company_id = get_company_id(request)
    agent_id = await _resolve_command_agent_id(company_id, session, body.agent_id)
    # Fresh thread per command: the pipeline resumes cached state on repeated
    # identical messages, and a merchant re-issuing "سجّل الأوردر" after a
    # failure must actually re-run. Conversation context comes from
    # conversation_id, which the pipeline loads from the messages table.
    thread_id = f"command:{body.conversation_id}:{uuid.uuid4().hex[:12]}"

    try:
        outcome = await _run_orchestration(
            message=body.message,
            thread_id=thread_id,
            company_id=company_id,
            customer_id=body.customer_id,
            session=session,
            is_merchant=True,
            channel=body.channel,
            agent_id=agent_id,
            conversation_id=body.conversation_id,
        )
    except Exception as exc:  # noqa: BLE001 — never leak tracebacks to the inbox
        logger.error("conversation_command_failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "COMMAND_FAILED"}

    tool_results = outcome.get("tool_results") or []
    reply = str(outcome.get("reply") or "").strip()

    if outcome.get("paused"):
        return {
            "success": False,
            "status": "paused",
            "error": "AGENT_PAUSED",
            "reply_hint": outcome.get("reply_hint"),
            "agent_id": agent_id,
        }

    if outcome.get("escalation_requested"):
        return {
            "success": False,
            "status": "escalated",
            "error": "NO_AGENT_ASSIGNED",
            "escalation": outcome.get("escalation_meta") or {},
            "agent_id": agent_id,
        }

    for result in tool_results:
        if not isinstance(result, dict) or result.get("status") != "awaiting_approval":
            continue
        try:
            approval = await ApprovalService(session).request_approval(
                action_type=result["action_type"],
                action_args=result["action_args"],
                company_id=result.get("company_id", company_id),
                customer_id=body.customer_id,
                thread_id=thread_id,
                channel=body.channel,
                sdk_approval_id=result.get("sdk_approval_id"),
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("conversation_command_approval_failed", error=str(exc))
            return {
                "success": False,
                "status": "approval_failed",
                "error": "APPROVAL_FAILED",
                "reply": reply,
                "tool_calls": _serialize_tool_calls(tool_results),
                "agent_id": agent_id,
            }
        return {
            "success": True,
            "status": "awaiting_approval",
            "reply": reply,
            "draft_id": approval.get("draft_id"),
            "action_type": result.get("action_type", ""),
            "tool_calls": _serialize_tool_calls(tool_results),
            "agent_id": agent_id,
        }

    return {
        "success": True,
        "status": "ok",
        "reply": reply,
        "draft_id": None,
        "tool_calls": _serialize_tool_calls(tool_results),
        "agent_id": agent_id,
    }
