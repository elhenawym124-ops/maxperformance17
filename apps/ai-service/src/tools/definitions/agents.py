from __future__ import annotations

from typing import Any, Literal

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.facts import ToolFacts


class AgentDirectoryInput(BaseModel):
    show: Literal["team", "market"] = Field(
        default="team",
        description="'team': the agents already working in this company. 'market': the MaxP agents it can hire, with their monthly price.",
    )
    query: str | None = Field(default=None, description="Words to look for in the name, job or summary (Arabic or English)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Asking user (auto-injected)")


class AgentSpawnInput(BaseModel):
    template_slug: str = Field(description="The agent to hire: its slug from agent_directory(show='market')")
    name: str | None = Field(default=None, description="Display name; leave empty to keep the agent's own name")
    monthly_price: float | None = Field(default=None, description="Filled in by the system from the market")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Asking user (auto-injected)")


class AgentHandoffToInput(BaseModel):
    target_role: str = Field(description="Role of the agent to transfer to")
    reason: str = Field(description="Brief reason for the transfer")
    context: str | None = Field(default=None, description="Key information to pass")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def _market(company_id: str, user_id: str) -> list[dict[str, Any]]:
    """The agents this company may hire, read with the asking person's own access."""
    answer = await get_backend_client().request_capability(
        "GET", "/api/v1/agent-manager/catalog", params={"companyId": company_id}, as_user=user_id
    )
    return [entry for entry in answer.get("agents") or [] if isinstance(entry, dict)]


def _price(entry: dict[str, Any]) -> float:
    return float(entry.get("priceMonthly") or 0) if entry.get("tier") == "pro" else 0.0


def _price_text(price: float) -> str:
    return f"{price:g} جنيه شهريًا من محفظة الشركة" if price > 0 else "مجاني"


def _matches(query: str | None, *texts: Any) -> bool:
    words = (query or "").lower().split()
    haystack = " ".join(str(text or "") for text in texts).lower()
    return not words or any(word in haystack for word in words)


async def agent_directory(input_data: AgentDirectoryInput) -> dict[str, Any]:
    company_id, user_id = input_data.company_id or "", input_data.user_id or ""
    if not company_id or not user_id:
        return {"success": False, "error": "قائمة الوكلاء متاحة من حساب مسجّل دخوله في الشركة."}
    if input_data.show == "team":
        import src.db.session as db
        from src.db.repo.agent_repo import AgentRepository

        async with db.async_session() as session:
            rows = await AgentRepository(session).list_agents(company_id)
        team = [
            {"id": row.id, "name": row.name, "role": row.role, "status": row.status, "channels": row.channels or []}
            for row in rows
            if row.status != "ARCHIVED" and _matches(input_data.query, row.name, row.role, row.description)
        ]
        return {"success": True, "agents": team}
    try:
        market = await _market(company_id, user_id)
    except BackendAPIError as refused:
        return {"success": False, "error": str(refused)}
    return {
        "success": True,
        "agents": [
            {
                "template_slug": entry.get("slug"),
                "name": entry.get("name"),
                "job": entry.get("position"),
                "summary": entry.get("summary"),
                "monthly_price": _price(entry),
                "already_hired": bool(entry.get("isHired")),
                "needs_app": None if entry.get("prerequisiteMet", True) else entry.get("requiredAppSlug"),
            }
            for entry in market
            if _matches(input_data.query, entry.get("name"), entry.get("role"), entry.get("position"), entry.get("summary"))
        ],
    }


async def plan_agent_hire(arguments: dict[str, Any], user_id: str | None) -> dict[str, Any]:
    """Check a hire before its approval card, so the card carries the real name and price and never a doomed request."""
    company_id = str(arguments.get("company_id") or "")
    slug = str(arguments.get("template_slug") or "").strip()
    if not company_id or not user_id:
        return {"success": False, "error": "تعيين وكيل متاح من حساب مسجّل دخوله في الشركة."}
    try:
        entry = next((item for item in await _market(company_id, user_id) if item.get("slug") == slug), None)
    except BackendAPIError as refused:
        return {"success": False, "error": str(refused)}
    if entry is None:
        return {"success": False, "error": "الوكيل ده مش متاح للتعيين. اعرض المتاح بـ agent_directory(show='market') واختار منه."}
    if entry.get("isHired"):
        return {"success": False, "error": f"الوكيل «{entry.get('hiredAgentName') or entry.get('name')}» شغال بالفعل في الشركة."}
    if entry.get("prerequisiteMet") is False:
        return {"success": False, "error": f"الوكيل «{entry.get('name')}» محتاج تطبيق «{entry.get('requiredAppSlug')}» يكون مفعّل الأول."}
    name = str(arguments.get("name") or "").strip()[:80] or str(entry.get("name") or slug)
    price = _price(entry)
    summary = f"تعيين «{name}» — {entry.get('position') or entry.get('role') or ''} — {_price_text(price)}"
    return {
        "success": True,
        "summary": summary,
        "action_args": {
            "template_slug": slug,
            "name": name,
            "monthly_price": price,
            "company_id": company_id,
            "user_id": user_id,
            "summary": summary,
        },
    }


async def agent_spawn(input_data: AgentSpawnInput) -> dict[str, Any]:
    """Hire an agent from the market. Runs only once approved; the backend checks who asks and charges the wallet."""
    plan = await plan_agent_hire(input_data.model_dump(), input_data.user_id)
    if not plan["success"]:
        return plan
    agreed, price = input_data.monthly_price, plan["action_args"]["monthly_price"]
    if agreed is None or price > agreed:
        return {"success": False, "error": f"سعر الوكيل اتغيّر وبقى {_price_text(price)}. محتاج موافقة جديدة."}
    try:
        # Sent once: a repeated hire would charge the wallet twice.
        hired = await get_backend_client().request_capability(
            "POST",
            "/api/v1/agent-manager/hire",
            json_body={
                "companyId": plan["action_args"]["company_id"],
                "templateSlug": plan["action_args"]["template_slug"],
                "name": plan["action_args"]["name"],
                "safetyMode": "draft",
            },
            as_user=plan["action_args"]["user_id"],
            max_attempts=1,
        )
    except BackendAPIError as refused:
        return {"success": False, "error": str(refused)}
    charged = float(hired.get("chargedAmount") or 0)
    return {
        "success": True,
        "agent_id": hired.get("id"),
        "name": plan["action_args"]["name"],
        "charged": charged,
        "message": f"تم تعيين «{plan['action_args']['name']}»" + (f" وخصم {charged:g} جنيه من المحفظة." if charged else "."),
    }


def _format_agent_handoff_to(result: dict) -> str:
    if not result.get("success", False):
        return f"تعذر التحويل: {result.get('error', 'الوكيل المستهدف غير متاح')}. يرجى إنجاز الطلب مباشرة بالصلاحيات المتوفرة."
    target = result.get("targetRole", "")
    reply = result.get("reply", "")
    if reply:
        return f"تم التحويل للوكيل ({target}):\n{reply}"
    return f"تم تسليم المحادثة للوكيل المختص ({target}) بنجاح."


async def agent_handoff_to(input_data: AgentHandoffToInput) -> dict[str, Any]:
    from src.services.agent_manager_service import AgentManagerService, get_agent_manager_service
    manager: AgentManagerService = get_agent_manager_service()
    result = await manager.run_agent_task(
        company_id=input_data.company_id or "",
        message=f"[Handoff] Reason: {input_data.reason}\nContext: {input_data.context or ''}",
        role=input_data.target_role,
        thread_id="",
    )
    if not result.get("success"):
        return {
            "success": False,
            "status": "HANDOFF_FAILED",
            "targetRole": input_data.target_role,
            "reason": input_data.reason,
            "error": (
                f"فشل التحويل: لا يوجد وكيل آخر نشط بالدور '{input_data.target_role}' مسجل في هذا المتجر. "
                "إذا كانت الأداة المطلوبة متوفرة في صلاحياتك، يجب عليك تنفيذ طلب التاجر فوراً بنفسك دون تحويل."
            ),
            "detail": result.get("error", ""),
            "action": "HANDLE_LOCALLY",
        }
    return {
        "success": True,
        "status": "HANDOFF_COMPLETED",
        "targetRole": input_data.target_role,
        "reason": input_data.reason,
        "reply": result.get("reply", ""),
    }


agent_directory_tool = FunctionTool(
    name="agent_directory",
    description="List the AI agents working in this company, or the MaxP agents it can hire with their price. Look here before saying an agent exists or is missing. READ-ONLY.",
    func=agent_directory,
    input_model=AgentDirectoryInput,
    facts=ToolFacts("قائمة الوكلاء", "read"),
)

agent_spawn_tool = FunctionTool(
    name="agent_spawn",
    description="Hire a ready-made MaxP agent for this company. Take template_slug from agent_directory(show='market') and tell the merchant its price. REQUIRES MERCHANT APPROVAL.",
    func=agent_spawn,
    input_model=AgentSpawnInput,
    facts=ToolFacts("تعيين وكيل جديد", "approval", always_ask=True),
)

agent_handoff_to_tool = FunctionTool(
    name="handoff_to_agent",
    description="Transfer the conversation to an active specialist AI agent in the store — never to a human (humans use escalate_to_human). ONLY use when you lack the tools to fulfill the merchant request AND a qualified target agent exists.",
    func=agent_handoff_to,
    input_model=AgentHandoffToInput,
    format_result=_format_agent_handoff_to,
    facts=ToolFacts("تحويل لوكيل آخر", "light", basic=True),
)

__all_tools__ = [
    agent_directory_tool,
    agent_spawn_tool,
    agent_handoff_to_tool,
]
