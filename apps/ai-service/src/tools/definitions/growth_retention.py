"""Coarse-grained composite tools for Growth, Retention, 24h Facebook Broadcast, Loyalty & Automation.

Follows 2026 DeepSeek Flash & Context Engineering laws:
- Keep tool count compact via cohesive composite tools (action enums via Pydantic Literal).
- Structured English JSON outputs for reliable LLM reasoning (never prose-only strings).
- Fail-closed hard guards inside code (Meta 24h Messenger window enforcement, cashback/discount/points caps,
  schedule interval bounds, strict tenant isolation).
- Mutating actions stay behind WRITE_TOOL_NAMES; read-only actions explicitly allowlisted in
  ``src/pipeline/approval_policy.py::CONDITIONAL_READ_ACTIONS``.
"""
from __future__ import annotations

import asyncio
import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from zoneinfo import ZoneInfo

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field
from sqlalchemy import text

import src.db.session as _db_mod
from src.tools.backend_client import get_backend_client
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

_MAX_AI_CASHBACK_PERCENT = 50.0
_MAX_AI_DISCOUNT_PERCENT = 50.0
_MAX_AI_POINTS_DELTA = 10_000
_DEFAULT_TZ = "Africa/Cairo"
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")

_WA_ENGINE_KEYS = Literal[
    "lead_followup",
    "abandoned_cart",
    "order_lifecycle",
    "product_auto_send",
    "retention_cadence",
    "birthday_automation",
    "occasions_campaigns",
]


_WEEKDAY_MAP = {
    "MONDAY": 0, "MON": 0,
    "TUESDAY": 1, "TUE": 1,
    "WEDNESDAY": 2, "WED": 2,
    "THURSDAY": 3, "THU": 3,
    "FRIDAY": 4, "FRI": 4,
    "SATURDAY": 5, "SAT": 5,
    "SUNDAY": 6, "SUN": 6,
}


def _compute_next_run_utc(
    schedule_type: str,
    interval_minutes: int,
    target_time: str | None,
    tz_name: str = _DEFAULT_TZ,
    day_of_week: str | None = None,
) -> datetime:
    """Compute naive UTC timestamp matching Prisma timestamp-without-tz column."""
    now_utc = datetime.now(timezone.utc)
    mode = (schedule_type or "INTERVAL").upper()
    if mode in ("DAILY", "WEEKLY") and target_time:
        try:
            tz = ZoneInfo(tz_name or _DEFAULT_TZ)
        except Exception:
            tz = timezone(timedelta(hours=2))
        hh, mm = (int(p) for p in target_time.split(":"))
        local_now = now_utc.astimezone(tz)
        if mode == "WEEKLY":
            target_wd = _WEEKDAY_MAP.get(str(day_of_week or "").strip().upper(), local_now.weekday())
            days_ahead = (target_wd - local_now.weekday()) % 7
            candidate = (local_now + timedelta(days=days_ahead)).replace(hour=hh, minute=mm, second=0, microsecond=0)
            if candidate <= local_now:
                candidate += timedelta(days=7)
        else:
            candidate = local_now.replace(hour=hh, minute=mm, second=0, microsecond=0)
            if candidate <= local_now:
                candidate += timedelta(days=1)
        return candidate.astimezone(timezone.utc).replace(tzinfo=None)
    return (now_utc + timedelta(minutes=max(15, interval_minutes))).replace(tzinfo=None)


async def _resolve_meta_session_id(client: Any, company_id: str, explicit: str | None = None) -> str | None:
    """Resolve explicit or first connected META_CLOUD WhatsApp session ID for the tenant."""
    if explicit and explicit.strip():
        return explicit.strip()
    if _db_mod.async_session is not None:
        try:
            async with _db_mod.async_session() as sess:
                row = (
                    await sess.execute(
                        text(
                            """
                            SELECT id FROM whatsapp_sessions
                            WHERE "companyId" = :cid AND provider = 'META_CLOUD'
                            ORDER BY CASE WHEN status = 'CONNECTED' THEN 0 ELSE 1 END, "updatedAt" DESC
                            LIMIT 1
                            """
                        ),
                        {"cid": company_id},
                    )
                ).first()
                if row and row[0]:
                    return str(row[0])
        except Exception as exc:
            logger.warning("resolve_meta_session_db_failed", company_id=company_id, error=str(exc))
    try:
        res = await client._request("GET", "/api/v1/whatsapp/sessions", params={"companyId": company_id})
        rows = res.get("sessions", res.get("data", res)) if isinstance(res, dict) else res
        if isinstance(rows, list):
            for s in rows:
                if not isinstance(s, dict):
                    continue
                if str(s.get("provider") or "").upper() == "META_CLOUD" and str(s.get("status") or "").upper() == "CONNECTED":
                    return str(s.get("id") or "") or None
            for s in rows:
                if isinstance(s, dict) and str(s.get("provider") or "").upper() == "META_CLOUD":
                    return str(s.get("id") or "") or None
    except Exception as exc:
        logger.warning("resolve_meta_session_failed", company_id=company_id, error=str(exc))
    return None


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
            "LIST_CAMPAIGNS, GET_ANALYTICS, or CREATE_AND_SEND_24H (one-shot, scheduled, or recurring "
            "daily/weekly broadcast on channel='facebook' 24h window OR channel='whatsapp' with approved "
            "Meta HSM wa_template_name — REQUIRES MERCHANT APPROVAL)."
        ),
    )
    channel: Literal["facebook", "whatsapp"] = Field(
        default="facebook",
        description="Broadcast channel: 'facebook' (24h Messenger window) or 'whatsapp' (requires approved wa_template_name)",
    )
    wa_template_name: str | None = Field(default=None, description="Approved Meta WhatsApp template name (required when channel='whatsapp')")
    wa_language_code: str = Field(default="ar", description="WhatsApp template language code (default 'ar')")
    whatsapp_session_id: str | None = Field(default=None, description="Optional Meta WhatsApp session ID (auto-resolved if omitted)")
    audience_list_id: str | None = Field(default=None, description="Optional saved broadcast customer list ID (for WhatsApp campaigns)")
    campaign_name: str | None = Field(default=None, description="Campaign name for CREATE_AND_SEND_24H")
    message: str | None = Field(default=None, description="Arabic broadcast message text (supports {firstName})")
    scheduled_at: str | None = Field(default=None, description="Optional ISO timestamp for one-shot scheduled send")
    recurrence: Literal["none", "daily", "weekly", "monthly"] | None = Field(
        default=None,
        description="Optional recurring schedule (daily/weekly/monthly). When set != 'none', BroadcastSchedulerService runs automatically.",
    )
    recurrence_interval: int = Field(default=1, description="Interval between recurrences (1..12)")
    send_hour: int | None = Field(default=None, description="Send hour 0..23 required for recurring broadcasts")
    send_minute: int = Field(default=0, description="Send minute 0..59 for recurring broadcasts")
    only_new: bool | None = Field(default=None, description="For dynamic recurring broadcasts: send only to newly eligible contacts")
    max_recipients: int = Field(default=500, description="Max recipients cap per run (1..5000)")
    limit: int = Field(default=10, description="Max campaigns when listing")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def facebook_broadcast_24h_manage(input_data: FacebookBroadcast24hManageInput) -> dict[str, Any]:
    """Manage Facebook 24h Messenger & WhatsApp Meta-template broadcasts (one-shot, scheduled, recurring) and analytics."""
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

        channel = (input_data.channel or "facebook").strip().lower()
        is_wa = channel == "whatsapp"
        if is_wa and not (input_data.wa_template_name or "").strip():
            return {"success": False, "error": "WA_TEMPLATE_NAME_REQUIRED"}

        # CREATE_AND_SEND_24H — fail-closed Meta 24h window guard (Facebook) / HSM template guard (WhatsApp)
        msg = (input_data.message or "").strip()
        if not msg and not is_wa:
            return {"success": False, "error": "MESSAGE_TEXT_REQUIRED"}
        if is_wa and not msg:
            msg = f"WhatsApp broadcast: {input_data.wa_template_name.strip()}"

        recurrence = (input_data.recurrence or "none").strip().lower()
        is_recurring = recurrence in ("daily", "weekly", "monthly")
        if is_recurring:
            if input_data.send_hour is None or not (0 <= int(input_data.send_hour) <= 23):
                return {"success": False, "error": "SEND_HOUR_REQUIRED_0_23"}
            if not (0 <= int(input_data.send_minute or 0) <= 59):
                return {"success": False, "error": "INVALID_SEND_MINUTE_0_59"}

        active_24h_count = 0
        if not is_wa:
            lists_res = await client._request("GET", "/api/v1/broadcast/customer-lists", params=params_base)
            lists_data = lists_res.get("data", lists_res) if isinstance(lists_res, dict) else lists_res
            if isinstance(lists_data, list):
                for item in lists_data:
                    if isinstance(item, dict) and item.get("id") == "active-24h":
                        active_24h_count = int(item.get("count") or 0)
                        break

            if active_24h_count <= 0 and not input_data.scheduled_at and not is_recurring:
                return {
                    "success": False,
                    "error": "EMPTY_AUDIENCE_24H",
                    "active24hCount": 0,
                }

        capped_max = max(1, min(5000, int(input_data.max_recipients or 500)))
        if is_wa:
            wa_session = await _resolve_meta_session_id(client, company_id, input_data.whatsapp_session_id)
            create_payload: dict[str, Any] = {
                "companyId": company_id,
                "name": (input_data.campaign_name or f"WA Broadcast {input_data.wa_template_name}").strip()[:120],
                "channel": "whatsapp",
                "message": msg,
                "waTemplateName": input_data.wa_template_name.strip(),
                "waLanguageCode": (input_data.wa_language_code or "ar").strip(),
                "targetAudience": input_data.audience_list_id or "all",
                "audienceMode": "dynamic" if input_data.audience_list_id else "fixed",
                "onlyNew": bool(input_data.only_new) if input_data.only_new is not None else is_recurring,
                "maxRecipientsPerRun": capped_max,
            }
            if wa_session:
                create_payload["whatsAppSessionId"] = wa_session
            if input_data.audience_list_id:
                create_payload["audienceListId"] = input_data.audience_list_id
        else:
            create_payload = {
                "companyId": company_id,
                "name": (input_data.campaign_name or "Facebook 24h Broadcast").strip()[:120],
                "channel": "facebook",
                "message": msg,
                # Backend broadcastController requires targetAudience='all' + audienceMode='dynamic'
                # so prepareCampaignRecipients computes live <=24h active Facebook threads server-side.
                "targetAudience": "all",
                "audienceMode": "dynamic",
                "audienceCriteria": {"type": "active", "hours": 24},
                "onlyNew": bool(input_data.only_new) if input_data.only_new is not None else is_recurring,
                "maxRecipientsPerRun": capped_max,
            }
        if is_recurring:
            create_payload["recurrence"] = recurrence
            create_payload["recurrenceInterval"] = max(1, min(12, int(input_data.recurrence_interval or 1)))
            create_payload["sendHour"] = int(input_data.send_hour)
            create_payload["sendMinute"] = int(input_data.send_minute or 0)
        elif input_data.scheduled_at:
            create_payload["scheduledAt"] = input_data.scheduled_at

        created_res = await client._request("POST", "/api/v1/broadcast/campaigns", json_body=create_payload)
        created_data = created_res.get("data", created_res) if isinstance(created_res, dict) else {}
        campaign_id = str(created_data.get("id") or "")
        if not campaign_id:
            return {"success": False, "error": "CAMPAIGN_CREATE_NO_ID", "response": created_res}

        if is_recurring:
            return {
                "success": True,
                "action": "CREATE_AND_SEND_24H",
                "channel": channel,
                "status": "recurring_scheduled",
                "campaignId": campaign_id,
                "recurrence": recurrence,
                "recurrenceInterval": create_payload["recurrenceInterval"],
                "sendHour": create_payload["sendHour"],
                "sendMinute": create_payload["sendMinute"],
                "active24hCount": active_24h_count,
                "nextRunAt": created_data.get("nextRunAt"),
            }

        if input_data.scheduled_at:
            return {
                "success": True,
                "action": "CREATE_AND_SEND_24H",
                "channel": channel,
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
            "channel": channel,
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
        "GET_NOTIFICATION_SCHEDULES",
        "UPDATE_LOYALTY_CONFIG",
        "UPDATE_NOTIFICATION_SCHEDULE",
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
            "Read actions: OVERVIEW, LIST_CUSTOMERS, RE_ENGAGEMENT_PROSPECTS, CUSTOMER_PORTAL, GET_NOTIFICATION_SCHEDULES. "
            "Write actions (REQUIRE MERCHANT APPROVAL): UPDATE_LOYALTY_CONFIG (toggle tiers/autoDiscount/redeemPoints/cashback), "
            "UPDATE_NOTIFICATION_SCHEDULE (toggle/delay automatic loyalty/cashback WhatsApp notifications), "
            "UPDATE_CASHBACK, UPDATE_POINTS, ADD_POINTS, REDEEM_POINTS, ENROLL_CUSTOMER, SEND_TIER_CARD, UPDATE_REENGAGEMENT."
        ),
    )
    customer_id: str | None = Field(default=None, description="Customer ID (for portal/points/enroll/card actions)")
    program_id: str | None = Field(default=None, description="Loyalty program ID for ENROLL_CUSTOMER")
    points: int | None = Field(default=None, description="Points delta for ADD_POINTS or REDEEM_POINTS (1..10000)")
    reason: str | None = Field(default=None, description="Reason for points grant/redemption")
    # Cashback / points rules
    cashback_percent: float | None = Field(default=None, description="Cashback percent (0..50)")
    cashback_max_per_order: float | None = Field(default=None, description="Optional max cashback amount per order")
    cashback_base: Literal["total", "subtotal"] | None = Field(default=None, description="Cashback calculation base")
    points_per_purchase: float | None = Field(default=None, description="Points earned per EGP spent")
    redemption_rate: float | None = Field(default=None, description="Points needed per 1 EGP discount")
    minimum_points: int | None = Field(default=None, description="Minimum points required to redeem")
    # Unified loyalty-config master switches
    tiers_enabled: bool | None = Field(default=None, description="Enable/disable loyalty tiers (UPDATE_LOYALTY_CONFIG)")
    auto_discount_enabled: bool | None = Field(default=None, description="Enable/disable post-delivery auto discount coupon")
    redeem_points_enabled: bool | None = Field(default=None, description="Enable/disable customer points redemption at checkout")
    cashback_enabled: bool | None = Field(default=None, description="Enable/disable CASHBACK loyalty program")
    discount_percent: float | None = Field(default=None, description="Auto discount percent (0..50)")
    validity_days: int | None = Field(default=None, description="Auto discount coupon validity days (1..90)")
    convert_expired_to_cashback: bool | None = Field(default=None, description="Convert expired auto-discount coupon to cashback")
    discount_combination: Literal["BEST", "ADDITIVE", "COMPOUND"] | None = Field(default=None, description="Discount combination mode")
    max_total_discount_percent: float | None = Field(default=None, description="Max combined discount percent (0..50)")
    # Loyalty notification schedule (13 automatic WhatsApp events)
    event_type: str | None = Field(default=None, description="Notification eventType e.g. LOYALTY_POINTS_AWARDED, CASHBACK_CREDITED, LOYALTY_TIER_UPGRADED")
    enabled: bool | None = Field(default=None, description="Enable/disable notification event")
    active_channel: Literal["AUTO", "BAILEYS", "META_CLOUD"] | None = Field(default=None, description="Notification channel")
    delay_value: int | None = Field(default=None, description="Notification delay value (>=0)")
    delay_unit: Literal["MINUTES", "HOURS", "DAYS"] | None = Field(default=None, description="Notification delay unit")
    # Re-engagement settings
    inactive_days: int | None = Field(default=None, description="Inactive days threshold for win-back (1..365)")
    silence_days: int | None = Field(default=None, description="Alias for inactive_days (backwards compatible)")
    loop_occasion: bool | None = Field(default=None, description="Enable/disable occasion re-engagement loop")
    loop_inactive: bool | None = Field(default=None, description="Enable/disable inactive win-back loop")
    loop_points: bool | None = Field(default=None, description="Enable/disable points-holder re-engagement loop")
    limit: int = Field(default=20, description="Max rows for list actions")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def loyalty_retention_manage(input_data: LoyaltyRetentionManageInput) -> dict[str, Any]:
    """Read or update customer loyalty programs, master config, notification schedules, cashback, points, and win-back flows."""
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
            keys = ("programs", "tiers", "cashback", "points", "config", "reEngagement", "reEngagementSettings")
            results = await asyncio.gather(
                _cap("GET", "/api/v1/hr/customer-loyalty/programs", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/tiers", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/cashback/settings", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/points/settings", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/loyalty-config", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/re-engagement/counts", params=params_base),
                _cap("GET", "/api/v1/hr/customer-loyalty/re-engagement/settings", params=params_base),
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

        if action == "GET_NOTIFICATION_SCHEDULES":
            res = await _cap("GET", "/api/v1/hr/customer-loyalty/notifications/schedule", params=params_base)
            data = res.get("data", res) if isinstance(res, dict) else res
            return {"success": True, "action": "GET_NOTIFICATION_SCHEDULES", "schedules": data}

        # ── Write actions (approval-gated) with hard policy bounds ───────────
        if action == "UPDATE_LOYALTY_CONFIG":
            body: dict[str, Any] = {"companyId": company_id}
            if input_data.tiers_enabled is not None:
                body["tiersEnabled"] = bool(input_data.tiers_enabled)
            if input_data.auto_discount_enabled is not None:
                body["autoDiscountEnabled"] = bool(input_data.auto_discount_enabled)
            if input_data.redeem_points_enabled is not None:
                body["redeemPointsEnabled"] = bool(input_data.redeem_points_enabled)
            if input_data.cashback_enabled is not None:
                body["cashbackEnabled"] = bool(input_data.cashback_enabled)
            if input_data.discount_percent is not None:
                pct = float(input_data.discount_percent)
                if pct < 0 or pct > _MAX_AI_DISCOUNT_PERCENT:
                    return {
                        "success": False,
                        "error": "POLICY_VIOLATION_DISCOUNT_RANGE",
                        "maxAllowedPercent": _MAX_AI_DISCOUNT_PERCENT,
                    }
                body["discountPercent"] = pct
            if input_data.validity_days is not None:
                body["validityDays"] = max(1, min(90, int(input_data.validity_days)))
            if input_data.convert_expired_to_cashback is not None:
                body["convertExpiredToCashback"] = bool(input_data.convert_expired_to_cashback)
            if input_data.discount_combination is not None:
                body["discountCombination"] = input_data.discount_combination
            if input_data.max_total_discount_percent is not None:
                max_pct = float(input_data.max_total_discount_percent)
                if max_pct < 0 or max_pct > _MAX_AI_DISCOUNT_PERCENT:
                    return {
                        "success": False,
                        "error": "POLICY_VIOLATION_MAX_DISCOUNT_RANGE",
                        "maxAllowedPercent": _MAX_AI_DISCOUNT_PERCENT,
                    }
                body["maxTotalDiscountPercent"] = max_pct
            if len(body) <= 1:
                return {"success": False, "error": "NO_LOYALTY_CONFIG_FIELDS_PROVIDED"}
            res = await _cap("PUT", "/api/v1/hr/customer-loyalty/loyalty-config", json_body=body)
            return {"success": True, "action": "UPDATE_LOYALTY_CONFIG", "result": res}

        if action == "UPDATE_NOTIFICATION_SCHEDULE":
            ev = (input_data.event_type or "").strip().upper()
            if not ev:
                return {"success": False, "error": "EVENT_TYPE_REQUIRED"}
            body = {"companyId": company_id, "eventType": ev}
            if input_data.enabled is not None:
                body["enabled"] = bool(input_data.enabled)
            if input_data.active_channel is not None:
                body["activeChannel"] = input_data.active_channel
            if input_data.delay_value is not None:
                body["delayValue"] = max(0, min(365, int(input_data.delay_value)))
            if input_data.delay_unit is not None:
                body["delayUnit"] = input_data.delay_unit
            if len(body) <= 2:
                return {"success": False, "error": "NO_SCHEDULE_FIELDS_PROVIDED"}
            res = await _cap("PUT", "/api/v1/hr/customer-loyalty/notifications/schedule", json_body=body)
            return {"success": True, "action": "UPDATE_NOTIFICATION_SCHEDULE", "result": res}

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
            body = {"companyId": company_id, "cashbackPercent": pct, "status": "ACTIVE"}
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
            # Backend customerLoyaltyController reads `inactiveDays` and `loops.{occasion,inactive,points}`.
            body = {"companyId": company_id}
            days_val = input_data.inactive_days if input_data.inactive_days is not None else input_data.silence_days
            if days_val is not None:
                body["inactiveDays"] = max(1, min(365, int(days_val)))
            loops: dict[str, bool] = {}
            if input_data.loop_occasion is not None:
                loops["occasion"] = bool(input_data.loop_occasion)
            if input_data.loop_inactive is not None:
                loops["inactive"] = bool(input_data.loop_inactive)
            if input_data.loop_points is not None:
                loops["points"] = bool(input_data.loop_points)
            if loops:
                body["loops"] = loops
            if len(body) <= 1:
                return {"success": False, "error": "REENGAGEMENT_FIELDS_REQUIRED"}
            res = await _cap("PUT", "/api/v1/hr/customer-loyalty/re-engagement/settings", json_body=body)
            return {"success": True, "action": "UPDATE_REENGAGEMENT", "result": res}

        return {"success": False, "error": f"UNSUPPORTED_ACTION:{action}"}
    except Exception as exc:
        logger.error("loyalty_retention_manage_failed", action=action, error=str(exc))
        return {"success": False, "action": action, "error": str(exc)}


_LOCAL_TEMPLATE_CATEGORY_MAP: dict[str, str] = {
    "UTILITY": "CUSTOMER",
    "MARKETING": "MARKETING",
    "AUTHENTICATION": "SYSTEM",
}


class GrowthAutomationManageInput(BaseModel):
    action: Literal[
        "READ_WHATSAPP_ENGINES",
        "TOGGLE_WHATSAPP_ENGINE",
        "LIST_META_TEMPLATES",
        "CREATE_META_TEMPLATE",
        "SYNC_META_TEMPLATES",
        "BIND_META_TEMPLATE",
        "LIST_FLOWS",
        "GET_FLOW_STEPS",
        "CREATE_FLOW",
        "TOGGLE_FLOW",
        "ADD_FLOW_STEP",
        "LIST_SCHEDULES",
        "UPSERT_SCHEDULE",
        "TOGGLE_SCHEDULE",
    ] = Field(
        default="READ_WHATSAPP_ENGINES",
        description=(
            "Read actions: READ_WHATSAPP_ENGINES (all 8 unified WhatsApp engines + telemetry), "
            "LIST_META_TEMPLATES (local + approved Meta HSM templates), LIST_FLOWS (customer journey flows), "
            "LIST_SCHEDULES (ai_agent_schedules). "
            "Write actions (REQUIRE MERCHANT APPROVAL): TOGGLE_WHATSAPP_ENGINE, CREATE_META_TEMPLATE, "
            "SYNC_META_TEMPLATES, BIND_META_TEMPLATE, CREATE_FLOW, ADD_FLOW_STEP, UPSERT_SCHEDULE, TOGGLE_SCHEDULE."
        ),
    )
    # WhatsApp unified automation engine controls
    engine_key: _WA_ENGINE_KEYS | None = Field(default=None, description="WhatsApp automation engine key for TOGGLE_WHATSAPP_ENGINE")
    enabled: bool | None = Field(default=None, description="Enable/disable target engine or schedule")
    # Meta WhatsApp template controls
    template_id: str | None = Field(default=None, description="Local template ID for BIND_META_TEMPLATE or ADD_FLOW_STEP")
    template_name: str | None = Field(default=None, description="Local template display name for CREATE_META_TEMPLATE")
    template_category: Literal["UTILITY", "MARKETING", "AUTHENTICATION"] | None = Field(
        default="UTILITY",
        description="Meta template category (UTILITY/MARKETING/AUTHENTICATION)",
    )
    event_type: str | None = Field(default=None, description="Event type e.g. LOYALTY_POINTS_AWARDED, CASHBACK_CREDITED, POST_DELIVERY_FOLLOWUP")
    content: str | None = Field(default=None, description="Template body or flow step message text")
    publish_to_meta: bool = Field(default=False, description="Also submit the created template to Meta for approval")
    session_id: str | None = Field(default=None, description="Connected Meta WhatsApp session ID for BIND_META_TEMPLATE")
    meta_template_name: str | None = Field(default=None, description="Approved Meta template name for BIND_META_TEMPLATE")
    meta_template_language: str = Field(default="ar", description="Template language code (default 'ar')")
    # Journey flow & step controls
    flow_id: str | None = Field(default=None, description="Journey flow ID for ADD_FLOW_STEP")
    flow_name: str | None = Field(default=None, description="Journey flow name for CREATE_FLOW")
    is_general: bool = Field(default=False, description="Whether CREATE_FLOW creates the company's general post-purchase flow")
    channels: list[str] | None = Field(default=None, description="Flow channels e.g. ['WHATSAPP']")
    delay_days: int = Field(default=0, description="Step delay days (>=0)")
    delay_hours: int = Field(default=0, description="Step delay hours (>=0)")
    delay_unit: Literal["HOURS", "DAYS"] = Field(default="HOURS", description="Step delay unit")
    step_order: int = Field(default=1, description="Step order inside flow (>=1)")
    expect_reply: bool = Field(default=False, description="Wait for customer reply on this step")
    reply_keywords: list[str] | None = Field(default=None, description="Optional trigger keywords for reply branching")
    # ai_agent_schedules controls
    schedule_id: str | None = Field(default=None, description="Existing schedule ID for TOGGLE_SCHEDULE or updating UPSERT_SCHEDULE")
    agent_id: str | None = Field(default=None, description="Target AI agent ID (defaults to current agent)")
    task_type: Literal["DAILY_BRIEFING", "DAILY_REPORT", "GROWTH_DIRECTOR", "GENERAL"] | None = Field(
        default="DAILY_BRIEFING",
        description="Scheduled task type executed by agent_worker",
    )
    schedule_type: Literal["DAILY", "INTERVAL"] | None = Field(
        default="DAILY",
        description="DAILY (at target_time HH:MM Africa/Cairo) or INTERVAL (every interval_minutes >= 15)",
    )
    target_time: str | None = Field(default="09:00", description="HH:MM 24h time in timezone for DAILY schedules")
    interval_minutes: int = Field(default=60, description="Interval minutes (15..1440) for INTERVAL schedules")
    timezone_name: str = Field(default=_DEFAULT_TZ, description="IANA timezone (default Africa/Cairo)")
    prompt_instruction: str | None = Field(default=None, description="Instruction stored in schedule context JSON")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def growth_automation_manage(input_data: GrowthAutomationManageInput) -> dict[str, Any]:
    """Inspect/toggle WhatsApp engines, manage Meta templates & journey flows, and schedule 24/7 AI runs."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "COMPANY_ID_REQUIRED"}

    client = get_backend_client()
    action = input_data.action

    try:
        if action == "READ_WHATSAPP_ENGINES":
            res = await client._request(
                "GET",
                "/api/v1/whatsapp/automation/unified-overview",
                params={"companyId": company_id},
            )
            data = res.get("data", res) if isinstance(res, dict) else res
            if isinstance(data, dict) and isinstance(data.get("engines"), list):
                # Keep all 8 engines compact so output never truncates before the last engine.
                slim_engines = [
                    {
                        "key": e.get("key"),
                        "stage": e.get("stage"),
                        "title": e.get("title"),
                        "isEnabled": e.get("isEnabled"),
                        "canToggle": e.get("canToggle"),
                        "templateHealth": e.get("templateHealth"),
                        "metaTemplateName": e.get("metaTemplateName"),
                        "stats": e.get("stats"),
                        **({"flowsCount": e.get("flowsCount"), "activeEnrollments": e.get("activeEnrollments")} if "flowsCount" in e else {}),
                    }
                    for e in data["engines"]
                    if isinstance(e, dict)
                ]
                data = {
                    "hasMetaSession": data.get("hasMetaSession"),
                    "connectedSessionsCount": data.get("connectedSessionsCount"),
                    "guardrails": data.get("guardrails"),
                    "telemetry7d": data.get("telemetry7d"),
                    "templateHealthSummary": data.get("templateHealthSummary"),
                    "journeyStatusSummary": data.get("journeyStatusSummary"),
                    "enginesCount": len(slim_engines),
                    "engines": slim_engines,
                }
            return {"success": True, "action": action, "overview": data}

        if action == "TOGGLE_WHATSAPP_ENGINE":
            if not input_data.engine_key:
                return {"success": False, "error": "ENGINE_KEY_REQUIRED"}
            if input_data.enabled is None:
                return {"success": False, "error": "ENABLED_FLAG_REQUIRED"}
            res = await client._request(
                "POST",
                f"/api/v1/whatsapp/automation/engines/{input_data.engine_key}/toggle",
                json_body={"companyId": company_id, "enabled": bool(input_data.enabled)},
            )
            return {
                "success": True,
                "action": action,
                "engineKey": input_data.engine_key,
                "enabled": bool(input_data.enabled),
                "result": res,
            }

        if action == "LIST_META_TEMPLATES":
            resolved_session = await _resolve_meta_session_id(client, company_id, input_data.session_id)
            meta_params: dict[str, Any] = {"companyId": company_id}
            if resolved_session:
                meta_params["sessionId"] = resolved_session
            local_res, meta_res = await asyncio.gather(
                client._request("GET", "/api/v1/whatsapp-notifications/templates", params={"companyId": company_id}),
                client._request("GET", "/api/v1/whatsapp-notifications/templates/meta-available", params=meta_params),
                return_exceptions=True,
            )
            local_list = []
            local_total = 0
            if not isinstance(local_res, Exception):
                raw_local = local_res.get("templates", local_res.get("data", local_res)) if isinstance(local_res, dict) else local_res
                if isinstance(raw_local, list):
                    local_total = len(raw_local)
                    ordered_local = sorted(
                        (t for t in raw_local if isinstance(t, dict)),
                        key=lambda t: str(t.get("updatedAt") or t.get("createdAt") or ""),
                        reverse=True,
                    )
                    local_list = [
                        {
                            "id": t.get("id"),
                            "name": t.get("name"),
                            "eventType": t.get("eventType"),
                            "category": t.get("category"),
                            "metaTemplateName": t.get("metaTemplateName"),
                            "metaTemplateId": t.get("metaTemplateId"),
                            "metaTemplateStatus": t.get("metaTemplateStatus"),
                        }
                        for t in ordered_local[:200]
                    ]
            meta_list = []
            meta_total = 0
            if not isinstance(meta_res, Exception):
                raw_meta = meta_res.get("templates", meta_res.get("data", meta_res)) if isinstance(meta_res, dict) else meta_res
                if isinstance(raw_meta, list):
                    meta_total = len(raw_meta)
                    meta_list = [
                        {
                            "name": t.get("name"),
                            "status": t.get("status"),
                            "category": t.get("category"),
                            "language": t.get("language"),
                        }
                        for t in raw_meta[:200]
                        if isinstance(t, dict)
                    ]
            return {
                "success": True,
                "action": action,
                "localTemplatesTotal": local_total,
                "localTemplatesCount": len(local_list),
                "localTemplates": local_list,
                "metaAvailableTotal": meta_total,
                "metaAvailableCount": len(meta_list),
                "metaAvailable": meta_list,
                "metaNote": (
                    "metaAvailable lists APPROVED Meta templates only; newly submitted PENDING templates "
                    "appear in localTemplates with metaTemplateStatus='PENDING' until Meta approves them."
                ),
                "metaError": str(meta_res) if isinstance(meta_res, Exception) else None,
            }

        if action == "CREATE_META_TEMPLATE":
            name = (input_data.template_name or "").strip()
            ev = (input_data.event_type or "").strip().upper()
            body_text = (input_data.content or "").strip()
            if not name or not ev or not body_text:
                return {"success": False, "error": "TEMPLATE_NAME_EVENT_AND_CONTENT_REQUIRED"}
            resolved_session = None
            if input_data.publish_to_meta:
                resolved_session = await _resolve_meta_session_id(client, company_id, input_data.session_id)
                if not resolved_session:
                    return {"success": False, "error": "NO_META_CLOUD_SESSION_CONNECTED"}
            meta_category = (input_data.template_category or "UTILITY").upper()
            local_category = _LOCAL_TEMPLATE_CATEGORY_MAP.get(meta_category, "GENERAL")
            created = await client._request(
                "POST",
                "/api/v1/whatsapp-notifications/templates",
                json_body={
                    "companyId": company_id,
                    "name": name[:120],
                    "category": local_category,
                    "eventType": ev,
                    "content": body_text,
                    "channel": "META_CLOUD",
                },
            )
            if isinstance(created, dict) and created.get("success") is False:
                return {"success": False, "action": action, "error": created.get("error") or "TEMPLATE_CREATE_FAILED"}
            tpl_data = created.get("template", created.get("data", created)) if isinstance(created, dict) else {}
            tpl_id = str(tpl_data.get("id") or "")
            if not tpl_id:
                return {"success": False, "action": action, "error": "TEMPLATE_CREATE_NO_ID", "response": created}
            publish_res = None
            if input_data.publish_to_meta:
                publish_err: str | None = None
                try:
                    publish_res = await client._request(
                        "POST",
                        f"/api/v1/whatsapp-notifications/templates/{tpl_id}/publish",
                        json_body={
                            "companyId": company_id,
                            "sessionId": resolved_session,
                            "metaCategory": meta_category,
                        },
                    )
                    if isinstance(publish_res, dict) and publish_res.get("success") is False:
                        publish_err = str(publish_res.get("error") or "META_PUBLISH_FAILED")
                except Exception as pub_exc:
                    publish_err = str(pub_exc)
                if publish_err:
                    try:
                        await client._request(
                            "DELETE",
                            f"/api/v1/whatsapp-notifications/templates/{tpl_id}",
                            params={"companyId": company_id},
                        )
                    except Exception:
                        pass
                    return {
                        "success": False,
                        "action": action,
                        "publishedToMeta": False,
                        "error": publish_err,
                    }
            pub_dict = publish_res if isinstance(publish_res, dict) else {}
            meta_result = pub_dict.get("metaResult") if isinstance(pub_dict.get("metaResult"), dict) else {}
            meta_tpl_name = pub_dict.get("metaTemplateName")
            meta_tpl_id = meta_result.get("id")
            meta_status = meta_result.get("status") or ("PENDING" if input_data.publish_to_meta else None)
            effective_meta_cat = pub_dict.get("metaCategory") or meta_category
            summary_msg = (
                f"تم إنشاء القالب ({tpl_id}) وإرساله إلى ميتا باسم {meta_tpl_name or name} (الحالة: {meta_status})"
                if input_data.publish_to_meta
                else f"تم إنشاء القالب محلياً ({tpl_id})"
            )
            return {
                "success": True,
                "action": action,
                "templateId": tpl_id,
                "localCategory": local_category,
                "metaCategory": effective_meta_cat,
                "publishedToMeta": bool(input_data.publish_to_meta and publish_res is not None),
                "metaTemplateName": meta_tpl_name,
                "metaTemplateId": meta_tpl_id,
                "metaTemplateStatus": meta_status,
                "message": summary_msg,
                "template": tpl_data,
                "publishResult": publish_res,
            }

        if action == "SYNC_META_TEMPLATES":
            res = await client._request(
                "POST",
                "/api/v1/whatsapp-notifications/templates/sync-status",
                json_body={"companyId": company_id},
            )
            return {"success": True, "action": action, "result": res}

        if action == "BIND_META_TEMPLATE":
            resolved_session = await _resolve_meta_session_id(client, company_id, input_data.session_id)
            if not input_data.template_id or not resolved_session or not input_data.meta_template_name:
                return {"success": False, "error": "TEMPLATE_ID_SESSION_AND_META_NAME_REQUIRED"}
            res = await client._request(
                "POST",
                f"/api/v1/whatsapp-notifications/templates/{input_data.template_id}/bind-meta",
                json_body={
                    "companyId": company_id,
                    "sessionId": resolved_session,
                    "metaTemplateName": input_data.meta_template_name,
                    "metaTemplateLanguage": input_data.meta_template_language or "ar",
                },
            )
            return {"success": True, "action": action, "result": res}

        if action == "LIST_FLOWS":
            res = await client._request(
                "GET",
                "/api/v1/whatsapp/automation/flows",
                params={"companyId": company_id},
            )
            data = res.get("data", res) if isinstance(res, dict) else res
            return {"success": True, "action": action, "flows": data}

        if action == "GET_FLOW_STEPS":
            if not input_data.flow_id:
                return {"success": False, "error": "FLOW_ID_REQUIRED"}
            res = await client._request(
                "GET",
                f"/api/v1/whatsapp/automation/flows/{input_data.flow_id}/steps",
                params={"companyId": company_id},
            )
            data = res.get("data", res) if isinstance(res, dict) else res
            return {"success": True, "action": action, "flowId": input_data.flow_id, "steps": data}

        if action == "CREATE_FLOW":
            fname = (input_data.flow_name or "").strip()
            if not fname:
                return {"success": False, "error": "FLOW_NAME_REQUIRED"}
            res = await client._request(
                "POST",
                "/api/v1/whatsapp/automation/flows",
                json_body={
                    "companyId": company_id,
                    "name": fname[:120],
                    "isGeneral": bool(input_data.is_general),
                    "channels": input_data.channels or ["WHATSAPP"],
                },
            )
            return {"success": True, "action": action, "result": res}

        if action == "TOGGLE_FLOW":
            if not input_data.flow_id:
                return {"success": False, "error": "FLOW_ID_REQUIRED"}
            if input_data.enabled is None:
                return {"success": False, "error": "ENABLED_FLAG_REQUIRED"}
            res = await client._request(
                "PUT",
                f"/api/v1/whatsapp/automation/flows/{input_data.flow_id}",
                json_body={"companyId": company_id, "isEnabled": bool(input_data.enabled)},
            )
            return {
                "success": True,
                "action": action,
                "flowId": input_data.flow_id,
                "isEnabled": bool(input_data.enabled),
                "result": res,
            }

        if action == "ADD_FLOW_STEP":
            if not input_data.flow_id:
                return {"success": False, "error": "FLOW_ID_REQUIRED"}
            step_content = (input_data.content or "").strip()
            if not step_content and not input_data.template_id:
                return {"success": False, "error": "STEP_CONTENT_OR_TEMPLATE_ID_REQUIRED"}
            res = await client._request(
                "POST",
                f"/api/v1/whatsapp/automation/flows/{input_data.flow_id}/steps",
                json_body={
                    "companyId": company_id,
                    "delayDays": max(0, min(365, int(input_data.delay_days or 0))),
                    "delayHours": max(0, min(8760, int(input_data.delay_hours or 0))),
                    "delayUnit": input_data.delay_unit or "HOURS",
                    "content": step_content or None,
                    "templateId": input_data.template_id or None,
                    "eventType": (input_data.event_type or "").strip().upper() or None,
                    "stepOrder": max(1, int(input_data.step_order or 1)),
                    "expectReply": bool(input_data.expect_reply),
                    "replyKeywords": input_data.reply_keywords or None,
                },
            )
            return {"success": True, "action": action, "result": res}

        if _db_mod.async_session is None:
            return {"success": False, "error": "SCHEDULER_DB_UNAVAILABLE"}

        if action == "LIST_SCHEDULES":
            async with _db_mod.async_session() as sess:
                rows = (
                    await sess.execute(
                        text(
                            """
                            SELECT id, "agentId", "taskType", "scheduleType", "targetTime",
                                   "intervalMinutes", timezone, enabled, "nextRunAt",
                                   "lastRunAt", "lastStatus", "successCount", "failureCount", context
                            FROM ai_agent_schedules
                            WHERE "companyId" = :cid
                            ORDER BY "createdAt" DESC
                            LIMIT 50
                            """
                        ),
                        {"cid": company_id},
                    )
                ).mappings().all()
            schedules = [
                {
                    **dict(r),
                    "nextRunAt": r["nextRunAt"].isoformat() if r["nextRunAt"] else None,
                    "lastRunAt": r["lastRunAt"].isoformat() if r["lastRunAt"] else None,
                }
                for r in rows
            ]
            return {"success": True, "action": action, "count": len(schedules), "schedules": schedules}

        if action == "TOGGLE_SCHEDULE":
            if not input_data.schedule_id:
                return {"success": False, "error": "SCHEDULE_ID_REQUIRED"}
            if input_data.enabled is None:
                return {"success": False, "error": "ENABLED_FLAG_REQUIRED"}
            async with _db_mod.async_session() as sess:
                res = await sess.execute(
                    text(
                        """
                        UPDATE ai_agent_schedules
                        SET enabled = :enabled, "updatedAt" = NOW()
                        WHERE id = :sid AND "companyId" = :cid
                        RETURNING id, enabled, "taskType", "scheduleType", "targetTime"
                        """
                    ),
                    {"sid": input_data.schedule_id, "cid": company_id, "enabled": bool(input_data.enabled)},
                )
                row = res.mappings().first()
                await sess.commit()
            if not row:
                return {"success": False, "error": "SCHEDULE_NOT_FOUND"}
            return {"success": True, "action": action, "schedule": dict(row)}

        # UPSERT_SCHEDULE — real row polled by scheduler_worker.py every 30s
        sched_type = (input_data.schedule_type or "DAILY").upper()
        task_type = (input_data.task_type or "DAILY_BRIEFING").upper()
        tz_name = (input_data.timezone_name or _DEFAULT_TZ).strip() or _DEFAULT_TZ
        target_time = (input_data.target_time or "09:00").strip() if sched_type == "DAILY" else None
        if sched_type == "DAILY" and (not target_time or not _TIME_RE.match(target_time)):
            return {"success": False, "error": "INVALID_TARGET_TIME_HH_MM"}
        interval_min = max(15, min(1440, int(input_data.interval_minutes or 60)))
        next_run_at = _compute_next_run_utc(sched_type, interval_min, target_time, tz_name)
        is_enabled = True if input_data.enabled is None else bool(input_data.enabled)
        context_obj = {
            "source": "growth_automation_manage",
            "instruction": (input_data.prompt_instruction or "").strip()[:1000],
        }
        context_json = json.dumps(context_obj, ensure_ascii=False)

        async with _db_mod.async_session() as sess:
            target_agent_id = (input_data.agent_id or "").strip()
            if not target_agent_id:
                row_agent = (
                    await sess.execute(
                        text(
                            """
                            SELECT id FROM ai.agents
                            WHERE company_id = :cid AND role = 'GROWTH_DIRECTOR' AND status = 'ACTIVE'
                            ORDER BY created_at DESC LIMIT 1
                            """
                        ),
                        {"cid": company_id},
                    )
                ).first()
                target_agent_id = str(row_agent[0]) if row_agent else ""
            if not target_agent_id:
                return {"success": False, "error": "NO_ACTIVE_GROWTH_AGENT_FOUND"}

            if input_data.schedule_id:
                upd = await sess.execute(
                    text(
                        """
                        UPDATE ai_agent_schedules
                        SET "taskType" = :task_type,
                            "scheduleType" = :sched_type,
                            "targetTime" = :target_time,
                            "intervalMinutes" = :interval_min,
                            timezone = :tz_name,
                            enabled = :enabled,
                            "nextRunAt" = :next_run,
                            context = CAST(:ctx AS jsonb),
                            "updatedAt" = NOW()
                        WHERE id = :sid AND "companyId" = :cid
                        RETURNING id, "agentId", "taskType", "scheduleType", "targetTime", "intervalMinutes", enabled, "nextRunAt"
                        """
                    ),
                    {
                        "sid": input_data.schedule_id,
                        "cid": company_id,
                        "task_type": task_type,
                        "sched_type": sched_type,
                        "target_time": target_time,
                        "interval_min": interval_min,
                        "tz_name": tz_name,
                        "enabled": is_enabled,
                        "next_run": next_run_at,
                        "ctx": context_json,
                    },
                )
                row = upd.mappings().first()
                await sess.commit()
                if not row:
                    return {"success": False, "error": "SCHEDULE_NOT_FOUND"}
                return {
                    "success": True,
                    "action": action,
                    "schedule": {**dict(row), "nextRunAt": row["nextRunAt"].isoformat() if row["nextRunAt"] else None},
                }

            new_id = f"gsched_{uuid.uuid4().hex[:16]}"
            ins = await sess.execute(
                text(
                    """
                    INSERT INTO ai_agent_schedules (
                        id, "companyId", "agentId", "taskType", "scheduleType",
                        "targetTime", "intervalMinutes", timezone, enabled,
                        "nextRunAt", context, "createdBy", "createdAt", "updatedAt"
                    ) VALUES (
                        :id, :cid, :agent_id, :task_type, :sched_type,
                        :target_time, :interval_min, :tz_name, :enabled,
                        :next_run, CAST(:ctx AS jsonb), 'growth_director', NOW(), NOW()
                    )
                    RETURNING id, "agentId", "taskType", "scheduleType", "targetTime", "intervalMinutes", enabled, "nextRunAt"
                    """
                ),
                {
                    "id": new_id,
                    "cid": company_id,
                    "agent_id": target_agent_id,
                    "task_type": task_type,
                    "sched_type": sched_type,
                    "target_time": target_time,
                    "interval_min": interval_min,
                    "tz_name": tz_name,
                    "enabled": is_enabled,
                    "next_run": next_run_at,
                    "ctx": context_json,
                },
            )
            row = ins.mappings().first()
            await sess.commit()
            return {
                "success": True,
                "action": action,
                "schedule": {**dict(row), "nextRunAt": row["nextRunAt"].isoformat() if row["nextRunAt"] else None},
            }
    except Exception as exc:
        logger.error("growth_automation_manage_failed", action=action, error=str(exc))
        return {"success": False, "action": action, "error": str(exc)}


facebook_broadcast_24h_manage_tool = FunctionTool(
    name="facebook_broadcast_24h_manage",
    description=(
        "Preview active-24h Messenger audience, list campaigns, read analytics, or create/send/schedule/recur "
        "a 24-hour Facebook Messenger broadcast campaign (CREATE_AND_SEND_24H REQUIRES MERCHANT APPROVAL)."
    ),
    func=facebook_broadcast_24h_manage,
    input_model=FacebookBroadcast24hManageInput,
    facts=ToolFacts(
        "رسائل ماسنجر الجماعية", "approval", only=("staff",),
        read_actions=("GET_ANALYTICS", "LIST_CAMPAIGNS", "PREVIEW_ACTIVE_24H"),
    ),
)

loyalty_retention_manage_tool = FunctionTool(
    name="loyalty_retention_manage",
    description=(
        "Inspect loyalty programs, tiers, cashback, points, notification schedules, and win-back prospects; "
        "propose approval-gated updates to loyalty-config master switches (tiers/autoDiscount/redeemPoints/cashback), "
        "notification schedules, cashback/points rules, re-engagement loops, customer points, or tier cards."
    ),
    func=loyalty_retention_manage,
    input_model=LoyaltyRetentionManageInput,
    facts=ToolFacts(
        "برنامج الولاء", "approval", only=("staff",),
        read_actions=(
            "CUSTOMER_PORTAL", "GET_NOTIFICATION_SCHEDULES", "LIST_CUSTOMERS", "OVERVIEW", "RE_ENGAGEMENT_PROSPECTS",
        ),
    ),
)

growth_automation_manage_tool = FunctionTool(
    name="growth_automation_manage",
    description=(
        "Inspect or toggle the 8 unified WhatsApp automation engines (lead_followup, abandoned_cart, order_lifecycle, "
        "product_auto_send, retention_cadence, birthday_automation, occasions_campaigns) and manage real 24/7 "
        "ai_agent_schedules (DAILY/INTERVAL). All writes REQUIRE MERCHANT APPROVAL."
    ),
    func=growth_automation_manage,
    input_model=GrowthAutomationManageInput,
    facts=ToolFacts(
        "أتمتة واتساب", "approval", only=("staff",),
        read_actions=(
            "GET_FLOW_STEPS", "LIST_FLOWS", "LIST_META_TEMPLATES", "LIST_SCHEDULES", "READ_WHATSAPP_ENGINES",
        ),
    ),
)

__all_tools__ = [
    facebook_broadcast_24h_manage_tool,
    loyalty_retention_manage_tool,
    growth_automation_manage_tool,
]
