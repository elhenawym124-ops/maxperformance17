"""Unified platform support escalation tool for ALL agents in owner/training chat."""
from __future__ import annotations

from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.pipeline.agent_scope import current_agent_id, current_agent_role
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)


class ReportPlatformRequestInput(BaseModel):
    category: Literal["bug", "missing_feature", "integration_issue", "config_help"] = Field(
        default="missing_feature",
        description=(
            "Type of platform issue: 'bug' (platform/tool malfunction), "
            "'missing_feature' (capability or workflow missing from MaxP), "
            "'integration_issue' (external channel/carrier/provider integration gap), "
            "or 'config_help' (unclear platform setup)."
        ),
    )
    title: str = Field(
        description="Short, clear Arabic or English title summarizing the platform request or problem (max 200 chars)."
    )
    user_goal: str = Field(
        description="What the store owner/merchant wanted to accomplish in plain words (without customer PII)."
    )
    summary: str = Field(
        description="Detailed technical/operational summary of the obstacle, missing capability, or failure."
    )
    failed_tool: str | None = Field(
        default=None,
        description="Optional name of the platform tool that failed or lacked the required capability.",
    )
    error_excerpt: str | None = Field(
        default=None,
        description="Optional sanitized error message or failure trace (no customer phones, emails, or tokens).",
    )
    severity: Literal["low", "medium", "high", "critical"] = Field(
        default="medium",
        description="Impact severity on the merchant's workflow.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (platform-injected)")
    agent_id: str | None = Field(default=None, description="Reporting agent ID (platform-injected)")
    agent_role: str | None = Field(default=None, description="Reporting agent role (platform-injected)")
    agent_name: str | None = Field(default=None, description="Reporting agent display name (platform-injected)")
    thread_id: str | None = Field(default=None, description="Training/chat thread ID (platform-injected)")
    requested_by: str | None = Field(default=None, description="Authenticated merchant user ID (platform-injected)")
    approved: bool = Field(default=False, description="Whether owner approval was granted")


async def report_platform_request(input_data: ReportPlatformRequestInput) -> dict[str, Any]:
    """Escalate a platform bug or missing capability from owner training chat to the MaxP Super Admin team."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    title = (input_data.title or "").strip()
    user_goal = (input_data.user_goal or "").strip()
    summary = (input_data.summary or "").strip()
    if not title or not summary:
        return {"success": False, "error": "title and summary are required"}

    agent_id = str(input_data.agent_id or current_agent_id() or "").strip() or None
    agent_role = str(input_data.agent_role or current_agent_role() or "").strip() or None
    agent_name = str(input_data.agent_name or "").strip() or None

    if not input_data.approved:
        return {
            "status": "awaiting_approval",
            "action_type": "report_platform_request",
            "action_args": {
                "company_id": company_id,
                "category": input_data.category,
                "severity": input_data.severity,
                "title": title[:240],
                "user_goal": user_goal or title,
                "summary": summary,
                "failed_tool": input_data.failed_tool,
                "error_excerpt": input_data.error_excerpt,
                "agent_id": agent_id,
                "agent_role": agent_role,
                "agent_name": agent_name,
                "thread_id": input_data.thread_id,
                "requested_by": input_data.requested_by,
                "approved": True,
            },
            "company_id": company_id,
            "message": (
                f"طلب رفع الموضوع «{title[:80]}» لفريق منصة MaxP جاهز وبانتظار موافقتك. "
                "اضغط اعتماد لإرساله وتقييمه فوراً."
            ),
        }

    from src.db import session as db_session
    from src.services.platform_escalation_service import create_or_merge_escalation

    if db_session.async_session is None:
        await db_session.init_db()
    if db_session.async_session is None:
        return {"success": False, "error": "Database session unavailable"}

    async with db_session.async_session() as sess:
        outcome = await create_or_merge_escalation(
            sess,
            company_id=company_id,
            category=input_data.category,
            severity=input_data.severity,
            title=title,
            user_goal=user_goal or title,
            summary=summary,
            failed_tool=input_data.failed_tool,
            error_excerpt=input_data.error_excerpt,
            agent_id=agent_id,
            agent_role=agent_role,
            agent_name=agent_name,
            thread_id=input_data.thread_id,
            requested_by=input_data.requested_by,
            run_triage=True,
            triage_timeout_seconds=10.0,
        )

    if outcome.get("rate_limited"):
        limit = outcome.get("limit", 15)
        return {
            "success": False,
            "rate_limited": True,
            "error": (
                f"تم الوصول للحد اليومي لرفع البلاغات ({limit} بلاغ خلال 24 ساعة). "
                "يرجى متابعة البلاغات المفتوحة أولاً."
            ),
        }

    esc = outcome["escalation"]
    esc_id = esc["id"]
    status = esc["status"]
    verdict = esc.get("ai_triage_verdict")
    platform_reply = (esc.get("platform_reply") or "").strip()

    if outcome.get("deduplicated"):
        msg = f"هذا الطلب مسجل مسبقاً لدى فريق منصة MaxP برقم ({esc_id}) وتم تسجيل تكراره لرفع الأولوية."
    elif status == "answered" and platform_reply:
        msg = f"تم تقييم الطلب (#{esc_id}) بواسطة فريق المنصة الذكي والرد جاهز:\n{platform_reply}"
    elif status == "confirmed_for_devs":
        msg = (
            f"تم تأكيد الطلب/المشكلة (#{esc_id}) من فريق المنصة وتحويله لفريق المطورين للمتابعة"
            + (f" — {platform_reply}" if platform_reply else ".")
        )
    else:
        msg = f"تم رفع الطلب (#{esc_id}) لفريق منصة MaxP بنجاح، وسيتم إبلاغك هنا فور مراجعته والرد عليه."

    return {
        "success": True,
        "escalation_id": esc_id,
        "status": status,
        "ai_triage_verdict": verdict,
        "deduplicated": bool(outcome.get("deduplicated")),
        "platform_reply": platform_reply or None,
        "message": msg,
    }


def _format_report_platform_request(result: dict[str, Any]) -> str:
    if result.get("status") == "awaiting_approval":
        return str(result.get("message") or "طلب الرفع للمنصة بانتظار موافقة المالك.")
    if not result.get("success"):
        return f"تعذر إرسال الطلب للمنصة: {result.get('error', 'خطأ غير معروف')}"
    return str(result.get("message") or "تم رفع الطلب لفريق منصة MaxP بنجاح.")


report_platform_request_tool = FunctionTool(
    name="report_platform_request",
    description=(
        "Escalate a MaxP platform bug, tool malfunction, or missing platform capability/integration "
        "from the store owner's training/studio chat to the MaxP Super Admin Triage Agent and engineering team. "
        "Requires merchant approval before sending; never use in customer-facing chats or for missing store data."
    ),
    func=report_platform_request,
    input_model=ReportPlatformRequestInput,
    format_result=_format_report_platform_request,
    facts=ToolFacts("رفع طلب للمنصة", "approval", only=("training",), always_ask=True),
)

__all_tools__ = [report_platform_request_tool]
