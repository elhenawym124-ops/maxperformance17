from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from agent_framework import FunctionInvocationContext, FunctionTool
from pydantic import BaseModel

from src.tools.controls import TOOL_BLOCKED_MESSAGE, is_tool_blocked, tool_description
from src.tools.gateway import ToolGateway
from src.tools.names import canonical_tool_name
from src.tools.registry import get_tool


def _dump_input(input_data: Any) -> dict[str, Any]:
    if isinstance(input_data, BaseModel):
        return input_data.model_dump(exclude_none=True)
    if isinstance(input_data, dict):
        return dict(input_data)
    return {}


def is_gateway_managed_tool(tool: FunctionTool) -> bool:
    return canonical_tool_name(tool.name).startswith("mcp_") or get_tool(tool.name) is not None


def requires_sdk_approval(tool: FunctionTool) -> bool:
    """Return True if the tool requires human approval before execution.

    Write tools (approval_mode='always_require') need approval.
    Read tools (approval_mode='never_require') do not.
    """
    if canonical_tool_name(tool.name).startswith("mcp_"):
        return False
    registry_tool = get_tool(tool.name)
    target = registry_tool or tool
    return getattr(target, "approval_mode", "never_require") == "always_require"


def wrap_tool_for_gateway(
    tool: FunctionTool,
    *,
    company_id: str | None,
    agent_role: str | None,
    allowed_tools: Iterable[str] | None = None,
    agent_name: str | None = None,
) -> FunctionTool:
    """Return an SDK FunctionTool whose execution goes through ToolGateway.

    Tools that require approval will be routed to the approval flow
    (approval_granted=False) instead of being auto-approved.
    """
    if not isinstance(tool, FunctionTool):
        return tool

    if not is_gateway_managed_tool(tool):
        # Even tools outside SkillRegistry (e.g. manager_tools) must have
        # authoritative company_id enforced so the LLM cannot spoof tenants.
        orig_func = tool.func
        allowed_set = {canonical_tool_name(str(t)).lower() for t in allowed_tools} if allowed_tools is not None else None

        async def _tenant_bound_func(input_data: Any, ctx: FunctionInvocationContext | None = None) -> Any:
            if allowed_set is not None and canonical_tool_name(tool.name).lower() not in allowed_set:
                return {"status": "forbidden", "error": f"Tool '{tool.name}' is not permitted for this agent"}
            if await is_tool_blocked(company_id, tool.name):
                return {"status": "forbidden", "error": TOOL_BLOCKED_MESSAGE}
            if isinstance(input_data, BaseModel):
                payload = input_data.model_dump()
                if company_id and "company_id" in type(input_data).model_fields:
                    payload["company_id"] = company_id
                    input_data = type(input_data)(**payload)
            elif isinstance(input_data, dict) and company_id:
                input_data = {**input_data, "company_id": company_id}
            import inspect
            if "ctx" in inspect.signature(orig_func).parameters:
                return await orig_func(input_data, ctx=ctx)
            return await orig_func(input_data)

        return FunctionTool(
            name=tool.name,
            description=tool_description(tool.name, tool.description),
            func=_tenant_bound_func,
            input_model=tool.input_model,
            approval_mode=getattr(tool, "approval_mode", "never_require"),
        )

    needs_approval = requires_sdk_approval(tool)

    async def _gateway_func(input_data: Any, ctx: FunctionInvocationContext | None = None) -> dict[str, Any]:
        payload = _dump_input(input_data)
        # Tenant isolation: authoritative company_id ONLY — never trust model-supplied company_id
        tenant_id = str(company_id or "")
        if "company_id" in payload:
            if company_id:
                payload["company_id"] = company_id
            else:
                payload.pop("company_id", None)
        # A desktop command runs on the asking person's computer. This path has no verified person
        # behind it unless the gateway finds one, so the model may not name one to aim it at.
        if canonical_tool_name(tool.name).lower().startswith("desktop_"):
            payload.pop("user_id", None)
            # Which agent asked is shown to that person: the wrapped agent's own name, never one the model sent.
            payload.pop("agent_name", None)
            if agent_name and str(agent_name).strip():
                payload["agent_name"] = str(agent_name).strip()
        # Tools that need approval have NOT been approved yet in the SDK flow.
        # The approval happens via the /resume endpoint, not through this wrapper.
        approval_granted = not needs_approval
        return await ToolGateway().execute(
            tool_name=tool.name,
            company_id=tenant_id,
            agent_role=agent_role,
            allowed_tools=allowed_tools,
            input_data=payload,
            approval_granted=approval_granted,
            ctx=ctx,
        )

    return FunctionTool(
        name=tool.name,
        description=tool_description(tool.name, tool.description),
        func=_gateway_func,
        input_model=tool.input_model,
        approval_mode="always_require" if needs_approval else "never_require",
    )


def wrap_tools_for_gateway(
    tools: Iterable[FunctionTool],
    *,
    company_id: str | None,
    agent_role: str | None,
    allowed_tools: Iterable[str] | None = None,
    agent_name: str | None = None,
) -> list[FunctionTool]:
    return [
        wrap_tool_for_gateway(
            tool,
            company_id=company_id,
            agent_role=agent_role,
            allowed_tools=allowed_tools,
            agent_name=agent_name,
        )
        for tool in tools
    ]
