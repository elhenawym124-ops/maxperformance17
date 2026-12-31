"""Coarse-grained composite tools for Growth, Retention, 24h Facebook Broadcast & Loyalty.

Follows 2026 DeepSeek Flash & Context Engineering laws:
- Keep tool count compact via cohesive composite tools (action enums via Pydantic Literal).
- Structured English JSON outputs for reliable LLM reasoning (never prose-only strings).
- Fail-closed hard guards inside code (Meta 24h Messenger window enforcement, cashback/points caps).
- Mutating actions stay behind WRITE_TOOL_NAMES; read-only actions explicitly allowlisted in
  ``src/pipeline/approval_policy.py::CONDITIONAL_READ_ACTIONS``.
"""
from __future__ import annotations

import asyncio
from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import get_backend_client

logger = structlog.get_logger(__name__)

_MAX_AI_CASHBACK_PERCENT = 50.0
_MAX_AI_POINTS_DELTA = 10_000


class FacebookBroadcast24hManageInput(BaseModel):
    action: Literal[
        "PREVIEW_ACTIVE_24H",
        "LIST_CAMPAIGNS",
        "GET_ANALYTICS",
        "CREATE_AND_SEND_24H",
    ] = Field(
        default="PREVIEW_ACTIVE_24H",
        description=(
            "Action: PREVIEW_ACTIVE_24H (inspect count of active Messenger conversations within 24h), "
            "LIST_CAMPAIGNS, GET_ANALYTICS, or CREATE_AND_SEND_24H (REQUIRES MERCHANT APPROVAL)."
        ),
    )
    campaign_name: str | None = Field(default=None, description="Campaign name for CREATE_AND_SEND_24H")
    message: str | None = Field(default=None, description="Arabic broadcast message text (supports {firstName})")
    scheduled_at: str | None = Field(default=None, description="Optional ISO timestamp to schedule instead of immediate send")
    max_recipients: int = Field(default=500, description="Max recipients cap (1..5000)")
    limit: int = Field(default=10, description="Max campaigns when listing")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def facebook_broadcast_24h_manage(input_data: FacebookBroadcast24hManageInput) -> dict[str, Any]:
    """Manage Facebook Messenger 24-hour active-window broadcasts and analytics."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "COMPANY_ID_REQUIRED"}

    client = get_backend_client()
    params_base: dict[str, Any] = {"companyId": company_id}

    try:
        if input_data.action == "PREVIEW_ACTIVE_24H":
            lists_res, preview_res = await asyncio.gather(
                client._request("GET", "/api/v1/broadcast/customer-lists", params=params_base),
                client._request(
                    "POST",
                    "/api/v1/broadcast/campaigns/preview-audience",
                    json_body={
                        "companyId": company_id,
                        "audienceMode": "dynamic",
                        "audienceCriteria": {"type": "active", "hours": 24},
                        "maxRecipients": max(1, min(5000, int(input_data.max_recipients or 500))),
                    },
                ),
            )
            lists_data = lists_res.get("data", lists_res) if isinstance(lists_res, dict) else lists_res
            active_24h_count = 0
            if isinstance(lists_data, list):
                for item in lists_data:
                    if isinstance(item, dict) and item.get("id") == "active-24h":
                        active_24h_count = int(item.get("count") or 0)
                        break
            preview_data = preview_res.get("data", preview_res) if isinstance(preview_res, dict) else preview_res
            return {
                "success": True,
                "action": "PREVIEW_ACTIVE_24H",
                "channel": "facebook",
                "windowHours": 24,
                "active24hCount": active_24h_count,
                "preview": preview_data,
            }

        if input_data.action == "LIST_CAMPAIGNS":
            res = await client._request(
                "GET",
                "/api/v1/broadcast/campaigns",
                params={"companyId": company_id, "limit": max(1, min(50, int(input_data.limit or 10)))},
            )
            data = res.get("data", res) if isinstance(res, dict) else res
            return {"success": True, "action": "LIST_CAMPAIGNS", "campaigns": data}

        if input_data.action == "GET_ANALYTICS":
            res = await client._request("GET", "/api/v1/broadcast/analytics", params=params_base)
            data = res.get("data", res) if isinstance(res, dict) else res
            return {"success": True, "action": "GET_ANALYTICS", "analytics": data}

        # CREATE_AND_SEND_24H — fail-closed Meta 24h window guard + empty-audience guard
        msg = (input_data.message or "").strip()
        if not msg:
            return {"success": False, "error": "MESSAGE_TEXT_REQUIRED"}

        lists_res = await client._request("GET", "/api/v1/broadcast/customer-lists", params=params_base)
        lists_data = lists_res.get("data", lists_res) if isinstance(lists_res, dict) else lists_res
        active_24h_count = 0
        if isinstance(lists_data, list):
            for item in lists_data:
                if isinstance(item, dict) and item.get("id") == "active-24h":
                    active_24h_count = int(item.get("count") or 0)
                    break

        if active_24h_count <= 0 and not input_data.scheduled_at:
            return {
                "success": False,
                "error": "EMPTY_AUDIENCE_24H",
                "active24hCount": 0,
            }

        capped_max = max(1, min(5000, int(input_data.max_recipients or 500)))
        create_payload: dict[str, Any] = {
            "companyId": company_id,
            "name": (input_data.campaign_name or "Facebook 24h Broadcast").strip()[:120],
            "channel": "facebook",
            "message": msg,
            # Backend broadcastController requires targetAudience='all' + audienceMode='dynamic'
            # so prepareCampaignRecipients computes live <=24h active Facebook threads server-side.
            "targetAudience": "all",
            "audienceMode": "dynamic",
            "audienceCriteria": {"type": "active", "hours": 24},
            "onlyNew": False,
            "maxRecipientsPerRun": capped_max,
        }
        if input_data.scheduled_at:
            create_payload["scheduledAt"] = input_data.scheduled_at

        created_res = await client._request("POST", "/api/v1/broadcast/campaigns", json_body=create_payload)
        created_data = created_res.get("data", created_res) if isinstance(created_res, dict) else {}
        campaign_id = str(created_data.get("id") or "")
        if not campaign_id:
            return {"success": False, "error": "CAMPAIGN_CREATE_NO_ID", "response": created_res}

        if input_data.scheduled_at:
            return {
                "success": True,
                "action": "CREATE_AND_SEND_24H",
                "status": "scheduled",
                "campaignId": campaign_id,
                "scheduledAt": input_data.scheduled_at,
                "active24hCount": active_24h_count,
            }

        send_res = await client._request(
            "POST",
            f"/api/v1/broadcast/campaigns/{campaign_id}/send",
            json_body={"companyId": company_id},
        )
        return {
            "success": True,
            "action": "CREATE_AND_SEND_24H",
            "status": "sending",
            "campaignId": campaign_id,
            "active24hCount": active_24h_count,
            "sendResult": send_res,
        }
    except Exception as exc:
        logger.error("facebook_broadcast_24h_manage_failed", action=input_data.action, error=str(exc))
        return {"success": False, "action": input_data.action, "error": str(exc)}


class LoyaltyRetentionManageInput(BaseModel):
    action: Literal[
        "OVERVIEW",
        "LIST_CUSTOMERS",
        "RE_ENGAGEMENT_PROSPECTS",
        "CUSTOMER_PORTAL",
        "UPDATE_CASHBACK",
        "UPDATE_POINTS",
        "ADD_POINTS",
        "REDEEM_POINTS",
        "ENROLL_CUSTOMER",
        "SEND_TIER_CARD",
        "UPDATE_REENGAGEMENT",
    ] = Field(
        default="OVERVIEW",
        description=(
            "Read actions: OVERVIEW, LIST_CUSTOMERS, RE_ENGAGEMENT_PROSPECTS, CUSTOMER_PORTAL. "
            "Write actions (REQUIRE MERCHANT APPROVAL): UPDATE_CASHBACK, UPDATE_POINTS, "
            "ADD_POINTS, REDEEM_POINTS, ENROLL_CUSTOMER, SEND_TIER_CARD, UPDATE_REENGAGEMENT."
        ),
    )
    customer_id: str | None = Field(default=None, description="Customer ID (for portal/points/enroll/card actions)")
    program_id: str | None = Field(default=None, description="Loyalty program ID for ENROLL_CUSTOMER")
    points: int | None = Field(default=None, description="Points delta for ADD_POINTS or REDEEM_POINTS (1..10000)")
    reason: str | None = Field(default=None, description="Reason for points grant/redemption")
    cashback_percent: float | None = Field(default=None, description="Cashback percent (0..50)")
    cashback_max_per_order: float | None = Field(default=None, description="Optional max cashback amount per order")
    cashback_base: Literal["total", "subtotal"] | None = Field(default=None, description="Cashback calculation base")
    points_per_purchase: float | None = Field(default=None, description="Points earned per EGP spent")
    redemption_rate: float | None = Field(default=None, description="Points needed per 1 EGP discount")
    minimum_points: int | None = Field(default=None, description="Minimum points required to redeem")
    silence_days: int | None = Field(default=None, description="Inactive days threshold for re-engagement win-back")
    limit: int = Field(default=20, description="Max rows for list actions")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def loyalty_retention_manage(input_data: LoyaltyRetentionManageInput) -> dict[str, Any]:
    """Read or update customer loyalty programs, tiers, cashback, points, and re-engagement flows."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "COMPANY_ID_REQUIRED"}

    client = get_backend_client()
    params_base: dict[str, Any] = {"companyId": company_id}
    action = input_data.action

    async def _cap(method: str, path: str, *, params: dict[str, Any] | None = None, json_body: dict[str, Any] | None = None) -> Any:
        # Customer loyalty routes enforce requireRole(..., 'customers.view'/'customers.edit'),
        # so calls MUST authenticate through AI_BRIDGE (request_capability).
        return await client.request_capability(method, path, params=params, json_body=json_body)

    try:
        if action == "OVERVIEW":
            keys = ("programs", "tiers", "cashback", "points", "config", "reEngagement")
            results = await asyncio.gather(
                _cap("GET", "/api/v1/hr/customer-loyalty/programs", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/tiers", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/cashback/settings", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/points/settings", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/loyalty-config", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/re-engagement/counts", params=params_base),
                return_exceptions=True,
            )
            overview: dict[str, Any] = {}
            errors: dict[str, str] = {}
            for k, res in zip(keys, results):
                if isinstance(res, Exception):
                    errors[k] = str(res)
                    overview[k] = None
                else:
                    overview[k] = res.get("data", res) if isinstance(res, dict) else res
            return {
                "success": len(errors) < len(keys),
                "action": "OVERVIEW",
                "overview": overview,
                "errors": errors or None,
            }

        if action == "LIST_CUSTOMERS":
            lim = max(1, min(100, int(input_data.limit or 20)))
            res = await _cap("GET", "/api/v1/hr/customer-loyalty/customers", params={"companyId": company_id, "limit": lim})
            data = res.get("data", res) if isinstance(res, dict) else res
            return {"success": True, "action": "LIST_CUSTOMERS", "customers": data}

        if action == "RE_ENGAGEMENT_PROSPECTS":
            lim = max(1, min(100, int(input_data.limit or 20)))
            res = await _cap("GET", "/api/v1/hr/customer-loyalty/re-engagement/customers", params={"companyId": company_id, "limit": lim})
            data = res.get("data", res) if isinstance(res, dict) else res
            return {"success": True, "action": "RE_ENGAGEMENT_PROSPECTS", "prospects": data}

        if action == "CUSTOMER_PORTAL":
            if not input_data.customer_id:
                return {"success": False, "error": "CUSTOMER_ID_REQUIRED"}
            res = await _cap(
                "GET",
                f"/api/v1/hr/customer-loyalty/customers/{input_data.customer_id}/portal-summary",
                params=params_base,
            )
            data = res.get("data", res) if isinstance(res, dict) else res
            return {"success": True, "action": "CUSTOMER_PORTAL", "customerId": input_data.customer_id, "portal": data}

        # ── Write actions (approval-gated) with hard policy bounds ───────────
        if action == "UPDATE_CASHBACK":
            if input_data.cashback_percent is None:
                return {"success": False, "error": "CASHBACK_PERCENT_REQUIRED"}
            pct = float(input_data.cashback_percent)
            if pct < 0 or pct > _MAX_AI_CASHBACK_PERCENT:
                return {
                    "success": False,
                    "error": "POLICY_VIOLATION_CASHBACK_RANGE",
                    "maxAllowedPercent": _MAX_AI_CASHBACK_PERCENT,
                }
            body: dict[str, Any] = {"companyId": company_id, "cashbackPercent": pct, "status": "ACTIVE"}
            if input_data.cashback_max_per_order is not None:
                body["maxPerOrder"] = max(0.0, float(input_data.cashback_max_per_order))
            if input_data.cashback_base is not None:
                body["base"] = input_data.cashback_base
            res = await _cap("PUT", "/api/v1/hr/customer-loyalty/cashback/settings", json_body=body)
            return {"success": True, "action": "UPDATE_CASHBACK", "result": res}

        if action == "UPDATE_POINTS":
            body = {"companyId": company_id}
            if input_data.points_per_purchase is not None:
                body["pointsPerPurchase"] = max(0.0, float(input_data.points_per_purchase))
            if input_data.redemption_rate is not None:
                body["redemptionRate"] = max(0.01, float(input_data.redemption_rate))
            if input_data.minimum_points is not None:
                body["minimumPoints"] = max(0, int(input_data.minimum_points))
            if len(body) <= 1:
                return {"success": False, "error": "NO_POINTS_FIELDS_PROVIDED"}
            res = await _cap("PUT", "/api/v1/hr/customer-loyalty/points/settings", json_body=body)
            return {"success": True, "action": "UPDATE_POINTS", "result": res}

        if action in ("ADD_POINTS", "REDEEM_POINTS"):
            if not input_data.customer_id:
                return {"success": False, "error": "CUSTOMER_ID_REQUIRED"}
            pts = int(input_data.points or 0)
            if pts <= 0 or pts > _MAX_AI_POINTS_DELTA:
                return {
                    "success": False,
                    "error": "POLICY_VIOLATION_POINTS_RANGE",
                    "maxAllowedPoints": _MAX_AI_POINTS_DELTA,
                }
            endpoint = "/api/v1/hr/customer-loyalty/add-points" if action == "ADD_POINTS" else "/api/v1/hr/customer-loyalty/redeem-points"
            res = await _cap("POST", endpoint, json_body={
                "companyId": company_id,
                "customerId": input_data.customer_id,
                "points": pts,
                "reason": input_data.reason or f"AI {action}",
            })
            return {"success": True, "action": action, "customerId": input_data.customer_id, "points": pts, "result": res}

        if action == "ENROLL_CUSTOMER":
            if not input_data.customer_id:
                return {"success": False, "error": "CUSTOMER_ID_REQUIRED"}
            body = {"companyId": company_id, "customerId": input_data.customer_id}
            if input_data.program_id:
                body["programId"] = input_data.program_id
            res = await _cap("POST", "/api/v1/hr/customer-loyalty/enroll", json_body=body)
            return {"success": True, "action": "ENROLL_CUSTOMER", "result": res}

        if action == "SEND_TIER_CARD":
            if not input_data.customer_id:
                return {"success": False, "error": "CUSTOMER_ID_REQUIRED"}
            res = await _cap(
                "POST",
                f"/api/v1/hr/customer-loyalty/customers/{input_data.customer_id}/card/send",
                json_body={"companyId": company_id},
            )
            return {"success": True, "action": "SEND_TIER_CARD", "result": res}

        if action == "UPDATE_REENGAGEMENT":
            body = {"companyId": company_id}
            if input_data.silence_days is not None:
                body["silenceDays"] = max(1, min(365, int(input_data.silence_days)))
            if len(body) <= 1:
                return {"success": False, "error": "SILENCE_DAYS_REQUIRED"}
            res = await _cap("PUT", "/api/v1/hr/customer-loyalty/re-engagement/settings", json_body=body)
            return {"success": True, "action": "UPDATE_REENGAGEMENT", "result": res}

        return {"success": False, "error": f"UNSUPPORTED_ACTION:{action}"}
    except Exception as exc:
        logger.error("loyalty_retention_manage_failed", action=action, error=str(exc))
        return {"success": False, "action": action, "error": str(exc)}


facebook_broadcast_24h_manage_tool = FunctionTool(
    name="facebook_broadcast_24h_manage",
    description=(
        "Preview active-24h Messenger audience, list campaigns, read analytics, or create and send "
        "a 24-hour Facebook Messenger broadcast campaign (CREATE_AND_SEND_24H REQUIRES MERCHANT APPROVAL)."
    ),
    func=facebook_broadcast_24h_manage,
    input_model=FacebookBroadcast24hManageInput,
)

loyalty_retention_manage_tool = FunctionTool(
    name="loyalty_retention_manage",
    description=(
        "Inspect loyalty programs, tiers, cashback, points, customer portal balances, and win-back prospects; "
        "propose approval-gated updates to cashback, points rules, customer points, or tier cards."
    ),
    func=loyalty_retention_manage,
    input_model=LoyaltyRetentionManageInput,
)

__all_tools__ = [
    facebook_broadcast_24h_manage_tool,
    loyalty_retention_manage_tool,
]
