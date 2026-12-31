from __future__ import annotations

from typing import Any

import httpx
import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.config import get_settings

logger = structlog.get_logger(__name__)


def _bridge_headers(company_id: str) -> dict[str, str]:
    settings = get_settings()
    return {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {settings.maxp_service_token}",
        "x-company-id": company_id,
    }


class ConnectorDiscoverInput(BaseModel):
    query: str = Field(
        default="",
        description="Optional keyword to filter connected external MCP tools (e.g. 'notion', 'invoice', 'slack', 'erp')",
    )
    connector_slug: str | None = Field(
        default=None,
        description="Optional specific connector slug to inspect its available tools and schemas",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    agent_role: str | None = Field(default=None, description="Authoritative agent role (auto-injected)")


class ConnectorCallInput(BaseModel):
    connector_slug: str = Field(description="Slug of the company's connected MCP server (from connector_discover)")
    tool_name: str = Field(description="Exact tool name discovered on that connector")
    arguments: dict[str, Any] = Field(default_factory=dict, description="Tool input arguments matching its schema")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    agent_role: str | None = Field(default=None, description="Authoritative agent role (auto-injected)")
    approved: bool = Field(
        default=False,
        description="Internal trusted approval flag set ONLY by ToolGateway after merchant HITL approval",
    )


async def connector_discover(input_data: ConnectorDiscoverInput) -> dict[str, Any]:
    """Progressive Discovery: list connected per-company MCP servers and matching tool schemas on demand."""
    if not input_data.company_id:
        return {"ok": False, "error": "company_id is required"}
    settings = get_settings()
    url = f"{settings.maxp_api_url.rstrip('/')}/api/v1/ai-bridge/connectors/discover"
    try:
        async with httpx.AsyncClient(timeout=15.0, trust_env=False) as client:
            resp = await client.post(
                url,
                json={
                    "companyId": input_data.company_id,
                    "agentRole": input_data.agent_role,
                    "query": input_data.query,
                    "connectorSlug": input_data.connector_slug,
                },
                headers=_bridge_headers(input_data.company_id),
            )
            body = resp.json()
        if resp.status_code >= 400 or not body.get("success"):
            return {"ok": False, "error": body.get("error") or "Failed to discover connectors"}
        return {
            "ok": True,
            "connectors": body.get("connectors", []),
            "tools": body.get("tools", []),
            "total_matches": body.get("totalMatches", 0),
        }
    except Exception as exc:
        logger.error("connector_discover_failed", error=str(exc))
        return {"ok": False, "error": f"Connectors bridge unreachable: {exc}"}


async def connector_call(input_data: ConnectorCallInput) -> dict[str, Any]:
    """Invoke a tool on a company's connected external MCP server with per-tool HITL policy enforcement."""
    if not input_data.company_id:
        return {"ok": False, "error": "company_id is required"}
    settings = get_settings()
    url = f"{settings.maxp_api_url.rstrip('/')}/api/v1/ai-bridge/connectors/call"
    try:
        async with httpx.AsyncClient(timeout=20.0, trust_env=False) as client:
            resp = await client.post(
                url,
                json={
                    "companyId": input_data.company_id,
                    "agentRole": input_data.agent_role,
                    "connectorSlug": input_data.connector_slug,
                    "toolName": input_data.tool_name,
                    "arguments": input_data.arguments or {},
                    "approvalGranted": bool(input_data.approved),
                },
                headers=_bridge_headers(input_data.company_id),
            )
            body = resp.json()
    except Exception as exc:
        logger.error("connector_call_failed", connector=input_data.connector_slug, tool=input_data.tool_name, error=str(exc))
        return {"ok": False, "error": f"Connector execution failed: {exc}"}

    if body.get("status") == "awaiting_approval":
        return {
            "status": "awaiting_approval",
            "action_type": "connector_call",
            "action_args": {
                "connector_slug": input_data.connector_slug,
                "tool_name": input_data.tool_name,
                "arguments": input_data.arguments or {},
            },
            "message": body.get("message") or "الإجراء على الموصّل الخارجي يحتاج موافقة التاجر.",
        }

    if resp.status_code >= 400 or not body.get("success", body.get("ok")):
        return {
            "ok": False,
            "error_code": body.get("code"),
            "error": body.get("error") or "Remote connector tool call failed",
        }

    return {"ok": True, "result": body.get("result")}


connector_discover_tool = FunctionTool(
    name="connector_discover",
    description=(
        "Discover external MCP Connectors linked by this company (e.g. Notion, Slack, Zapier, n8n, Stripe, ERP) "
        "and load only the relevant tool schemas on demand (Progressive Discovery)."
    ),
    func=connector_discover,
    input_model=ConnectorDiscoverInput,
    approval_mode="never_require",
)

connector_call_tool = FunctionTool(
    name="connector_call",
    description=(
        "Call a tool from one of the company's connected external MCP Connectors (discovered via connector_discover). "
        "Respects per-tool HITL approval policies and blocks disabled tools."
    ),
    func=connector_call,
    input_model=ConnectorCallInput,
    approval_mode="never_require",
)

__all_tools__ = [
    connector_discover_tool,
    connector_call_tool,
]
