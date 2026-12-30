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

from src.pipeline.agent_scope import asking_user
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
)

agency_payment_record_tool = FunctionTool(
    name="agency_payment_record",
    description=(
        "Record a payment received from an agency client (fees: INVOICE/ADVANCE/EXTRA, or ad custody: AD_FUNDING). "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_payment_record,
    input_model=AgencyPaymentRecordInput,
    approval_mode="always_require",
    format_result=_panel_formatter("تسجيل دفعة العميل"),
)

agency_payment_reverse_tool = FunctionTool(
    name="agency_payment_reverse",
    description=(
        "Reverse and delete an erroneously recorded agency client payment (reverses treasury posting and GL entry if posted). "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_payment_reverse,
    input_model=AgencyPaymentReverseInput,
    approval_mode="always_require",
    format_result=_panel_formatter("عكس/إلغاء دفعة العميل"),
)

agency_invoice_share_link_tool = FunctionTool(
    name="agency_invoice_share_link",
    description="Create a shareable public link for one client's invoice of a given month.",
    func=agency_invoice_share_link,
    input_model=AgencyInvoiceShareLinkInput,
    format_result=_panel_formatter("رابط فاتورة العميل"),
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


class AgencyPortfolioAdsDigestInput(BaseModel):
    days: int = Field(default=7, ge=1, le=90, description="Lookback window in days (1-90)")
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


class AgencyExecuteClientAdActionInput(BaseModel):
    client_id: str = Field(description="Agency client ID")
    platform: str = Field(default="meta", description="Ad platform (meta)")
    action_type: str = Field(description="Action: PAUSE | ACTIVATE | UPDATE_BUDGET")
    campaign_id: str = Field(description="External platform campaign ID")
    current_daily_budget: float = Field(default=0, ge=0, description="Current daily budget for ±25% guardrail check")
    new_daily_budget: float = Field(default=0, ge=0, description="New daily budget (required for UPDATE_BUDGET)")
    confirmed_by_admin: bool = Field(default=False, description="True only when admin explicitly confirmed >25% budget jump")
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


async def agency_portfolio_ads_digest(input_data: AgencyPortfolioAdsDigestInput) -> dict[str, Any]:
    return await _agency_get(input_data.company_id or "", "/ads/portfolio-digest", {"days": input_data.days})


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


async def agency_execute_client_ad_action(input_data: AgencyExecuteClientAdActionInput) -> dict[str, Any]:
    cid = (input_data.client_id or "").strip()
    if not cid:
        return {"success": False, "error": "CLIENT_ID_REQUIRED"}
    return await _agency_post(
        input_data.company_id or "",
        f"/clients/{cid}/ads/action",
        {
            "platform": input_data.platform,
            "actionType": input_data.action_type,
            "campaignId": input_data.campaign_id,
            "currentDailyBudget": input_data.current_daily_budget,
            "newDailyBudget": input_data.new_daily_budget,
            "confirmedByAdmin": input_data.confirmed_by_admin,
        },
    )


agency_client_ad_profile_get_tool = FunctionTool(
    name="agency_client_ad_profile_get",
    description="Get a client's unified Ad Profile: Brand DNA, Meta/TikTok/Google/Snapchat account IDs, isolated desktop browserProfileId, and spend guardrails.",
    func=agency_client_ad_profile_get,
    input_model=AgencyClientAdProfileGetInput,
    format_result=_panel_formatter("ملف إعلانات العميل"),
)

agency_client_ad_profile_update_tool = FunctionTool(
    name="agency_client_ad_profile_update",
    description="Update a client's Ad Profile (Brand DNA, platform IDs, browserProfileId, or spend guardrails). REQUIRES MERCHANT APPROVAL.",
    func=agency_client_ad_profile_update,
    input_model=AgencyClientAdProfileUpdateInput,
    approval_mode="always_require",
    format_result=_panel_formatter("تحديث ملف إعلانات العميل"),
)

agency_portfolio_ads_digest_tool = FunctionTool(
    name="agency_portfolio_ads_digest",
    description="Get a prioritized KILL / SCALE / BUDGET Ads Digest across ALL agency clients (On-Platform and Off-Platform).",
    func=agency_portfolio_ads_digest,
    input_model=AgencyPortfolioAdsDigestInput,
    format_result=_panel_formatter("ملخص حملات عملاء الوكالة"),
)

agency_client_ad_drafts_list_tool = FunctionTool(
    name="agency_client_ad_drafts_list",
    description="List saved multi-platform ad drafts for a specific agency client.",
    func=agency_client_ad_drafts_list,
    input_model=AgencyClientAdDraftsListInput,
    format_result=_panel_formatter("مسودات إعلانات العميل"),
)

agency_create_client_ad_draft_tool = FunctionTool(
    name="agency_create_client_ad_draft",
    description="Create a multi-platform ad draft (Meta/TikTok/Google/Snapchat) scoped to a specific agency client (On-Platform or Off-Platform) with UTM injection & budget guardrails. REQUIRES MERCHANT APPROVAL.",
    func=agency_create_client_ad_draft,
    input_model=AgencyCreateClientAdDraftInput,
    approval_mode="always_require",
    format_result=_panel_formatter("إنشاء مسودة إعلان للعميل"),
)

agency_publish_client_ad_tool = FunctionTool(
    name="agency_publish_client_ad",
    description="Publish a saved client ad draft to Meta Ads (PAUSED) or mark ready for TikTok/Google/Snapchat execution. REQUIRES MERCHANT APPROVAL.",
    func=agency_publish_client_ad,
    input_model=AgencyPublishClientAdInput,
    approval_mode="always_require",
    format_result=_panel_formatter("نشر إعلان العميل"),
)

agency_execute_client_ad_action_tool = FunctionTool(
    name="agency_execute_client_ad_action",
    description="Execute PAUSE, ACTIVATE, or UPDATE_BUDGET on a specific agency client's ad campaign with strict ±25% spend safety guardrail. REQUIRES MERCHANT APPROVAL.",
    func=agency_execute_client_ad_action,
    input_model=AgencyExecuteClientAdActionInput,
    approval_mode="always_require",
    format_result=_panel_formatter("تعديل حملة العميل"),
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


agency_client_create_tool = FunctionTool(
    name="agency_client_create",
    description=(
        "Add a new client to the agency portfolio with pricing model, budget, contact info, and optional acquisition source. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_client_create,
    input_model=AgencyClientCreateInput,
    approval_mode="always_require",
    format_result=_panel_formatter("إضافة عميل جديد للوكالة"),
)

agency_client_update_tool = FunctionTool(
    name="agency_client_update",
    description=(
        "Update an existing agency client's pricing model (RETAINER | PERCENT_SPEND | PERCENT_SALES | FIXED_ORDER | FIXED_ITEM | HYBRID), "
        "commission rate, retainer, monthly ad budget, ROAS/CPA targets, status, or contact details. REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_client_update,
    input_model=AgencyClientUpdateInput,
    approval_mode="always_require",
    format_result=_panel_formatter("تحديث بيانات العميل"),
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
    approval_mode="always_require",
    format_result=_panel_formatter("ربط/تجهيز مساحة عمل لعميل الوكالة"),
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
)

agency_task_create_tool = FunctionTool(
    name="agency_task_create",
    description="Schedule a new agency task, reminder, or client visit with due date, assignee, optional client, and reminder. REQUIRES MERCHANT APPROVAL.",
    func=agency_task_create,
    input_model=AgencyTaskCreateInput,
    approval_mode="always_require",
    format_result=_panel_formatter("جدولة نشاط/مهمة للوكالة"),
)

agency_task_update_tool = FunctionTool(
    name="agency_task_update",
    description="Update status, due date, reminder, or assignee of a scheduled agency task/activity. REQUIRES MERCHANT APPROVAL.",
    func=agency_task_update,
    input_model=AgencyTaskUpdateInput,
    approval_mode="always_require",
    format_result=_panel_formatter("تحديث نشاط/مهمة للوكالة"),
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
)

agency_partnership_request_tool = FunctionTool(
    name="agency_partnership_request",
    description=(
        "Send a one-click Agency Partnership request to an existing client company (by ID, public code, slug, email, or name) "
        "or generate an invite link with per-module permission levels (ads, orders_inventory, inbox, hr). REQUIRES MERCHANT APPROVAL."
    ),
    func=agency_partnership_request,
    input_model=AgencyPartnershipRequestInput,
    approval_mode="always_require",
    format_result=_panel_formatter("إرسال طلب شراكة وكالة"),
)

agency_partnership_audit_list_tool = FunctionTool(
    name="agency_partnership_audit_list",
    description="Read the audit log of who from the agency opened or modified what and when on a managed client company.",
    func=agency_partnership_audit_list,
    input_model=AgencyPartnershipAuditListInput,
    format_result=_panel_formatter("سجل تدقيق شراكة الوكالة"),
)

company_agency_partnerships_list_tool = FunctionTool(
    name="company_agency_partnerships_list",
    description="List incoming agency partnership requests and the active managing agency badge & per-module permissions for the current company.",
    func=company_agency_partnerships_list,
    input_model=CompanyAgencyPartnershipsListInput,
    format_result=_panel_formatter("شراكات الوكالات الواردة للشركة"),
)

company_agency_partnership_manage_tool = FunctionTool(
    name="company_agency_partnership_manage",
    description=(
        "Approve an agency partnership request, update/reduce per-module permissions, or revoke an agency partnership on the current company. "
        "REQUIRES MERCHANT APPROVAL."
    ),
    func=company_agency_partnership_manage,
    input_model=CompanyAgencyPartnershipManageInput,
    approval_mode="always_require",
    format_result=_panel_formatter("إدارة صلاحيات شراكة الوكالة"),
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
    agency_payment_reverse_tool,
    agency_invoice_share_link_tool,
    agency_client_create_tool,
    agency_client_update_tool,
    agency_client_link_company_tool,
    agency_client_ad_profile_get_tool,
    agency_client_ad_profile_update_tool,
    agency_portfolio_ads_digest_tool,
    agency_client_ad_drafts_list_tool,
    agency_create_client_ad_draft_tool,
    agency_publish_client_ad_tool,
    agency_execute_client_ad_action_tool,
    agency_approval_modes_get_tool,
    agency_tasks_list_tool,
    agency_task_create_tool,
    agency_task_update_tool,
    agency_partnerships_list_tool,
    agency_partnership_request_tool,
    agency_partnership_audit_list_tool,
    company_agency_partnerships_list_tool,
    company_agency_partnership_manage_tool,
]
