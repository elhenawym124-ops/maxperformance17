"""Per-action approval mode evaluation for the Agency workspace.

Reads `company.settings.agencyData.settings.approvalModes` and determines
whether an agency write tool should execute immediately (`AUTO` / within
`AUTO_WITH_LIMITS`) or wait for human approval (`HUMAN` / limit exceeded).

Always fails closed to `HUMAN` if settings are missing, malformed, or DB
queries fail.
"""
from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any

import structlog
from sqlalchemy import text

from src.tools.names import canonical_tool_name

logger = structlog.get_logger(__name__)

AGENCY_APPROVAL_ACTIONS: frozenset[str] = frozenset(
    {
        "agency_client_create",
        "agency_client_update",
        "agency_client_link_company",
        "agency_client_link_partnership",
        "agency_performance_record",
        "agency_payment_record",
        "agency_payment_reverse",
        "agency_client_ad_profile_update",
        "agency_create_client_ad_draft",
        "agency_publish_client_ad",
        "agency_execute_client_ad_action",
        "agency_execute_pending_actions",
        "agency_task_create",
        "agency_task_update",
        "agency_partnership_request",
        "agency_partnership_revoke",
    }
)

_AMOUNT_ARG_KEYS = (
    "amount",
    "new_daily_budget",
    "newDailyBudget",
    "daily_budget",
    "dailyBudget",
    "ad_spend",
    "adSpend",
    "sales_revenue",
    "salesRevenue",
    "base_retainer",
    "baseRetainer",
    "monthly_budget",
    "monthlyBudget",
)


def extract_action_amount(arguments: dict[str, Any] | None) -> float | None:
    """Return the first positive/non-negative numeric monetary field from tool arguments."""
    if not isinstance(arguments, dict):
        return None
    for key in _AMOUNT_ARG_KEYS:
        val = arguments.get(key)
        if val is None or val == "" or isinstance(val, bool):
            continue
        try:
            num = float(val)
        except (TypeError, ValueError):
            continue
        if num >= 0:
            return num
    return None


def evaluate_approval_rule(
    rule: dict[str, Any] | None,
    *,
    amount: float | None,
    today_count: int = 0,
) -> dict[str, Any]:
    """Pure evaluator for a single action rule (`HUMAN` | `AUTO` | `AUTO_WITH_LIMITS`)."""
    if not isinstance(rule, dict):
        return {"configured": False, "auto_execute": False, "mode": "HUMAN", "fallback_reason": None}

    mode = str(rule.get("mode") or "HUMAN").strip().upper()
    if mode == "AUTO":
        return {
            "configured": True,
            "auto_execute": True,
            "mode": "AUTO",
            "amount": amount,
            "daily_count": today_count + 1,
            "fallback_reason": None,
        }

    if mode != "AUTO_WITH_LIMITS":
        return {"configured": True, "auto_execute": False, "mode": "HUMAN", "fallback_reason": None}

    raw_max_amount = rule.get("maxAmount")
    max_amount: float | None = None
    if raw_max_amount not in (None, "", False):
        try:
            parsed_amt = float(raw_max_amount)
            if parsed_amt > 0:
                max_amount = parsed_amt
        except (TypeError, ValueError):
            max_amount = None

    raw_max_daily = rule.get("maxDailyCount")
    max_daily: int | None = None
    if raw_max_daily not in (None, "", False):
        try:
            parsed_cnt = int(raw_max_daily)
            if parsed_cnt > 0:
                max_daily = parsed_cnt
        except (TypeError, ValueError):
            max_daily = None

    # Fail-closed if AUTO_WITH_LIMITS has neither cap configured
    if max_amount is None and max_daily is None:
        max_daily = 5

    if max_amount is not None:
        if amount is None:
            return {
                "configured": True,
                "auto_execute": False,
                "mode": "AUTO_WITH_LIMITS",
                "fallback_reason": f"تعذر تحديد مبلغ العملية للتحقق من السقف التلقائي ({max_amount:g}) — يتطلب اعتماداً بشرياً.",
            }
        if amount > max_amount:
            return {
                "configured": True,
                "auto_execute": False,
                "mode": "AUTO_WITH_LIMITS",
                "fallback_reason": f"المبلغ ({amount:g}) يتجاوز سقف التنفيذ التلقائي ({max_amount:g}) — يتطلب اعتماداً بشرياً.",
            }

    if max_daily is not None and today_count >= max_daily:
        return {
            "configured": True,
            "auto_execute": False,
            "mode": "AUTO_WITH_LIMITS",
            "fallback_reason": f"تم استهلاك الحد اليومي للتنفيذ التلقائي ({today_count}/{max_daily}) — يتطلب اعتماداً بشرياً.",
        }

    return {
        "configured": True,
        "auto_execute": True,
        "mode": "AUTO_WITH_LIMITS",
        "amount": amount,
        "daily_count": today_count + 1,
        "fallback_reason": None,
    }


def _parse_approval_modes(raw_settings: Any) -> dict[str, Any]:
    if not raw_settings:
        return {}
    try:
        parsed = json.loads(raw_settings) if isinstance(raw_settings, str) else raw_settings
    except Exception:
        return {}
    if not isinstance(parsed, dict):
        return {}
    agency_data = parsed.get("agencyData")
    if not isinstance(agency_data, dict):
        return {}
    settings = agency_data.get("settings")
    if not isinstance(settings, dict):
        return {}
    modes = settings.get("approvalModes")
    return modes if isinstance(modes, dict) else {}


async def _load_company_approval_modes(session: Any, company_id: str) -> dict[str, Any]:
    row = (
        await session.execute(
            text("SELECT settings FROM public.companies WHERE id = :cid LIMIT 1"),
            {"cid": company_id},
        )
    ).first()
    if not row:
        return {}
    return _parse_approval_modes(row[0])


async def _count_today_auto_executions(session: Any, company_id: str, canonical_tool: str) -> int:
    start_of_day = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0).replace(tzinfo=None)
    row = (
        await session.execute(
            text(
                """
                SELECT COUNT(*)
                FROM activity_logs
                WHERE "companyId" = :cid
                  AND action = 'AGENCY_APPROVAL_AUTO_EXECUTED'
                  AND "createdAt" >= :since
                  AND metadata::text LIKE :tool_like
                """
            ),
            {
                "cid": company_id,
                "since": start_of_day,
                "tool_like": f'%"{canonical_tool}"%',
            },
        )
    ).first()
    return int(row[0] or 0) if row else 0


async def resolve_agency_approval_decision(
    *,
    company_id: str | None,
    tool_name: str,
    arguments: dict[str, Any] | None,
    session: Any = None,
) -> dict[str, Any]:
    """Resolve the effective per-action approval decision for an agency write tool."""
    canonical = canonical_tool_name(tool_name)
    if not company_id or canonical not in AGENCY_APPROVAL_ACTIONS:
        return {"configured": False, "auto_execute": False, "mode": "HUMAN", "fallback_reason": None}

    async def _run(db_sess: Any) -> dict[str, Any]:
        modes = await _load_company_approval_modes(db_sess, company_id)
        rule = modes.get(canonical)
        if not isinstance(rule, dict):
            return {"configured": False, "auto_execute": False, "mode": "HUMAN", "fallback_reason": None}

        amount = extract_action_amount(arguments)
        today_count = 0
        if str(rule.get("mode") or "").strip().upper() == "AUTO_WITH_LIMITS" and rule.get("maxDailyCount"):
            today_count = await _count_today_auto_executions(db_sess, company_id, canonical)
        return evaluate_approval_rule(rule, amount=amount, today_count=today_count)

    try:
        if session is not None:
            return await _run(session)
        import src.db.session as _db_mod

        if _db_mod.async_session is None:
            return {"configured": False, "auto_execute": False, "mode": "HUMAN", "fallback_reason": None}
        async with _db_mod.async_session() as db_sess:
            return await _run(db_sess)
    except Exception as exc:
        logger.warning("agency_approval_policy_lookup_failed", tool=canonical, error=str(exc)[:200])
        return {"configured": True, "auto_execute": False, "mode": "HUMAN", "fallback_reason": None}
