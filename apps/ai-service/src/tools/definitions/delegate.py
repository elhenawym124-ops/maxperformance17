from __future__ import annotations

import contextvars
import time
from typing import Any

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

logger = structlog.get_logger(__name__)

# Prevents infinite delegation loops (A -> B -> A) and runaway nesting depth.
MAX_DELEGATION_DEPTH = 2
_DELEGATION_CHAIN: contextvars.ContextVar[tuple[str, ...]] = contextvars.ContextVar(
    "maxp_delegation_chain",
    default=(),
)


class DelegateTaskInput(BaseModel):
    target_role: str = Field(
        description="Specialist agent role to delegate the sub-task to (e.g. 'INVENTORY', 'COMPETITOR', 'SALES', 'SUPPORT', 'MEDIA_BUYER')"
    )
    task_goal: str = Field(
        description="Clear, actionable question or sub-task to execute (e.g. 'افحص المخزون المتاح لكوتشي Dash مقاسات 41-45', 'استخرج أسعار سنيكرز المنافسين في السوق')"
    )
    delegator_role: str | None = Field(
        default=None,
        description="Role or title of the delegating agent (e.g. 'المساعد التنفيذي', 'مدير المتجر')",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    agent_role: str | None = Field(default=None, description="Authoritative caller role (auto-injected)")


async def delegate_task(input_data: DelegateTaskInput) -> dict[str, Any]:
    """Governed Subagent Delegation with loop & depth protection.

    Delegates a focused sub-task to an actively hired specialist agent in the same
    company and returns a concise briefing to the parent agent.
    """
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "status": "DELEGATION_FAILED", "action": "HANDLE_LOCALLY", "error": "company_id is required"}

    from src.services.agent_manager_service import ROLE_ALIASES, get_agent_manager_service

    raw_target = (input_data.target_role or "").strip()
    target_role = ROLE_ALIASES.get(raw_target, ROLE_ALIASES.get(raw_target.upper(), raw_target.upper()))
    if not target_role:
        return {"success": False, "status": "DELEGATION_FAILED", "action": "HANDLE_LOCALLY", "error": "target_role is required"}

    caller_role = (input_data.agent_role or "").strip().upper()
    current_chain = _DELEGATION_CHAIN.get()
    effective_chain = current_chain if current_chain else ((caller_role,) if caller_role else ())

    # Guard 1: Prevent self-delegation and A -> B -> A cycles
    if target_role in effective_chain:
        logger.warning(
            "delegation_loop_blocked",
            company_id=company_id,
            chain=effective_chain,
            target_role=target_role,
        )
        return {
            "success": False,
            "status": "DELEGATION_FAILED",
            "code": "DELEGATION_LOOP_BLOCKED",
            "action": "HANDLE_LOCALLY",
            "target_role": target_role,
            "error": f"تم منع حلقة تفويض مكررة إلى الدور ({target_role}).",
            "instructions": "ممنوع التفويض لنفسك أو لوكيل في نفس سلسلة الطلب الحالية. نفّذ المهمة محلياً مباشرة بأدواتك المتاحة.",
        }

    # Guard 2: Enforce max delegation depth (hops beyond root caller)
    current_depth = max(0, len(effective_chain) - 1) if caller_role else len(current_chain)
    if current_depth >= MAX_DELEGATION_DEPTH:
        logger.warning(
            "delegation_max_depth_blocked",
            company_id=company_id,
            chain=effective_chain,
            target_role=target_role,
            max_depth=MAX_DELEGATION_DEPTH,
        )
        return {
            "success": False,
            "status": "DELEGATION_FAILED",
            "code": "MAX_DELEGATION_DEPTH_EXCEEDED",
            "action": "HANDLE_LOCALLY",
            "target_role": target_role,
            "error": f"تم الوصول للحد الأقصى لعمق التفويض ({MAX_DELEGATION_DEPTH}).",
            "instructions": "لا يمكن تفويض المهمة لمستوى أعمق. نفّذ المطلوب محلياً أو أعد تقريراً واضحاً بالبيانات المتاحة لديك.",
        }

    token = _DELEGATION_CHAIN.set((*effective_chain, target_role))
    try:
        manager = get_agent_manager_service()

        import uuid
        task_token = uuid.uuid4().hex[:8]
        thread_id = f"subtask_{target_role.lower()}_{time.time_ns()}_{task_token}"
        delegator_title = (input_data.delegator_role or caller_role or "المساعد التنفيذي").strip()
        message = f"[مهمة مفوضة من {delegator_title}]\nالهدف المطلوب تنفيذه بدقة: {input_data.task_goal}"

        result = await manager.run_agent_task(
            company_id=company_id,
            message=message,
            role=target_role,
            thread_id=thread_id,
        )

        if not result.get("success"):
            err = result.get("error", "فشل تشغيل الوكيل المتخصص")
            code = result.get("code", "DELEGATION_FAILED")
            not_hired_hint = (
                " يمكنك استخدام agent_directory(action='catalog') لمعرفة تفاصيل هذا الوكيل في متجر MaxP واقتراح تعيينه للتاجر إذا احتاج."
                if code == "AGENT_NOT_HIRED"
                else ""
            )
            return {
                "success": False,
                "status": "DELEGATION_FAILED",
                "code": code,
                "action": "HANDLE_LOCALLY",
                "target_role": target_role,
                "error": err,
                "instructions": (
                    f"الوكيل المتخصص ({target_role}) غير معيّن أو غير متاح حالياً ({err}). "
                    f"نفّذ المهمة محلياً بالأدوات المتوفرة لديك واستخرج الأرقام الحقيقية مباشرة دون اختراع.{not_hired_hint}"
                ),
            }

        return {
            "success": True,
            "status": "success",
            "target_role": target_role,
            "agent_name": result.get("agent_name", target_role),
            "task_goal": input_data.task_goal,
            "briefing": result.get("reply", ""),
        }
    except Exception as exc:
        logger.error("delegate_task execution error", error=str(exc))
        return {
            "success": False,
            "status": "DELEGATION_FAILED",
            "action": "HANDLE_LOCALLY",
            "target_role": target_role,
            "error": str(exc),
            "instructions": (
                f"تعذر التفويض للوكيل ({target_role}). "
                "يجب تنفيذ المهمة محليًا بالأدوات المتوفرة لديك واستخراج الأرقام الحقيقية مباشرة دون اختراع."
            ),
        }
    finally:
        _DELEGATION_CHAIN.reset(token)


def _format_delegate_task(result: dict) -> str:
    if not result.get("success"):
        return (
            f"تعذر تفويض المهمة لوكيل [{result.get('target_role', '')}]: {result.get('error', 'غير متاح')}.\n"
            f"الإجراء: مطلوب التنفيذ محليًا فورًا ({result.get('action', 'HANDLE_LOCALLY')}) باستخدام أدواتك المتاحة وإظهار الأرقام الفعلية للتاجر."
        )

    role = result.get("target_role", "")
    agent_name = result.get("agent_name", role)
    briefing = result.get("briefing", "").strip()
    return f"تقرير موجز من الوكيل المتخصص [{agent_name} - {role}]:\n{briefing}"


delegate_task_tool = FunctionTool(
    name="delegate_task",
    description=(
        "Delegate a focused sub-task or information request to an actively HIRED specialist agent "
        "(check <company_team> or agent_directory(action='team') first) and receive a concise briefing."
    ),
    func=delegate_task,
    input_model=DelegateTaskInput,
    format_result=_format_delegate_task,
)

__all_tools__ = [
    delegate_task_tool,
]
