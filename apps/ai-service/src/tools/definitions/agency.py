"""Agency (marketing agency workspace) read tools.

Every tool here is a read-only HTTP GET against `/api/v1/agency/*`, which is
served by `apps/backend/routes/agencyRoutes.js` behind `agencyAuth`
(`authenticateToken` + `checkAppAccess('marketing-agency-pro')`). The
AI_SERVICE identity bypasses the app-access gate and is scoped to a single
tenant by the `x-company-id` header, exactly like the shipping tools.

No write tools live in this module on purpose: agency money movements
(payments, expenses, invoice status) stay human-approved in phase 2 and must
be registered in WRITE_TOOL_NAMES before they are ever exposed.
"""

from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import get_backend_client

_AGENCY_BASE = "/api/v1/agency"


async def _agency_get(
    company_id: str, path: str, params: dict[str, Any] | None = None
) -> dict[str, Any]:
    """GET an agency endpoint as the AI_SERVICE identity scoped to one tenant."""
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID", "endpoint": path}
    client = get_backend_client()
    try:
        return await client._request(
            "GET",
            f"{_AGENCY_BASE}{path}",
            params=params or None,
            headers={"x-company-id": company_id},
        )
    except Exception as exc:  # never let a backend hiccup look like "no data"
        return {"success": False, "error": str(exc), "endpoint": path}


def _panel_formatter(label: str):
    """Arabic one-liner: never invents numbers, only counts what came back."""

    def _format(result: dict) -> str:
        if not isinstance(result, dict) or result.get("success") is False:
            return ""
        data = result.get("data")
        if isinstance(data, list):
            return f"{label}: {len(data)} عنصر"
        return label

    return _format


class AgencyOverviewInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientsListInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientReportInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    month: str | None = Field(default=None, description="Month as YYYY-MM (defaults to current month)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyInvoicesListInput(BaseModel):
    month: str | None = Field(default=None, description="Month as YYYY-MM (defaults to current month)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyCollectionsInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyActivityListInput(BaseModel):
    limit: int = Field(default=20, ge=1, le=100, description="How many recent activity entries")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def agency_overview(input_data: AgencyOverviewInput) -> dict[str, Any]:
    return await _agency_get(input_data.company_id or "", "/overview")


async def agency_clients_list(input_data: AgencyClientsListInput) -> dict[str, Any]:
    return await _agency_get(input_data.company_id or "", "/clients")


async def agency_client_report(input_data: AgencyClientReportInput) -> dict[str, Any]:
    client_id = (input_data.client_id or "").strip()
    if not client_id:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    params = {"month": input_data.month} if input_data.month else None
    return await _agency_get(
        input_data.company_id or "", f"/clients/{client_id}/report", params
    )


async def agency_invoices_list(input_data: AgencyInvoicesListInput) -> dict[str, Any]:
    params = {"month": input_data.month} if input_data.month else None
    return await _agency_get(input_data.company_id or "", "/invoices", params)


async def agency_collections(input_data: AgencyCollectionsInput) -> dict[str, Any]:
    return await _agency_get(input_data.company_id or "", "/finance/collections")


async def agency_activity_list(input_data: AgencyActivityListInput) -> dict[str, Any]:
    return await _agency_get(
        input_data.company_id or "", "/activity", {"limit": input_data.limit}
    )


agency_overview_tool = FunctionTool(
    name="agency_overview",
    description="Agency portfolio snapshot: client count, billing and margin health for the current month.",
    func=agency_overview,
    input_model=AgencyOverviewInput,
    format_result=_panel_formatter("نظرة عامة على الوكالة"),
)

agency_clients_list_tool = FunctionTool(
    name="agency_clients_list",
    description="List the agency's clients with their services, spend and billing state.",
    func=agency_clients_list,
    input_model=AgencyClientsListInput,
    format_result=_panel_formatter("عملاء الوكالة"),
)

agency_client_report_tool = FunctionTool(
    name="agency_client_report",
    description="Monthly performance/billing report for one agency client.",
    func=agency_client_report,
    input_model=AgencyClientReportInput,
    format_result=_panel_formatter("تقرير العميل"),
)

agency_invoices_list_tool = FunctionTool(
    name="agency_invoices_list",
    description="Agency invoices for a month with paid/unpaid status.",
    func=agency_invoices_list,
    input_model=AgencyInvoicesListInput,
    format_result=_panel_formatter("فواتير الوكالة"),
)

agency_collections_tool = FunctionTool(
    name="agency_collections",
    description="Outstanding collections: which client owes what, and for how long.",
    func=agency_collections,
    input_model=AgencyCollectionsInput,
    format_result=_panel_formatter("التحصيل المستحق"),
)

agency_activity_list_tool = FunctionTool(
    name="agency_activity_list",
    description="Recent agency activity log entries (writes, approvals, webhooks).",
    func=agency_activity_list,
    input_model=AgencyActivityListInput,
    format_result=_panel_formatter("سجل نشاط الوكالة"),
)

__all_tools__ = [
    agency_overview_tool,
    agency_clients_list_tool,
    agency_client_report_tool,
    agency_invoices_list_tool,
    agency_collections_tool,
    agency_activity_list_tool,
]
