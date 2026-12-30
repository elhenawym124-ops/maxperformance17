"""Onboarding status — read-only setup progress for a brand-new merchant.

Feeds the `onboarding-guide-agent` ("مرشد"): what is done, what is missing, and what to do
next. Fans out to existing backend read endpoints; every lookup fails soft (unknown ≠ failed)
so the guide can still talk to a merchant whose optional apps are not installed.
"""
from __future__ import annotations

import asyncio
from typing import Any

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from .payments import summarize_payment_settings

logger = structlog.get_logger(__name__)

# Ordered like the natural first days of a new store.
STEP_TITLES: dict[str, str] = {
    "store_identity": "بيانات المتجر الأساسية",
    "products": "إضافة أول منتج",
    "shipping": "ربط شركة شحن مفعّلة",
    "payments": "إعداد طرق الدفع",
    "facebook": "ربط صفحة فيسبوك",
    "whatsapp": "ربط واتساب",
}
STEP_ORDER: tuple[str, ...] = (
    "store_identity",
    "products",
    "shipping",
    "payments",
    "facebook",
    "whatsapp",
)
# `help_guide` topic that explains the step (None = no guide yet).
STEP_GUIDE: dict[str, str | None] = {
    "store_identity": "store",
    "products": "store",
    "shipping": None,
    "payments": None,
    "facebook": "facebook-pages-connect",
    "whatsapp": "whatsapp-business",
}


class OnboardingStatusInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


def _item(key: str, done: bool | None, detail: str) -> dict[str, Any]:
    return {
        "key": key,
        "title": STEP_TITLES[key],
        "done": done,
        "detail": detail,
        "help_guide_topic": STEP_GUIDE.get(key),
    }


def _unknown(key: str) -> dict[str, Any]:
    return _item(key, None, "تعذر قراءة الحالة الآن")


async def _check_identity(client: Any, company_id: str) -> dict[str, Any]:
    try:
        profile = await client.get_company_profile(company_id)
    except Exception as exc:  # noqa: BLE001 — fail soft per signal
        logger.warning("onboarding_status identity failed", error=str(exc))
        return _unknown("store_identity")
    name = str(profile.get("name") or "").strip()
    phone = str(profile.get("phone") or "").strip()
    settings = profile.get("settings")
    if isinstance(settings, str):
        try:
            import json

            settings = json.loads(settings)
        except ValueError:
            settings = {}
    logo = None
    if isinstance(settings, dict):
        logo = settings.get("logo") or settings.get("logoUrl") or settings.get("logo_url")
    done = bool(name) and (bool(phone) or bool(logo))
    missing = [label for label, present in (("الهاتف", phone), ("اللوجو", logo)) if not present]
    return _item(
        "store_identity",
        done,
        f"الاسم: {name or 'غير محدد'}" + (f" — ينقص: {'، '.join(missing)}" if missing else " — مكتمل"),
    )


async def _check_products(client: Any, company_id: str) -> dict[str, Any]:
    try:
        count = await client.count_store_products(company_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("onboarding_status products failed", error=str(exc))
        return _unknown("products")
    return _item("products", count > 0, f"{count} منتج في الكتالوج")


async def _check_shipping(client: Any, company_id: str) -> dict[str, Any]:
    try:
        carriers = await client.list_active_shipping_carriers(company_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("onboarding_status shipping failed", error=str(exc))
        return _unknown("shipping")
    active = [c for c in carriers if isinstance(c, dict) and c.get("isActive")]
    names = [str(c.get("name") or "").strip() for c in active][:5]
    detail = "مفعّلة: " + "، ".join(n for n in names if n) if active else f"{len(carriers)} شركة مسجلة ولا واحدة مفعّلة"
    return _item("shipping", len(active) > 0, detail)


async def _check_payments(client: Any, company_id: str) -> dict[str, Any]:
    try:
        raw = await client.get_storefront_settings(company_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("onboarding_status payments failed", error=str(exc))
        return _unknown("payments")
    summary = summarize_payment_settings((raw or {}).get("data") or {})
    enabled = summary.get("enabledMethods") or []
    labels = {"cod": "الدفع عند الاستلام", "card": "بطاقة", "wallet": "محفظة"}
    names = [labels.get(str(m).lower(), str(m)) for m in enabled] if isinstance(enabled, list) else []
    return _item("payments", len(names) > 0, "مفعّلة: " + ("، ".join(names) if names else "لا شيء"))


async def _check_facebook(client: Any, company_id: str) -> dict[str, Any]:
    try:
        pages = await client.list_connected_facebook_pages(company_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("onboarding_status facebook failed", error=str(exc))
        return _unknown("facebook")
    connected = [
        p for p in pages if isinstance(p, dict) and str(p.get("status") or "").lower() in ("connected", "active", "ok")
    ]
    detail = f"{len(connected)} صفحة متصلة" if connected else "لا توجد صفحة متصلة"
    return _item("facebook", len(connected) > 0, detail)


async def _check_whatsapp(client: Any, company_id: str) -> dict[str, Any]:
    try:
        sessions = await client.list_whatsapp_sessions(company_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("onboarding_status whatsapp failed", error=str(exc))
        return _unknown("whatsapp")
    connected = [s for s in sessions if isinstance(s, dict) and str(s.get("status") or "").upper() == "CONNECTED"]
    return _item("whatsapp", len(connected) > 0, f"{len(connected)} رقم متصل" if connected else "لا يوجد رقم متصل")


async def onboarding_status(input_data: OnboardingStatusInput) -> dict[str, Any]:
    company_id = input_data.company_id or None
    if not company_id:
        return {"success": False, "error": "معرف المتجر مفقود — حاول تاني."}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    checks = {
        "store_identity": _check_identity,
        "products": _check_products,
        "shipping": _check_shipping,
        "payments": _check_payments,
        "facebook": _check_facebook,
        "whatsapp": _check_whatsapp,
    }
    results = await asyncio.gather(*(checks[key](client, company_id) for key in STEP_ORDER))
    checklist = list(results)

    done = sum(1 for item in checklist if item["done"] is True)
    unknown = sum(1 for item in checklist if item["done"] is None)
    total = len(checklist)
    next_step = next((item for item in checklist if item["done"] is not True), None)

    apps: list[str] = []
    try:
        installed = await client.list_company_apps(company_id)
        apps = sorted(
            {
                str(a.get("app", {}).get("slug") or a.get("slug") or "")
                for a in installed
                if isinstance(a, dict) and str(a.get("status") or "").upper() in ("ACTIVE", "TRIAL")
            }
            - {""}
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("onboarding_status apps failed", error=str(exc))

    return {
        "success": True,
        "progress": {"done": done, "total": total, "percent": round(done * 100 / total) if total else 0, "unknown": unknown},
        "checklist": checklist,
        "next_step": next_step,
        "installed_apps": apps,
    }


def _format_onboarding_status(result: dict[str, Any]) -> str:
    if not isinstance(result, dict) or not result.get("success"):
        error = result.get("error") if isinstance(result, dict) else "خطأ غير معروف"
        return f"⚠️ تعذر قراءة حالة الإعداد: {error}"

    def mark(done: bool | None) -> str:
        return "✅" if done is True else ("❓" if done is None else "⬜")

    lines = [f"**حالة إعداد المتجر:** {result['progress']['done']}/{result['progress']['total']} ({result['progress']['percent']}%)", ""]
    lines.append("| الخطوة | الحالة | التفاصيل |")
    lines.append("|---|---|---|")
    for item in result["checklist"]:
        lines.append(f"| {item['title']} | {mark(item['done'])} | {item['detail']} |")
    nxt = result.get("next_step")
    if nxt:
        guide = " (يوجد شرح في help_guide)" if nxt.get("help_guide_topic") else ""
        lines += ["", f"**الخطوة التالية المقترحة:** {nxt['title']}{guide}"]
    else:
        lines += ["", "**اكتمل الإعداد الأساسي** 🎉"]
    if result.get("installed_apps"):
        lines += ["", f"التطبيقات المثبتة: {', '.join(result['installed_apps'][:12])}"]
    return "\n".join(lines)


onboarding_status_tool = FunctionTool(
    name="onboarding_status",
    description=(
        "Read a merchant's store setup progress as a checklist (store identity, first product, "
        "active shipping carrier, payment methods, connected Facebook page, connected WhatsApp) "
        "with a next-step suggestion. Read-only. Use it to welcome a new merchant, tell them what "
        "is done vs missing, and nudge the next step."
    ),
    func=onboarding_status,
    input_model=OnboardingStatusInput,
    format_result=_format_onboarding_status,
)

__all_tools__ = [onboarding_status_tool]
