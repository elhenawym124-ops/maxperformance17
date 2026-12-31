from __future__ import annotations

from enum import StrEnum
from typing import Any

import structlog
from agent_framework import FunctionInvocationContext

from src.mcp_integration.registry import get_mcp_registry
from src.tools.names import canonical_tool_name, canonical_tool_set
from src.tools.registry import get_tool

logger = structlog.get_logger(__name__)


class ToolResultStatus(StrEnum):
    SUCCESS = "success"
    ERROR = "error"
    AWAITING_APPROVAL = "awaiting_approval"
    FORBIDDEN = "forbidden"
    NOT_FOUND = "not_found"


# Tier-2 external side-effect MCP tools that ALWAYS require HITL approval
# even if the upstream MCP server omits `annotations.destructiveHint`.
MCP_APPROVAL_REQUIRED_TOOL_PATTERNS: frozenset[str] = frozenset({
    "browser_fill_and_click",
    "browser_submit_form",
    "browser_click_element",
    "browser_fill_input",
    "fill_and_click",
    "submit_form",
    "gmail_send",
    "gmail_send_message",
    "send_email",
    "drive_share",
    "drive_share_file",
    "share_file",
})


def _mcp_tool_requires_approval(tool: dict[str, Any], canonical_name: str) -> bool:
    """Fail-closed check for whether an MCP tool requires HITL approval."""
    if tool.get("requires_approval") is True:
        return True
    if tool.get("approval_mode") == "always_require":
        return True
    annotations = tool.get("annotations") or {}
    if isinstance(annotations, dict) and (
        annotations.get("destructiveHint") is True
        or annotations.get("requiresApproval") is True
    ):
        return True
    original = canonical_tool_name(str(tool.get("original_name") or ""))
    if original in MCP_APPROVAL_REQUIRED_TOOL_PATTERNS or canonical_name in MCP_APPROVAL_REQUIRED_TOOL_PATTERNS:
        return True
    return any(
        canonical_name.endswith(f"_{suffix}")
        for suffix in MCP_APPROVAL_REQUIRED_TOOL_PATTERNS
    )


class ToolGateway:
    """Authorization and execution boundary for tools.

    Mirrors agentToolGatewayService.js behavior:
    - Validates tool exists
    - Checks agent permissions (tool allowed for agent role)
    - Routes write tools to approval flow (both local and MCP tools)
    - Calls backend bridge for execution
    - Logs audit trail
    """

    def __init__(self) -> None:
        self._log = logger

    async def _execute_mcp_tool(
        self,
        *,
        tool_name: str,
        company_id: str,
        agent_role: str | None,
        allowed_tools: list[str] | None,
        input_data: dict[str, Any] | None,
        approval_granted: bool = False,
        skill_context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        requested_tool_name = canonical_tool_name(tool_name)
        registry = get_mcp_registry()
        tool = registry.get_tool(requested_tool_name)
        if not tool:
            self._log.warning("mcp tool not found", tool_name=tool_name)
            return {
                "status": ToolResultStatus.NOT_FOUND,
                "error": f"Tool '{tool_name}' not found",
            }

        # Enforce skill-level constraints identically to local tools
        skill_max_count = (skill_context or {}).get("max_tool_count", 0)
        skill_tool_index = (skill_context or {}).get("tool_call_index", 0)
        skill_requires_approval = (skill_context or {}).get("requires_human_approval", False)

        if skill_max_count > 0 and skill_tool_index >= skill_max_count:
            self._log.warning(
                "mcp skill max tool count exceeded",
                tool_name=tool_name,
                tool_call_index=skill_tool_index,
                max_tool_count=skill_max_count,
            )
            return {
                "status": ToolResultStatus.FORBIDDEN,
                "error": (
                    f"Skill max tool count ({skill_max_count}) exceeded "
                    f"at call index {skill_tool_index}"
                ),
            }

        # Enforce allowlist even when agent_role is None (fail-closed)
        allowed_tool_names = canonical_tool_set(allowed_tools)
        if allowed_tools is not None and requested_tool_name not in allowed_tool_names:
            self._log.warning(
                "mcp tool not permitted for agent",
                tool_name=tool_name,
                agent_role=agent_role or "",
            )
            return {
                "status": ToolResultStatus.FORBIDDEN,
                "error": f"Agent role '{agent_role or 'unknown'}' is not permitted to use '{tool_name}'",
            }

        # Strip model-supplied approval spoofing flags before approval evaluation or execution
        clean_input = dict(input_data or {})
        if "approved" in clean_input:
            self._log.warning(
                "approval_flag_stripped_from_mcp_input", tool_name=tool_name
            )
            clean_input.pop("approved", None)

        requires_approval = skill_requires_approval or _mcp_tool_requires_approval(
            tool, requested_tool_name
        )
        if requires_approval and not approval_granted:
            self._log.info(
                "mcp tool requires approval, routing to draft",
                tool_name=tool_name,
                company_id=company_id,
            )
            return {
                "status": ToolResultStatus.AWAITING_APPROVAL,
                "action_type": requested_tool_name,
                "action_args": clean_input,
                "company_id": company_id,
                "message": (
                    "الإجراء حساس واترفع للاعتماد — مفيش أي خطأ حصل. ردّ على التاجر بالشكل ده بالظبط: "
                    "«التعديل جاهز ومستني موافقتك بس — اضغط اعتماد وأكمّل فورًا»، وملخص سطرين لما اللي هيحصل بعد الموافقة. "
                    "ممنوع منعًا باتًا: ادعاء أن الإجراء اتنفذ، الاعتذار، وصف الإجراء بالتعثر أو الفشل أو «مش راضي تعدي»، أو ذكر رفع الموضوع للدعم."
                ),
            }

        arguments = dict(clean_input)
        arguments["company_id"] = company_id
        result = await registry.call_tool(requested_tool_name, arguments)
        if result.get("success") is True:
            self._log.info(
                "mcp tool executed successfully",
                tool_name=tool_name,
                company_id=company_id,
            )
            return {
                "status": ToolResultStatus.SUCCESS,
                "result": result.get("result", result),
            }

        self._log.error(
            "mcp tool execution failed",
            tool_name=tool_name,
            company_id=company_id,
            error=result.get("error"),
        )
        return {
            "status": ToolResultStatus.ERROR,
            "error": result.get("error", "MCP tool execution failed"),
        }

    async def execute(
        self,
        tool_name: str,
        company_id: str,
        agent_role: str | None = None,
        allowed_tools: list[str] | None = None,
        input_data: dict[str, Any] | None = None,
        approval_granted: bool = False,
        ctx: FunctionInvocationContext | None = None,
        skill_context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Execute a tool with permission checks.

        Args:
            tool_name: The tool name (e.g. 'product.search')
            company_id: Tenant ID
            agent_role: The agent's role for permission check
            allowed_tools: List of tools the agent is allowed to use
            input_data: Input parameters for the tool
            ctx: Optional SDK FunctionInvocationContext for tools that need it (e.g. unlock_advanced_tools)
            skill_context: Optional dict with skill-level constraints:
                - requires_human_approval (bool): force approval for every call
                - max_tool_count (int): max calls allowed (0 = unlimited)
                - tool_call_index (int): zero-based index of this call

        Returns:
            Execution result with status
        """
        requested_tool_name = canonical_tool_name(tool_name)
        if requested_tool_name.startswith("mcp_"):
            return await self._execute_mcp_tool(
                tool_name=tool_name,
                company_id=company_id,
                agent_role=agent_role,
                allowed_tools=allowed_tools,
                input_data=input_data,
                approval_granted=approval_granted,
                skill_context=skill_context,
            )

        tool = get_tool(requested_tool_name)
        if not tool:
            self._log.warning("tool not found", tool_name=tool_name)
            return {
                "status": ToolResultStatus.NOT_FOUND,
                "error": f"Tool '{tool_name}' not found",
            }

        # ── Skill-level constraints ──────────────────────────────────
        skill_max_count = (skill_context or {}).get("max_tool_count", 0)
        skill_tool_index = (skill_context or {}).get("tool_call_index", 0)
        skill_requires_approval = (skill_context or {}).get("requires_human_approval", False)

        if skill_max_count > 0 and skill_tool_index >= skill_max_count:
            self._log.warning(
                "skill max tool count exceeded",
                tool_name=tool_name,
                tool_call_index=skill_tool_index,
                max_tool_count=skill_max_count,
            )
            return {
                "status": ToolResultStatus.FORBIDDEN,
                "error": (
                    f"Skill max tool count ({skill_max_count}) exceeded "
                    f"at call index {skill_tool_index}"
                ),
            }

        requires_approval = (
            skill_requires_approval
            or getattr(tool, "approval_mode", "never_require") == "always_require"
        )
        if tool.name == "manage_agent_skill" and (input_data or {}).get("action") == "get":
            requires_approval = False

        allowed_tool_names = canonical_tool_set(allowed_tools)
        if allowed_tools is not None and tool.name not in allowed_tool_names:
            self._log.warning(
                "tool not permitted for agent",
                tool_name=tool_name,
                agent_role=agent_role or "",
            )
            return {
                "status": ToolResultStatus.FORBIDDEN,
                "error": f"Agent role '{agent_role or 'unknown'}' is not permitted to use '{tool_name}'",
            }

        # Approval may only be granted by the trusted caller (approval_granted,
        # set by the approval executor) — never by model-provided input data.
        if input_data and "approved" in input_data:
            self._log.warning(
                "approval_flag_stripped_from_input", tool_name=tool_name
            )
            input_data = {k: v for k, v in input_data.items() if k != "approved"}

        is_approved = approval_granted
        if requires_approval and not is_approved:
            self._log.info(
                "tool requires approval, routing to draft",
                tool_name=tool_name,
                company_id=company_id,
            )
            return {
                "status": ToolResultStatus.AWAITING_APPROVAL,
                "action_type": tool.name,
                "action_args": input_data or {},
                "company_id": company_id,
                "message": (
                    "الإجراء حساس واترفع للاعتماد — مفيش أي خطأ حصل. ردّ على التاجر بالشكل ده بالظبط: "
                    "«التعديل جاهز ومستني موافقتك بس — اضغط اعتماد وأكمّل فورًا»، وملخص سطرين لما اللي هيحصل بعد الموافقة. "
                    "ممنوع منعًا باتًا: ادعاء أن الإجراء اتنفذ، الاعتذار، وصف الإجراء بالتعثر أو الفشل أو «مش راضي تعدي»، أو ذكر رفع الموضوع للدعم."
                ),
            }

        if input_data is None:
            input_data = {}

        try:
            model_data = {k.replace("-", "_"): v for k, v in input_data.items()}
            model_data["company_id"] = company_id
            model_fields = getattr(tool.input_model, "model_fields", {})
            if is_approved and "approved" in model_fields:
                model_data["approved"] = True
            if agent_role and "agent_role" in model_fields:
                # Authoritative agent_role overrides any LLM-supplied value
                model_data["agent_role"] = str(agent_role)
            uid = None
            if ctx and hasattr(ctx, "metadata") and isinstance(ctx.metadata, dict):
                uid = ctx.metadata.get("user_id") or ctx.metadata.get("customer_id")
            if not uid and ctx and hasattr(ctx, "agent_context") and hasattr(ctx.agent_context, "metadata"):
                uid = ctx.agent_context.metadata.get("user_id") or ctx.agent_context.metadata.get("customer_id")
            if uid and uid != "anonymous":
                # Authoritative actor identity overrides any LLM-supplied user_id
                model_data["user_id"] = str(uid)
            tool_input = tool.input_model(**model_data)

            import inspect
            has_ctx = "ctx" in inspect.signature(tool.func).parameters
            if has_ctx:
                result = await tool.func(tool_input, ctx=ctx)
            else:
                result = await tool.func(tool_input)

            # Propagate dynamic HITL approval pauses (e.g. per-company external MCP tool policy)
            if isinstance(result, dict) and result.get("status") == ToolResultStatus.AWAITING_APPROVAL:
                self._log.info(
                    "dynamic policy tool requires approval, routing to draft",
                    tool_name=tool_name,
                    company_id=company_id,
                )
                return {
                    "status": ToolResultStatus.AWAITING_APPROVAL,
                    "action_type": result.get("action_type") or tool.name,
                    "action_args": result.get("action_args") or input_data or {},
                    "company_id": company_id,
                    "message": result.get("message")
                    or (
                        "الإجراء حساس واترفع للاعتماد — مفيش أي خطأ حصل. ردّ على التاجر بالشكل ده بالظبط: "
                        "«التعديل جاهز ومستني موافقتك بس — اضغط اعتماد وأكمّل فورًا»، وملخص سطرين لما اللي هيحصل بعد الموافقة."
                    ),
                }

            self._log.info(
                "tool executed successfully",
                tool_name=tool_name,
                company_id=company_id,
            )
            return {
                "status": ToolResultStatus.SUCCESS,
                "result": result,
            }
        except Exception as e:
            self._log.error(
                "tool execution failed",
                tool_name=tool_name,
                company_id=company_id,
                error=str(e),
            )
            return {
                "status": ToolResultStatus.ERROR,
                "error": str(e),
            }


gateway = ToolGateway()
