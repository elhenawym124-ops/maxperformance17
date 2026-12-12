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

class AgencyPerformanceRecordInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    month: str | None = Field(default=None, description="Month as YYYY-MM (defaults to current month)")
    date: str | None = Field(default=None, description="Day as YYYY-MM-DD for a daily log entry")
    ad_spend: float = Field(default=0, ge=0, description="Ad spend for the period in EGP")
    sales_revenue: float = Field(default=0, ge=0, description="Sales revenue generated for the client in EGP")
    orders_count: int = Field(default=0, ge=0, description="Orders attributed to the client this period")
    units_sold: int = Field(default=0, ge=0, description="Units sold this period")
    notes: str | None = Field(default=None, description="Free-text note stored with the entry")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyPaymentRecordInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    amount: float = Field(gt=0, description="Amount received in EGP")
    month: str | None = Field(default=None, description="Month the payment settles, YYYY-MM")
    method: str = Field(default="CASH", description="CASH, BANK_TRANSFER, WALLET or CARD")
    kind: str = Field(default="INVOICE", description="INVOICE for fees, AD_CUSTODY for ad budget")
    date: str | None = Field(default=None, description="Payment date as YYYY-MM-DD")
    reference: str | None = Field(default=None, description="Receipt or transfer reference")
    note: str | None = Field(default=None, description="Free-text note")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyInvoiceShareLinkInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    month: str | None = Field(default=None, description="Invoice month as YYYY-MM (defaults to current month)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def _agency_post(company_id: str, path: str, body: dict[str, Any]) -> dict[str, Any]:
    """POST to an agency endpoint as the AI_SERVICE identity scoped to one tenant."""
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID", "endpoint": path}
    client = get_backend_client()
    try:
        return await client._request(
            "POST",
            f"{_AGENCY_BASE}{path}",
            json_body=body,
            headers={"x-company-id": company_id},
        )
    except Exception as exc:
        return {"success": False, "error": str(exc), "endpoint": path}


async def agency_performance_record(input_data: AgencyPerformanceRecordInput) -> dict[str, Any]:
    client_id = (input_data.client_id or "").strip()
    if not client_id:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    body: dict[str, Any] = {
        "adSpend": input_data.ad_spend,
        "salesRevenue": input_data.sales_revenue,
        "ordersCount": input_data.orders_count,
        "unitsSold": input_data.units_sold,
    }
    if input_data.month:
        body["month"] = input_data.month
    if input_data.date:
        body["date"] = input_data.date
        body["type"] = "daily"
    if input_data.notes:
        body["notes"] = input_data.notes
    return await _agency_post(
        input_data.company_id or "", f"/clients/{client_id}/performance", body
    )


async def agency_payment_record(input_data: AgencyPaymentRecordInput) -> dict[str, Any]:
    client_id = (input_data.client_id or "").strip()
    if not client_id:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    body: dict[str, Any] = {
        "amount": input_data.amount,
        "method": (input_data.method or "CASH").upper(),
        "kind": (input_data.kind or "INVOICE").upper(),
    }
    for key, value in (
        ("month", input_data.month),
        ("date", input_data.date),
        ("reference", input_data.reference),
        ("note", input_data.note),
    ):
        if value:
            body[key] = value
    return await _agency_post(
        input_data.company_id or "", f"/clients/{client_id}/payments", body
    )


async def agency_invoice_share_link(input_data: AgencyInvoiceShareLinkInput) -> dict[str, Any]:
    client_id = (input_data.client_id or "").strip()
    if not client_id:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    body: dict[str, Any] = {"clientId": client_id}
    if input_data.month:
        body["month"] = input_data.month
    return await _agency_post(input_data.company_id or "", "/invoices/share-link", body)


# -- Phase 2: write tools. Every one of these is classified in
# WRITE_TOOL_NAMES, so the gateway forces merchant approval before execution.

agency_performance_record_tool = FunctionTool(
    name="agency_performance_record",
    description=(
        "Log a client's ad spend / revenue / orders for a month or a single day. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_performance_record,
    input_model=AgencyPerformanceRecordInput,
    format_result=_panel_formatter("تسجيل أداء العميل"),
)

agency_payment_record_tool = FunctionTool(
    name="agency_payment_record",
    description=(
        "Record a payment received from an agency client (fees or ad custody). "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_payment_record,
    input_model=AgencyPaymentRecordInput,
    format_result=_panel_formatter("تسجيل دفعة العميل"),
)

agency_invoice_share_link_tool = FunctionTool(
    name="agency_invoice_share_link",
    description="Create a shareable public link for one client's invoice of a given month.",
    func=agency_invoice_share_link,
    input_model=AgencyInvoiceShareLinkInput,
    format_result=_panel_formatter("رابط فاتورة العميل"),
)

__all_tools__ = [
    agency_overview_tool,
    agency_clients_list_tool,
    agency_client_report_tool,
    agency_invoices_list_tool,
    agency_collections_tool,
    agency_activity_list_tool,
    agency_performance_record_tool,
    agency_payment_record_tool,
    agency_invoice_share_link_tool,
]
