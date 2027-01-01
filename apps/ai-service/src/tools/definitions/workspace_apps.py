"""Workspace Marketplace Apps management tools (core platform tools — never app-gated).

Lets authorized merchant-facing agents inspect installed workspace apps
(active/trial/expired) and, strictly with explicit human owner approval
(never auto-approved in open mode), activate/renew free, trial, or paid
subscription apps (deducting from the company wallet with upfront balance
preview and ledger receipt) or deactivate installed apps right inside chat
while immediately refreshing the tenant's in-process app-entitlement cache.

Usage-billed (PAY_PER_USE) apps and unexpected paid prerequisites still require
confirmation in /marketplace so nothing is ever billed silently.
"""
from __future__ import annotations

from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.app_scope import invalidate_company_apps
from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)


class WorkspaceAppsListInput(BaseModel):
    search: str | None = Field(
        default=None,
        description="Optional filter keyword by app name or slug (e.g. 'facebook', 'profit', 'whatsapp')",
    )
    include_catalog: bool = Field(
        default=False,
        description="When True, also include available marketplace catalog apps not yet installed",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class WorkspaceAppManageInput(BaseModel):
    action: Literal["activate", "renew", "deactivate"] = Field(
        ...,
        description="Action to execute after merchant approval: 'activate' / 'renew' (install or reactivate), or 'deactivate' (uninstall)",
    )
    app_slug: str = Field(
        ...,
        description="Marketplace app slug (e.g. 'facebook-ads-pro', 'marketing-agency-pro', 'orders-analytics')",
    )
    billing_cycle: Literal["monthly", "yearly"] = Field(
        default="monthly",
        description="Billing cycle for subscription apps (default 'monthly')",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    approved: bool = Field(
        default=False,
        description="Server-injected after explicit owner approval; stripped if model-supplied",
    )
    approved_max_cost: float | None = Field(
        default=None,
        description="Server-injected wallet debit ceiling confirmed by the owner on the approval card",
    )


def _format_money(amount: float, currency: str = "EGP") -> str:
    cur = str(currency or "EGP").strip().upper()
    label = "ج.م" if cur == "EGP" else cur
    val = round(float(amount), 2)
    formatted = f"{val:,.0f}" if val == int(val) else f"{val:,.2f}".rstrip("0").rstrip(".")
    return f"{formatted} {label}"


def _resolve_subscription_cost(app_meta: dict[str, Any], billing_cycle: str) -> tuple[str, float, float, float, bool]:
    pricing_model = str(app_meta.get("pricingModel") or "SUBSCRIPTION").upper()
    monthly_price = float(app_meta.get("monthlyPrice") or 0)
    yearly_price = float(app_meta.get("yearlyPrice") or 0)
    is_yearly = billing_cycle == "yearly"
    in_trial = bool(app_meta.get("companyInTrial"))
    if in_trial:
        expected_cost = 0.0
    elif pricing_model == "SUBSCRIPTION":
        expected_cost = round(
            (yearly_price if yearly_price > 0 else monthly_price * 12) if is_yearly else monthly_price,
            2,
        )
    else:
        expected_cost = 0.0
    return pricing_model, expected_cost, monthly_price, yearly_price, in_trial


async def prepare_workspace_app_approval(arguments: dict[str, Any]) -> dict[str, Any]:
    """Validate and enrich a workspace_app_manage call before showing the owner approval card.

    Computes exact subscription price and wallet balance before/after server-side
    so the owner approves a single transparent card with a hard maxCost ceiling.
    """
    company_id = str(arguments.get("company_id") or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    action = str(arguments.get("action") or "").strip().lower()
    if action not in ("activate", "renew", "deactivate"):
        return {"success": False, "error": "action must be 'activate', 'renew', or 'deactivate'"}

    slug = str(arguments.get("app_slug") or "").strip().lower()
    if not slug:
        return {"success": False, "error": "app_slug is required"}

    billing_cycle = "yearly" if str(arguments.get("billing_cycle") or "monthly").strip().lower() == "yearly" else "monthly"
    is_yearly = billing_cycle == "yearly"
    base_args = {
        k: v
        for k, v in arguments.items()
        if k not in ("approved", "approved_max_cost", "plan_summary", "subscription_cost", "wallet_balance_before", "wallet_balance_after")
    }
    base_args["action"] = action
    base_args["app_slug"] = slug
    base_args["billing_cycle"] = billing_cycle

    backend = get_backend_client()

    if action == "deactivate":
        app_name = slug
        try:
            details_res = await backend.get_marketplace_app_details(company_id=company_id, slug=slug)
            meta = details_res.get("data") if isinstance(details_res, dict) else None
            if isinstance(meta, dict) and meta.get("name"):
                app_name = str(meta["name"])
        except Exception:
            pass
        summary = f"إلغاء تفعيل تطبيق «{app_name}»"
        return {
            "success": True,
            "summary": summary,
            "action_args": {
                **base_args,
                "app_name": app_name,
                "plan_summary": summary,
            },
        }

    try:
        details_res = await backend.get_marketplace_app_details(company_id=company_id, slug=slug)
        app_meta = details_res.get("data") if isinstance(details_res, dict) else None
    except Exception as exc:
        logger.warning("workspace_app_prepare_price_lookup_failed", slug=slug, error=str(exc))
        app_meta = None

    if not isinstance(app_meta, dict) or not app_meta:
        return {
            "success": False,
            "price_unknown": True,
            "error": "PRICE_UNKNOWN",
            "app_slug": slug,
            "checkout_url": f"/marketplace?app={slug}",
            "my_apps_url": "/my-apps",
            "message": (
                f"تعذرت قراءة سعر التطبيق ({slug})، فلم يتم إنشاء طلب خصم. "
                "راجع اسم التطبيق وحاول مرة أخرى، أو فعّله من متجر التطبيقات (/marketplace) بعد مراجعة السعر."
            ),
        }

    app_name = str(app_meta.get("name") or slug)
    pricing_model, expected_cost, monthly_price, yearly_price, in_trial = _resolve_subscription_cost(
        app_meta, billing_cycle
    )

    if pricing_model == "PAY_PER_USE":
        unit_price = float(app_meta.get("unitPrice") or 0)
        price_text = f"بالدفع حسب الاستخدام ({_format_money(unit_price)} لكل عملية)" if unit_price else "بالدفع حسب الاستخدام"
        return {
            "success": False,
            "requires_checkout": True,
            "error": "PAY_PER_USE_REQUIRES_CHECKOUT",
            "app_slug": slug,
            "app_name": app_name,
            "pricing_model": pricing_model,
            "unit_price": unit_price,
            "checkout_url": f"/marketplace?app={slug}",
            "my_apps_url": "/my-apps",
            "message": (
                f"تطبيق «{app_name}» {price_text} ولا يُفعَّل بالخصم المباشر من المحادثة. "
                "يمكنك تأكيد الاشتراك بأمان من متجر التطبيقات (/marketplace) أو (/my-apps)."
            ),
        }

    verb = "تجديد" if (action == "renew" or app_meta.get("isExpired")) else "تفعيل"
    cycle_unit = "سنة" if is_yearly else "شهر"
    cycle_adj = "سنوي" if is_yearly else "شهري"

    if expected_cost > 0:
        try:
            wallet_res = await backend.get_company_wallet_balance(company_id=company_id)
            wallet_data = wallet_res.get("data") if isinstance(wallet_res, dict) else None
        except Exception as exc:
            logger.warning("workspace_app_prepare_wallet_lookup_failed", slug=slug, error=str(exc))
            wallet_data = None

        if not isinstance(wallet_data, dict) or wallet_data.get("balance") is None:
            return {
                "success": False,
                "error": "WALLET_BALANCE_UNAVAILABLE",
                "app_slug": slug,
                "app_name": app_name,
                "required_amount": expected_cost,
                "checkout_url": f"/marketplace?app={slug}",
                "my_apps_url": "/my-apps",
                "message": (
                    f"تعذرت قراءة رصيد المحفظة حالياً لتأكيد خصم {_format_money(expected_cost)} لتطبيق «{app_name}»، "
                    "فلم يُخصم أي مبلغ. يمكنك إعادة المحاولة أو إتمام التجديد من (/marketplace) أو (/my-apps)."
                ),
            }

        balance_before = round(float(wallet_data.get("balance") or 0), 2)
        currency = str(wallet_data.get("currency") or "EGP").strip().upper()
        if balance_before < expected_cost:
            shortfall = round(expected_cost - balance_before, 2)
            return {
                "success": False,
                "error": "INSUFFICIENT_WALLET_BALANCE",
                "insufficient_balance": True,
                "app_slug": slug,
                "app_name": app_name,
                "required_amount": expected_cost,
                "wallet_balance": balance_before,
                "shortfall": shortfall,
                "currency": currency,
                "wallet_url": "/wallet",
                "checkout_url": f"/marketplace?app={slug}",
                "message": (
                    f"رصيد المحفظة الحالي ({_format_money(balance_before, currency)}) غير كافٍ "
                    f"لـ{verb} تطبيق «{app_name}» ({_format_money(expected_cost, currency)}/{cycle_unit}). "
                    f"ينقصك {_format_money(shortfall, currency)} — اشحن المحفظة من (/wallet) ثم أعد المحاولة هنا."
                ),
            }

        balance_after = round(balance_before - expected_cost, 2)
        summary = (
            f"{verb} تطبيق «{app_name}» (اشتراك {cycle_adj}) — "
            f"خصم {_format_money(expected_cost, currency)} من المحفظة "
            f"(الرصيد: {_format_money(balance_before, currency)} ← {_format_money(balance_after, currency)})"
        )
        return {
            "success": True,
            "summary": summary,
            "action_args": {
                **base_args,
                "app_name": app_name,
                "approved_max_cost": expected_cost,
                "subscription_cost": f"{_format_money(expected_cost, currency)}/{cycle_unit}",
                "wallet_balance_before": _format_money(balance_before, currency),
                "wallet_balance_after": _format_money(balance_after, currency),
                "plan_summary": summary,
            },
        }

    free_label = "فترة تجريبية مجانية" if in_trial else "مجاني"
    summary = f"{verb} تطبيق «{app_name}» ({free_label} — بدون خصم من المحفظة)"
    return {
        "success": True,
        "summary": summary,
        "action_args": {
            **base_args,
            "app_name": app_name,
            "approved_max_cost": 0.0,
            "subscription_cost": f"0 ج.م ({free_label})",
            "plan_summary": summary,
        },
    }


def _extract_app_row(entry: dict[str, Any]) -> dict[str, Any]:
    nested = entry.get("app") if isinstance(entry.get("app"), dict) else {}
    raw_status = str(entry.get("status") or "").strip()
    is_expired_flag = entry.get("isExpired")
    if is_expired_flag is False and raw_status.upper() == "EXPIRED":
        effective_status = "ACTIVE"
        is_expired = False
    elif is_expired_flag is True:
        effective_status = "EXPIRED"
        is_expired = True
    else:
        effective_status = raw_status or entry.get("status")
        is_expired = bool(is_expired_flag) or raw_status.upper() == "EXPIRED"
    return {
        "id": entry.get("id"),
        "slug": nested.get("slug") or entry.get("slug"),
        "name": nested.get("name") or entry.get("name") or nested.get("slug"),
        "category": nested.get("category") or entry.get("category"),
        "status": effective_status,
        "is_expired": is_expired,
        "pricing_model": entry.get("activePricingModel") or nested.get("pricingModel"),
        "monthly_price": float(nested.get("monthlyPrice") or 0),
        "yearly_price": float(nested.get("yearlyPrice") or 0),
        "valid_until": entry.get("validUntil"),
        "trial_ends_at": entry.get("trialEndsAt"),
    }


async def workspace_apps_list(input_data: WorkspaceAppsListInput) -> dict[str, Any]:
    """List installed workspace apps and their live entitlement status (active, trial, expired),
    optionally searching available marketplace catalog apps.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    backend = get_backend_client()
    try:
        raw_installed = await backend.list_company_apps(company_id)
    except Exception as exc:
        logger.error("workspace_apps_list_failed", error=str(exc))
        return {"success": False, "error": f"تعذر جلب قائمة تطبيقات مساحة العمل: {exc}"}

    q = (input_data.search or "").strip().lower()
    installed = [_extract_app_row(a) for a in raw_installed if isinstance(a, dict)]
    if q:
        installed = [
            a for a in installed
            if q in str(a.get("slug") or "").lower()
            or q in str(a.get("name") or "").lower()
            or q in str(a.get("category") or "").lower()
        ]

    active_apps = [a for a in installed if str(a.get("status") or "").upper() in ("ACTIVE", "TRIAL") and not a.get("is_expired")]
    expired_apps = [a for a in installed if a.get("is_expired") or str(a.get("status") or "").upper() == "EXPIRED"]

    payload: dict[str, Any] = {
        "success": True,
        "installed_count": len(installed),
        "active_count": len(active_apps),
        "expired_count": len(expired_apps),
        "installed_apps": installed[:60],
        "expired_apps": expired_apps[:20],
        "manage_urls": {
            "my_apps": "/my-apps",
            "marketplace": "/marketplace",
        },
    }

    if input_data.include_catalog or (q and not installed):
        try:
            catalog_raw = await backend.list_marketplace_apps(company_id, search=input_data.search, limit=40)
            installed_slugs = {str(a.get("slug") or "").lower() for a in installed}
            catalog_items = []
            for item in catalog_raw:
                if not isinstance(item, dict):
                    continue
                slug = str(item.get("slug") or "").strip()
                if not slug:
                    continue
                catalog_items.append({
                    "slug": slug,
                    "name": item.get("name") or slug,
                    "category": item.get("category"),
                    "pricing_model": item.get("pricingModel"),
                    "monthly_price": float(item.get("monthlyPrice") or 0),
                    "yearly_price": float(item.get("yearlyPrice") or 0),
                    "is_installed": slug.lower() in installed_slugs,
                })
            payload["catalog_apps"] = catalog_items[:40]
        except Exception as cat_exc:
            payload["catalog_error"] = str(cat_exc)

    return payload


async def workspace_app_manage(input_data: WorkspaceAppManageInput) -> dict[str, Any]:
    """Activate/renew (free, trial, or owner-approved paid subscription from wallet)
    or deactivate a workspace app with explicit human merchant approval.
    REQUIRES MERCHANT APPROVAL.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    slug = str(input_data.app_slug or "").strip().lower()
    if not slug:
        return {"success": False, "error": "app_slug is required"}

    backend = get_backend_client()

    if input_data.action == "deactivate":
        try:
            res = await backend.uninstall_marketplace_app(company_id=company_id, slug=slug)
            invalidate_company_apps(company_id)
            return {
                "success": bool(res.get("success", True)),
                "action": "deactivate",
                "app_slug": slug,
                "message": res.get("message") or f"تم إلغاء تفعيل التطبيق ({slug}) وتحديث الصلاحيات فوراً.",
            }
        except BackendAPIError as exc:
            return {"success": False, "error": exc.message, "app_slug": slug}
        except Exception as exc:
            logger.error("workspace_app_deactivate_failed", slug=slug, error=str(exc))
            return {"success": False, "error": str(exc), "app_slug": slug}

    # action in ("activate", "renew")
    try:
        details_res = await backend.get_marketplace_app_details(company_id=company_id, slug=slug)
        app_meta = details_res.get("data") if isinstance(details_res, dict) else None
    except Exception as exc:
        logger.warning("workspace_app_price_lookup_failed", slug=slug, error=str(exc))
        app_meta = None

    # An unknown price is not a free app: stop here, the owner sees the price in the marketplace.
    if not isinstance(app_meta, dict) or not app_meta:
        return {
            "success": False,
            "price_unknown": True,
            "app_slug": slug,
            "checkout_url": f"/marketplace?app={slug}",
            "my_apps_url": "/my-apps",
            "message": (
                f"تعذرت قراءة سعر التطبيق ({slug})، فلم يتم التفعيل ولم يُخصم أي مبلغ. "
                "راجع اسم التطبيق وحاول مرة أخرى، أو فعّله من متجر التطبيقات (/marketplace) بعد مراجعة السعر."
            ),
        }

    app_name = str(app_meta.get("name") or slug)
    is_yearly = input_data.billing_cycle == "yearly"
    pricing_model, expected_cost, monthly_price, yearly_price, _in_trial = _resolve_subscription_cost(
        app_meta, input_data.billing_cycle
    )

    if pricing_model == "PAY_PER_USE":
        unit_price = float(app_meta.get("unitPrice") or 0)
        price_text = f"بالدفع حسب الاستخدام ({_format_money(unit_price)} لكل عملية)" if unit_price else "بالدفع حسب الاستخدام"
        return {
            "success": False,
            "requires_checkout": True,
            "app_slug": slug,
            "app_name": app_name,
            "pricing_model": pricing_model,
            "monthly_price": monthly_price,
            "yearly_price": yearly_price,
            "unit_price": unit_price,
            "checkout_url": f"/marketplace?app={slug}",
            "my_apps_url": "/my-apps",
            "message": (
                f"تطبيق «{app_name}» {price_text} "
                "ولا يُخصم تلقائياً من المحفظة عبر المحادثة. يمكنك تأكيد الاشتراك بأمان من متجر التطبيقات (/marketplace) أو (/my-apps)."
            ),
        }

    max_cost = 0.0
    if expected_cost > 0:
        # Defense-in-depth: paid wallet debits ONLY run after explicit owner approval
        # AND with a server-confirmed price cap (approved_max_cost >= live expected_cost).
        if not input_data.approved:
            cycle_unit = "سنة" if is_yearly else "شهر"
            return {
                "success": False,
                "requires_approval": True,
                "requires_checkout": True,
                "app_slug": slug,
                "app_name": app_name,
                "pricing_model": pricing_model,
                "monthly_price": monthly_price,
                "yearly_price": yearly_price,
                "expected_cost": expected_cost,
                "checkout_url": f"/marketplace?app={slug}",
                "my_apps_url": "/my-apps",
                "message": (
                    f"تطبيق «{app_name}» اشتراك مدفوع ({_format_money(expected_cost)}/{cycle_unit}) "
                    "ولا يُخصم بدون موافقة بشرية صريحة من المالك على التكلفة ورصيد المحفظة."
                ),
            }
        approved_cap = input_data.approved_max_cost
        if approved_cap is None or expected_cost > round(float(approved_cap), 2):
            return {
                "success": False,
                "error": "PRICE_CHANGED_REQUIRES_REAPPROVAL",
                "requires_checkout": True,
                "app_slug": slug,
                "app_name": app_name,
                "expected_cost": expected_cost,
                "approved_max_cost": approved_cap,
                "checkout_url": f"/marketplace?app={slug}",
                "my_apps_url": "/my-apps",
                "message": (
                    f"سعر تطبيق «{app_name}» الحالي ({_format_money(expected_cost)}) يختلف عن الحد المعتمد في بطاقة الموافقة، "
                    "لذلك لم يُخصم أي مبلغ. أعد الطلب من جديد لعرض السعر المحدّث وتأكيده."
                ),
            }
        max_cost = round(min(expected_cost, float(approved_cap)), 2)

    try:
        res = await backend.install_marketplace_app(
            company_id=company_id,
            slug=slug,
            billing_cycle=input_data.billing_cycle,
            max_cost=max_cost,
        )
        invalidate_company_apps(company_id)
        data = res.get("data") if isinstance(res.get("data"), dict) else {}
        billing = data.get("billing") if isinstance(data.get("billing"), dict) else {}
        charged = bool(billing.get("charged"))
        charged_amount = float(billing.get("amount") or 0)
        currency = str(billing.get("currency") or "EGP")
        balance_before = billing.get("balanceBefore")
        balance_after = billing.get("balanceAfter")
        reference_id = billing.get("referenceId")
        transaction_id = billing.get("transactionId")
        valid_until = billing.get("validUntil") or data.get("validUntil")

        verb = "تجديد" if input_data.action == "renew" else "تفعيل"
        cycle_adj = "سنوي" if is_yearly else "شهري"
        if charged and charged_amount > 0:
            parts = [
                f"تم {verb} تطبيق «{app_name}» (اشتراك {cycle_adj}) وتحديث الصلاحيات فوراً.",
                f"الخصم من المحفظة: {_format_money(charged_amount, currency)}",
            ]
            if balance_before is not None and balance_after is not None:
                parts.append(
                    f"الرصيد قبل الخصم: {_format_money(balance_before, currency)} ← بعد الخصم: {_format_money(balance_after, currency)}"
                )
            if reference_id:
                parts.append(f"مرجع القيد: {reference_id}")
            if valid_until:
                parts.append(f"صالح حتى: {str(valid_until)[:10]}")
            msg = " | ".join(parts)
        else:
            msg = res.get("message") or f"تم {verb} تطبيق «{app_name}» ({slug}) بنجاح وتحديث الصلاحيات فوراً."

        return {
            "success": bool(res.get("success", True)),
            "action": input_data.action,
            "app_slug": slug,
            "app_name": app_name,
            "data": data,
            **({"billing": billing} if billing else {}),
            **({"charged_amount": charged_amount} if charged else {}),
            **({"wallet_balance_before": balance_before} if balance_before is not None else {}),
            **({"wallet_balance_after": balance_after} if balance_after is not None else {}),
            **({"reference_id": reference_id} if reference_id else {}),
            **({"transaction_id": transaction_id} if transaction_id else {}),
            **({"valid_until": valid_until} if valid_until else {}),
            "message": msg,
        }
    except BackendAPIError as exc:
        details = exc.details if isinstance(exc.details, dict) else {}
        if details.get("code") == "INSUFFICIENT_WALLET_BALANCE":
            return {
                "success": False,
                "error": "INSUFFICIENT_WALLET_BALANCE",
                "insufficient_balance": True,
                "app_slug": slug,
                "app_name": app_name,
                "required_amount": details.get("requiredAmount"),
                "wallet_balance": details.get("currentBalance"),
                "currency": details.get("currency") or "EGP",
                "wallet_url": "/wallet",
                "message": exc.message,
            }
        if details.get("code") == "PRICE_CONFIRMATION_REQUIRED" or "متجر التطبيقات" in (exc.message or ""):
            return {
                "success": False,
                "requires_checkout": True,
                "app_slug": slug,
                "app_name": app_name,
                "required_amount": details.get("requiredAmount"),
                "paid_required_apps": details.get("paidRequiredApps") or [],
                "checkout_url": f"/marketplace?app={slug}",
                "my_apps_url": "/my-apps",
                "message": exc.message,
            }
        return {"success": False, "error": exc.message, "app_slug": slug}
    except Exception as exc:
        logger.error("workspace_app_activate_failed", slug=slug, error=str(exc))
        return {"success": False, "error": str(exc), "app_slug": slug}


workspace_apps_list_tool = FunctionTool(
    name="workspace_apps_list",
    description=(
        "List the company's installed workspace apps and their live status (ACTIVE/TRIAL/EXPIRED), "
        "and optionally search the MaxP Marketplace catalog. Core platform tool — READ-ONLY."
    ),
    func=workspace_apps_list,
    input_model=WorkspaceAppsListInput,
    facts=ToolFacts("تطبيقات مساحة العمل", "read"),
)

workspace_app_manage_tool = FunctionTool(
    name="workspace_app_manage",
    description=(
        "Activate or renew free, trial, or paid subscription workspace apps (deducting from the company wallet "
        "only after explicit human owner approval showing exact cost and wallet balance before/after), "
        "or deactivate an installed workspace app. Refreshes tool entitlements immediately. "
        "ALWAYS REQUIRES HUMAN OWNER APPROVAL."
    ),
    func=workspace_app_manage,
    input_model=WorkspaceAppManageInput,
    facts=ToolFacts("إدارة اشتراك تطبيق", "approval", only=("staff",), always_ask=True),
)

__all_tools__ = [
    workspace_apps_list_tool,
    workspace_app_manage_tool,
]
