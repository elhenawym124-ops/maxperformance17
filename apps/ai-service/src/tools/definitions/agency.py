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

import time
import uuid
from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.pipeline.agent_scope import asking_user
from src.tools.backend_client import get_backend_client
from src.tools.facts import ToolFacts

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
    client_id: str | None = Field(default=None, description="Optional agency client ID to filter collections")
    month: str | None = Field(default=None, description="Optional month as YYYY-MM")
    start_date: str | None = Field(default=None, description="Optional start date YYYY-MM-DD")
    end_date: str | None = Field(default=None, description="Optional end date YYYY-MM-DD")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientLedgerInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    start_date: str | None = Field(default=None, description="Optional start date filter (YYYY-MM-DD)")
    end_date: str | None = Field(default=None, description="Optional end date filter (YYYY-MM-DD)")
    limit: int = Field(default=50, ge=1, le=100, description="Max ledger entries to return")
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
    params: dict[str, Any] = {}
    if input_data.client_id and input_data.client_id.strip():
        params["clientId"] = input_data.client_id.strip()
    if input_data.month and input_data.month.strip():
        params["month"] = input_data.month.strip()
    if input_data.start_date and input_data.start_date.strip():
        params["startDate"] = input_data.start_date.strip()
    if input_data.end_date and input_data.end_date.strip():
        params["endDate"] = input_data.end_date.strip()
    return await _agency_get(input_data.company_id or "", "/finance/collections", params or None)


async def agency_client_ledger(input_data: AgencyClientLedgerInput) -> dict[str, Any]:
    """Read one client's wallet ledger, reconcile expected vs recorded balance, and treasury collection postings."""
    client_id = (input_data.client_id or "").strip()
    if not client_id:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    params: dict[str, Any] = {"limit": input_data.limit}
    if input_data.start_date and input_data.start_date.strip():
        params["startDate"] = input_data.start_date.strip()
    if input_data.end_date and input_data.end_date.strip():
        params["endDate"] = input_data.end_date.strip()
    return await _agency_get(
        input_data.company_id or "", f"/clients/{client_id}/accounts", params
    )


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
    facts=ToolFacts("ملخص الوكالة", "read"),
)

agency_clients_list_tool = FunctionTool(
    name="agency_clients_list",
    description="List the agency's clients with their services, spend and billing state.",
    func=agency_clients_list,
    input_model=AgencyClientsListInput,
    format_result=_panel_formatter("عملاء الوكالة"),
    facts=ToolFacts("عملاء الوكالة", "read"),
)

agency_client_report_tool = FunctionTool(
    name="agency_client_report",
    description="Monthly performance/billing report for one agency client.",
    func=agency_client_report,
    input_model=AgencyClientReportInput,
    format_result=_panel_formatter("تقرير العميل"),
    facts=ToolFacts("تقرير عميل الوكالة", "read"),
)

agency_invoices_list_tool = FunctionTool(
    name="agency_invoices_list",
    description="Agency invoices for a month with paid/unpaid status.",
    func=agency_invoices_list,
    input_model=AgencyInvoicesListInput,
    format_result=_panel_formatter("فواتير الوكالة"),
    facts=ToolFacts("فواتير الوكالة", "read"),
)

agency_collections_tool = FunctionTool(
    name="agency_collections",
    description=(
        "Outstanding collections and treasury posting status (POSTED, PENDING_CONFIRM, REVERSED, NONE); "
        "optionally filter by client_id, month, start_date, and end_date."
    ),
    func=agency_collections,
    input_model=AgencyCollectionsInput,
    format_result=_panel_formatter("التحصيل المستحق"),
    facts=ToolFacts("متابعة التحصيل", "read"),
)

agency_client_ledger_tool = FunctionTool(
    name="agency_client_ledger",
    description=(
        "Read-only client financial wallet & ledger reconciliation: recorded wallet balance, chronological ledger entries "
        "(fees, collections, ad funding, spend, expenses, refunds, reversals), expected vs ledger drift check, "
        "expected breakdown by entry kind, and treasury posting statuses with optional date range filtering."
    ),
    func=agency_client_ledger,
    input_model=AgencyClientLedgerInput,
    format_result=_panel_formatter("دفتر حساب عميل الوكالة"),
    facts=ToolFacts("دفتر حساب عميل الوكالة", "read"),
)

agency_activity_list_tool = FunctionTool(
    name="agency_activity_list",
    description="Recent agency activity log entries (writes, approvals, webhooks).",
    func=agency_activity_list,
    input_model=AgencyActivityListInput,
    format_result=_panel_formatter("سجل نشاط الوكالة"),
    facts=ToolFacts("نشاط الوكالة", "read"),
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
    method: str = Field(default="CASH", description="CASH, BANK (or BANK_TRANSFER), WALLET or OTHER")
    kind: str = Field(
        default="INVOICE",
        description="INVOICE, ADVANCE, or EXTRA for fees; AD_FUNDING (alias AD_CUSTODY) for ad custody/budget",
    )
    date: str | None = Field(default=None, description="Payment date as YYYY-MM-DD")
    reference: str | None = Field(default=None, description="Receipt or transfer reference")
    note: str | None = Field(default=None, description="Free-text note")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyPaymentReverseInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    payment_id: str = Field(
        description="Payment ID to reverse/cancel (from agency_client_report, agency_invoices_list, or agency_collections)"
    )
    reason: str | None = Field(default=None, description="Optional reason for reversing/cancelling the payment")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyInvoiceShareLinkInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    month: str | None = Field(default=None, description="Invoice month as YYYY-MM (defaults to current month)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def _agency_write(
    method: str,
    company_id: str,
    path: str,
    body: dict[str, Any],
    extra_headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    """POST/PATCH to an agency endpoint as the AI_SERVICE identity scoped to one tenant."""
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID", "endpoint": path}
    client = get_backend_client()
    headers = {"x-company-id": company_id}
    if extra_headers:
        headers.update({k: v for k, v in extra_headers.items() if v})
    try:
        return await client._request(
            method,
            f"{_AGENCY_BASE}{path}",
            json_body=body,
            headers=headers,
        )
    except Exception as exc:
        return {"success": False, "error": str(exc), "endpoint": path}


async def _agency_post(
    company_id: str,
    path: str,
    body: dict[str, Any],
    extra_headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    return await _agency_write("POST", company_id, path, body, extra_headers=extra_headers)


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


_PAYMENT_METHOD_ALIASES = {"BANK_TRANSFER": "BANK", "CARD": "OTHER"}
_PAYMENT_KIND_ALIASES = {"AD_CUSTODY": "AD_FUNDING"}


async def agency_payment_record(input_data: AgencyPaymentRecordInput) -> dict[str, Any]:
    client_id = (input_data.client_id or "").strip()
    if not client_id:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    raw_method = (input_data.method or "CASH").strip().upper()
    raw_kind = (input_data.kind or "INVOICE").strip().upper()
    body: dict[str, Any] = {
        "amount": input_data.amount,
        "method": _PAYMENT_METHOD_ALIASES.get(raw_method, raw_method),
        "kind": _PAYMENT_KIND_ALIASES.get(raw_kind, raw_kind),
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


async def agency_payment_reverse(input_data: AgencyPaymentReverseInput) -> dict[str, Any]:
    client_id = (input_data.client_id or "").strip()
    if not client_id:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    payment_id = (input_data.payment_id or "").strip()
    if not payment_id:
        return {"success": False, "error": "PAYMENT_ID_REQUIRED"}
    body: dict[str, Any] = {}
    if input_data.reason and input_data.reason.strip():
        body["reason"] = input_data.reason.strip()
    return await _agency_write(
        "DELETE",
        input_data.company_id or "",
        f"/clients/{client_id}/payments/{payment_id}",
        body,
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
    facts=ToolFacts("تسجيل أداء عميل", "approval"),
)

agency_payment_record_tool = FunctionTool(
    name="agency_payment_record",
    description=(
        "Record a payment received from an agency client (fees: INVOICE/ADVANCE/EXTRA, or ad custody: AD_FUNDING). "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_payment_record,
    input_model=AgencyPaymentRecordInput,
    format_result=_panel_formatter("تسجيل دفعة العميل"),
    facts=ToolFacts("تسجيل دفعة", "approval"),
)

agency_payment_reverse_tool = FunctionTool(
    name="agency_payment_reverse",
    description=(
        "Reverse and delete an erroneously recorded agency client payment (reverses treasury posting and GL entry if posted). "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_payment_reverse,
    input_model=AgencyPaymentReverseInput,
    format_result=_panel_formatter("عكس/إلغاء دفعة العميل"),
    facts=ToolFacts("عكس/إلغاء دفعة", "approval"),
)

agency_invoice_share_link_tool = FunctionTool(
    name="agency_invoice_share_link",
    description="Create a shareable public link for one client's invoice of a given month.",
    func=agency_invoice_share_link,
    input_model=AgencyInvoiceShareLinkInput,
    format_result=_panel_formatter("رابط فاتورة العميل"),
    facts=ToolFacts("رابط فاتورة", "light"),
)

class AgencyClientAdProfileGetInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientAdProfileUpdateInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    brand: dict[str, Any] | None = Field(
        default=None,
        description="Brand DNA: brandName, websiteUrl, language, dialect, tone, defaultCta, restrictedWords",
    )
    platforms: dict[str, Any] | None = Field(
        default=None,
        description="Platform IDs per network: {meta: {adAccountId, pageId, instagramAccountId, pixelId}, tiktok: {advertiserId}, google: {customerId}, snapchat: {adAccountId}}",
    )
    guardrails: dict[str, Any] | None = Field(
        default=None,
        description="Spend guardrails: targetCpa, targetRoas, maxDailyBudget, maxBudgetChangePct",
    )
    browser_profile_id: str | None = Field(
        default=None,
        description="Isolated desktop browser profile ID for this client (defaults to client-<client_id>)",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientAdDraftsListInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyCreateClientAdDraftInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    platform: str = Field(default="meta", description="Ad platform: meta | tiktok | google | snapchat")
    campaign_name: str = Field(description="Campaign name")
    adset_name: str | None = Field(default=None, description="AdSet / AdGroup name")
    ad_name: str | None = Field(default=None, description="Ad name")
    objective: str = Field(default="OUTCOME_SALES", description="Campaign objective")
    daily_budget: float = Field(gt=0, description="Daily budget in client currency")
    target_country: str = Field(default="EG", description="2-letter target country code (EG, SA, AE...)")
    target_genders: str = Field(default="ALL", description="ALL | WOMEN | MEN")
    age_min: int = Field(default=18, ge=13, le=65)
    age_max: int = Field(default=45, ge=18, le=65)
    primary_text: str = Field(description="Ad primary copy")
    headline: str = Field(description="Ad headline")
    description: str | None = Field(default=None, description="Optional ad description")
    call_to_action: str | None = Field(default=None, description="CTA button (SHOP_NOW, LEARN_MORE, ORDER_NOW)")
    destination_url: str | None = Field(
        default=None,
        description="Landing/product URL (works for both On-Platform and Off-Platform stores; defaults to client adProfile websiteUrl)",
    )
    image_url: str | None = Field(default=None, description="Creative image URL")
    video_url: str | None = Field(default=None, description="Creative video URL")
    notes: str | None = Field(default=None, description="Strategy rationale")
    confirmed_by_admin: bool = Field(default=False, description="True only when merchant explicitly approved exceeding maxDailyBudget")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyPublishClientAdInput(BaseModel):
    client_id: str = Field(description="Agency client ID")
    draft_id: str = Field(description="Client ad draft ID returned by agency_create_client_ad_draft")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def _agency_put(company_id: str, path: str, body: dict[str, Any]) -> dict[str, Any]:
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID", "endpoint": path}
    client = get_backend_client()
    try:
        return await client._request(
            "PUT",
            f"{_AGENCY_BASE}{path}",
            json_body=body,
            headers={"x-company-id": company_id},
        )
    except Exception as exc:
        return {"success": False, "error": str(exc), "endpoint": path}


async def agency_client_ad_profile_get(input_data: AgencyClientAdProfileGetInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    return await _agency_get(input_data.company_id or "", f"/clients/{cid}/ad-profile")


async def agency_client_ad_profile_update(input_data: AgencyClientAdProfileUpdateInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    body: dict[str, Any] = {}
    if input_data.brand is not None:
        body["brand"] = input_data.brand
    if input_data.platforms is not None:
        body["platforms"] = input_data.platforms
    if input_data.guardrails is not None:
        body["guardrails"] = input_data.guardrails
    if input_data.browser_profile_id is not None:
        body["browserProfileId"] = input_data.browser_profile_id
    return await _agency_put(input_data.company_id or "", f"/clients/{cid}/ad-profile", body)


async def agency_client_ad_drafts_list(input_data: AgencyClientAdDraftsListInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    return await _agency_get(input_data.company_id or "", f"/clients/{cid}/ads/drafts")


async def agency_create_client_ad_draft(input_data: AgencyCreateClientAdDraftInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    body: dict[str, Any] = {
        "platform": input_data.platform,
        "campaignName": input_data.campaign_name,
        "adSetName": input_data.adset_name,
        "adName": input_data.ad_name,
        "objective": input_data.objective,
        "dailyBudget": input_data.daily_budget,
        "targetCountry": input_data.target_country,
        "targetGenders": input_data.target_genders,
        "ageMin": input_data.age_min,
        "ageMax": input_data.age_max,
        "primaryText": input_data.primary_text,
        "headline": input_data.headline,
        "description": input_data.description,
        "callToAction": input_data.call_to_action,
        "destinationUrl": input_data.destination_url,
        "imageUrl": input_data.image_url,
        "videoUrl": input_data.video_url,
        "notes": input_data.notes,
        "confirmedByAdmin": input_data.confirmed_by_admin,
    }
    return await _agency_post(input_data.company_id or "", f"/clients/{cid}/ads/draft", body)


async def agency_publish_client_ad(input_data: AgencyPublishClientAdInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    did = (input_data.draft_id or "").strip()
    if not cid or not did:
        return {"success": False, "error": "CLIENT_ID_AND_DRAFT_ID_REQUIRED"}
    return await _agency_post(input_data.company_id or "", f"/clients/{cid}/ads/publish", {"draftId": did})


agency_client_ad_profile_get_tool = FunctionTool(
    name="agency_client_ad_profile_get",
    description="Get a client's unified Ad Profile: Brand DNA, Meta/TikTok/Google/Snapchat account IDs, isolated desktop browserProfileId, and spend guardrails.",
    func=agency_client_ad_profile_get,
    input_model=AgencyClientAdProfileGetInput,
    format_result=_panel_formatter("ملف إعلانات العميل"),
    facts=ToolFacts("ملف إعلانات عميل الوكالة", "read", unlockable=True),
)

agency_client_ad_profile_update_tool = FunctionTool(
    name="agency_client_ad_profile_update",
    description="Update a client's Ad Profile (Brand DNA, platform IDs, browserProfileId, or spend guardrails). REQUIRES MERCHANT APPROVAL.",
    func=agency_client_ad_profile_update,
    input_model=AgencyClientAdProfileUpdateInput,
    format_result=_panel_formatter("تحديث ملف إعلانات العميل"),
    facts=ToolFacts("تحديث ملف إعلانات عميل الوكالة", "approval"),
)

agency_client_ad_drafts_list_tool = FunctionTool(
    name="agency_client_ad_drafts_list",
    description="List saved multi-platform ad drafts for a specific agency client.",
    func=agency_client_ad_drafts_list,
    input_model=AgencyClientAdDraftsListInput,
    format_result=_panel_formatter("مسودات إعلانات العميل"),
    facts=ToolFacts("مسودات إعلانات عميل الوكالة", "read", unlockable=True),
)

agency_create_client_ad_draft_tool = FunctionTool(
    name="agency_create_client_ad_draft",
    description="Create a multi-platform ad draft (Meta/TikTok/Google/Snapchat) scoped to a specific agency client (On-Platform or Off-Platform) with UTM injection & budget guardrails. REQUIRES MERCHANT APPROVAL.",
    func=agency_create_client_ad_draft,
    input_model=AgencyCreateClientAdDraftInput,
    format_result=_panel_formatter("إنشاء مسودة إعلان للعميل"),
    facts=ToolFacts("مسودة إعلان لعميل", "approval"),
)

agency_publish_client_ad_tool = FunctionTool(
    name="agency_publish_client_ad",
    description="Publish a saved client ad draft to Meta Ads (PAUSED) or mark ready for TikTok/Google/Snapchat execution. REQUIRES MERCHANT APPROVAL.",
    func=agency_publish_client_ad,
    input_model=AgencyPublishClientAdInput,
    format_result=_panel_formatter("نشر إعلان العميل"),
    facts=ToolFacts("نشر إعلان لعميل", "approval"),
)

class AgencyClientCreateInput(BaseModel):
    name: str = Field(description="Client or brand name (required)")
    contact_person: str | None = Field(default=None, description="Contact person name")
    email: str | None = Field(default=None, description="Client email address")
    phone: str | None = Field(default=None, description="Client phone or WhatsApp number")
    acquisition_source: str | None = Field(
        default=None,
        description="How the client was acquired (e.g. إحالة، فيسبوك، واتساب، موقع، إعلانات)",
    )
    pricing_model: str = Field(
        default="RETAINER",
        description="RETAINER | PERCENT_SPEND | PERCENT_SALES | FIXED_ORDER | FIXED_ITEM | HYBRID",
    )
    base_retainer: float = Field(default=0, ge=0, description="Monthly retainer fee in EGP")
    pricing_rate: float = Field(default=0, ge=0, description="Commission percentage for PERCENT_SPEND / PERCENT_SALES / HYBRID")
    monthly_budget: float = Field(default=0, ge=0, description="Client monthly ad budget in EGP")
    is_off_platform: bool = Field(default=False, description="True if the client does not have a MaxP store workspace yet")
    ad_account_id: str | None = Field(default=None, description="Optional Meta Ad Account ID (e.g. act_123456789)")
    whatsapp_group_id: str | None = Field(default=None, description="Optional linked WhatsApp group conversation ID (e.g. 'wa_<contactId>')")
    whatsapp_group_name: str | None = Field(default=None, description="Optional linked WhatsApp group name (e.g. 'Amazon Project')")
    status: str = Field(default="ACTIVE", description="ACTIVE | LEAD | PAUSED | COMPLETED")
    notes: str | None = Field(default=None, description="Contract or onboarding notes")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


_VALID_PRICING_MODELS = frozenset({"RETAINER", "PERCENT_SPEND", "PERCENT_SALES", "FIXED_ORDER", "FIXED_ITEM", "HYBRID"})
_VALID_HYBRID_TYPES = frozenset({"PERCENT_SPEND", "PERCENT_SALES", "FIXED_ORDER"})
_VALID_CLIENT_STATUSES = frozenset({"ACTIVE", "LEAD", "PAUSED", "COMPLETED"})


class AgencyClientUpdateInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    name: str | None = Field(default=None, description="Updated client or brand name")
    contact_person: str | None = Field(default=None, description="Updated contact person name")
    email: str | None = Field(default=None, description="Updated client email address")
    phone: str | None = Field(default=None, description="Updated client phone or WhatsApp number")
    acquisition_source: str | None = Field(default=None, description="How the client was acquired")
    pricing_model: str | None = Field(
        default=None,
        description="RETAINER | PERCENT_SPEND | PERCENT_SALES | FIXED_ORDER | FIXED_ITEM | HYBRID",
    )
    base_retainer: float | None = Field(default=None, ge=0, description="Monthly retainer fee in EGP")
    pricing_rate: float | None = Field(
        default=None,
        ge=0,
        description="Commission percentage for PERCENT_SPEND / PERCENT_SALES / HYBRID (e.g. 20 for 20%)",
    )
    fee_per_order: float | None = Field(default=None, ge=0, description="Fixed fee per order in EGP (FIXED_ORDER / HYBRID)")
    fee_per_item: float | None = Field(default=None, ge=0, description="Fixed fee per item in EGP (FIXED_ITEM)")
    hybrid_type: str | None = Field(default=None, description="PERCENT_SPEND | PERCENT_SALES | FIXED_ORDER (for HYBRID)")
    monthly_budget: float | None = Field(default=None, ge=0, description="Client monthly ad budget in EGP")
    target_roas: float | None = Field(default=None, ge=0, description="Target ROAS (e.g. 3.5)")
    target_cpa: float | None = Field(default=None, ge=0, description="Target CPA in EGP")
    is_off_platform: bool | None = Field(default=None, description="True if client does not have a MaxP store workspace")
    ad_account_id: str | None = Field(default=None, description="Optional Meta Ad Account ID (e.g. act_123456789)")
    whatsapp_group_id: str | None = Field(default=None, description="Optional linked WhatsApp group conversation ID (e.g. 'wa_<contactId>'; pass '' to unlink)")
    whatsapp_group_name: str | None = Field(default=None, description="Optional linked WhatsApp group name (e.g. 'Amazon Project')")
    status: str | None = Field(default=None, description="ACTIVE | LEAD | PAUSED | COMPLETED")
    notes: str | None = Field(default=None, description="Contract or onboarding notes")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientLinkCompanyInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list or agency_client_create)")
    link_existing_company_id: str | None = Field(
        default=None,
        description="Existing MaxP company ID the owner manages (omit together with link_existing_company_name to create a new company workspace)",
    )
    link_existing_company_name: str | None = Field(
        default=None,
        description="Existing MaxP company name the owner manages (e.g. 'Swan') — resolved against the owner's own companies",
    )
    currency: str = Field(default="EGP", description="Currency code if creating a new client workspace (default EGP)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyArchiveListInput(BaseModel):
    entry_type: str | None = Field(
        default=None,
        description="Optional filter: client | proposal | approval | service | dailyLog | extraService | payment",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientRestoreInput(BaseModel):
    client_id: str | None = Field(
        default=None,
        description="Archived agency client ID (e.g. cli_...) from agency_archive_list or user",
    )
    archive_entry_id: str | None = Field(
        default=None,
        description="Archive entry ID (arc_...) from agency_archive_list",
    )
    client_name: str | None = Field(
        default=None,
        description="Archived client name if ID is not known",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def agency_client_create(input_data: AgencyClientCreateInput) -> dict[str, Any]:
    name = (input_data.name or "").strip()
    if not name:
        return {"success": False, "error": "CLIENT_NAME_REQUIRED"}
    body: dict[str, Any] = {
        "name": name,
        "pricingModel": (input_data.pricing_model or "RETAINER").upper(),
        "baseRetainer": input_data.base_retainer,
        "monthlyRetainer": input_data.base_retainer,
        "pricingRate": input_data.pricing_rate,
        "monthlyBudget": input_data.monthly_budget,
        "isOffPlatform": bool(input_data.is_off_platform),
        "status": (input_data.status or "ACTIVE").upper(),
    }
    for key, value in (
        ("contactPerson", input_data.contact_person),
        ("email", input_data.email),
        ("phone", input_data.phone),
        ("acquisitionSource", input_data.acquisition_source),
        ("adAccountId", input_data.ad_account_id),
        ("whatsappGroupId", input_data.whatsapp_group_id),
        ("whatsappGroupName", input_data.whatsapp_group_name),
        ("notes", input_data.notes),
    ):
        if value:
            body[key] = str(value).strip()
    return await _agency_post(input_data.company_id or "", "/clients", body)


async def agency_client_update(input_data: AgencyClientUpdateInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}

    body: dict[str, Any] = {}
    if input_data.pricing_model is not None:
        pm = input_data.pricing_model.strip().upper()
        if pm not in _VALID_PRICING_MODELS:
            return {
                "success": False,
                "error": "INVALID_PRICING_MODEL",
                "allowed": sorted(_VALID_PRICING_MODELS),
            }
        body["pricingModel"] = pm
    if input_data.hybrid_type is not None:
        ht = input_data.hybrid_type.strip().upper()
        if ht not in _VALID_HYBRID_TYPES:
            return {
                "success": False,
                "error": "INVALID_HYBRID_TYPE",
                "allowed": sorted(_VALID_HYBRID_TYPES),
            }
        body["hybridType"] = ht
    if input_data.status is not None:
        st = input_data.status.strip().upper()
        if st not in _VALID_CLIENT_STATUSES:
            return {
                "success": False,
                "error": "INVALID_CLIENT_STATUS",
                "allowed": sorted(_VALID_CLIENT_STATUSES),
            }
        body["status"] = st

    if input_data.base_retainer is not None:
        body["baseRetainer"] = input_data.base_retainer
        body["monthlyRetainer"] = input_data.base_retainer
    for key, value in (
        ("pricingRate", input_data.pricing_rate),
        ("feePerOrder", input_data.fee_per_order),
        ("feePerItem", input_data.fee_per_item),
        ("monthlyBudget", input_data.monthly_budget),
        ("isOffPlatform", input_data.is_off_platform),
    ):
        if value is not None:
            body[key] = value

    for key, value in (
        ("name", input_data.name),
        ("contactPerson", input_data.contact_person),
        ("email", input_data.email),
        ("phone", input_data.phone),
        ("acquisitionSource", input_data.acquisition_source),
        ("adAccountId", input_data.ad_account_id),
        ("whatsappGroupId", input_data.whatsapp_group_id),
        ("whatsappGroupName", input_data.whatsapp_group_name),
        ("notes", input_data.notes),
    ):
        if value is not None:
            body[key] = str(value).strip()

    targets: dict[str, float] = {}
    if input_data.target_roas is not None:
        targets["roas"] = input_data.target_roas
    if input_data.target_cpa is not None:
        targets["cpa"] = input_data.target_cpa
    if targets:
        body["targets"] = targets

    if not body:
        return {"success": False, "error": "NO_UPDATE_FIELDS_PROVIDED"}

    return await _agency_put(input_data.company_id or "", f"/clients/{cid}", body)


async def agency_client_link_company(input_data: AgencyClientLinkCompanyInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    body: dict[str, Any] = {"currency": (input_data.currency or "EGP").upper()}
    if input_data.link_existing_company_id:
        body["linkExistingCompanyId"] = input_data.link_existing_company_id.strip()
    if input_data.link_existing_company_name:
        body["linkExistingCompanyName"] = input_data.link_existing_company_name.strip()
    asker = asking_user()
    extra_headers = {"x-asking-user-id": asker[0]} if asker and asker[0] else None
    return await _agency_post(
        input_data.company_id or "",
        f"/clients/{cid}/provision-workspace",
        body,
        extra_headers=extra_headers,
    )


async def agency_archive_list(input_data: AgencyArchiveListInput) -> dict[str, Any]:
    """List items currently in the agency archive (e.g. archived clients with daysLeft, paymentsCount, partnershipId)."""
    res = await _agency_get(input_data.company_id or "", "/archive")
    if not isinstance(res, dict) or res.get("success") is False:
        return res
    data = res.get("data") or {}
    items = list(data.get("items") or [])
    entry_type = (input_data.entry_type or "").strip()
    if entry_type:
        items = [item for item in items if str(item.get("type") or "") == entry_type]
    return {
        "success": True,
        "items": items,
        "total": len(items),
        "retentionDays": data.get("retentionDays", 30),
    }


async def agency_client_restore(input_data: AgencyClientRestoreInput) -> dict[str, Any]:
    """Restore an archived agency client (with its payments and active partnership link) back to active clients."""
    cid = (input_data.client_id or "").strip()
    eid = (input_data.archive_entry_id or "").strip()
    cname = (input_data.client_name or "").strip()
    if not (cid or eid or cname):
        return {"success": False, "error": "CLIENT_IDENTIFIER_REQUIRED"}

    body: dict[str, Any] = {}
    if cid:
        body["clientId"] = cid
    if eid:
        body["archiveEntryId"] = eid
    if cname:
        body["clientName"] = cname

    asker = asking_user()
    extra_headers = {"x-asking-user-id": asker[0]} if asker and asker[0] else None
    return await _agency_post(
        input_data.company_id or "",
        "/clients/restore",
        body,
        extra_headers=extra_headers,
    )


agency_archive_list_tool = FunctionTool(
    name="agency_archive_list",
    description=(
        "List items in the agency archive (archived clients, proposals, approvals, services, logs) "
        "including archive entry ID, target client ID, remaining days before auto-purge, payments count, and partnership ID."
    ),
    func=agency_archive_list,
    input_model=AgencyArchiveListInput,
    format_result=_panel_formatter("أرشيف الوكالة"),
    facts=ToolFacts("أرشيف الوكالة", "read"),
)

agency_client_restore_tool = FunctionTool(
    name="agency_client_restore",
    description=(
        "Restore an archived agency client (by client_id, archive_entry_id, or client_name) back to active clients "
        "along with its archived payments and active partnership link, and record it in agency activity log. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_client_restore,
    input_model=AgencyClientRestoreInput,
    format_result=_panel_formatter("استرجاع عميل مؤرشف للوكالة"),
    facts=ToolFacts("استرجاع عميل مؤرشف للوكالة", "approval"),
)


agency_client_create_tool = FunctionTool(
    name="agency_client_create",
    description=(
        "Add a new client to the agency portfolio with pricing model, budget, contact info, and optional acquisition source. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_client_create,
    input_model=AgencyClientCreateInput,
    format_result=_panel_formatter("إضافة عميل جديد للوكالة"),
    facts=ToolFacts("إضافة عميل جديد للوكالة", "approval"),
)

agency_client_update_tool = FunctionTool(
    name="agency_client_update",
    description=(
        "Update an existing agency client's pricing model (RETAINER | PERCENT_SPEND | PERCENT_SALES | FIXED_ORDER | FIXED_ITEM | HYBRID), "
        "commission rate, retainer, monthly ad budget, ROAS/CPA targets, status, or contact details. REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_client_update,
    input_model=AgencyClientUpdateInput,
    format_result=_panel_formatter("تحديث بيانات العميل"),
    facts=ToolFacts("تحديث بيانات ونموذج سعر العميل", "approval"),
)

agency_client_link_company_tool = FunctionTool(
    name="agency_client_link_company",
    description=(
        "Link an agency client to an existing MaxP company workspace the owner manages (by ID or name), "
        "or provision a brand-new MaxP company workspace for that client if neither ID nor name is provided. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_client_link_company,
    input_model=AgencyClientLinkCompanyInput,
    format_result=_panel_formatter("ربط/تجهيز مساحة عمل لعميل الوكالة"),
    facts=ToolFacts("ربط/تجهيز مساحة عمل لعميل الوكالة", "approval"),
)

class AgencyApprovalModesGetInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def agency_approval_modes_get(input_data: AgencyApprovalModesGetInput) -> dict[str, Any]:
    """Read the agency's per-action approval modes (HUMAN / AUTO / AUTO_WITH_LIMITS) and action catalog."""
    res = await _agency_get(input_data.company_id or "", "/settings")
    if not isinstance(res, dict) or res.get("success") is False:
        return res
    data = res.get("data") or {}
    settings = data.get("settings") or {}
    return {
        "success": True,
        "approvalModes": settings.get("approvalModes") or {},
        "approvalActionCatalog": data.get("approvalActionCatalog") or [],
        "settingsPath": "/agency?tab=settings",
    }


agency_approval_modes_get_tool = FunctionTool(
    name="agency_approval_modes_get",
    description="Read the agency workspace per-action approval modes (AUTO, HUMAN, AUTO_WITH_LIMITS) and caps.",
    func=agency_approval_modes_get,
    input_model=AgencyApprovalModesGetInput,
    format_result=_panel_formatter("إعدادات وضع الموافقات في الوكالة"),
    facts=ToolFacts("وضع الموافقات في الوكالة", "read", unlockable=True),
)


class AgencyTasksListInput(BaseModel):
    status: str | None = Field(default=None, description="Optional filter: PENDING | IN_PROGRESS | COMPLETED | CANCELLED")
    activity_type: str | None = Field(default=None, description="Optional filter: TASK | REMINDER | VISIT")
    client_id: str | None = Field(default=None, description="Optional agency client ID filter")
    limit: int = Field(default=30, ge=1, le=200, description="Max tasks to return")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyTaskCreateInput(BaseModel):
    title: str = Field(description="Task, reminder, or visit title")
    activity_type: str = Field(default="TASK", description="TASK | REMINDER | VISIT")
    due_at: str | None = Field(default=None, description="ISO date/datetime for the activity (e.g. '2026-12-30T14:00:00')")
    remind_at: str | None = Field(default=None, description="Optional ISO reminder datetime")
    reminder_minutes_before: int | None = Field(default=None, ge=0, description="Optional minutes before due_at to set reminder")
    client_id: str | None = Field(default=None, description="Optional agency client ID")
    client_name: str | None = Field(default=None, description="Optional agency client name")
    assignee_id: str | None = Field(default=None, description="Optional team member user ID")
    assignee_name: str | None = Field(default=None, description="Optional team member name")
    priority: str = Field(default="MEDIUM", description="LOW | MEDIUM | HIGH | URGENT")
    notes: str | None = Field(default=None, description="Optional details or visit location/agenda")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyTaskUpdateInput(BaseModel):
    task_id: str = Field(description="Scheduled agency task ID (from agency_tasks_list)")
    status: str | None = Field(default=None, description="PENDING | IN_PROGRESS | COMPLETED | CANCELLED")
    due_at: str | None = Field(default=None, description="New ISO date/datetime")
    remind_at: str | None = Field(default=None, description="New ISO reminder datetime")
    assignee_id: str | None = Field(default=None, description="New team member user ID")
    assignee_name: str | None = Field(default=None, description="New team member name")
    priority: str | None = Field(default=None, description="LOW | MEDIUM | HIGH | URGENT")
    notes: str | None = Field(default=None, description="Updated notes")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def agency_tasks_list(input_data: AgencyTasksListInput) -> dict[str, Any]:
    params: dict[str, Any] = {"limit": input_data.limit}
    if input_data.status:
        params["status"] = input_data.status.strip().upper()
    if input_data.activity_type:
        params["activityType"] = input_data.activity_type.strip().upper()
    if input_data.client_id:
        params["clientId"] = input_data.client_id.strip()
    return await _agency_get(input_data.company_id or "", "/tasks", params)


async def agency_task_create(input_data: AgencyTaskCreateInput) -> dict[str, Any]:
    title = (input_data.title or "").strip()
    if not title:
        return {"success": False, "error": "TASK_TITLE_REQUIRED"}
    body: dict[str, Any] = {
        "title": title,
        "activityType": (input_data.activity_type or "TASK").strip().upper(),
        "priority": (input_data.priority or "MEDIUM").strip().upper(),
    }
    for key, value in (
        ("dueAt", input_data.due_at),
        ("remindAt", input_data.remind_at),
        ("clientId", input_data.client_id),
        ("clientName", input_data.client_name),
        ("assigneeId", input_data.assignee_id),
        ("assigneeName", input_data.assignee_name),
        ("notes", input_data.notes),
    ):
        if value:
            body[key] = str(value).strip()
    if input_data.reminder_minutes_before is not None:
        body["reminderMinutesBefore"] = input_data.reminder_minutes_before
    return await _agency_post(input_data.company_id or "", "/tasks", body)


async def agency_task_update(input_data: AgencyTaskUpdateInput) -> dict[str, Any]:
    tid = (input_data.task_id or "").strip()
    if not tid:
        return {"success": False, "error": "TASK_ID_REQUIRED"}
    body: dict[str, Any] = {}
    for key, value in (
        ("status", input_data.status.strip().upper() if input_data.status else None),
        ("dueAt", input_data.due_at),
        ("remindAt", input_data.remind_at),
        ("assigneeId", input_data.assignee_id),
        ("assigneeName", input_data.assignee_name),
        ("priority", input_data.priority.strip().upper() if input_data.priority else None),
        ("notes", input_data.notes),
    ):
        if value is not None:
            body[key] = str(value).strip()
    return await _agency_write("PATCH", input_data.company_id or "", f"/tasks/{tid}", body)


agency_tasks_list_tool = FunctionTool(
    name="agency_tasks_list",
    description="List scheduled agency activities, tasks, reminders, and client visits with due dates, assignees, and status.",
    func=agency_tasks_list,
    input_model=AgencyTasksListInput,
    format_result=_panel_formatter("أنشطة ومهام الوكالة المجدولة"),
    facts=ToolFacts("مهام وأنشطة الوكالة", "read"),
)

agency_task_create_tool = FunctionTool(
    name="agency_task_create",
    description="Schedule a new agency task, reminder, or client visit with due date, assignee, optional client, and reminder. REQUIRES MERCHANT APPROVAL.",
    func=agency_task_create,
    input_model=AgencyTaskCreateInput,
    format_result=_panel_formatter("جدولة نشاط/مهمة للوكالة"),
    facts=ToolFacts("جدولة نشاط للوكالة", "approval"),
)

agency_task_update_tool = FunctionTool(
    name="agency_task_update",
    description="Update status, due date, reminder, or assignee of a scheduled agency task/activity. REQUIRES MERCHANT APPROVAL.",
    func=agency_task_update,
    input_model=AgencyTaskUpdateInput,
    format_result=_panel_formatter("تحديث نشاط/مهمة للوكالة"),
    facts=ToolFacts("تحديث نشاط بالوكالة", "approval"),
)


_PARTNERSHIP_BASE = "/api/v1/agency-partnership"


async def _partnership_request(
    method: str,
    company_id: str,
    path: str,
    json_body: dict[str, Any] | None = None,
    extra_headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID", "endpoint": path}
    client = get_backend_client()
    headers = {"x-company-id": company_id}
    if extra_headers:
        headers.update(extra_headers)
    try:
        return await client._request(
            method,
            f"{_PARTNERSHIP_BASE}{path}",
            json_body=json_body,
            headers=headers,
        )
    except Exception as exc:
        return {"success": False, "error": str(exc), "endpoint": path}


class AgencyPartnershipsListInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyPartnershipRequestInput(BaseModel):
    target_company_identifier: str | None = Field(
        default=None,
        description="Target client company ID, public code, slug, email, or name (omit to generate a shareable invite link)",
    )
    client_id: str | None = Field(default=None, description="Optional agency client ID to link upon approval")
    ads_level: str = Field(default="MANAGE", description="NONE | REPORT_ONLY | MANAGE | MANAGE_SPEND")
    orders_inventory_level: str = Field(default="REPORT_ONLY", description="NONE | REPORT_ONLY | MANAGE | MANAGE_SPEND")
    inbox_level: str = Field(default="REPORT_ONLY", description="NONE | REPORT_ONLY | MANAGE | MANAGE_SPEND")
    hr_level: str = Field(default="NONE", description="NONE | REPORT_ONLY | MANAGE | MANAGE_SPEND")
    note: str | None = Field(default=None, description="Optional invitation message to the client owner")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyPartnershipAuditListInput(BaseModel):
    partnership_id: str = Field(description="Partnership ID from agency_partnerships_list")
    limit: int = Field(default=30, ge=1, le=200, description="Max audit entries to return")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyPartnershipRevokeInput(BaseModel):
    partnership_id: str = Field(description="Partnership ID to withdraw/cancel (PENDING) or revoke (ACTIVE)")
    reason: str | None = Field(default=None, description="Optional reason for withdrawing/revoking")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientLinkPartnershipInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    partnership_id: str | None = Field(
        default=None,
        description="Optional specific ACTIVE partnership ID (from agency_partnerships_list). Omit to auto-pick the newest active partnership.",
    )
    ad_account_id: str | None = Field(
        default=None,
        description="Optional Meta Ad Account ID (act_...) to bind; otherwise auto-discovered from partner company.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientSyncMetaInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list)")
    date_from: str | None = Field(default=None, description="Start date YYYY-MM-DD (defaults to last 30 days)")
    date_to: str | None = Field(default=None, description="End date YYYY-MM-DD (defaults to today)")
    ad_account_id: str | None = Field(
        default=None,
        description="Optional Meta Ad Account ID (act_...); auto-resolved from client or active partner company if omitted.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyClientOrdersSummaryInput(BaseModel):
    client_id: str = Field(description="Agency client ID (from agency_clients_list) or client name")
    month: str | None = Field(default=None, description="Month as YYYY-MM (defaults to current month)")
    date_from: str | None = Field(default=None, description="Optional start date YYYY-MM-DD")
    date_to: str | None = Field(default=None, description="Optional end date YYYY-MM-DD")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompanyAgencyPartnershipsListInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompanyAgencyPartnershipManageInput(BaseModel):
    action: str = Field(description="approve | update_permissions | revoke")
    partnership_id: str | None = Field(default=None, description="Partnership ID (from company_agency_partnerships_list)")
    invite_token: str | None = Field(default=None, description="Invite token (if approving from an invite link)")
    ads_level: str | None = Field(default=None, description="NONE | REPORT_ONLY | MANAGE | MANAGE_SPEND")
    orders_inventory_level: str | None = Field(default=None, description="NONE | REPORT_ONLY | MANAGE | MANAGE_SPEND")
    inbox_level: str | None = Field(default=None, description="NONE | REPORT_ONLY | MANAGE | MANAGE_SPEND")
    hr_level: str | None = Field(default=None, description="NONE | REPORT_ONLY | MANAGE | MANAGE_SPEND")
    reason: str | None = Field(default=None, description="Optional reason when revoking")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyPartnerAgentsListInput(BaseModel):
    client: str | None = Field(
        default=None,
        description="Optional partner client name (e.g. 'Swan' / 'سوان'), partnership ID (part_...), agency client ID, or linked company ID. Omit to list agents across all active partner companies.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyPartnerAgentAskInput(BaseModel):
    client: str = Field(
        description="Partner client name (e.g. 'Swan' / 'سوان'), partnership ID (part_...), agency client ID, or linked company ID",
    )
    task_goal: str = Field(
        description="Clear, read-only question or information request for the partner company's agent (e.g. 'ما هو حساب الإعلانات المربوط والحملات الشغالة؟')",
    )
    target_role: str | None = Field(
        default=None,
        description="Optional specialist role on the partner company (e.g. 'MEDIA_BUYER', 'EXECUTIVE_ASSISTANT', 'STORE_MANAGER', 'INVENTORY', 'SUPPORT'). Omit to auto-select the best matching active agent.",
    )
    agent_id: str | None = Field(
        default=None,
        description="Optional exact agent ID from agency_partner_agents_list",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def agency_partnerships_list(input_data: AgencyPartnershipsListInput) -> dict[str, Any]:
    return await _agency_get(input_data.company_id or "", "/partnerships")


async def agency_partnership_request(input_data: AgencyPartnershipRequestInput) -> dict[str, Any]:
    body: dict[str, Any] = {
        "requestedModules": {
            "ads": (input_data.ads_level or "MANAGE").strip().upper(),
            "orders_inventory": (input_data.orders_inventory_level or "REPORT_ONLY").strip().upper(),
            "inbox": (input_data.inbox_level or "REPORT_ONLY").strip().upper(),
            "hr": (input_data.hr_level or "NONE").strip().upper(),
        }
    }
    if input_data.target_company_identifier:
        body["targetCompanyIdentifier"] = input_data.target_company_identifier.strip()
    if input_data.client_id:
        body["clientId"] = input_data.client_id.strip()
    if input_data.note:
        body["note"] = input_data.note.strip()
    asker = asking_user()
    extra_headers = {"x-asking-user-id": asker[0]} if asker and asker[0] else None
    return await _agency_post(input_data.company_id or "", "/partnerships", body, extra_headers=extra_headers)


async def agency_partnership_audit_list(input_data: AgencyPartnershipAuditListInput) -> dict[str, Any]:
    pid = (input_data.partnership_id or "").strip()
    if not pid:
        return {"success": False, "error": "PARTNERSHIP_ID_REQUIRED"}
    return await _agency_get(input_data.company_id or "", f"/partnerships/{pid}/audit", {"limit": input_data.limit})


async def agency_partnership_revoke(input_data: AgencyPartnershipRevokeInput) -> dict[str, Any]:
    pid = (input_data.partnership_id or "").strip()
    if not pid:
        return {"success": False, "error": "PARTNERSHIP_ID_REQUIRED"}
    asker = asking_user()
    extra_headers = {"x-asking-user-id": asker[0]} if asker and asker[0] else None
    body: dict[str, Any] = {}
    if input_data.reason and input_data.reason.strip():
        body["reason"] = input_data.reason.strip()
    return await _agency_post(
        input_data.company_id or "",
        f"/partnerships/{pid}/revoke",
        body,
        extra_headers=extra_headers,
    )


async def agency_client_link_partnership(input_data: AgencyClientLinkPartnershipInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    asker = asking_user()
    extra_headers = {"x-asking-user-id": asker[0]} if asker and asker[0] else None
    body: dict[str, Any] = {}
    if input_data.partnership_id and input_data.partnership_id.strip():
        body["partnershipId"] = input_data.partnership_id.strip()
    if input_data.ad_account_id and input_data.ad_account_id.strip():
        body["adAccountId"] = input_data.ad_account_id.strip()
    return await _agency_post(
        input_data.company_id or "",
        f"/clients/{cid}/link-partnership",
        body,
        extra_headers=extra_headers,
    )


async def agency_client_sync_meta(input_data: AgencyClientSyncMetaInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    body: dict[str, Any] = {}
    if input_data.date_from and input_data.date_from.strip():
        body["from"] = input_data.date_from.strip()
    if input_data.date_to and input_data.date_to.strip():
        body["to"] = input_data.date_to.strip()
    if input_data.ad_account_id and input_data.ad_account_id.strip():
        body["adAccountId"] = input_data.ad_account_id.strip()
    return await _agency_post(input_data.company_id or "", f"/clients/{cid}/sync-meta", body)


async def agency_client_orders_summary(input_data: AgencyClientOrdersSummaryInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    params: dict[str, Any] = {}
    if input_data.month and input_data.month.strip():
        params["month"] = input_data.month.strip()
    if input_data.date_from and input_data.date_from.strip():
        params["from"] = input_data.date_from.strip()
    if input_data.date_to and input_data.date_to.strip():
        params["to"] = input_data.date_to.strip()
    return await _agency_get(input_data.company_id or "", f"/clients/{cid}/orders-summary", params or None)


async def company_agency_partnerships_list(input_data: CompanyAgencyPartnershipsListInput) -> dict[str, Any]:
    return await _partnership_request("GET", input_data.company_id or "", "/incoming")


async def company_agency_partnership_manage(input_data: CompanyAgencyPartnershipManageInput) -> dict[str, Any]:
    act = (input_data.action or "").strip().lower()
    if act not in ("approve", "update_permissions", "revoke"):
        return {"success": False, "error": "INVALID_ACTION", "allowed": ["approve", "update_permissions", "revoke"]}
    asker = asking_user()
    extra_headers = {"x-asking-user-id": asker[0]} if asker and asker[0] else None
    modules_patch: dict[str, str] = {}
    for field_name, mod_key in (
        ("ads_level", "ads"),
        ("orders_inventory_level", "orders_inventory"),
        ("inbox_level", "inbox"),
        ("hr_level", "hr"),
    ):
        val = getattr(input_data, field_name, None)
        if val:
            modules_patch[mod_key] = val.strip().upper()

    cid = input_data.company_id or ""
    if act == "approve":
        if input_data.invite_token:
            body = {"approvedModules": modules_patch} if modules_patch else {}
            return await _partnership_request(
                "POST",
                cid,
                f"/invite/{input_data.invite_token.strip()}/approve",
                json_body=body,
                extra_headers=extra_headers,
            )
        pid = (input_data.partnership_id or "").strip()
        if not pid:
            return {"success": False, "error": "PARTNERSHIP_ID_OR_TOKEN_REQUIRED"}
        body = {"approvedModules": modules_patch} if modules_patch else {}
        return await _partnership_request("POST", cid, f"/{pid}/approve", json_body=body, extra_headers=extra_headers)

    pid = (input_data.partnership_id or "").strip()
    if not pid:
        return {"success": False, "error": "PARTNERSHIP_ID_REQUIRED"}
    if act == "update_permissions":
        return await _partnership_request(
            "PATCH",
            cid,
            f"/{pid}/permissions",
            json_body={"approvedModules": modules_patch},
            extra_headers=extra_headers,
        )
    return await _partnership_request(
        "POST",
        cid,
        f"/{pid}/revoke",
        json_body={"reason": (input_data.reason or "").strip()},
        extra_headers=extra_headers,
    )


agency_partnerships_list_tool = FunctionTool(
    name="agency_partnerships_list",
    description="List agency partnerships (pending invites, active managed client companies, per-module permissions, and invite links).",
    func=agency_partnerships_list,
    input_model=AgencyPartnershipsListInput,
    format_result=_panel_formatter("شراكات الوكالة"),
    facts=ToolFacts("شراكات الوكالة", "read"),
)

agency_partnership_request_tool = FunctionTool(
    name="agency_partnership_request",
    description=(
        "Send a one-click Agency Partnership request to an existing client company (by ID, public code, slug, email, or name) "
        "or generate an invite link with per-module permission levels (ads, orders_inventory, inbox, hr). REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_partnership_request,
    input_model=AgencyPartnershipRequestInput,
    format_result=_panel_formatter("إرسال طلب شراكة وكالة"),
    facts=ToolFacts("طلب شراكة وكالة", "approval"),
)

agency_partnership_audit_list_tool = FunctionTool(
    name="agency_partnership_audit_list",
    description="Read the audit log of who from the agency opened or modified what and when on a managed client company.",
    func=agency_partnership_audit_list,
    input_model=AgencyPartnershipAuditListInput,
    format_result=_panel_formatter("سجل تدقيق شراكة الوكالة"),
    facts=ToolFacts("سجل تدقيق شراكة الوكالة", "read"),
)

agency_partnership_revoke_tool = FunctionTool(
    name="agency_partnership_revoke",
    description=(
        "Withdraw/cancel a PENDING agency partnership request or revoke an ACTIVE partnership from the agency side. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_partnership_revoke,
    input_model=AgencyPartnershipRevokeInput,
    format_result=_panel_formatter("سحب/إلغاء شراكة الوكالة"),
    facts=ToolFacts("سحب/إلغاء شراكة الوكالة", "approval"),
)

agency_client_link_partnership_tool = FunctionTool(
    name="agency_client_link_partnership",
    description=(
        "Bind or re-link an existing agency client record to an ACTIVE agency partnership (syncs linkedCompanyId, "
        "permissions, and Meta ad profile/account IDs from the partner company). REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_client_link_partnership,
    input_model=AgencyClientLinkPartnershipInput,
    format_result=_panel_formatter("ربط العميل بالشراكة النشطة"),
    facts=ToolFacts("ربط العميل بالشراكة النشطة", "approval"),
)

agency_client_sync_meta_tool = FunctionTool(
    name="agency_client_sync_meta",
    description=(
        "Sync daily Meta Ads spend and purchases for an agency client (supports both direct adAccountId and "
        "partnered client companies with active ads permission). Safe for daily scheduled reports."
    ),
    func=agency_client_sync_meta,
    input_model=AgencyClientSyncMetaInput,
    format_result=_panel_formatter("مزامنة إنفاق ميتا للعميل"),
    facts=ToolFacts("مزامنة إنفاق ميتا للعميل", "light", unlockable=True),
)

agency_client_orders_summary_tool = FunctionTool(
    name="agency_client_orders_summary",
    description=(
        "Read order counts by status (including DELIVERED orders), revenue, and fee calculation preview for a "
        "partnered agency client company within a month or date range. Enforces orders_inventory partnership permission."
    ),
    func=agency_client_orders_summary,
    input_model=AgencyClientOrdersSummaryInput,
    format_result=_panel_formatter("ملخص أوردرات العميل الشريك"),
    facts=ToolFacts("ملخص أوردرات العميل الشريك", "read", unlockable=True),
)

company_agency_partnerships_list_tool = FunctionTool(
    name="company_agency_partnerships_list",
    description="List incoming agency partnership requests and the active managing agency badge & per-module permissions for the current company.",
    func=company_agency_partnerships_list,
    input_model=CompanyAgencyPartnershipsListInput,
    format_result=_panel_formatter("شراكات الوكالات الواردة للشركة"),
    facts=ToolFacts("شراكات الوكالات", "read"),
)

company_agency_partnership_manage_tool = FunctionTool(
    name="company_agency_partnership_manage",
    description=(
        "Approve an agency partnership request, update/reduce per-module permissions, or revoke an agency partnership on the current company. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=company_agency_partnership_manage,
    input_model=CompanyAgencyPartnershipManageInput,
    format_result=_panel_formatter("إدارة صلاحيات شراكة الوكالة"),
    facts=ToolFacts("إدارة شراكة الوكالة", "approval"),
)


_PARTNER_ROLE_MODULE: dict[str, str] = {
    "MEDIA_BUYER": "ads",
    "CONTENT_ANALYST": "ads",
    "COMPETITOR": "ads",
    "MARKETING": "ads",
    "STORE_DESIGNER": "ads",
    "ORDER": "orders_inventory",
    "ORDER_CONFIRMATION": "orders_inventory",
    "SHIPPING": "orders_inventory",
    "INVENTORY": "orders_inventory",
    "PRICING": "orders_inventory",
    "SALES": "orders_inventory",
    "SALES_REP": "orders_inventory",
    "SMART_SELLER": "orders_inventory",
    "PRODUCT_CREATOR": "orders_inventory",
    "AOV_SPECIALIST": "orders_inventory",
    "STORE_MANAGER": "orders_inventory",
    "GROWTH_DIRECTOR": "orders_inventory",
    "SUPPORT": "inbox",
    "WHATSAPP": "inbox",
    "MESSENGER": "inbox",
    "UNIFIED_INBOX": "inbox",
    "HR_ASSISTANT": "hr",
    "HR": "hr",
}

_PARTNER_ADS_HINTS = (
    "اعلان", "إعلان", "اعلانات", "إعلانات", "حمل", "ميتا", "فيسبوك", "انستجرام",
    "تيك توك", "جوجل", "بكسل", "بيكسل", "roas", "cpa", "ads", "ad account", "campaign", "meta", "pixel",
)
_PARTNER_COMMERCE_HINTS = (
    "طلب", "طلبات", "اوردر", "أوردر", "مخزون", "منتج", "مبيعات", "شحن", "مرتجع",
    "order", "orders", "stock", "inventory", "product", "sales", "shipping",
)
_PARTNER_INBOX_HINTS = ("رسائل", "رسايل", "محادث", "واتساب", "شيك", "دعم", "inbox", "whatsapp", "support", "message")
_PARTNER_HR_HINTS = ("موظف", "حضور", "انصراف", "راتب", "رواتب", "اجازه", "إجازة", "hr", "attendance", "payroll")


def _is_partner_role_allowed(role: str, approved_modules: dict[str, str]) -> bool:
    role_upper = str(role or "").strip().upper()
    if not approved_modules or not any(str(v or "NONE").upper() != "NONE" for v in approved_modules.values()):
        return False
    mod_key = _PARTNER_ROLE_MODULE.get(role_upper)
    if mod_key:
        return str(approved_modules.get(mod_key) or "NONE").upper() != "NONE"
    return True


async def _collect_partner_agents(partner_company_id: str, manager: Any) -> list[dict[str, Any]]:
    loader = getattr(manager, "_load_company_agents_from_db", None)
    if callable(loader):
        await loader(partner_company_id)
    raw = await manager.list_agents(partner_company_id)
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for item in raw or []:
        aid = str(item.get("id") or "").strip()
        if not aid or aid in seen:
            continue
        status = str(item.get("status") or "ACTIVE").upper()
        if status != "ACTIVE":
            continue
        seen.add(aid)
        out.append({
            "id": aid,
            "name": item.get("name") or item.get("role") or aid,
            "role": str(item.get("role") or "").upper(),
            "status": status,
        })
    return out


def _pick_partner_agent(
    agents: list[dict[str, Any]],
    approved_modules: dict[str, str],
    target_role: str | None,
    agent_id: str | None,
    task_goal: str,
    role_aliases: dict[str, str],
    default_templates: dict[str, Any],
) -> tuple[str | None, str | None, str | None]:
    if agent_id:
        aid = agent_id.strip()
        hit = next((a for a in agents if a["id"] == aid), None)
        if not hit:
            return None, None, "PARTNER_AGENT_NOT_FOUND"
        if not _is_partner_role_allowed(hit["role"], approved_modules):
            return None, None, "PARTNER_MODULE_DENIED"
        return hit["id"], hit["role"], None

    if target_role:
        clean_role = target_role.strip()
        canonical = role_aliases.get(clean_role, role_aliases.get(clean_role.upper(), clean_role.upper()))
        if not _is_partner_role_allowed(canonical, approved_modules):
            return None, None, "PARTNER_MODULE_DENIED"
        hit = next((a for a in agents if a["role"] == canonical), None)
        if hit:
            return hit["id"], canonical, None
        if canonical in default_templates:
            return None, canonical, None
        return None, None, "PARTNER_AGENT_NOT_FOUND"

    goal_low = (task_goal or "").lower()
    if any(h in goal_low for h in _PARTNER_ADS_HINTS) and str(approved_modules.get("ads") or "NONE").upper() != "NONE":
        preferred = ["MEDIA_BUYER", "CONTENT_ANALYST", "COMPETITOR", "EXECUTIVE_ASSISTANT", "STORE_MANAGER"]
    elif any(h in goal_low for h in _PARTNER_COMMERCE_HINTS) and str(approved_modules.get("orders_inventory") or "NONE").upper() != "NONE":
        preferred = ["STORE_MANAGER", "ORDER_CONFIRMATION", "INVENTORY", "SALES", "EXECUTIVE_ASSISTANT"]
    elif any(h in goal_low for h in _PARTNER_INBOX_HINTS) and str(approved_modules.get("inbox") or "NONE").upper() != "NONE":
        preferred = ["SUPPORT", "EXECUTIVE_ASSISTANT", "STORE_MANAGER"]
    elif any(h in goal_low for h in _PARTNER_HR_HINTS) and str(approved_modules.get("hr") or "NONE").upper() != "NONE":
        preferred = ["HR_ASSISTANT", "EXECUTIVE_ASSISTANT"]
    else:
        preferred = ["EXECUTIVE_ASSISTANT", "STORE_MANAGER", "MEDIA_BUYER", "CEO", "SUPPORT", "INVENTORY", "CONTENT_ANALYST"]

    reachable = [a for a in agents if _is_partner_role_allowed(a["role"], approved_modules)]
    for role in preferred:
        hit = next((a for a in reachable if a["role"] == role), None)
        if hit:
            return hit["id"], hit["role"], None
    if reachable:
        return reachable[0]["id"], reachable[0]["role"], None

    for role in preferred:
        if role in default_templates and _is_partner_role_allowed(role, approved_modules):
            return None, role, None
    return None, None, "PARTNER_AGENT_NOT_FOUND"


async def agency_partner_agents_list(input_data: AgencyPartnerAgentsListInput) -> dict[str, Any]:
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID"}

    from src.services.agent_manager_service import get_agent_manager_service

    manager = get_agent_manager_service()
    client_ref = (input_data.client or "").strip()

    if client_ref:
        auth = await _agency_post(
            company_id,
            "/partnerships/authorize-agent-access",
            {"client": client_ref, "action": "LIST_AGENTS"},
        )
        if not isinstance(auth, dict) or auth.get("success") is False:
            out = dict(auth) if isinstance(auth, dict) else {"success": False, "error": "PARTNER_ACCESS_FAILED"}
            if isinstance(auth, dict) and auth.get("availablePartners") is not None:
                out["available_partners"] = auth["availablePartners"]
            return out
        data = auth.get("data") or {}
        partner_cid = str(data.get("clientCompanyId") or "").strip()
        approved_modules = data.get("approvedModules") or {}
        agents = await _collect_partner_agents(partner_cid, manager)
        annotated = [
            {**a, "reachable": _is_partner_role_allowed(a["role"], approved_modules)}
            for a in agents
        ]
        return {
            "success": True,
            "partnership_id": data.get("partnershipId"),
            "client_company_id": partner_cid,
            "client_name": data.get("clientName"),
            "approved_modules": approved_modules,
            "agents": annotated,
        }

    partnerships_res = await _agency_get(company_id, "/partnerships")
    if not isinstance(partnerships_res, dict) or partnerships_res.get("success") is False:
        return partnerships_res if isinstance(partnerships_res, dict) else {"success": False, "error": "PARTNERSHIPS_FETCH_FAILED"}

    rows = partnerships_res.get("data") or []
    partners: list[dict[str, Any]] = []
    for p in rows:
        if str(p.get("status") or "").upper() != "ACTIVE" or not p.get("clientCompanyId"):
            continue
        partner_cid = str(p["clientCompanyId"])
        approved_modules = p.get("approvedModules") or {}
        agents = await _collect_partner_agents(partner_cid, manager)
        partners.append({
            "partnership_id": p.get("id"),
            "client_company_id": partner_cid,
            "client_name": p.get("clientName"),
            "approved_modules": approved_modules,
            "agents": [
                {**a, "reachable": _is_partner_role_allowed(a["role"], approved_modules)}
                for a in agents
            ],
        })

    return {"success": True, "partners": partners, "count": len(partners)}


async def agency_partner_agent_ask(input_data: AgencyPartnerAgentAskInput) -> dict[str, Any]:
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID"}
    client_ref = (input_data.client or "").strip()
    if not client_ref:
        return {"success": False, "error": "CLIENT_REQUIRED"}
    task_goal = (input_data.task_goal or "").strip()
    if not task_goal:
        return {"success": False, "error": "TASK_GOAL_REQUIRED"}

    asker = asking_user()
    extra_headers = {"x-asking-user-id": asker[0]} if asker and asker[0] else None

    auth = await _agency_post(
        company_id,
        "/partnerships/authorize-agent-access",
        {
            "client": client_ref,
            "action": "LIST_AGENTS",
        },
        extra_headers=extra_headers,
    )
    if not isinstance(auth, dict) or auth.get("success") is False:
        out = dict(auth) if isinstance(auth, dict) else {"success": False, "error": "PARTNER_ACCESS_FAILED"}
        if isinstance(auth, dict) and auth.get("availablePartners") is not None:
            out["available_partners"] = auth["availablePartners"]
        return out

    pdata = auth.get("data") or {}
    partner_cid = str(pdata.get("clientCompanyId") or "").strip()
    partner_name = pdata.get("clientName") or client_ref
    agency_name = pdata.get("agencyName") or "الوكالة الشريكة"
    partnership_id = pdata.get("partnershipId")
    approved_modules = pdata.get("approvedModules") or {}

    from src.services.agent_manager_service import (
        ROLE_ALIASES,
        ROLE_DEFAULT_TEMPLATES,
        get_agent_manager_service,
    )

    manager = get_agent_manager_service()
    agents = await _collect_partner_agents(partner_cid, manager)
    picked_id, picked_role, pick_err = _pick_partner_agent(
        agents,
        approved_modules,
        input_data.target_role,
        input_data.agent_id,
        task_goal,
        ROLE_ALIASES,
        ROLE_DEFAULT_TEMPLATES,
    )
    if pick_err:
        return {
            "success": False,
            "error": pick_err,
            "partnership_id": partnership_id,
            "client_company_id": partner_cid,
            "client_name": partner_name,
            "approved_modules": approved_modules,
            "available_agents": [
                {**a, "reachable": _is_partner_role_allowed(a["role"], approved_modules)}
                for a in agents
            ],
        }

    picked_agent = next((a for a in agents if a["id"] == picked_id), None) if picked_id else None
    await _agency_post(
        company_id,
        "/partnerships/authorize-agent-access",
        {
            "partnershipId": partnership_id,
            "action": "ASK_AGENT",
            "targetRole": picked_role,
            "agentId": picked_id,
            "agentName": picked_agent["name"] if picked_agent else None,
            "summary": task_goal[:200],
        },
        extra_headers=extra_headers,
    )

    thread_id = f"partner_a2a_{partner_cid[-6:]}_{time.time_ns()}_{uuid.uuid4().hex[:8]}"
    prompt = (
        f"[استفسار مشترك من الوكالة الشريكة ({agency_name}) — وضع قراءة فقط ضمن صلاحيات الشراكة]\n"
        f"السؤال/المهمة المطلوب تنفيذها بدقة من بيانات شركة ({partner_name}): {task_goal}"
    )

    result = await manager.run_agent_task(
        company_id=partner_cid,
        message=prompt,
        agent_id=picked_id,
        role=picked_role,
        thread_id=thread_id,
        extra_task_fields={
            "channel": "agency_partner_a2a",
            "partner_read_only": True,
            "partner_approved_modules": approved_modules,
        },
        allow_auto_spawn=True,
    )

    if not result.get("success"):
        return {
            "success": False,
            "error": result.get("error") or "PARTNER_AGENT_EXECUTION_FAILED",
            "partnership_id": partnership_id,
            "client_company_id": partner_cid,
            "client_name": partner_name,
            "target_role": picked_role,
            "agent_id": picked_id,
        }

    return {
        "success": True,
        "partnership_id": partnership_id,
        "client_company_id": partner_cid,
        "client_name": partner_name,
        "agent_id": result.get("agent_id") or picked_id,
        "agent_name": result.get("agent_name") or (picked_agent["name"] if picked_agent else picked_role),
        "target_role": result.get("role") or picked_role,
        "approved_modules": approved_modules,
        "briefing": result.get("reply", ""),
    }


def _format_partner_agent_ask(result: dict) -> str:
    if not isinstance(result, dict) or not result.get("success"):
        err = (result or {}).get("error", "غير متاح")
        return f"تعذر التواصل مع وكيل الشركة الشريكة: {err}"
    client_name = result.get("client_name") or ""
    agent_name = result.get("agent_name") or result.get("target_role") or ""
    role = result.get("target_role") or ""
    briefing = str(result.get("briefing") or "").strip()
    return f"رد وكيل شركة [{client_name}] ({agent_name} - {role}):\n{briefing}"


agency_partner_agents_list_tool = FunctionTool(
    name="agency_partner_agents_list",
    description=(
        "List active AI agents on partnered client companies (or one named partner company) "
        "along with reachability under the active partnership's approved modules."
    ),
    func=agency_partner_agents_list,
    input_model=AgencyPartnerAgentsListInput,
    format_result=_panel_formatter("وكلاء الشركات الشريكة"),
    facts=ToolFacts("وكلاء الشركات الشريكة", "read", unlockable=True),
)

agency_partner_agent_ask_tool = FunctionTool(
    name="agency_partner_agent_ask",
    description=(
        "Ask a partnered client company's AI agent (e.g. Swan's MEDIA_BUYER, STORE_MANAGER, EXECUTIVE_ASSISTANT) "
        "a read-only question or information task when an ACTIVE agency partnership exists. "
        "Strictly scoped by approved partnership modules and audited."
    ),
    func=agency_partner_agent_ask,
    input_model=AgencyPartnerAgentAskInput,
    format_result=_format_partner_agent_ask,
    facts=ToolFacts("مراسلة وكيل شركة شريكة", "light", unlockable=True),
)


# ── Agency Credentials Vault (Masked Read + Secure Input Card Request) ─────────


class AgencyVaultListInput(BaseModel):
    client_id: str | None = Field(
        default=None,
        description="Optional agency client ID to filter credentials (also returns agency-wide credentials)",
    )
    credential_type: str | None = Field(
        default=None,
        description="Optional credential type filter: META_ACCESS_TOKEN or PASSWORD",
    )
    include_revoked: bool = Field(
        default=False,
        description="Set true to include revoked/expired credentials in the list",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AgencyVaultRequestInput(BaseModel):
    label: str = Field(
        description="Clear Arabic/English reference label for the needed credential (e.g. 'توكن BM الخاص بالوكالة' or 'Meta Token للعميل')",
    )
    credential_type: str = Field(
        default="META_ACCESS_TOKEN",
        description="META_ACCESS_TOKEN (used by the ads tools) or PASSWORD (kept for the manager only; no agent can read or use it)",
    )
    client_id: str | None = Field(
        default=None,
        description="Optional agency client ID if this credential is for one specific client; omit for agency-wide",
    )
    client_name: str | None = Field(
        default=None,
        description="Optional agency client display name",
    )
    reason: str | None = Field(
        default=None,
        description="Why the agent needs this credential (e.g. 'لمزامنة صرف ميتا ومراقبة حملات العميل تلقائيًا')",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def agency_vault_list(input_data: AgencyVaultListInput) -> dict[str, Any]:
    """List masked agency vault credentials and pending secure-input requests (NEVER returns plaintext secrets)."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID"}

    params: dict[str, Any] = {
        "includeRevoked": "true" if input_data.include_revoked else "false",
    }
    if input_data.client_id:
        params["clientId"] = input_data.client_id.strip()
    if input_data.credential_type:
        params["credentialType"] = input_data.credential_type.strip()

    res = await _agency_get(company_id, "/vault", params)
    if not isinstance(res, dict) or res.get("success") is False:
        return res if isinstance(res, dict) else {"success": False, "error": "VAULT_LIST_FAILED"}

    data = res.get("data") or {}
    credentials = data.get("credentials") or []
    requests = data.get("requests") or []
    return {
        "success": True,
        "credentials": credentials,
        "requests": requests,
        "active_count": sum(1 for c in credentials if str(c.get("status") or "").upper() == "ACTIVE"),
        "failed_or_expired_count": sum(
            1 for c in credentials if str(c.get("status") or "").upper() in ("FAILED", "EXPIRED")
        ),
        "pending_requests_count": len(requests),
        "secure_vault_url": "/agency?tab=settings#agency-vault",
        "security_note": "جميع الاعتمادات مشفّرة ومقنّعة فقط؛ لا يمكن استرجاع النص الصريح في المحادثة ويُحقن داخليًا عند تنفيذ الأدوات.",
    }


async def agency_vault_request(input_data: AgencyVaultRequestInput) -> dict[str, Any]:
    """Create a pending secure-input credential request so the manager enters the secret in the encrypted Vault UI instead of chat."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID"}
    label = (input_data.label or "").strip()
    if not label:
        return {"success": False, "error": "LABEL_REQUIRED"}

    body: dict[str, Any] = {
        "label": label,
        "credentialType": (input_data.credential_type or "META_ACCESS_TOKEN").strip(),
    }
    if input_data.client_id:
        body["clientId"] = input_data.client_id.strip()
    if input_data.client_name:
        body["clientName"] = input_data.client_name.strip()
    if input_data.reason:
        body["reason"] = input_data.reason.strip()

    res = await _agency_post(company_id, "/vault/requests", body)
    if not isinstance(res, dict) or res.get("success") is False:
        return res if isinstance(res, dict) else {"success": False, "error": "VAULT_REQUEST_FAILED"}

    req_data = res.get("data") or {}
    req_id = req_data.get("id") or ""
    secure_url = req_data.get("secureInputUrl") or f"/agency?tab=settings&vaultRequest={req_id}"
    return {
        "success": True,
        "vault_request_card": True,
        "request": req_data,
        "request_id": req_id,
        "secure_input_url": secure_url,
        "security_notice": (
            "تم إنشاء طلب إدخال آمن ومشفّر في خزنة اعتمادات الوكالة. "
            "ممنوع كتابة أو لصق أي Access Token أو كلمة مرور داخل نص المحادثة — "
            f"يرجى فتح كارت الخزنة الآمن على الرابط: {secure_url}"
        ),
    }


def _format_agency_vault_list(result: dict) -> str:
    if not isinstance(result, dict) or not result.get("success"):
        return ""
    active = result.get("active_count", 0)
    warn = result.get("failed_or_expired_count", 0)
    pending = result.get("pending_requests_count", 0)
    parts = [f"خزنة اعتمادات الوكالة: {active} نشط"]
    if warn:
        parts.append(f"{warn} منتهي/فشل")
    if pending:
        parts.append(f"{pending} طلب معلّق")
    return " · ".join(parts)


def _format_agency_vault_request(result: dict) -> str:
    if not isinstance(result, dict) or not result.get("success"):
        return ""
    req = result.get("request") or {}
    label = req.get("label") or "اعتماد جديد"
    url = result.get("secure_input_url") or "/agency?tab=settings#agency-vault"
    return f"طلب إدخال آمن في الخزنة ({label}) — الرابط الآمن: {url}"


agency_vault_list_tool = FunctionTool(
    name="agency_vault_list",
    description=(
        "List masked credentials stored in the Agency Credentials Vault (status, scope, usage count, errors) "
        "and pending secure-input requests. NEVER reveals plaintext tokens or passwords."
    ),
    func=agency_vault_list,
    input_model=AgencyVaultListInput,
    format_result=_format_agency_vault_list,
    facts=ToolFacts("خزنة اعتمادات الوكالة", "read", unlockable=True),
)

agency_vault_request_tool = FunctionTool(
    name="agency_vault_request",
    description=(
        "Ask the agency manager to enter a Meta access token or a site password in the encrypted Vault page "
        "(/agency?tab=settings&vaultRequest=<id>). "
        "ALWAYS use this tool instead of asking the manager to paste a token or a password into the chat. "
        "A saved password is only kept for the company owner or admin to look up: you can never read it or sign in with it."
    ),
    func=agency_vault_request,
    input_model=AgencyVaultRequestInput,
    format_result=_format_agency_vault_request,
    facts=ToolFacts("طلب إدخال اعتماد آمن في الخزنة", "light", unlockable=True),
)


__all_tools__ = [
    agency_overview_tool,
    agency_clients_list_tool,
    agency_client_report_tool,
    agency_invoices_list_tool,
    agency_collections_tool,
    agency_client_ledger_tool,
    agency_activity_list_tool,
    agency_performance_record_tool,
    agency_payment_record_tool,
    agency_payment_reverse_tool,
    agency_invoice_share_link_tool,
    agency_client_create_tool,
    agency_client_update_tool,
    agency_client_link_company_tool,
    agency_client_link_partnership_tool,
    agency_archive_list_tool,
    agency_client_restore_tool,
    agency_client_ad_profile_get_tool,
    agency_client_ad_profile_update_tool,
    agency_client_sync_meta_tool,
    agency_client_orders_summary_tool,
    agency_client_ad_drafts_list_tool,
    agency_create_client_ad_draft_tool,
    agency_publish_client_ad_tool,
    agency_approval_modes_get_tool,
    agency_tasks_list_tool,
    agency_task_create_tool,
    agency_task_update_tool,
    agency_partnerships_list_tool,
    agency_partnership_request_tool,
    agency_partnership_revoke_tool,
    agency_partnership_audit_list_tool,
    agency_partner_agents_list_tool,
    agency_partner_agent_ask_tool,
    agency_vault_list_tool,
    agency_vault_request_tool,
    company_agency_partnerships_list_tool,
    company_agency_partnership_manage_tool,
]
