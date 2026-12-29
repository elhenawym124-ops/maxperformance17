"""Workspace Marketplace Apps management tools (core platform tools — never app-gated).

Lets authorized merchant-facing agents inspect installed workspace apps
(active/trial/expired) and, with explicit merchant approval, activate/renew
zero-cost/trial apps or deactivate installed apps right inside chat while
immediately refreshing the tenant's in-process app-entitlement cache.

Paid subscription apps are NEVER billed silently from chat: the tool returns
their exact pricing and directs the owner to confirm checkout in /marketplace.
"""
from __future__ import annotations

from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.app_scope import invalidate_company_apps
from src.tools.backend_client import BackendAPIError, get_backend_client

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
        description="Marketplace app slug (e.g. 'facebook-ads-pro', 'campaign-attribution', 'orders-analytics')",
    )
    billing_cycle: Literal["monthly", "yearly"] = Field(
        default="monthly",
        description="Billing cycle for subscription apps (default 'monthly')",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


def _extract_app_row(entry: dict[str, Any]) -> dict[str, Any]:
    nested = entry.get("app") if isinstance(entry.get("app"), dict) else {}
    return {
        "id": entry.get("id"),
        "slug": nested.get("slug") or entry.get("slug"),
        "name": nested.get("name") or entry.get("name") or nested.get("slug"),
        "category": nested.get("category") or entry.get("category"),
        "status": entry.get("status"),
        "is_expired": bool(entry.get("isExpired")),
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
    """Activate/renew (zero-cost or trial-covered) or deactivate a workspace app with merchant approval.
    Paid subscription apps return exact price and checkout link instead of charging the wallet silently.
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

    pricing_model = str(app_meta.get("pricingModel") or "SUBSCRIPTION").upper()
    monthly_price = float(app_meta.get("monthlyPrice") or 0)
    yearly_price = float(app_meta.get("yearlyPrice") or 0)
    is_yearly = input_data.billing_cycle == "yearly"
    expected_cost = (
        (yearly_price if yearly_price > 0 else monthly_price * 12)
        if is_yearly
        else monthly_price
    ) if pricing_model == "SUBSCRIPTION" else 0.0

    # Never trigger autonomous wallet charges from chat for paid apps, now or per use later.
    if expected_cost > 0 or pricing_model == "PAY_PER_USE":
        app_name = app_meta.get("name") or slug
        unit_price = float(app_meta.get("unitPrice") or 0)
        if pricing_model == "PAY_PER_USE":
            price_text = f"بالدفع حسب الاستخدام ({unit_price:g} ج.م لكل عملية)" if unit_price else "بالدفع حسب الاستخدام"
        else:
            price_text = f"اشتراك مدفوع ({expected_cost:g} ج.م/{'سنة' if is_yearly else 'شهر'})"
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

    try:
        res = await backend.install_marketplace_app(
            company_id=company_id,
            slug=slug,
            billing_cycle=input_data.billing_cycle,
            max_cost=0,
        )
        invalidate_company_apps(company_id)
        return {
            "success": bool(res.get("success", True)),
            "action": input_data.action,
            "app_slug": slug,
            "data": res.get("data"),
            "message": res.get("message") or f"تم تفعيل/تجديد التطبيق ({slug}) بنجاح وتحديث الصلاحيات فوراً.",
        }
    except BackendAPIError as exc:
        details = exc.details if isinstance(exc.details, dict) else {}
        if details.get("code") == "PRICE_CONFIRMATION_REQUIRED" or "متجر التطبيقات" in (exc.message or ""):
            return {
                "success": False,
                "requires_checkout": True,
                "app_slug": slug,
                "app_name": app_meta.get("name") or slug,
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
)

workspace_app_manage_tool = FunctionTool(
    name="workspace_app_manage",
    description=(
        "Activate or renew free/zero-price workspace apps, or deactivate an installed workspace app "
        "with merchant approval (paid subscription apps return exact price and /marketplace checkout link "
        "without silent wallet debit). Refreshes tool entitlements immediately. REQUIRES MERCHANT APPROVAL."
    ),
    func=workspace_app_manage,
    input_model=WorkspaceAppManageInput,
    approval_mode="always_require",
)

__all_tools__ = [
    workspace_apps_list_tool,
    workspace_app_manage_tool,
]
