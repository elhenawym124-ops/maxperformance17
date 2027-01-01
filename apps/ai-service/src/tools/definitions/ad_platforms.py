"""Multi-Platform Advertising & Official Ad MCP tools (TikTok Ads, Google Ads, Meta Official MCP).

Exposes backend advertising services cleanly to AI agents with strict tenant scoping
(`x-company-id` header via authenticated backend client) and fail-closed approval gates
on every write / budget mutation.
"""
from __future__ import annotations

import asyncio
from typing import Any, Literal

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.facts import ToolFacts


async def _call_backend(
    method: str,
    path: str,
    company_id: str,
    *,
    params: dict[str, Any] | None = None,
    json_body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    client = get_backend_client()
    try:
        return await client._request(
            method,
            path,
            params=params,
            json_body=json_body,
            headers={"x-company-id": company_id},
        )
    except BackendAPIError as exc:
        return {"success": False, "error": exc.message, "errorCode": exc.error_code}
    except Exception as exc:
        return {"success": False, "error": str(exc)[:240]}


# ── TikTok Ads (Official MCP + OAuth 2.1) ───────────────────────────────────


class TikTokAdsStatusInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class TikTokAdsCampaignsListInput(BaseModel):
    advertiser_id: str | None = Field(default=None, description="Optional TikTok advertiser ID")
    status: Literal["ENABLE", "DISABLE"] | None = Field(default=None, description="Optional status filter")
    page_size: int = Field(default=50, ge=1, le=100)
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class TikTokAdsReportInput(BaseModel):
    date: str | None = Field(default=None, description="Start date YYYY-MM-DD (defaults to today)")
    to: str | None = Field(default=None, description="End date YYYY-MM-DD (defaults to start date)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class TikTokAdsFormsListInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class TikTokAdsUpdateStatusInput(BaseModel):
    campaign_ids: list[str] = Field(description="List of TikTok campaign IDs to enable or disable")
    status: Literal["ENABLE", "DISABLE"] = Field(description="Target status: ENABLE or DISABLE")
    advertiser_id: str | None = Field(default=None, description="Optional TikTok advertiser ID")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class TikTokAdsUpdateBudgetInput(BaseModel):
    campaign_id: str = Field(description="TikTok campaign ID")
    daily_budget: float = Field(gt=0, description="New daily budget in advertiser currency")
    current_daily_budget: float = Field(default=0, ge=0, description="Current daily budget for ±25% guardrail check")
    confirmed_by_admin: bool = Field(default=False, description="True only when merchant explicitly approved >25% jump")
    advertiser_id: str | None = Field(default=None, description="Optional TikTok advertiser ID")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class TikTokAdsMcpExecuteInput(BaseModel):
    tool_name: str = Field(
        description="Official TikTok Business MCP tool name (e.g. 'tool_list', 'campaign_get', 'adgroup_get', 'ad_get', 'report_integrated_get')"
    )
    params: dict[str, Any] = Field(default_factory=dict, description="Parameters for the TikTok MCP tool")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def tiktok_ads_status(input_data: TikTokAdsStatusInput) -> dict[str, Any]:
    return await _call_backend("GET", "/api/v1/tiktok-ads/status", input_data.company_id or "")


async def tiktok_ads_campaigns_list(input_data: TikTokAdsCampaignsListInput) -> dict[str, Any]:
    params: dict[str, Any] = {"pageSize": input_data.page_size}
    if input_data.advertiser_id:
        params["advertiserId"] = input_data.advertiser_id
    if input_data.status:
        params["status"] = input_data.status
    return await _call_backend("GET", "/api/v1/tiktok-ads/campaigns", input_data.company_id or "", params=params)


async def tiktok_ads_report(input_data: TikTokAdsReportInput) -> dict[str, Any]:
    params: dict[str, Any] = {}
    if input_data.date:
        params["date"] = input_data.date
    if input_data.to:
        params["to"] = input_data.to
    return await _call_backend("GET", "/api/v1/tiktok-ads/report", input_data.company_id or "", params=params or None)


async def tiktok_ads_forms_list(input_data: TikTokAdsFormsListInput) -> dict[str, Any]:
    return await _call_backend("GET", "/api/v1/tiktok-ads/forms", input_data.company_id or "")


async def tiktok_ads_update_status(input_data: TikTokAdsUpdateStatusInput) -> dict[str, Any]:
    return await _call_backend(
        "POST",
        "/api/v1/tiktok-ads/campaigns/status",
        input_data.company_id or "",
        json_body={
            "advertiserId": input_data.advertiser_id,
            "campaignIds": input_data.campaign_ids,
            "status": input_data.status,
        },
    )


async def tiktok_ads_update_budget(input_data: TikTokAdsUpdateBudgetInput) -> dict[str, Any]:
    return await _call_backend(
        "POST",
        "/api/v1/tiktok-ads/campaigns/budget",
        input_data.company_id or "",
        json_body={
            "advertiserId": input_data.advertiser_id,
            "campaignId": input_data.campaign_id,
            "dailyBudget": input_data.daily_budget,
            "currentDailyBudget": input_data.current_daily_budget,
            "confirmedByAdmin": input_data.confirmed_by_admin,
        },
    )


async def tiktok_ads_mcp_execute(input_data: TikTokAdsMcpExecuteInput) -> dict[str, Any]:
    res = await _call_backend(
        "POST",
        "/api/v1/tiktok-ads/mcp/execute",
        input_data.company_id or "",
        json_body={"toolName": input_data.tool_name, "params": input_data.params},
    )
    res["untrusted"] = True
    return res


# ── Google Ads ──────────────────────────────────────────────────────────────


class GoogleAdsStatusInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class GoogleAdsCampaignsListInput(BaseModel):
    customer_id: str | None = Field(default=None, description="Optional Google Ads customer ID (digits)")
    status: Literal["ALL", "ENABLED", "PAUSED"] = Field(default="ALL")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class GoogleAdsReportInput(BaseModel):
    customer_id: str | None = Field(default=None, description="Optional Google Ads customer ID")
    date_from: str | None = Field(default=None, description="Start date YYYY-MM-DD")
    date_to: str | None = Field(default=None, description="End date YYYY-MM-DD")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class GoogleAdsUpdateStatusInput(BaseModel):
    campaign_id: str = Field(description="Google Ads campaign ID")
    status: Literal["ENABLED", "PAUSED"] = Field(description="Target status: ENABLED or PAUSED")
    customer_id: str | None = Field(default=None, description="Optional Google Ads customer ID")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class GoogleAdsUpdateBudgetInput(BaseModel):
    budget_resource_name: str = Field(description="Google Ads campaignBudget resourceName from google_ads_campaigns_list")
    daily_budget: float = Field(gt=0, description="New daily budget in account currency")
    current_daily_budget: float = Field(default=0, ge=0, description="Current daily budget for ±25% guardrail check")
    confirmed_by_admin: bool = Field(default=False, description="True only when admin explicitly confirmed >25% jump")
    customer_id: str | None = Field(default=None, description="Optional Google Ads customer ID")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def google_ads_status(input_data: GoogleAdsStatusInput) -> dict[str, Any]:
    return await _call_backend("GET", "/api/v1/google-ads/status", input_data.company_id or "")


async def google_ads_campaigns_list(input_data: GoogleAdsCampaignsListInput) -> dict[str, Any]:
    params: dict[str, Any] = {"status": input_data.status}
    if input_data.customer_id:
        params["customerId"] = input_data.customer_id
    return await _call_backend("GET", "/api/v1/google-ads/campaigns", input_data.company_id or "", params=params)


async def google_ads_report(input_data: GoogleAdsReportInput) -> dict[str, Any]:
    params: dict[str, Any] = {}
    if input_data.customer_id:
        params["customerId"] = input_data.customer_id
    if input_data.date_from:
        params["from"] = input_data.date_from
    if input_data.date_to:
        params["to"] = input_data.date_to
    return await _call_backend("GET", "/api/v1/google-ads/report", input_data.company_id or "", params=params or None)


async def google_ads_update_status(input_data: GoogleAdsUpdateStatusInput) -> dict[str, Any]:
    return await _call_backend(
        "POST",
        "/api/v1/google-ads/campaigns/status",
        input_data.company_id or "",
        json_body={
            "customerId": input_data.customer_id,
            "campaignId": input_data.campaign_id,
            "status": input_data.status,
        },
    )


async def google_ads_update_budget(input_data: GoogleAdsUpdateBudgetInput) -> dict[str, Any]:
    return await _call_backend(
        "POST",
        "/api/v1/google-ads/campaigns/budget",
        input_data.company_id or "",
        json_body={
            "customerId": input_data.customer_id,
            "budgetResourceName": input_data.budget_resource_name,
            "dailyBudget": input_data.daily_budget,
            "currentDailyBudget": input_data.current_daily_budget,
            "confirmedByAdmin": input_data.confirmed_by_admin,
        },
    )


# ── Meta Official Ads MCP + Cross-Platform Summary ──────────────────────────


class MetaAdsMcpCallInput(BaseModel):
    method: Literal["tools/list", "tools/call"] = Field(default="tools/list", description="MCP RPC method")
    tool_name: str | None = Field(default=None, description="Meta MCP tool name (required when method='tools/call')")
    arguments: dict[str, Any] = Field(default_factory=dict, description="Arguments for Meta MCP tool")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AdsCrossPlatformSummaryInput(BaseModel):
    date_from: str | None = Field(default=None, description="Start date YYYY-MM-DD")
    date_to: str | None = Field(default=None, description="End date YYYY-MM-DD")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def meta_ads_mcp_call(input_data: MetaAdsMcpCallInput) -> dict[str, Any]:
    """Call Meta's official Ads MCP server (`https://mcp.facebook.com/ads`) using the tenant's Meta Ads token."""
    params: dict[str, Any] = {}
    if input_data.method == "tools/call":
        if not input_data.tool_name:
            return {"success": False, "error": "tool_name is required for method='tools/call'"}
        params = {"name": input_data.tool_name, "arguments": input_data.arguments}
    res = await _call_backend(
        "POST",
        "/api/v1/agent/ads/meta-mcp",
        input_data.company_id or "",
        json_body={"companyId": input_data.company_id, "method": input_data.method, "params": params},
    )
    res["untrusted"] = True
    return res


async def ads_cross_platform_summary(input_data: AdsCrossPlatformSummaryInput) -> dict[str, Any]:
    """Aggregate connection status and latest performance across Meta, TikTok, and Google Ads in parallel."""
    cid = input_data.company_id or ""
    if not cid:
        return {"success": False, "error": "company_id is required"}

    from src.tools.definitions.facebook_ads import (
        FacebookAdDailyInsightsInput,
        facebook_ad_daily_insights,
    )

    tt_params = {k: v for k, v in (("date", input_data.date_from), ("to", input_data.date_to)) if v}
    g_params = {k: v for k, v in (("from", input_data.date_from), ("to", input_data.date_to)) if v}
    meta_input = FacebookAdDailyInsightsInput(
        company_id=cid,
        period=None if (input_data.date_from or input_data.date_to) else "today",
        date_from=input_data.date_from,
        date_to=input_data.date_to,
        level="campaign",
        limit=25,
    )

    meta_res, tt_status, tt_report, g_status, g_report = await asyncio.gather(
        facebook_ad_daily_insights(meta_input),
        _call_backend("GET", "/api/v1/tiktok-ads/status", cid),
        _call_backend("GET", "/api/v1/tiktok-ads/report", cid, params=tt_params or None),
        _call_backend("GET", "/api/v1/google-ads/status", cid),
        _call_backend("GET", "/api/v1/google-ads/report", cid, params=g_params or None),
        return_exceptions=True,
    )

    def _safe(v: Any) -> dict[str, Any]:
        return v if isinstance(v, dict) else {"success": False, "error": str(v)}

    return {
        "success": True,
        "meta": _safe(meta_res),
        "tiktok": {"status": _safe(tt_status), "report": _safe(tt_report)},
        "google": {"status": _safe(g_status), "report": _safe(g_report)},
        "note": "للتفاصيل أو التقييم الاستراتيجي لحملات Meta استخدم facebook_ad_daily_insights أو facebook_ad_get_decision، ولملخص عملاء الوكالة استخدم agency_portfolio_ads_digest.",
    }


tiktok_ads_status_tool = FunctionTool(
    name="tiktok_ads_status",
    description="Check TikTok Ads OAuth 2.1 connection status and connected advertiser accounts.",
    func=tiktok_ads_status,
    input_model=TikTokAdsStatusInput,
    facts=ToolFacts("حالة ربط إعلانات تيك توك", "read", unlockable=True),
)

tiktok_ads_campaigns_list_tool = FunctionTool(
    name="tiktok_ads_campaigns_list",
    description="List TikTok Ads campaigns with status, objective, and daily budget.",
    func=tiktok_ads_campaigns_list,
    input_model=TikTokAdsCampaignsListInput,
    facts=ToolFacts("حملات تيك توك", "read", unlockable=True),
)

tiktok_ads_report_tool = FunctionTool(
    name="tiktok_ads_report",
    description="Get TikTok Ads campaign performance report (spend, impressions, clicks, conversions, CPL).",
    func=tiktok_ads_report,
    input_model=TikTokAdsReportInput,
    facts=ToolFacts("تقرير إعلانات تيك توك", "read", unlockable=True),
)

tiktok_ads_forms_list_tool = FunctionTool(
    name="tiktok_ads_forms_list",
    description="List TikTok Instant Lead Forms for the connected advertiser.",
    func=tiktok_ads_forms_list,
    input_model=TikTokAdsFormsListInput,
    facts=ToolFacts("نماذج تيك توك", "read", unlockable=True),
)

tiktok_ads_update_status_tool = FunctionTool(
    name="tiktok_ads_update_status",
    description="Enable or disable TikTok Ads campaigns. REQUIRES MERCHANT APPROVAL.",
    func=tiktok_ads_update_status,
    input_model=TikTokAdsUpdateStatusInput,
    facts=ToolFacts("تشغيل أو إيقاف حملة تيك توك", "approval"),
)

tiktok_ads_update_budget_tool = FunctionTool(
    name="tiktok_ads_update_budget",
    description="Update TikTok campaign daily budget with ±25% spend safety guardrail. REQUIRES MERCHANT APPROVAL.",
    func=tiktok_ads_update_budget,
    input_model=TikTokAdsUpdateBudgetInput,
    facts=ToolFacts("تعديل ميزانية حملة تيك توك", "approval"),
)

tiktok_ads_mcp_execute_tool = FunctionTool(
    name="tiktok_ads_mcp_execute",
    description="Call any official TikTok Business MCP tool (~372 Marketing API tools). Read tools execute directly; writes require merchant approval.",
    func=tiktok_ads_mcp_execute,
    input_model=TikTokAdsMcpExecuteInput,
    facts=ToolFacts("أداة إعلانات تيك توك", "approval"),
)

google_ads_status_tool = FunctionTool(
    name="google_ads_status",
    description="Check Google Ads connection status and configured customer ID.",
    func=google_ads_status,
    input_model=GoogleAdsStatusInput,
    facts=ToolFacts("حالة ربط إعلانات جوجل", "read", unlockable=True),
)

google_ads_campaigns_list_tool = FunctionTool(
    name="google_ads_campaigns_list",
    description="List Google Ads campaigns with status, channel type, and daily budget.",
    func=google_ads_campaigns_list,
    input_model=GoogleAdsCampaignsListInput,
    facts=ToolFacts("حملات جوجل", "read", unlockable=True),
)

google_ads_report_tool = FunctionTool(
    name="google_ads_report",
    description="Get Google Ads campaign performance report (spend, clicks, conversions, CPA, ROAS).",
    func=google_ads_report,
    input_model=GoogleAdsReportInput,
    facts=ToolFacts("تقرير إعلانات جوجل", "read", unlockable=True),
)

google_ads_update_status_tool = FunctionTool(
    name="google_ads_update_status",
    description="Enable or pause a Google Ads campaign. REQUIRES MERCHANT APPROVAL.",
    func=google_ads_update_status,
    input_model=GoogleAdsUpdateStatusInput,
    facts=ToolFacts("تشغيل أو إيقاف حملة جوجل", "approval"),
)

google_ads_update_budget_tool = FunctionTool(
    name="google_ads_update_budget",
    description="Update a Google Ads campaign budget with ±25% spend safety guardrail. REQUIRES MERCHANT APPROVAL.",
    func=google_ads_update_budget,
    input_model=GoogleAdsUpdateBudgetInput,
    facts=ToolFacts("تعديل ميزانية حملة جوجل", "approval"),
)

meta_ads_mcp_call_tool = FunctionTool(
    name="meta_ads_mcp_call",
    description=(
        "Optional Meta Closed-Beta Official Ads MCP server (https://mcp.facebook.com/ads — currently restricted "
        "with 401 by Meta for most accounts). ALWAYS prefer MaxP's direct Meta Graph API tools "
        "(facebook_ad_accounts_discover, facebook_ad_sync, facebook_ad_connection_health, facebook_ad_get_decision, "
        "facebook_ad_bulk_action) for all Meta reporting and management."
    ),
    func=meta_ads_mcp_call,
    input_model=MetaAdsMcpCallInput,
    facts=ToolFacts("أداة إعلانات ميتا", "approval"),
)

ads_cross_platform_summary_tool = FunctionTool(
    name="ads_cross_platform_summary",
    description="Get a unified cross-platform advertising summary across Meta Ads, TikTok Ads, and Google Ads over an optional date_from/date_to range (defaults to today).",
    func=ads_cross_platform_summary,
    input_model=AdsCrossPlatformSummaryInput,
    facts=ToolFacts("ملخص كل المنصات الإعلانية", "read", unlockable=True),
)

__all_tools__ = [
    tiktok_ads_status_tool,
    tiktok_ads_campaigns_list_tool,
    tiktok_ads_report_tool,
    tiktok_ads_forms_list_tool,
    tiktok_ads_update_status_tool,
    tiktok_ads_update_budget_tool,
    tiktok_ads_mcp_execute_tool,
    google_ads_status_tool,
    google_ads_campaigns_list_tool,
    google_ads_report_tool,
    google_ads_update_status_tool,
    google_ads_update_budget_tool,
    meta_ads_mcp_call_tool,
    ads_cross_platform_summary_tool,
]
