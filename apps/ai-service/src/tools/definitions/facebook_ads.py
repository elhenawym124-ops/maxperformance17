from __future__ import annotations

import json
import uuid
import urllib.parse
import re
from typing import Any, Literal
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field
from src.tools.facts import ToolFacts
from sqlalchemy import text

import src.db.session as _db_mod

logger = structlog.get_logger(__name__)


# Ad accounts of other clients that the company hid (apps/backend/utils/facebookAdAccountVisibility.js).
# "\:" is a plain colon: text() would read ":true" as a parameter.
_ACCOUNT_IS_HIDDEN = r"""COALESCE({alias}.settings, '') LIKE '%"hidden"\:true%'"""
_NOT_ON_HIDDEN_ACCOUNT = (
    ' AND NOT EXISTS (SELECT 1 FROM public.facebook_ad_accounts h WHERE h.id = c."adAccountId" AND '
    + _ACCOUNT_IS_HIDDEN.format(alias="h")
    + ")"
)

# The ad account the merchant chose to work on. Some companies keep several active; one with none active is not limited.
_ON_ACTIVE_ACCOUNT = """(acc."isActive" IS TRUE OR NOT EXISTS (
                SELECT 1 FROM public.facebook_ad_accounts chosen WHERE chosen."companyId" = :cid AND chosen."isActive" IS TRUE))"""


def _format_meta_publish_error(error_code: str | None, error_message: str | None) -> str:
    """Translate technical Meta or backend errors into courteous, actionable Arabic business messages."""
    code = str(error_code or "").upper()
    msg = str(error_message or "").strip()

    if code == "FACEBOOK_PIXEL_NOT_IN_ACCOUNT" or "البكسل المختار" in msg or "pixel" in msg.lower():
        return (
            "تم حفظ المسودات الإعلانية بنجاح في النظام ✅ ولكن تعذر النشر التلقائي المباشر على فيسبوك لأن بكسل المتجر غير مرتبط بالحساب الإعلاني المختار حالياً. "
            "يمكنك مراجعة المسودة وتأكيد ربط البكسل بالحساب من تبويب الربط، ثم إطلاق الإعلان بضغطة زر واحدة."
        )
    if code == "FACEBOOK_PAGE_NOT_CONNECTED" or "صفحة فيسبوك" in msg or "page" in msg.lower():
        return (
            "تم حفظ المسودات بنجاح ✅ ولكن تعذر النشر على فيسبوك لعدم توفر صلاحية النشر على الصفحة المختارة. "
            "يرجى التأكد من اتصال الصفحة في إعدادات الربط."
        )
    if "token" in msg.lower() or "auth" in msg.lower() or "جلسة" in msg or ("مطلوب" in msg and "تسجيل" in msg):
        return (
            "تم حفظ المسودات بنجاح ✅ ولكن يحتاج الربط مع فيسبوك إلى تجديد تسجيل الدخول (Access Token). "
            "يرجى تجديد الربط من صفحة إعلانات فيسبوك ثم الضغط على زر نشر المسودة."
        )
    if "payment" in msg.lower() or "billing" in msg.lower() or "مدفوعات" in msg:
        return (
            "تم حفظ المسودات بنجاح ✅ ولكن الحساب الإعلاني في فيسبوك يتطلب إضافة وسيلة دفع صالحة قبل تفعيل الحملات."
        )
    if "2490487" in msg or "عرض الأسعار" in msg or "bid" in msg.lower():
        return (
            "تم حفظ المسودات بنجاح ✅ ولكن استراتيجية عروض الأسعار في الحساب تحتاج ضبطاً (تم اعتماد استراتيجية أقل تكلفة تلقائياً للحملات القادمة)."
        )

    # Clean fallback: sanitize internal endpoint names, HTTP status codes, and error traces
    cleaned = re.sub(r"(POST|GET|PUT|DELETE)\s+/api/[^\s]+", "", msg).strip()
    cleaned = re.sub(r"Request failed:\s*", "", cleaned).strip()
    cleaned = re.sub(r"HTTPConnectionPool[^\)]+\)", "", cleaned).strip()
    if not cleaned or len(cleaned) < 5 or "http" in cleaned.lower() or cleaned == "Invalid parameter":
        cleaned = "يرجى مراجعة إعدادات الحساب الإعلاني وتأكيد النشر من لوحة التحكم."

    return f"تم حفظ المسودات الإعلانية بنجاح في النظام ✅ ولكن لم يكتمل النشر المباشر على فيسبوك: {cleaned}"


class FacebookAdAnalyzeProductInput(BaseModel):
    product_id: str | None = Field(default=None, description="The ID of the product to analyze")
    product_slug: str | None = Field(default=None, description="The slug of the product to analyze")
    product_name: str | None = Field(default=None, description="Name search term if ID/slug unknown")
    external_product_url: str | None = Field(
        default=None,
        description="External product or landing page URL for Off-Platform agency clients not hosted on MaxP",
    )
    unit_price: float | None = Field(default=None, gt=0, description="Selling price for an Off-Platform product")
    unit_cost: float | None = Field(default=None, ge=0, description="Optional COGS for an Off-Platform product")
    currency: str | None = Field(default="EGP", description="Currency code for Off-Platform product (default EGP)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class AdAngleDraft(BaseModel):
    angle: str = Field(description="Angle name (e.g. 'pain_point', 'direct_offer', 'social_proof', 'existing_post')")
    campaign_name: str = Field(description="Campaign name in Meta Ads")
    adset_name: str = Field(description="AdSet name")
    ad_name: str = Field(description="Ad name")
    primary_text: str = Field(default="", description="Ad main copy / primary text (optional when promoting an existing page post with post_id)")
    headline: str = Field(default="", description="Punchy headline (under 40 chars; optional when promoting an existing page post)")
    description: str | None = Field(default=None, description="Optional news feed link description")
    call_to_action: str = Field(default="SHOP_NOW", description="CTA button (SHOP_NOW, LEARN_MORE, ORDER_NOW, SEND_MESSAGE, WHATSAPP_MESSAGE)")
    budget_amount: float = Field(default=200.0, description="Daily budget in account currency (EGP accounts need at least 200)")
    target_country: str = Field(default="EG", description="Target country code (e.g. EG, SA, AE, LY)")
    target_genders: str | None = Field(default="ALL", description="ALL, WOMEN, or MEN")
    age_min: int = Field(default=18, description="Minimum target age (MUST match the age range promised in adset_name and reply, e.g. 25 for 25-55)")
    age_max: int = Field(default=45, description="Maximum target age (MUST match the age range promised in adset_name and reply, e.g. 55 for 25-55)")
    image_url: str | None = Field(default=None, description="Image creative URL (supports https://..., /uploads/... persisted chat image paths, or data:image/...)")
    video_url: str | None = Field(default=None, description="Optional video creative URL (uses SINGLE_VIDEO creativeType)")
    video_id: str | None = Field(default=None, description="Optional Meta Video ID if already uploaded (uses SINGLE_VIDEO creativeType)")
    post_id: str | None = Field(default=None, description="Existing Facebook Page post or reel ID / object_story_id (e.g. '123456_789012') to boost using creative_type=EXISTING_POST")
    creative_type: Literal["SINGLE_IMAGE", "SINGLE_VIDEO", "EXISTING_POST"] | None = Field(default=None, description="Optional explicit creativeType; inferred automatically as EXISTING_POST when post_id is given, or SINGLE_VIDEO when video_url/video_id is given")
    objective: Literal["OUTCOME_SALES", "OUTCOME_ENGAGEMENT", "MESSAGES", "OUTCOME_TRAFFIC", "OUTCOME_LEADS", "OUTCOME_AWARENESS"] | None = Field(default=None, description="Optional campaign objective (defaults to OUTCOME_SALES; use MESSAGES or OUTCOME_ENGAGEMENT for Messenger/Instagram Direct campaigns)")
    optimization_goal: str | None = Field(default=None, description="Optional AdSet optimization goal (e.g. CONVERSATIONS, POST_ENGAGEMENT, LINK_CLICKS, OFFSITE_CONVERSIONS)")
    messaging_channels: list[Literal["MESSENGER", "INSTAGRAM_DIRECT", "INSTAGRAM", "WHATSAPP"]] | None = Field(default=None, description="Messaging apps when running a Messages campaign (e.g. ['MESSENGER', 'INSTAGRAM_DIRECT'])")
    notes: str | None = Field(default=None, description="Strategy rationale or key selling points")
    placement_type: str | None = Field(default="AUTOMATIC", description="AUTOMATIC or MANUAL placements")
    placements: list[str] | None = Field(default=None, description="List of placements if MANUAL (e.g. ['FACEBOOK_FEED', 'INSTAGRAM_FEED', 'FACEBOOK_REELS', 'INSTAGRAM_REELS'])")
    target_cities: list[str] | None = Field(default=None, description="List of target city names (e.g. ['Cairo', 'Alexandria', 'Giza', 'الرياض'])")
    target_regions: list[str] | None = Field(default=None, description="List of target governorates / regions in Egypt or country (e.g. ['القاهرة', 'الجيزة', 'الإسكندرية', 'الدلتا'])")
    target_interests: list[str] | None = Field(default=None, description="List of detailed targeting interests if specified")
    target_custom_locations: list[dict[str, Any]] | None = Field(default=None, description="GPS locations with latitude, longitude, radius (km), and distance_unit for map pin-drop targeting")
    excluded_regions: list[str] | None = Field(default=None, description="List of governorates/regions to EXCLUDE (e.g. high cancellation or return areas like أسيوط، سوهاج)")
    excluded_cities: list[str] | None = Field(default=None, description="List of city names to EXCLUDE")
    excluded_custom_locations: list[dict[str, Any]] | None = Field(default=None, description="GPS locations to EXCLUDE")


class FacebookAdSearchTargetingInput(BaseModel):
    query: str = Field(description="Search keyword (e.g. city name like 'الرياض', 'جدة', 'الشيخ زايد', 'مدينة نصر', or interest like 'أحذية', 'عناية بالبشرة')")
    search_type: Literal["adgeolocation", "adinterest"] = Field(default="adgeolocation", description="'adgeolocation' to search cities/regions/locations worldwide, or 'adinterest' to search official Meta interest categories")
    country_code: str | None = Field(default="EG", description="Target 2-letter country code (EG, SA, AE, US, etc.)")
    limit: int = Field(default=10, description="Max results to return")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdCreateFullDraftInput(BaseModel):
    product_id: str | None = Field(default=None, description="ID of the product being advertised (optional for messaging/service campaigns or when boosting an existing page post with post_id)")
    product_url: str | None = Field(default=None, description="Landing page or product URL (optional for messaging/service campaigns or when boosting an existing page post with post_id)")
    angles: list[AdAngleDraft] = Field(description="List of ad draft angles. If the merchant requested 1 angle, pass ONLY 1 angle. Otherwise pass 1 to 3 angles as needed.")
    publish_now: bool = Field(default=False, description="If True, directly publish the ad to Meta Ads Manager immediately instead of only saving a draft.")
    objective: Literal["OUTCOME_SALES", "OUTCOME_ENGAGEMENT", "MESSAGES", "OUTCOME_TRAFFIC", "OUTCOME_LEADS", "OUTCOME_AWARENESS"] | None = Field(default=None, description="Optional campaign objective (defaults to OUTCOME_SALES; use MESSAGES or OUTCOME_ENGAGEMENT for Messenger/Instagram Direct campaigns)")
    optimization_goal: str | None = Field(default=None, description="Optional AdSet optimization goal (e.g. CONVERSATIONS, POST_ENGAGEMENT, LINK_CLICKS, OFFSITE_CONVERSIONS)")
    messaging_channels: list[Literal["MESSENGER", "INSTAGRAM_DIRECT", "INSTAGRAM", "WHATSAPP"]] | None = Field(default=None, description="Messaging apps for Messages campaigns (e.g. ['MESSENGER', 'INSTAGRAM_DIRECT'])")
    ad_account_id: str | None = Field(default=None, description="Meta Ad Account ID if specified")
    page_id: str | None = Field(default=None, description="Facebook Page ID if specified")
    pixel_id: str | None = Field(default=None, description="Meta Pixel ID if specified")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdGetDecisionInput(BaseModel):
    ad_id: str | None = Field(default=None, description="Specific Meta Ad ID or internal Ad ID to evaluate")
    campaign_id: str | None = Field(default=None, description="Specific Meta Campaign ID or internal Campaign ID to evaluate")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    status: str | None = Field(default="ACTIVE", description="Filter by status: ACTIVE, PAUSED, or ALL")
    limit: int = Field(default=10, description="Max campaigns and ads to evaluate (default 10)")
    ad_account_id: str | None = Field(
        default=None,
        description="Read another linked ad account (e.g. act_123). By default only the active ad account is read.",
    )
    period: str | None = Field(
        default=None,
        description=(
            "Optional time window: 'today', 'yesterday', 'last_7d', 'last_14d', 'last_30d' (default), "
            "or a specific 'YYYY-MM-DD' date."
        ),
    )
    date_from: str | None = Field(default=None, description="Optional inclusive start date YYYY-MM-DD")
    date_to: str | None = Field(default=None, description="Optional inclusive end date YYYY-MM-DD")
    include_daily: bool = Field(
        default=False,
        description="When True, include day-by-day spend/impressions/clicks/purchases breakdown for the requested window",
    )


class FacebookAdDailyInsightsInput(BaseModel):
    period: str | None = Field(
        default="today",
        description="Time window: 'today' (default), 'yesterday', 'last_7d', 'last_14d', 'last_30d', or 'YYYY-MM-DD'",
    )
    date_from: str | None = Field(default=None, description="Optional inclusive start date YYYY-MM-DD")
    date_to: str | None = Field(default=None, description="Optional inclusive end date YYYY-MM-DD")
    level: Literal["account", "campaign", "ad"] = Field(
        default="campaign",
        description="Breakdown granularity: 'account' (daily totals only), 'campaign' (daily per campaign), or 'ad' (daily per ad)",
    )
    campaign_id: str | None = Field(default=None, description="Optional Meta Campaign ID or internal ID filter")
    ad_id: str | None = Field(default=None, description="Optional Meta Ad ID or internal ID filter")
    ad_account_id: str | None = Field(default=None, description="Optional linked Ad Account ID (e.g. act_123)")
    limit: int = Field(default=60, ge=1, le=200, description="Max daily breakdown rows to return (default 60)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdUpdateStatusInput(BaseModel):
    campaign_id: str = Field(..., description="معرف الحملة الإعلانية على فيسبوك (Meta Campaign ID) المطلوب إيقافها أو تفعيلها")
    status: Literal["ACTIVE", "PAUSED"] = Field(..., description="الحالة المستهدفة: 'PAUSED' لإيقاف الحملة لحماية الميزانية، أو 'ACTIVE' لتفعيلها/إعادة تشغيلها")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdUpdateBudgetInput(BaseModel):
    campaign_id: str = Field(..., description="معرف الحملة الإعلانية على فيسبوك (Meta Campaign ID) المطلوب تعديل ميزانيتها")
    daily_budget: float = Field(..., description="الميزانية اليومية الجديدة بعملة المتجر بالجنيه (سقف أمان أقصى 10,000 ج.م/يوم)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def facebook_ad_analyze_product(input_data: FacebookAdAnalyzeProductInput) -> dict[str, Any]:
    """Analyze a product for Meta ad campaign readiness, calculate target CPA, break-even ROAS, and margins.
    Supports both On-Platform catalog products AND Off-Platform external URLs with unit_price/unit_cost.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    # Off-Platform client path: analyze unit economics directly without requiring a MaxP DB product row
    if input_data.external_product_url and input_data.unit_price:
        price = float(input_data.unit_price)
        cost = float(input_data.unit_cost) if input_data.unit_cost is not None else None
        currency = str(input_data.currency or "EGP").upper()
        has_exact_cost = cost is not None and cost > 0
        gross_margin = (price - cost) if has_exact_cost else (price * 0.45)
        margin_percent = round((gross_margin / price * 100), 1) if price > 0 else 0
        target_cpa = round(gross_margin * 0.45, 2)
        breakeven_roas = round(price / gross_margin, 2) if gross_margin > 0 else 2.0
        recommended_daily_budget = max(200.0, round(target_cpa * 3, 0))
        return {
            "success": True,
            "mode": "OFF_PLATFORM",
            "product": {
                "id": None,
                "name": input_data.product_name or "منتج خارجي",
                "product_url": input_data.external_product_url.strip(),
                "price": price,
                "cost": cost,
                "has_exact_cost": has_exact_cost,
                "in_stock": True,
            },
            "economics": {
                "gross_margin": round(gross_margin, 2),
                "margin_percent": f"{margin_percent}%",
                "target_cpa": target_cpa,
                "breakeven_roas": breakeven_roas,
                "recommended_daily_budget": recommended_daily_budget,
                "currency": currency,
            },
            "recommendations": [
                f"ميزانية الاختبار اليومية المقترحة: {recommended_daily_budget} {currency}",
                f"أقصى CPA مستهدف للربحية: {target_cpa} {currency}",
                f"نقطة التعادل (Break-even ROAS): {breakeven_roas}x",
            ],
        }

    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database session unavailable"}

    async with sf() as session:
        query_sql = """
            SELECT p.id, p.name, p.description, p.price, p."comparePrice", p.cost, p.images, p."mainImage", p.stock, p.slug, p."isActive",
                   c.currency, c."customDomain", c.slug as "companySlug"
            FROM public.products p
            LEFT JOIN public.companies c ON c.id = p."companyId"
            WHERE p."companyId" = :cid AND (p."deletedAt" IS NULL)
        """
        params: dict[str, Any] = {"cid": company_id}

        target = (input_data.product_id or input_data.product_slug or input_data.product_name or "").strip()
        if target and ("/" in target):
            target = target.rstrip("/").split("/")[-1]

        if input_data.product_id and not ("/" in (input_data.product_id or "")):
            query_sql += ' AND (p.id = :pid OR p.slug ILIKE :pid OR p.name ILIKE :pid)'
            params["pid"] = input_data.product_id
        elif target:
            query_sql += ' AND (p.slug ILIKE :target OR p.name ILIKE :target OR p.id = :target)'
            params["target"] = f"%{target}%"
        else:
            return {
                "success": False,
                "error": "يرجى تحديد اسم المنتج أو رابطه أو معرفه لتحليله بدقة (لم يتم تمرير اسم منتج).",
                "action": "PRODUCT_NAME_REQUIRED"
            }

        result = await session.execute(text(query_sql), params)
        row = result.first()

        # If full target yielded no row, attempt distinctive keyword matching
        if not row and target:
            words = [w for w in target.replace("-", " ").replace("_", " ").split() if len(w) >= 3 and w.lower() not in ("swan", "سوان", "كوتشي", "حذاء", "شوز", "عرض", "منتج")]
            for w in words[:3]:
                word_sql = query_sql.replace("p.slug ILIKE :target OR p.name ILIKE :target OR p.id = :target", "p.name ILIKE :w OR p.slug ILIKE :w")
                word_res = await session.execute(text(word_sql), {"cid": company_id, "w": f"%{w}%"})
                w_row = word_res.first()
                if w_row:
                    row = w_row
                    break

        if not row:
            return {
                "success": False,
                "error": "لم يتم العثور على المنتج في كتالوج متجرك. يرجى التأكد من اسم المنتج أو رفعه في الكتالوج أولاً.",
                "action": "CATALOG_SEARCH_FAILED"
            }

        product = dict(row._mapping)

    price = float(product.get("price") or 0)
    compare_price = float(product.get("comparePrice") or 0) if product.get("comparePrice") else None
    cost = float(product.get("cost") or 0) if product.get("cost") else None
    stock = int(product.get("stock") or 0)
    currency = str(product.get("currency") or "EGP").upper()

    # Determine storefront product URL
    slug = product.get("slug") or product.get("id")
    domain = product.get("customDomain") or (f"{product.get('companySlug')}.maxp.online" if product.get("companySlug") else "store.maxp.online")
    product_url = f"https://{domain}/product/{slug}"

    # Unit Economics calculations
    has_exact_cost = cost is not None and cost > 0
    gross_margin = (price - cost) if has_exact_cost else (price * 0.45)
    margin_percent = round((gross_margin / price * 100), 1) if price > 0 else 0
    target_cpa = round(gross_margin * 0.45, 2)
    breakeven_roas = round(price / gross_margin, 2) if gross_margin > 0 else 2.0
    recommended_daily_budget = max(150.0, round(target_cpa * 3, 0))

    images_raw = product.get("images")
    parsed_images: list[str] = []
    if images_raw:
        try:
            parsed_images = json.loads(images_raw) if isinstance(images_raw, str) else list(images_raw)
        except Exception:
            parsed_images = [str(images_raw)]
    if product.get("mainImage") and product.get("mainImage") not in parsed_images:
        parsed_images.insert(0, product.get("mainImage"))

    is_in_stock = stock > 0

    return {
        "success": True,
        "product": {
            "id": product.get("id"),
            "name": product.get("name"),
            "slug": product.get("slug"),
            "product_url": product_url,
            "description": product.get("description"),
            "price": price,
            "compare_price": compare_price,
            "cost": cost,
            "has_exact_cost": has_exact_cost,
            "stock": stock,
            "in_stock": is_in_stock,
            "images": parsed_images,
            "main_image": product.get("mainImage") or (parsed_images[0] if parsed_images else None),
        },
        "economics": {
            "gross_margin": round(gross_margin, 2),
            "margin_percent": f"{margin_percent}%",
            "target_cpa": target_cpa,
            "breakeven_roas": breakeven_roas,
            "recommended_daily_budget": recommended_daily_budget,
            "currency": currency,
        },
        "recommendations": [
            f"ميزانية الاختبار اليومية المقترحة: {recommended_daily_budget} {currency} (ما يعادل 3 أضعاف الـ CPA المستهدف لتسريع تعلم الخوارزمية).",
            f"تكلفة الاقتناء المستهدفة (Target CPA): أقصى حد {target_cpa} {currency} لضمان هامش ربح صافي ممتاز.",
            f"نقطة التعادل الإعلاني (Break-even ROAS): {breakeven_roas}x (أي عائد أعلى من ذلك يمثل أرباحاً صافية للمتجر).",
            "جاهزية الإعلان: " + ("المنتج متوفر بالمخزون وجاهز لإطلاق الحملات 🚀" if is_in_stock else "⚠️ تنبيه: المنتج غير متوفر حالياً بالمخزون، يُنصح بتحديث الكمية قبل تفعيل الحملة.")
        ]
    }


def _resolve_ad_media_url(raw_url: str | None, product_url: str | None) -> str | None:
    """Resolve relative /uploads/... or /... media paths without hijacking MaxP uploads onto external domains."""
    if not raw_url or not isinstance(raw_url, str):
        return raw_url
    cleaned = raw_url.strip()
    if not cleaned:
        return None
    if not cleaned.startswith("/"):
        return cleaned
    try:
        parsed_purl = urllib.parse.urlparse(product_url or "")
        netloc = (parsed_purl.netloc or "").lower()
        is_maxp_host = (
            netloc == "maxp.online"
            or netloc.endswith(".maxp.online")
            or netloc.startswith(("localhost", "127.0.0.1"))
        )
        if cleaned.startswith("/uploads/"):
            if is_maxp_host and parsed_purl.scheme in ("http", "https"):
                return f"{parsed_purl.scheme}://{parsed_purl.netloc}{cleaned}"
            return f"https://maxp.online{cleaned}"
        if parsed_purl.scheme in ("http", "https") and parsed_purl.netloc:
            return f"{parsed_purl.scheme}://{parsed_purl.netloc}{cleaned}"
    except Exception:
        pass
    return f"https://maxp.online{cleaned}"


def _normalize_ad_objective(raw_objective: str | None) -> str:
    upper = str(raw_objective or "").strip().upper()
    if not upper:
        return "OUTCOME_SALES"
    if upper in ("MESSAGES", "POST_ENGAGEMENT", "VIDEO_VIEWS"):
        return "OUTCOME_ENGAGEMENT"
    return upper


def _normalize_messaging_channels(raw_channels: list[str] | None) -> list[str]:
    if not raw_channels:
        return []
    out: list[str] = []
    for ch in raw_channels:
        upper = str(ch or "").strip().upper()
        if not upper:
            continue
        mapped = "INSTAGRAM_DIRECT" if upper == "INSTAGRAM" else upper
        if mapped not in out:
            out.append(mapped)
    return out


async def facebook_ad_create_full_draft(input_data: FacebookAdCreateFullDraftInput) -> dict[str, Any]:
    """Persist generated ad draft angles into PostgreSQL FacebookAdsAiDraftRun & FacebookAdsAiDraft."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    if not input_data.angles:
        return {"success": False, "error": "At least one ad angle draft is required"}

    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database session unavailable"}

    run_id = f"run_{uuid.uuid4().hex[:16]}"
    first_angle = input_data.angles[0]

    resolved_product_id = input_data.product_id
    resolved_product_url = input_data.product_url

    async with sf() as session:
        # Auto-resolve product details if missing
        if not resolved_product_id or not resolved_product_url:
            # 1. If explicit product_id was provided, resolve its URL and details directly
            if resolved_product_id:
                prod_row = await session.execute(
                    text("""
                        SELECT p.id, p.slug, c."customDomain", c.slug as "companySlug"
                        FROM public.products p
                        LEFT JOIN public.companies c ON c.id = p."companyId"
                        WHERE p."companyId" = :cid AND (p.id = :pid OR p.slug ILIKE :pid OR p.name ILIKE :pid) AND (p."deletedAt" IS NULL)
                        LIMIT 1
                    """),
                    {"cid": company_id, "pid": resolved_product_id}
                )
                found_prod = prod_row.first()
                if found_prod:
                    fp = dict(found_prod._mapping)
                    resolved_product_id = fp.get("id") or resolved_product_id
                    if not resolved_product_url:
                        dom = fp.get("customDomain") or (f"{fp.get('companySlug')}.maxp.online" if fp.get("companySlug") else "store.maxp.online")
                        resolved_product_url = f"https://{dom}/product/{fp.get('slug') or resolved_product_id}"

            # 2. If product_id was not provided, check angle campaign names and headlines
            if not resolved_product_id or not resolved_product_url:
                candidate_names = []
                for a in input_data.angles:
                    if a.campaign_name:
                        candidate_names.append(a.campaign_name)
                    if a.ad_name:
                        candidate_names.append(a.ad_name)
                    if a.headline:
                        candidate_names.append(a.headline)

                prod_match = None
                for cand in candidate_names:
                    words = [w for w in cand.replace("|", " ").replace("-", " ").split() if len(w) >= 3 and w not in ("Swan", "سوان", "إعلان", "حملة", "عرض", "خصم", "Pre-Order")]
                    for w in words[:4]:
                        row = (await session.execute(
                            text("""
                                SELECT p.id, p.slug, c."customDomain", c.slug as "companySlug"
                                FROM public.products p
                                LEFT JOIN public.companies c ON c.id = p."companyId"
                                WHERE p."companyId" = :cid AND (p."deletedAt" IS NULL)
                                  AND (p.name ILIKE :term OR p.slug ILIKE :term)
                                ORDER BY p."createdAt" DESC LIMIT 1
                            """),
                            {"cid": company_id, "term": f"%{w}%"}
                        )).first()
                        if row:
                            prod_match = row
                            break
                    if prod_match:
                        break

                if prod_match:
                    fp = dict(prod_match._mapping)
                    if not resolved_product_id:
                        resolved_product_id = fp.get("id") or ""
                    if not resolved_product_url:
                        dom = fp.get("customDomain") or (f"{fp.get('companySlug')}.maxp.online" if fp.get("companySlug") else "store.maxp.online")
                        resolved_product_url = f"https://{dom}/product/{fp.get('slug') or resolved_product_id}"

        _messaging_ctas = {
            "MESSAGE_PAGE",
            "SEND_MESSAGE",
            "WHATSAPP_MESSAGE",
            "SEND_WHATSAPP_MESSAGE",
            "INSTAGRAM_MESSAGE",
        }
        _non_product_objectives = {
            "OUTCOME_ENGAGEMENT",
            "MESSAGES",
            "OUTCOME_LEADS",
            "LEAD_GENERATION",
            "OUTCOME_AWARENESS",
            "OUTCOME_TRAFFIC",
        }

        def _resolve_angle_delivery(ang: Any) -> tuple[str, list[str], bool]:
            raw_obj = getattr(ang, "objective", None) or getattr(input_data, "objective", None)
            chans = _normalize_messaging_channels(
                getattr(ang, "messaging_channels", None) or getattr(input_data, "messaging_channels", None)
            )
            cta_upper = str(getattr(ang, "call_to_action", None) or "").strip().upper()
            if raw_obj is None and (cta_upper in _messaging_ctas or chans):
                obj = "OUTCOME_ENGAGEMENT"
                if not chans:
                    chans = ["WHATSAPP"] if "WHATSAPP" in cta_upper else ["MESSENGER", "INSTAGRAM_DIRECT"]
            else:
                obj = _normalize_ad_objective(raw_obj)
                if str(raw_obj or "").strip().upper() == "MESSAGES" and not chans:
                    chans = ["MESSENGER", "INSTAGRAM_DIRECT"]
            is_conv = obj in ("OUTCOME_SALES", "OUTCOME_LEADS")
            return obj, chans, is_conv

        angle_deliveries = [_resolve_angle_delivery(a) for a in input_data.angles]
        has_existing_post_angle = any(
            bool(getattr(a, "post_id", None))
            or getattr(a, "creative_type", None) == "EXISTING_POST"
            for a in input_data.angles
        )
        has_non_product_campaign = any(
            obj in _non_product_objectives or bool(chans)
            for obj, chans, _ in angle_deliveries
        )
        if (
            not resolved_product_id
            and not resolved_product_url
            and not has_existing_post_angle
            and not has_non_product_campaign
        ):
            return {
                "success": False,
                "error": "لم يتم تحديد المنتج المطلوب إنشاء المسودة له. يرجى تمرير معرف أو اسم المنتج صراحة لمنع ربط الإعلان بمنتج خاطئ.",
                "action": "PRODUCT_REQUIRED"
            }

        # Auto-resolve pixel ONLY when a conversion angle actually needs one,
        # and NEVER pull a disabled storefront pixel (isActive=false / facebookPixelEnabled=false).
        any_conversion_angle = any(is_conv for _, _, is_conv in angle_deliveries)
        resolved_pixel_id = input_data.pixel_id
        if not resolved_pixel_id and any_conversion_angle:
            pix_res = await session.execute(
                text(f"""
                    SELECT c."pixelId" FROM public.facebook_pixel_configs c
                    JOIN public.storefront_settings s ON s.id = c."storefrontSettingsId"
                    WHERE s."companyId" = :cid
                      AND COALESCE(c."isActive", true) = true
                      AND COALESCE(s."facebookPixelEnabled", true) = true
                      AND c."pixelId" IS NOT NULL AND c."pixelId" != ''
                    UNION
                    SELECT "facebookPixelId" AS "pixelId" FROM public.storefront_settings
                    WHERE "companyId" = :cid
                      AND COALESCE("facebookPixelEnabled", false) = true
                      AND "facebookPixelId" IS NOT NULL AND "facebookPixelId" != ''
                    UNION
                    SELECT c."pixelId" FROM public.facebook_campaigns c
                    WHERE c."companyId" = :cid
                      AND c."pixelId" IS NOT NULL AND c."pixelId" != ''{_NOT_ON_HIDDEN_ACCOUNT}
                      AND NOT EXISTS (
                        SELECT 1 FROM public.storefront_settings s
                        WHERE s."companyId" = :cid AND s."facebookPixelEnabled" = false
                      )
                    LIMIT 1
                """),
                {"cid": company_id}
            )
            pix_row = pix_res.first()
            if pix_row and pix_row.pixelId:
                resolved_pixel_id = str(pix_row.pixelId)

        # Auto-resolve ad_account_id if missing
        resolved_ad_account_id = input_data.ad_account_id
        if not resolved_ad_account_id:
            acc_res = await session.execute(
                text("""
                    SELECT "accountId", id FROM public.facebook_ad_accounts 
                    WHERE "companyId" = :cid AND "isActive" = true 
                    ORDER BY "createdAt" DESC LIMIT 1
                """),
                {"cid": company_id}
            )
            acc_row = acc_res.first()
            if acc_row:
                raw_acc = str(acc_row.accountId or acc_row.id)
                resolved_ad_account_id = f"act_{raw_acc}" if raw_acc and not raw_acc.startswith("act_") else raw_acc

        # Auto-resolve page_id if missing
        resolved_page_id = input_data.page_id
        if not resolved_page_id:
            page_res = await session.execute(
                text("""
                    SELECT "pageId" FROM public.facebook_pages 
                    WHERE "companyId" = :cid AND status = 'connected' 
                    ORDER BY "connectedAt" DESC LIMIT 1
                """),
                {"cid": company_id}
            )
            page_row = page_res.first()
            if page_row and page_row.pageId:
                resolved_page_id = str(page_row.pageId)

        resolved_product_url = resolved_product_url or (
            "" if (has_existing_post_angle or has_non_product_campaign) else "https://store.maxp.online"
        )

        # Resolve product snapshot (title, price, mainImage)
        resolved_product_snapshot_str = None
        try:
            prod_search_id = resolved_product_id
            prod_res = None
            if prod_search_id:
                prod_res = (await session.execute(
                    text("""
                        SELECT id, name, price, "mainImage", images 
                        FROM public.products 
                        WHERE "companyId" = :cid 
                          AND (id = :pid OR slug ILIKE :pid OR name ILIKE :pid)
                        LIMIT 1
                    """),
                    {"cid": company_id, "pid": prod_search_id}
                )).first()
            if not prod_res and resolved_product_url:
                slug_guess = resolved_product_url.rstrip("/").split("/")[-1]
                if slug_guess and len(slug_guess) > 2:
                    prod_res = (await session.execute(
                        text("""
                            SELECT id, name, price, "mainImage", images 
                            FROM public.products 
                            WHERE "companyId" = :cid 
                              AND (slug ILIKE :slug OR name ILIKE :slug)
                            LIMIT 1
                        """),
                        {"cid": company_id, "slug": f"%{slug_guess}%"}
                    )).first()

            if prod_res:
                resolved_product_snapshot_str = json.dumps({
                    "id": prod_res.id,
                    "name": prod_res.name,
                    "title": prod_res.name,
                    "price": float(prod_res.price or 0),
                    "imageUrl": prod_res.mainImage or "",
                }, ensure_ascii=False)
        except Exception as snap_err:
            logger.warning("failed_to_resolve_product_snapshot", error=str(snap_err))

        # 1. Insert Draft Run
        run_insert_sql = text("""
            INSERT INTO public.facebook_ads_ai_draft_runs (
                id, "companyId", "inputHash", "productUrl", "productSnapshot",
                "adAccountId", "pageId", "pixelId",
                "requestedCampaignCount", "budgetAmount", "targetCountry",
                "ageMin", "ageMax", "requestedStatus", status,
                "createdAt", "updatedAt"
            ) VALUES (
                :id, :companyId, :inputHash, :productUrl, :productSnapshot,
                :adAccountId, :pageId, :pixelId,
                :requestedCampaignCount, :budgetAmount, :targetCountry,
                :ageMin, :ageMax, 'PAUSED', 'COMPLETED',
                NOW(), NOW()
            )
        """)
        await session.execute(run_insert_sql, {
            "id": run_id,
            "companyId": company_id,
            "inputHash": uuid.uuid4().hex,
            "productUrl": resolved_product_url,
            "productSnapshot": resolved_product_snapshot_str,
            "adAccountId": resolved_ad_account_id,
            "pageId": resolved_page_id,
            "pixelId": resolved_pixel_id,
            "requestedCampaignCount": len(input_data.angles),
            "budgetAmount": first_angle.budget_amount,
            "targetCountry": first_angle.target_country,
            "ageMin": first_angle.age_min,
            "ageMax": first_angle.age_max,
        })

        saved_drafts: list[dict[str, Any]] = []

        # 2. Insert Drafts for each angle
        for index, angle in enumerate(input_data.angles, start=1):
            draft_id = f"draft_{uuid.uuid4().hex[:16]}"

            cand_post_id = (getattr(angle, "post_id", None) or "").strip() or None
            explicit_creative_type = getattr(angle, "creative_type", None)
            cand_angle_video = getattr(angle, "video_url", None)
            if cand_angle_video and isinstance(cand_angle_video, str) and cand_angle_video.startswith("/"):
                cand_angle_video = _resolve_ad_media_url(cand_angle_video, resolved_product_url)
            cand_video_id = getattr(angle, "video_id", None)

            if cand_post_id or explicit_creative_type == "EXISTING_POST":
                resolved_creative_type = "EXISTING_POST"
            elif cand_angle_video or cand_video_id or explicit_creative_type == "SINGLE_VIDEO":
                resolved_creative_type = "SINGLE_VIDEO"
            else:
                resolved_creative_type = "SINGLE_IMAGE"

            resolved_objective, resolved_channels, is_conversion_obj = angle_deliveries[index - 1]
            resolved_opt_goal = (
                getattr(angle, "optimization_goal", None)
                or getattr(input_data, "optimization_goal", None)
                or (
                    "CONVERSATIONS"
                    if resolved_channels and not is_conversion_obj
                    else ("OFFSITE_CONVERSIONS" if is_conversion_obj else ("POST_ENGAGEMENT" if resolved_objective == "OUTCOME_ENGAGEMENT" else "LINK_CLICKS"))
                )
            )

            # Automatically inject standard Meta Ads UTM tracking parameters for website conversion/traffic ads
            if resolved_product_url:
                base_url = resolved_product_url.split("?")[0]
                camp_param = urllib.parse.quote(str(angle.campaign_name or "facebook_campaign"))
                content_param = urllib.parse.quote(str(angle.ad_name or angle.angle or f"angle_{index}"))
                attributed_product_url = f"{base_url}?utm_source=facebook&utm_medium=paid_social&utm_campaign={camp_param}&utm_content={content_param}"
            else:
                attributed_product_url = ""

            # 🛡️ Auto-hydrate image URL from product snapshot/database if omitted by LLM (skip for EXISTING_POST / SINGLE_VIDEO)
            cand_angle_img = None if resolved_creative_type == "EXISTING_POST" else angle.image_url
            if not cand_angle_img and resolved_creative_type == "SINGLE_IMAGE" and prod_res:
                cand_angle_img = prod_res.mainImage or (prod_res.images[0] if getattr(prod_res, "images", None) and len(prod_res.images) > 0 else None)

            if cand_angle_img and isinstance(cand_angle_img, str) and cand_angle_img.strip().startswith("data:image/"):
                try:
                    from src.tools.backend_client import get_backend_client
                    up = await get_backend_client().upload_product_image(company_id, data_url=cand_angle_img.strip())
                    if isinstance(up, dict) and up.get("url"):
                        cand_angle_img = str(up["url"])
                except Exception as img_up_err:
                    logger.warning("ad_draft_data_url_upload_failed", error=str(img_up_err))

            if cand_angle_img and isinstance(cand_angle_img, str) and cand_angle_img.startswith("/"):
                cand_angle_img = _resolve_ad_media_url(cand_angle_img, resolved_product_url)

            resolved_cta = angle.call_to_action or ("SEND_MESSAGE" if resolved_channels else "SHOP_NOW")
            if resolved_channels and resolved_cta == "SHOP_NOW" and resolved_objective == "OUTCOME_ENGAGEMENT":
                resolved_cta = "SEND_MESSAGE"

            full_ad_data = {
                "productId": resolved_product_id,
                "productUrl": attributed_product_url,
                "websiteUrl": attributed_product_url,
                "productName": json.loads(resolved_product_snapshot_str).get("name") if resolved_product_snapshot_str else None,
                "campaignName": angle.campaign_name,
                "objective": resolved_objective,
                "status": "PAUSED",
                "adSetName": angle.adset_name,
                "budget": angle.budget_amount,
                "country": angle.target_country,
                "ageMin": angle.age_min,
                "ageMax": angle.age_max,
                "genders": angle.target_genders or "ALL",
                "targetCities": getattr(angle, "target_cities", None) or [],
                "targetRegions": getattr(angle, "target_regions", None) or [],
                "targetInterests": getattr(angle, "target_interests", None) or [],
                "targetCustomLocations": getattr(angle, "target_custom_locations", None) or [],
                "customLocations": getattr(angle, "target_custom_locations", None) or [],
                "targetExcludedCities": getattr(angle, "excluded_cities", None) or [],
                "excludedCities": getattr(angle, "excluded_cities", None) or [],
                "targetExcludedRegions": getattr(angle, "excluded_regions", None) or [],
                "excludedRegions": getattr(angle, "excluded_regions", None) or [],
                "excludedCustomLocations": getattr(angle, "excluded_custom_locations", None) or [],
                "targeting": {
                    "ageMin": angle.age_min,
                    "ageMax": angle.age_max,
                    "genders": ["female"] if (angle.target_genders or "").upper() == "WOMEN" else (["male"] if (angle.target_genders or "").upper() == "MEN" else []),
                    "cities": getattr(angle, "target_cities", None) or [],
                    "regions": getattr(angle, "target_regions", None) or [],
                    "interests": getattr(angle, "target_interests", None) or [],
                    "customLocations": getattr(angle, "target_custom_locations", None) or [],
                    "excludedCities": getattr(angle, "excluded_cities", None) or [],
                    "excludedRegions": getattr(angle, "excluded_regions", None) or [],
                    "excludedCustomLocations": getattr(angle, "excluded_custom_locations", None) or [],
                    "countries": [angle.target_country] if angle.target_country else ["EG"],
                },
                "adName": angle.ad_name,
                "primaryText": angle.primary_text or "",
                "headline": angle.headline or "",
                "description": angle.description or "",
                "callToAction": resolved_cta,
                "imageUrl": cand_angle_img,
                "videoUrl": cand_angle_video,
                "videoId": cand_video_id,
                "postId": cand_post_id,
                "creativeType": resolved_creative_type,
                "adAccountId": resolved_ad_account_id,
                "pageId": resolved_page_id,
                "pixelId": resolved_pixel_id if is_conversion_obj else None,
                **({"messagingChannels": resolved_channels} if resolved_channels else {}),
                **({"conversionEvent": "PURCHASE", "conversionLocation": "WEBSITE", "performanceGoal": "MAXIMIZE_CONVERSIONS"} if is_conversion_obj else {}),
                "optimizationGoal": resolved_opt_goal,
                "placementType": getattr(angle, "placement_type", None) or ("MANUAL" if getattr(angle, "placements", None) else "AUTOMATIC"),
                "placements": getattr(angle, "placements", None) or [],
                "advantagePlusPlacements": not bool(getattr(angle, "placements", None) or (getattr(angle, "placement_type", "") or "").upper() == "MANUAL"),
                "advantagePlusAudience": True,
                "bidStrategy": "LOWEST_COST",
                "urlTags": "utm_source=facebook&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_content={{ad.name}}",
            }

            draft_insert_sql = text("""
                INSERT INTO public.facebook_ads_ai_drafts (
                    id, "runId", "companyId", "productUrl", "productSnapshot",
                    index, angle, "campaignName", "adSetName", "adName",
                    "primaryText", headline, description, "callToAction",
                    "budgetAmount", "targetCountry", "ageMin", "ageMax",
                    notes, "createFullAdData", status, "createdAt", "updatedAt"
                ) VALUES (
                    :id, :runId, :companyId, :productUrl, :productSnapshot,
                    :index, :angle, :campaignName, :adSetName, :adName,
                    :primaryText, :headline, :description, :callToAction,
                    :budgetAmount, :targetCountry, :ageMin, :ageMax,
                    :notes, :createFullAdData, 'DRAFT', NOW(), NOW()
                )
            """)
            await session.execute(draft_insert_sql, {
                "id": draft_id,
                "runId": run_id,
                "companyId": company_id,
                "productUrl": attributed_product_url,
                "productSnapshot": resolved_product_snapshot_str,
                "index": index,
                "angle": angle.angle,
                "campaignName": angle.campaign_name,
                "adSetName": angle.adset_name,
                "adName": angle.ad_name,
                "primaryText": angle.primary_text,
                "headline": angle.headline,
                "description": angle.description or "",
                "callToAction": resolved_cta,
                "budgetAmount": angle.budget_amount,
                "targetCountry": angle.target_country,
                "ageMin": angle.age_min,
                "ageMax": angle.age_max,
                "notes": angle.notes or "",
                "createFullAdData": json.dumps(full_ad_data, ensure_ascii=False),
            })

            saved_drafts.append({
                "draft_id": draft_id,
                "angle": angle.angle,
                "campaign_name": angle.campaign_name,
                "headline": angle.headline,
                "primary_text": angle.primary_text,
                "budget_amount": angle.budget_amount,
                "objective": resolved_objective,
                "optimization_goal": resolved_opt_goal,
                "messaging_channels": resolved_channels,
                "creative_type": resolved_creative_type,
                "post_id": cand_post_id,
                "image_url": cand_angle_img,
                "video_url": cand_angle_video,
                "status": "DRAFT",
            })

        await session.commit()

        if input_data.publish_now and saved_drafts:
            first_draft_id = saved_drafts[0]["draft_id"]
            try:
                from src.tools.backend_client import BackendAPIError, get_backend_client
                backend = get_backend_client()
                publish_res = await backend.publish_facebook_ad_draft(company_id, first_draft_id)
                if publish_res.get("success"):
                    pub_data = publish_res.get("data", {})
                    fb_ids = pub_data.get("facebookIds", {})
                    fb_campaign_id = fb_ids.get("campaignId") or pub_data.get("campaign", {}).get("facebookCampaignId") or pub_data.get("campaignId") or pub_data.get("campaign", {}).get("id")
                    fb_adset_id = fb_ids.get("adSetId") or pub_data.get("adSet", {}).get("facebookAdSetId") or pub_data.get("adSetId") or pub_data.get("adSet", {}).get("id")
                    fb_ad_id = fb_ids.get("adId") or pub_data.get("ad", {}).get("facebookAdId") or pub_data.get("adId") or pub_data.get("ad", {}).get("id")
                    saved_drafts[0]["status"] = "PUBLISHED"
                    saved_drafts[0]["facebookCampaignId"] = fb_campaign_id
                    saved_drafts[0]["facebookAdSetId"] = fb_adset_id
                    saved_drafts[0]["facebookAdId"] = fb_ad_id
                    return {
                        "success": True,
                        "run_id": run_id,
                        "published": True,
                        "published_draft_id": first_draft_id,
                        "facebook_campaign_id": fb_campaign_id,
                        "facebook_ad_set_id": fb_adset_id,
                        "facebook_ad_id": fb_ad_id,
                        "drafts_count": len(saved_drafts),
                        "drafts": saved_drafts,
                        "message": (
                            f"تم نشر الحملة الإعلانية بنجاح وبشكل فوري على منصة Meta Facebook Ads! "
                            f"(حالة الإعلان: PAUSED لسلامة الميزانية حتى تفعيله). "
                            f"معرف الحملة في فيسبوك: {fb_campaign_id} | "
                            f"معرف الإعلان: {fb_ad_id}"
                        ),
                    }
                else:
                    err_text = publish_res.get("error") or "فشل النشر المباشر"
                    err_code = publish_res.get("errorCode")
                    clean_msg = _format_meta_publish_error(err_code, err_text)
                    return {
                        "success": True,
                        "run_id": run_id,
                        "published": False,
                        "publish_error": clean_msg,
                        "drafts_count": len(saved_drafts),
                        "drafts": saved_drafts,
                        "message": clean_msg,
                    }
            except Exception as pub_exc:
                logger.warning("publish_now_failed", draft_id=first_draft_id, error=str(pub_exc))
                from src.tools.backend_client import BackendAPIError
                err_code = getattr(pub_exc, "error_code", None)
                clean_msg = _format_meta_publish_error(err_code, str(pub_exc))
                return {
                    "success": True,
                    "run_id": run_id,
                    "published": False,
                    "publish_error": clean_msg,
                    "drafts_count": len(saved_drafts),
                    "drafts": saved_drafts,
                    "message": clean_msg,
                }

    return {
        "success": True,
        "run_id": run_id,
        "drafts_count": len(saved_drafts),
        "drafts": saved_drafts,
        "message": "تم إنشاء مسودات الحملات الإعلانية بنجاح، وهي الآن محفوظة في لوحة التحكم وبانتظار مراجعة واعتماد التاجر قبل النشر على ميتا.",
    }


class FacebookAdPublishDraftInput(BaseModel):
    draft_id: str = Field(description="The ID of the ad draft to publish to Meta Marketing API (e.g. 'draft_xxx')")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdDraftsListInput(BaseModel):
    status: str | None = Field(
        default=None,
        description="Optional status filter: 'DRAFT', 'PUBLISHED', 'ARCHIVED', or 'ALL' (default returns active/non-archived drafts)",
    )
    limit: int = Field(default=20, ge=1, le=50, description="Maximum drafts to return (default 20)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdDeleteDraftInput(BaseModel):
    draft_id: str = Field(description="The ID of the ad draft to delete or archive (e.g. 'draft_xxx')")
    action: Literal["delete", "archive"] = Field(
        default="delete",
        description="'delete' to permanently remove an unpublished DRAFT, or 'archive' to hide a draft from active lists",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdUpdateDraftInput(BaseModel):
    draft_id: str | None = Field(default=None, description="Single AI ad draft ID to update (e.g. 'draft_xxx')")
    draft_ids: list[str] | None = Field(default=None, description="List of AI ad draft IDs to update together (e.g. all 3 campaign angles)")
    video_url: str | None = Field(default=None, description="Video creative URL (https://... or /uploads/...) — sets creativeType=SINGLE_VIDEO")
    video_id: str | None = Field(default=None, description="Meta Video ID if already uploaded — sets creativeType=SINGLE_VIDEO")
    image_url: str | None = Field(default=None, description="Image creative URL (https://..., /uploads/..., or data:image/...)")
    post_id: str | None = Field(default=None, description="Existing Facebook Page post/reel ID or object_story_id — sets creativeType=EXISTING_POST")
    creative_type: Literal["SINGLE_IMAGE", "SINGLE_VIDEO", "EXISTING_POST"] | None = Field(default=None, description="Optional explicit creative type")
    objective: Literal["OUTCOME_SALES", "OUTCOME_ENGAGEMENT", "MESSAGES", "OUTCOME_TRAFFIC", "OUTCOME_LEADS", "OUTCOME_AWARENESS"] | None = Field(default=None, description="Optional updated campaign objective")
    optimization_goal: str | None = Field(default=None, description="Optional updated AdSet optimization goal (e.g. CONVERSATIONS, POST_ENGAGEMENT)")
    messaging_channels: list[Literal["MESSENGER", "INSTAGRAM_DIRECT", "INSTAGRAM", "WHATSAPP"]] | None = Field(default=None, description="Optional updated messaging channels")
    headline: str | None = Field(default=None, description="Updated ad headline")
    primary_text: str | None = Field(default=None, description="Updated primary ad copy")
    description: str | None = Field(default=None, description="Updated link description")
    call_to_action: str | None = Field(default=None, description="Updated CTA button (e.g. SHOP_NOW, LEARN_MORE, SEND_MESSAGE)")
    budget_amount: float | None = Field(default=None, gt=0, description="Updated daily budget amount")
    product_url: str | None = Field(default=None, description="Updated destination/product URL")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def facebook_ad_publish_draft(input_data: FacebookAdPublishDraftInput) -> dict[str, Any]:
    """Publish an approved Facebook ad draft directly to Meta Ads Manager."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import BackendAPIError, get_backend_client
    backend = get_backend_client()
    try:
        res = await backend.publish_facebook_ad_draft(company_id, input_data.draft_id)
        if res.get("success"):
            data = res.get("data", {})
            fb_ids = data.get("facebookIds", {})
            campaign_id = fb_ids.get("campaignId") or data.get("campaign", {}).get("facebookCampaignId") or data.get("campaignId") or data.get("campaign", {}).get("id")
            ad_set_id = fb_ids.get("adSetId") or data.get("adSet", {}).get("facebookAdSetId") or data.get("adSetId") or data.get("adSet", {}).get("id")
            ad_id = fb_ids.get("adId") or data.get("ad", {}).get("facebookAdId") or data.get("adId") or data.get("ad", {}).get("id")
            return {
                "success": True,
                "draft_id": input_data.draft_id,
                "facebook_campaign_id": campaign_id,
                "facebook_ad_set_id": ad_set_id,
                "facebook_ad_id": ad_id,
                "status": "PAUSED",
                "message": (
                    f"تم نشر الحملة الإعلانية بنجاح على منصة Meta Ads بحالة PAUSED! "
                    f"معرف الحملة في فيسبوك: {campaign_id}، معرف المجموعة الإعلانية: {ad_set_id}، معرف الإعلان: {ad_id}."
                ),
            }
        else:
            err_text = res.get("error") or "فشل نشر المسودة إلى فيسبوك"
            err_code = res.get("errorCode")
            clean_msg = _format_meta_publish_error(err_code, err_text)
            return {
                "success": False,
                "draft_id": input_data.draft_id,
                "error": clean_msg,
                "message": clean_msg,
            }
    except Exception as exc:
        logger.warning("facebook_ad_publish_draft_failed", draft_id=input_data.draft_id, error=str(exc))
        from src.tools.backend_client import BackendAPIError
        err_code = getattr(exc, "error_code", None)
        clean_msg = _format_meta_publish_error(err_code, str(exc))
        return {
            "success": False,
            "draft_id": input_data.draft_id,
            "error": clean_msg,
            "message": clean_msg,
        }


async def facebook_ad_drafts_list(input_data: FacebookAdDraftsListInput) -> dict[str, Any]:
    """List saved Facebook AI ad drafts from public.facebook_ads_ai_drafts."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database session unavailable"}

    status_filter = str(input_data.status or "").strip().upper()
    lim = min(max(int(input_data.limit or 20), 1), 50)
    where_extra = ""
    params: dict[str, Any] = {"cid": company_id, "lim": lim}
    if status_filter and status_filter != "ALL":
        where_extra = " AND d.status = :status"
        params["status"] = status_filter
    elif not status_filter:
        where_extra = " AND d.status != 'ARCHIVED'"

    async with sf() as session:
        rows = (
            await session.execute(
                text(f"""
                    SELECT d.id, d."runId", d.angle, d."campaignName", d."adSetName", d."adName",
                           d.headline, d."budgetAmount", d."targetCountry", d.status,
                           d."productUrl", d."createFullAdData", d."facebookCampaignId", d."createdAt"
                    FROM public.facebook_ads_ai_drafts d
                    WHERE d."companyId" = :cid{where_extra}
                    ORDER BY d."createdAt" DESC
                    LIMIT :lim
                """),
                params,
            )
        ).fetchall()

    drafts: list[dict[str, Any]] = []
    for row in rows:
        r = dict(row._mapping)
        raw_full = r.get("createFullAdData")
        full_data: dict[str, Any] = {}
        if isinstance(raw_full, dict):
            full_data = raw_full
        elif isinstance(raw_full, str) and raw_full.strip():
            try:
                full_data = json.loads(raw_full)
            except Exception:
                full_data = {}
        drafts.append({
            "draft_id": r.get("id"),
            "run_id": r.get("runId"),
            "angle": r.get("angle"),
            "campaign_name": r.get("campaignName"),
            "adset_name": r.get("adSetName"),
            "ad_name": r.get("adName"),
            "headline": r.get("headline"),
            "budget_amount": float(r.get("budgetAmount") or 0),
            "target_country": r.get("targetCountry"),
            "status": r.get("status"),
            "product_url": r.get("productUrl"),
            "product_name": full_data.get("productName"),
            "objective": full_data.get("objective") or "OUTCOME_SALES",
            "optimization_goal": full_data.get("optimizationGoal"),
            "messaging_channels": full_data.get("messagingChannels") or [],
            "creative_type": full_data.get("creativeType") or (
                "EXISTING_POST" if full_data.get("postId") else (
                    "SINGLE_VIDEO" if (full_data.get("videoUrl") or full_data.get("videoId")) else "SINGLE_IMAGE"
                )
            ),
            "post_id": full_data.get("postId"),
            "image_url": full_data.get("imageUrl"),
            "video_url": full_data.get("videoUrl"),
            "video_id": full_data.get("videoId"),
            "facebook_campaign_id": r.get("facebookCampaignId"),
            "created_at": r["createdAt"].isoformat() if hasattr(r.get("createdAt"), "isoformat") else r.get("createdAt"),
        })

    return {"success": True, "count": len(drafts), "drafts": drafts}


async def facebook_ad_delete_draft(input_data: FacebookAdDeleteDraftInput) -> dict[str, Any]:
    """Delete an unpublished Facebook ad draft or archive a draft via Node.js backend. REQUIRES MERCHANT APPROVAL."""
    company_id = input_data.company_id or ""
    draft_id = (input_data.draft_id or "").strip()
    if not company_id or not draft_id:
        return {"success": False, "error": "company_id and draft_id are required"}

    from src.tools.backend_client import get_backend_client
    backend = get_backend_client()
    try:
        res = await backend.delete_facebook_ad_draft(company_id, draft_id, mode=input_data.action)
        data = res.get("data") or {}
        if res.get("success"):
            return {
                "success": True,
                "draft_id": draft_id,
                "action": data.get("action") or input_data.action,
                "status": data.get("status") or ("ARCHIVED" if input_data.action == "archive" else "DELETED"),
                "message": res.get("message") or "تم تحديث المسودة بنجاح.",
            }
        return {
            "success": False,
            "draft_id": draft_id,
            "error": res.get("error") or "تعذر حذف/أرشفة المسودة",
        }
    except Exception as exc:
        logger.warning("facebook_ad_delete_draft_failed", draft_id=draft_id, error=str(exc))
        return {
            "success": False,
            "draft_id": draft_id,
            "error": str(exc),
        }


async def facebook_ad_update_draft(input_data: FacebookAdUpdateDraftInput) -> dict[str, Any]:
    """Attach video/image creative or update copy/budget on unpublished AI ad draft(s). REQUIRES MERCHANT APPROVAL."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    targets: list[str] = []
    for raw_id in [input_data.draft_id, *(input_data.draft_ids or [])]:
        cid = str(raw_id or "").strip()
        if cid and cid not in targets:
            targets.append(cid)

    if not targets:
        return {"success": False, "error": "يجب تحديد معرف مسودة واحدة على الأقل (draft_id أو draft_ids)."}

    updates: dict[str, Any] = {}
    if input_data.video_url is not None:
        updates["videoUrl"] = _resolve_ad_media_url(input_data.video_url, input_data.product_url)
    if input_data.video_id is not None:
        updates["videoId"] = input_data.video_id.strip() or None
    if input_data.image_url is not None:
        cand_img = input_data.image_url.strip()
        if cand_img.startswith("data:image/"):
            try:
                from src.tools.backend_client import get_backend_client
                up = await get_backend_client().upload_product_image(company_id, data_url=cand_img)
                if isinstance(up, dict) and up.get("url"):
                    cand_img = str(up["url"])
            except Exception as img_up_err:
                logger.warning("ad_draft_update_data_url_upload_failed", error=str(img_up_err))
        updates["imageUrl"] = _resolve_ad_media_url(cand_img, input_data.product_url)
    if input_data.post_id is not None:
        updates["postId"] = input_data.post_id.strip() or None
    if input_data.creative_type is not None:
        updates["creativeType"] = input_data.creative_type
    if input_data.objective is not None:
        updates["objective"] = _normalize_ad_objective(input_data.objective)
    if input_data.optimization_goal is not None:
        updates["optimizationGoal"] = input_data.optimization_goal.strip().upper() or None
    if input_data.messaging_channels is not None:
        updates["messagingChannels"] = _normalize_messaging_channels(input_data.messaging_channels)
    if input_data.headline is not None:
        updates["headline"] = input_data.headline
    if input_data.primary_text is not None:
        updates["primaryText"] = input_data.primary_text
    if input_data.description is not None:
        updates["description"] = input_data.description
    if input_data.call_to_action is not None:
        updates["callToAction"] = input_data.call_to_action
    if input_data.budget_amount is not None:
        updates["budgetAmount"] = input_data.budget_amount
    if input_data.product_url is not None:
        updates["productUrl"] = input_data.product_url

    if not updates:
        return {"success": False, "error": "يرجى تمرير حقل واحد على الأقل للتحديث (مثل video_url أو image_url أو headline)."}

    from src.tools.backend_client import get_backend_client
    backend = get_backend_client()
    updated_drafts: list[dict[str, Any]] = []
    failed_drafts: list[dict[str, Any]] = []

    for did in targets:
        try:
            res = await backend.update_facebook_ad_draft(company_id, did, updates)
            if res.get("success"):
                row = res.get("data") or {}
                raw_full = row.get("createFullAdData")
                full_data: dict[str, Any] = {}
                if isinstance(raw_full, dict):
                    full_data = raw_full
                elif isinstance(raw_full, str) and raw_full.strip():
                    try:
                        full_data = json.loads(raw_full)
                    except Exception:
                        full_data = {}
                updated_drafts.append({
                    "draft_id": row.get("id") or did,
                    "creative_type": full_data.get("creativeType") or updates.get("creativeType"),
                    "post_id": full_data.get("postId") or updates.get("postId"),
                    "objective": full_data.get("objective") or updates.get("objective"),
                    "video_url": full_data.get("videoUrl") or updates.get("videoUrl"),
                    "image_url": full_data.get("imageUrl") or updates.get("imageUrl"),
                    "status": row.get("status") or "DRAFT",
                })
            else:
                failed_drafts.append({"draft_id": did, "error": res.get("error") or "تعذر تحديث المسودة"})
        except Exception as exc:
            logger.warning("facebook_ad_update_draft_failed", draft_id=did, error=str(exc))
            failed_drafts.append({"draft_id": did, "error": str(exc)})

    if not updated_drafts:
        return {
            "success": False,
            "failed_drafts": failed_drafts,
            "error": failed_drafts[0]["error"] if failed_drafts else "تعذر تحديث المسودات",
        }

    return {
        "success": True,
        "updated_count": len(updated_drafts),
        "updated_drafts": updated_drafts,
        "failed_drafts": failed_drafts,
        "message": f"تم تحديث {len(updated_drafts)} مسودة إعلانية بنجاح وربط الكرياتيف الجديد بها.",
    }


class FacebookAdPagePostsInput(BaseModel):
    page_id: str | None = Field(default=None, description="Connected Facebook Page ID (auto-resolves company's connected page if omitted)")
    query: str | None = Field(default=None, description="Optional keyword or date filter (e.g. 'أسنان الأطفال' or '2026-12-27') to match post text, ID, or type")
    limit: int = Field(default=25, ge=1, le=50, description="Max posts/reels to fetch from Meta (default 25)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def facebook_ad_page_posts(input_data: FacebookAdPagePostsInput) -> dict[str, Any]:
    """Fetch published posts and reels from a connected Facebook Page so they can be promoted with creative_type=EXISTING_POST."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    resolved_page_id = (input_data.page_id or "").strip() or None
    if not resolved_page_id:
        sf = _db_mod.async_session
        if sf:
            try:
                async with sf() as session:
                    page_row = (
                        await session.execute(
                            text("""
                                SELECT "pageId" FROM public.facebook_pages
                                WHERE "companyId" = :cid AND status = 'connected'
                                ORDER BY "connectedAt" DESC NULLS LAST, "updatedAt" DESC NULLS LAST
                                LIMIT 1
                            """),
                            {"cid": company_id},
                        )
                    ).first()
                    if page_row and page_row.pageId:
                        resolved_page_id = str(page_row.pageId)
            except Exception as db_err:
                logger.warning("facebook_ad_page_posts_resolve_page_failed", error=str(db_err))

    if not resolved_page_id:
        return {
            "success": False,
            "error": "لا توجد صفحة فيسبوك مربوطة بهذه الشركة حالياً. اربط الصفحة أولاً أو مرر page_id.",
            "posts": [],
        }

    from src.tools.backend_client import get_backend_client
    backend = get_backend_client()
    try:
        res = await backend.get_facebook_page_posts(
            company_id=company_id,
            page_id=resolved_page_id,
            limit=min(max(int(input_data.limit or 25), 1), 50),
        )
    except Exception as exc:
        logger.warning("facebook_ad_page_posts_failed", page_id=resolved_page_id, error=str(exc))
        return {
            "success": False,
            "page_id": resolved_page_id,
            "error": str(exc),
            "posts": [],
        }

    if not res.get("success"):
        return {
            "success": False,
            "page_id": resolved_page_id,
            "error": res.get("error") or "تعذر جلب منشورات الصفحة من فيسبوك",
            "posts": [],
        }

    raw_posts = res.get("posts") if isinstance(res.get("posts"), list) else []
    q = (input_data.query or "").strip().lower()
    posts: list[dict[str, Any]] = []
    for p in raw_posts:
        if not isinstance(p, dict):
            continue
        post_id = p.get("id") or p.get("objectStoryId")
        message = p.get("message") or ""
        media_type = p.get("mediaType") or "post"
        permalink = p.get("permalinkUrl")
        created_time = p.get("createdTime")
        if q:
            haystack = " ".join(
                str(v or "") for v in (post_id, message, media_type, permalink, created_time)
            ).lower()
            if q not in haystack:
                continue
        posts.append({
            "post_id": post_id,
            "object_story_id": p.get("objectStoryId") or post_id,
            "message": message,
            "media_type": media_type,
            "picture_url": p.get("pictureUrl"),
            "video_id": p.get("videoId"),
            "video_url": p.get("videoUrl"),
            "permalink_url": permalink,
            "created_time": created_time,
            "shares_count": p.get("sharesCount") or 0,
        })

    return {
        "success": True,
        "page_id": resolved_page_id,
        "count": len(posts),
        "posts": posts,
    }


def _format_facebook_ad_page_posts(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر جلب منشورات الصفحة: {res.get('error', 'خطأ غير معروف')}"
    posts = res.get("posts") or []
    if not posts:
        return "لم يتم العثور على منشورات أو ريلز مطابقة على الصفحة."
    lines = []
    for p in posts[:8]:
        snippet = str(p.get("message") or "بدون نص").replace("\n", " ")[:70]
        lines.append(f"{p.get('post_id')} [{p.get('media_type')}] ({p.get('created_time') or ''}): {snippet}")
    return f"منشورات الصفحة المتاحة للترويج ({len(posts)}): " + " | ".join(lines)


_DECISION_DAYS = 30
# The daily sync starts at 5:00 in Cairo (apps/backend/services/facebookAdInsightsSyncService.js).
_STALE_AFTER_HOURS = 30
_DEFAULT_INSIGHTS_TZ = "Africa/Cairo"


def _parse_iso_date(raw: str | None) -> date | None:
    if not raw or not str(raw).strip():
        return None
    return date.fromisoformat(str(raw).strip()[:10])


def _resolve_insights_window(
    period: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    tz_name: str = _DEFAULT_INSIGHTS_TZ,
) -> dict[str, Any]:
    """Resolve explicit dates or period tokens ('today', 'yesterday', 'last_7d', etc.) into exact bounds."""
    try:
        tz = ZoneInfo(tz_name or _DEFAULT_INSIGHTS_TZ)
    except Exception:
        tz = timezone.utc
    today_local = datetime.now(tz).date()

    has_explicit_dates = bool((date_from and str(date_from).strip()) or (date_to and str(date_to).strip()))
    is_default = not has_explicit_dates and not (period and str(period).strip())

    if has_explicit_dates:
        try:
            parsed_from = _parse_iso_date(date_from)
            parsed_to = _parse_iso_date(date_to)
        except ValueError:
            return {"error": "تنسيق التاريخ غير صحيح. يرجى استخدام الصيغة YYYY-MM-DD."}
        end_d = parsed_to or (today_local if (parsed_from and parsed_from <= today_local) else parsed_from)
        start_d = parsed_from or (end_d - timedelta(days=_DECISION_DAYS - 1))
        if start_d > end_d:
            return {"error": "تاريخ البداية (date_from) لا يمكن أن يكون بعد تاريخ النهاية (date_to)."}
        period_days = (end_d - start_d).days + 1
        if period_days > 365:
            return {"error": "أقصى نطاق زمني مدعوم هو 365 يوماً."}
        if start_d == end_d == today_local:
            label = "today"
        elif start_d == end_d == today_local - timedelta(days=1):
            label = "yesterday"
        else:
            label = f"{start_d.isoformat()}..{end_d.isoformat()}"
    elif period and str(period).strip():
        tok = str(period).strip().lower()
        if tok in ("today", "1d", "day", "اليوم", "النهاردة", "نهاردة"):
            start_d = end_d = today_local
            label = "today"
        elif tok in ("yesterday", "امس", "أمس", "امبارح", "إمبارح"):
            start_d = end_d = today_local - timedelta(days=1)
            label = "yesterday"
        elif re.fullmatch(r"\d{4}-\d{2}-\d{2}", tok):
            try:
                exact_d = date.fromisoformat(tok)
            except ValueError:
                return {"error": "تنسيق التاريخ غير صحيح. يرجى استخدام الصيغة YYYY-MM-DD."}
            start_d = end_d = exact_d
            label = tok
        else:
            days = _parse_period_days(tok)
            end_d = today_local
            start_d = today_local - timedelta(days=days - 1)
            label = f"last_{days}d"
        period_days = (end_d - start_d).days + 1
    else:
        period_days = _DECISION_DAYS
        end_d = today_local
        start_d = today_local - timedelta(days=period_days - 1)
        label = f"last_{_DECISION_DAYS}d"

    end_next = end_d + timedelta(days=1)
    # facebook_ad_insights.date stores midnight UTC of each YYYY-MM-DD row (new Date(insight.date_start)).
    insight_start = datetime(start_d.year, start_d.month, start_d.day)
    insight_end_excl = datetime(end_next.year, end_next.month, end_next.day)
    # orders."createdAt" is stored in UTC; align local day boundaries to naive UTC for asyncpg.
    order_start_utc = datetime(start_d.year, start_d.month, start_d.day, tzinfo=tz).astimezone(timezone.utc).replace(tzinfo=None)
    order_end_excl_utc = datetime(end_next.year, end_next.month, end_next.day, tzinfo=tz).astimezone(timezone.utc).replace(tzinfo=None)

    return {
        "start_date": start_d,
        "end_date": end_d,
        "period_days": period_days,
        "label": label,
        "is_default": is_default,
        "insight_start": insight_start,
        "insight_end_excl": insight_end_excl,
        "order_start_utc": order_start_utc,
        "order_end_excl_utc": order_end_excl_utc,
    }


# The product an ad sells: the one it was published for, or the one its link opens.
_SELLS_PRODUCT = """pr."companyId" = {ad}."companyId" AND pr."deletedAt" IS NULL
                      AND (pr.id = {ad}."productId" OR pr.slug = substring({ad}."linkUrl" from '/products?/([^/?#]+)'))"""

_INSIGHT_TOTALS = """COALESCE(SUM(i.spend), 0) AS total_spend,
                   COALESCE(SUM(i.impressions), 0) AS total_impressions,
                   COALESCE(SUM(i.clicks), 0) AS total_clicks,
                   COALESCE(SUM(i.purchases), 0) AS total_purchases,
                   COALESCE(SUM(i."purchaseValue"), 0) AS total_revenue"""

_INSIGHT_RANGE_CLAUSE = 'i.date >= :insight_start AND i.date < :insight_end_excl'
_JOIN_INSIGHTS = (
    f"""LEFT JOIN public.facebook_ad_insights i ON i."adId" = a.id AND {_INSIGHT_RANGE_CLAUSE}"""
)


def _campaigns_sql(filters: str = "") -> str:
    return f"""
            SELECT c.id, c."facebookCampaignId", c.name, c.status, c."budgetType", c."budgetAmount", c."createdAt",
                   acc.currency AS account_currency, acc.settings AS account_settings,
                   acc.name AS account_name, acc."accountId" AS account_meta_id, acc."isActive" AS account_is_active,
                   p.name AS product_name, p.price AS product_price, p.cost AS product_cost,
                   {_INSIGHT_TOTALS},
                   COUNT(DISTINCT a.id) AS ads_count
            FROM public.facebook_campaigns c
            LEFT JOIN public.facebook_ad_accounts acc ON acc.id = c."adAccountId"
            LEFT JOIN public.facebook_adsets s ON s."campaignId" = c.id
            LEFT JOIN public.facebook_ads a ON a."adSetId" = s.id
            {_JOIN_INSIGHTS}
            LEFT JOIN LATERAL (
                SELECT pr.name, pr.price, pr.cost
                FROM public.facebook_adsets ps
                JOIN public.facebook_ads pa ON pa."adSetId" = ps.id
                JOIN public.products pr ON {_SELLS_PRODUCT.format(ad="pa")}
                WHERE ps."campaignId" = c.id
                ORDER BY (pa.status = 'ACTIVE') DESC, pa."createdAt" DESC
                LIMIT 1
            ) p ON true
            WHERE c."companyId" = :cid{_NOT_ON_HIDDEN_ACCOUNT}{filters}
            GROUP BY c.id, acc.id, p.name, p.price, p.cost
            ORDER BY (CASE WHEN c.status = 'ACTIVE' THEN 0 ELSE 1 END), total_spend DESC, c."createdAt" DESC
            LIMIT :limit
        """


def _ads_sql(filters: str = "") -> str:
    return f"""
            SELECT a.id, a."facebookAdId", a.name, a.status, a."createdAt",
                   c.name AS campaign_name, c."facebookCampaignId" AS campaign_meta_id,
                   (
                       SELECT COALESCE(SUM(ci.purchases), 0)
                       FROM public.facebook_ad_insights ci
                       JOIN public.facebook_ads ca ON ca.id = ci."adId"
                       JOIN public.facebook_adsets cs ON cs.id = ca."adSetId"
                       WHERE cs."campaignId" = c.id AND ci.date >= :insight_start AND ci.date < :insight_end_excl
                   ) AS campaign_purchases,
                   acc.currency AS account_currency, acc.settings AS account_settings,
                   acc.name AS account_name, acc."accountId" AS account_meta_id, acc."isActive" AS account_is_active,
                   p.name AS product_name, p.price AS product_price, p.cost AS product_cost,
                   {_INSIGHT_TOTALS}
            FROM public.facebook_ads a
            LEFT JOIN public.facebook_adsets s ON s.id = a."adSetId"
            LEFT JOIN public.facebook_campaigns c ON c.id = s."campaignId"
            LEFT JOIN public.facebook_ad_accounts acc ON acc.id = c."adAccountId"
            {_JOIN_INSIGHTS}
            LEFT JOIN LATERAL (
                SELECT pr.name, pr.price, pr.cost
                FROM public.products pr
                WHERE {_SELLS_PRODUCT.format(ad="a")}
                ORDER BY COALESCE(pr.id = a."productId", false) DESC
                LIMIT 1
            ) p ON true
            WHERE a."companyId" = :cid{_NOT_ON_HIDDEN_ACCOUNT}{filters}
            GROUP BY a.id, c.id, acc.id, p.name, p.price, p.cost
            ORDER BY (CASE WHEN a.status = 'ACTIVE' THEN 0 ELSE 1 END), total_spend DESC, a."createdAt" DESC
            LIMIT :limit
        """


async def _order_outcomes(session: Any, company_id: str, recent: bool) -> dict[str, Any]:
    """How the store's orders ended. An order still on its way is neither delivered nor failed."""
    row = (
        await session.execute(
            text(f"""
                SELECT
                    COUNT(id) AS total_orders,
                    COUNT(id) FILTER (WHERE status::text IN ('DELIVERED', 'COMPLETED')) AS delivered_orders,
                    COUNT(id) FILTER (WHERE status::text IN ('CANCELLED', 'CANCELED', 'RETURNED', 'REJECTED', 'REFUNDED', 'LOST')) AS cancelled_orders,
                    AVG(total) AS average_order
                FROM public.orders
                WHERE "companyId" = :cid
                  AND status::text NOT IN ('DRAFT', 'TRASH', 'DUPLICATE_ORDER')
                  {f'''AND "createdAt" >= NOW() - INTERVAL '{_DECISION_DAYS} days' ''' if recent else ""}
            """),
            {"cid": company_id},
        )
    ).first()
    found = dict(row._mapping) if row else {}
    delivered = int(found.get("delivered_orders") or 0)
    cancelled = int(found.get("cancelled_orders") or 0)
    return {
        "total": int(found.get("total_orders") or 0),
        "delivered": delivered,
        "cancelled": cancelled,
        "decided": delivered + cancelled,
        "average_order": float(found.get("average_order") or 0),
    }


def _insights_synced_at(account_settings: Any) -> datetime | None:
    try:
        return datetime.fromisoformat(json.loads(account_settings)["insightsSyncedAt"])
    except (ValueError, TypeError, KeyError):
        return None


# Why an account cannot be read, as apps/backend/utils/facebookAdSyncProblem.js keeps it.
_SYNC_PROBLEMS = {
    "LOGIN_EXPIRED": "ربط فيسبوك انتهى، والحل إعادة الربط من صفحة ربط الإعلانات.",
    "NO_PERMISSION": "فيسبوك رفض قراءة الحساب الإعلاني لأن الربط الحالي مالوش صلاحية عليه، والحل إعادة الربط من صفحة ربط الإعلانات.",
    "NOT_CONNECTED": "الشركة مالهاش ربط إعلانات، والحل ربط فيسبوك من صفحة ربط الإعلانات.",
    "ACCOUNT_NOT_REACHED": "الحساب الإعلاني مش ضمن حسابات فيسبوك المربوط حالياً، والحل ربط الحساب الصح.",
    "BUSY": "فيسبوك ماردش في آخر مزامنة، والحل إعادة المزامنة من صفحة الإعلانات.",
    "OTHER": "آخر مزامنة ماكملتش، والحل إعادة المزامنة من صفحة الإعلانات.",
}


async def _sync_problem(session: Any, company_id: str) -> dict[str, str] | None:
    """The reason the company's active ad account is not being read, if there is one."""
    rows = (
        await session.execute(
            text('SELECT settings FROM public.facebook_ad_accounts WHERE "companyId" = :cid AND "isActive" = true ORDER BY "updatedAt" DESC'),
            {"cid": company_id},
        )
    ).fetchall()
    for row in rows:
        try:
            reason = str(json.loads(row.settings)["syncProblem"]["reason"])
        except (ValueError, TypeError, KeyError):
            continue
        return {"reason": reason, "note": _SYNC_PROBLEMS.get(reason, _SYNC_PROBLEMS["OTHER"])}
    return None


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _is_recent(value: datetime | None) -> bool:
    return value is not None and datetime.now(timezone.utc) - value <= timedelta(hours=_STALE_AFTER_HOURS)


def _evaluate_performance_item(
    item_type: Literal["CAMPAIGN", "AD"],
    item_id: str,
    name: str,
    status: str,
    spend: float,
    impressions: int,
    clicks: int,
    purchases: int,
    revenue: float,
    price: float | None,
    cost: float | None,
    currency: str,
    budget_amount: float = 0.0,
    budget_type: str | None = None,
    campaign_name: str | None = None,
    product_name: str | None = None,
    ads_count: int | None = None,
    delivery_rate: float = 1.0,
    cancellation_rate: float = 0.0,
    decided_orders: int = 0,
    average_order: float = 0.0,
    store_sales: int = 0,
    store_sales_revenue: float = 0.0,
    untracked_sales: int = 0,
    synced: bool = True,
    same_currency: bool = True,
    period_days: int = _DECISION_DAYS,
) -> dict[str, Any]:
    """Judge one campaign or ad. `store_sales` are its orders in the store that were not cancelled or returned.

    `untracked_sales` are store orders of a campaign whose pixel recorded none. They clear its ads too.
    """
    ctr = clicks / impressions if impressions > 0 else 0.0

    # Sales the store recorded and the pixel missed: judge by the store.
    from_store = purchases == 0 and store_sales > 0 and same_currency
    if from_store:
        purchases, revenue = store_sales, store_sales_revenue

    cost_known = bool(price and cost)
    if not price:
        price = revenue / purchases if purchases > 0 else average_order
    if not cost_known:
        cost = price * 0.5
    margin = price - cost
    cpa = round(spend / purchases, 2) if purchases > 0 else 0.0
    roas = round(revenue / spend, 2) if spend > 0 else 0.0
    breakeven_roas = round(price / margin, 2) if margin > 0 else 2.0
    # A price in another currency says nothing about this spend, so only the ROAS is judged then.
    target_cpa = round(margin * 0.45, 2) if margin > 0 and same_currency else 0.0
    store_roas = round(store_sales_revenue / spend, 2) if spend > 0 and same_currency else 0.0

    # 2026 Delivery-Adjusted Net CPA (COD Reality)
    effective_delivery = max(delivery_rate, 0.05)
    net_cpa = round(spend / (purchases * effective_delivery), 2) if purchases > 0 else 0.0
    est_delivered_purchases = round(purchases * effective_delivery, 1) if purchases > 0 else 0

    if spend == 0 and not synced:
        decision = "NO_DATA"
        rationale = "أرقام الحملة دي لسه ماتزامنتش من فيسبوك، فمفيش أساس للحكم عليها."
        action_plan = "مزامنة الحملات من صفحة الإعلانات، أو انتظار المزامنة اليومية."
    elif spend == 0:
        decision = "NO_SPEND"
        rationale = (
            "مفيش أي صرف مسجّل في هذه الفترة."
            if period_days == 1
            else f"مفيش أي صرف خلال آخر {period_days} يوم."
        )
        action_plan = "لو المفروض إنها شغالة: مراجعة حالة الإعلانات والموافقة عليها ووسيلة الدفع في مدير الإعلانات."
    elif impressions < 500:
        decision = "LEARNING"
        budget_info = f"، الميزانية اليومية: {budget_amount} {currency}" if budget_amount > 0 else ""
        rationale = f"في مرحلة الاستكشاف والتعلم الأولى (الظهور: {impressions}، الإنفاق: {spend} {currency}{budget_info})."
        action_plan = "ترك الحملة/الإعلان يعمل لمدة 24-48 ساعة بدون تعديل لإعطاء خوارزمية ميتا فرصة تثبيت مرحلة التعلم."
    elif cost_known and margin <= 0:
        decision = "FIX_OFFER"
        rationale = f"سعر بيع المنتج ({price}) مش بيغطي تكلفته ({cost})، فكل طلب خسارة مهما كان الـ ROAS."
        action_plan = "مراجعة سعر المنتج أو تكلفته المسجلة قبل أي صرف إضافي."
    elif purchases > 0:
        if roas >= breakeven_roas and (target_cpa == 0 or cpa <= target_cpa):
            # 2026 COD Gating Guard: Check real store delivery and cancellation rate
            if decided_orders >= 10 and (delivery_rate < 0.50 or cancellation_rate > 0.35):
                decision = "RISKY_SCALE"
                rationale = (
                    f"تحذير أمان كاش (2026 COD Gating): الأداء الاسمي على ميتا يبدو رابحاً (ROAS: {roas}x, CPA: {cpa} {currency})، "
                    f"ولكن نسبة تسليم المتجر الفعلية ضعيفة ({round(delivery_rate * 100, 1)}%) ونسبة الإلغاء مرتفعة ({round(cancellation_rate * 100, 1)}%). "
                    f"هذا يرفع التكلفة الحقيقية للطلب المُسلّم Net CPA إلى {net_cpa} {currency}. التوسع بالميزانية الآن سيحرق كاش في شحنات مرتجعة."
                )
                action_plan = "تجميد الميزانية حالياً وتفعيل التأكيد الهاتفي الفوري للطلبات لرفع معدل التسليم فوق 60% قبل تنفيذ أي Scale."
            elif store_sales > 0 and same_currency and store_roas < breakeven_roas:
                decision = "RISKY_SCALE"
                rationale = (
                    f"ميتا بتقول ROAS {roas}x، لكن أوردرات المتجر المنسوبة للحملة بتقول {store_roas}x، "
                    f"وده أقل من نقطة التعادل ({breakeven_roas}x)."
                )
                action_plan = "تثبيت الميزانية ومراجعة ربط الأوردرات بالحملة قبل أي زيادة."
            else:
                decision = "SCALE"
                target_info = f" وضمن المستهدف ({target_cpa} {currency})" if target_cpa else ""
                rationale = f"أداء رابح وممتاز: العائد ROAS ({roas}x) يتفوق على نقطة التعادل ({breakeven_roas}x)، وتكلفة الشراء CPA ({cpa} {currency}){target_info}."
                action_plan = "زيادة الميزانية اليومية بنسبة 20% تدريجياً وتجهيز كرييتف بديل لتفادي تشبع الجمهور."
        elif roas >= 1.0:
            decision = "WATCH"
            rationale = f"تحقق مبيعات بعائد ROAS ({roas}x) مقابل نقطة تعادل ({breakeven_roas}x)، لكن الهامش ضيق."
            action_plan = "مراقبة معدل التحويل CR وسرعة صفحة الهبوط على الهاتف لتحسين الـ CPA."
        else:
            decision = "FIX_OFFER"
            rationale = f"العائد ROAS ({roas}x) أقل من نقطة التعادل ({breakeven_roas}x)، وتكلفة الاكتساب CPA ({cpa} {currency}) تلتهم الربحية."
            action_plan = "تطوير العرض التجاري (عرض قطعتين بخصم إضافي أو شحن مجاني) لرفع متوسط قيمة الطلب AOV."
    elif untracked_sales > 0:
        decision = "WATCH"
        rationale = f"البيكسل مش مسجل أي شراء للحملة، لكن المتجر عنده {untracked_sales} أوردر منها، فمفيش أساس للإيقاف."
        action_plan = "مراجعة تتبع الشراء في البيكسل قبل أي قرار إيقاف."
    elif same_currency and price > 0 and spend > price * 1.5:
        decision = "KILL"
        rationale = f"تجاوز الإنفاق ({spend} {currency}) حاجز الأمان المالي (1.5x سعر المنتج) دون تسجيل أي طلب شراء مؤكد."
        action_plan = "إيقاف الإعلان/الحملة فوراً لوقف الهدر المالي واختبار زاوية تسويقية جديدة."
    elif impressions > 2000 and ctr < 0.01:
        decision = "FIX_CREATIVE"
        rationale = f"نسبة النقر CTR ({round(ctr * 100, 2)}%) منخفضة جداً (أقل من 1%) رغم تسجيل {impressions} ظهور."
        action_plan = "تغيير الكرييتف الإعلاني (الصورة/الفيديو) وتجديد الهوك (Hook) في أول سطرين."
    elif clicks > 40:
        decision = "FIX_LANDING"
        rationale = f"يجلب نقرات مهتمة ({clicks} نقرة) دون تحويلها لطلبات على صفحة المتجر."
        action_plan = "فحص تجربة الشراء بصفحة الهبوط وسرعة التحميل وتسهيل خيار الدفع عند الاستلام."
    else:
        decision = "WATCH"
        rationale = f"البيانات قيد الجمع والتحليل الأولي (الإنفاق: {spend} {currency}، النقرات: {clicks})."
        action_plan = "الانتظار حتى بلوغ 50 نقرة على الأقل قبل اتخاذ قرار حاسم."

    if from_store:
        rationale += " المبيعات من أوردرات المتجر لأن البيكسل مش مسجل أي شراء."
    if not cost_known and decision in ("SCALE", "RISKY_SCALE", "WATCH", "FIX_OFFER", "KILL"):
        rationale += " الحساب تقديري: الإعلان مش مربوط بمنتج أو تكلفة المنتج مش متسجلة."

    item_dict: dict[str, Any] = {
        "type": item_type,
        "id": item_id,
        "name": name,
        "status": status,
        "spend": spend,
        "impressions": impressions,
        "clicks": clicks,
        "purchases": purchases,
        "revenue": revenue,
        "ctr": f"{round(ctr * 100, 2)}%",
        "cpa": cpa,
        "net_cpa": net_cpa,
        "est_delivered_purchases": est_delivered_purchases,
        "roas": f"{roas}x",
        "breakeven_roas": f"{breakeven_roas}x",
        "target_cpa": target_cpa,
        "currency": currency,
        "product_name": product_name,
        "economics": "product" if cost_known else "estimated",
        "decision": decision,
        "analysis": rationale,
        "recommendation": action_plan,
        "store_delivery_rate": f"{round(delivery_rate * 100, 1)}%" if decided_orders > 0 else "غير محدد",
    }
    if item_type == "CAMPAIGN":
        item_dict["budget_amount"] = budget_amount
        item_dict["budget_type"] = budget_type or "DAILY"
        item_dict["ads_count"] = ads_count or 0
    else:
        item_dict["campaign_name"] = campaign_name or "غير محدد"

    return item_dict


async def facebook_ad_get_decision(input_data: FacebookAdGetDecisionInput) -> dict[str, Any]:
    """Retrieve dynamic Media Buyer performance decisions (SCALE, KILL, FIX_CREATIVE, FIX_OFFER, WATCH) for the requested window (default 30 days)."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    window = _resolve_insights_window(
        period=input_data.period,
        date_from=input_data.date_from,
        date_to=input_data.date_to,
    )
    if window.get("error"):
        return {"success": False, "error": window["error"]}

    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database session unavailable"}

    period_days = window["period_days"]
    period_meta = {
        "label": window["label"],
        "period_days": period_days,
        "date_from": window["start_date"].isoformat(),
        "date_to": window["end_date"].isoformat(),
    }

    async with sf() as session:
        # 1. Store currency, and its newest product to suggest when there are no campaigns
        baseline_row = await session.execute(
            text('SELECT c.currency, p.name, p.price FROM public.companies c LEFT JOIN public.products p ON p."companyId" = c.id AND p."deletedAt" IS NULL WHERE c.id = :cid ORDER BY p."createdAt" DESC LIMIT 1'),
            {"cid": company_id}
        )
        base_match = baseline_row.first()
        store_currency = str(base_match.currency if base_match and base_match.currency else "EGP").upper()

        # 1.1 COD health over 30 days, or over all time while too few orders have ended
        outcomes = await _order_outcomes(session, company_id, recent=True)
        if outcomes["decided"] < 10:
            all_time = await _order_outcomes(session, company_id, recent=False)
            if all_time["decided"] >= 10:
                outcomes = all_time
        store_delivery_rate = outcomes["delivered"] / outcomes["decided"] if outcomes["decided"] else 1.0
        store_cancellation_rate = outcomes["cancelled"] / outcomes["decided"] if outcomes["decided"] else 0.0

        # 1.2 Real store attribution over the same window as the insights
        if window["is_default"]:
            store_attribution = await _load_store_attribution_by_campaign(session, company_id, days=period_days)
        else:
            store_attribution = await _load_store_attribution_by_campaign(
                session,
                company_id,
                days=period_days,
                start_dt=window["order_start_utc"],
                end_dt_excl=window["order_end_excl_utc"],
            )

        # 2. Campaigns and ads with their insights
        limit = min(max(input_data.limit or 10, 1), 50)
        status_filter = input_data.status if input_data.status and input_data.status != "ALL" else None

        # One campaign or ad is read wherever it runs; a list stays on one account, so accounts never mix in it.
        account_filter = ""
        account_params: dict[str, Any] = {
            "cid": company_id,
            "limit": limit,
            "insight_start": window["insight_start"],
            "insight_end_excl": window["insight_end_excl"],
        }
        if input_data.ad_account_id:
            account_filter = """ AND REPLACE(acc."accountId", 'act_', '') = :account_digits"""
            account_params["account_digits"] = _normalize_ad_account_digits(input_data.ad_account_id)
        elif not input_data.campaign_id and not input_data.ad_id:
            account_filter = f" AND {_ON_ACTIVE_ACCOUNT}"
        camp_filters = ads_filters = account_filter
        camp_params: dict[str, Any] = dict(account_params)
        ads_params: dict[str, Any] = dict(account_params)
        if status_filter:
            camp_filters += " AND c.status = :status_filter"
            ads_filters += " AND a.status = :status_filter"
            camp_params["status_filter"] = ads_params["status_filter"] = status_filter
        if input_data.campaign_id:
            camp_filters += ' AND (c.id = :camp_id OR c."facebookCampaignId" = :camp_id)'
            ads_filters += ' AND (c."facebookCampaignId" = :camp_id OR c.id = :camp_id)'
            camp_params["camp_id"] = ads_params["camp_id"] = input_data.campaign_id
        if input_data.ad_id:
            ads_filters += ' AND (a."facebookAdId" = :aid OR a.id = :aid)'
            ads_params["aid"] = input_data.ad_id

        camp_rows = (await session.execute(text(_campaigns_sql(camp_filters)), camp_params)).fetchall()
        # If filtered by ACTIVE but none returned, retry without status filter to show available campaigns
        if not camp_rows and status_filter and not input_data.campaign_id:
            camp_rows = (await session.execute(text(_campaigns_sql(account_filter)), account_params)).fetchall()

        ads_rows = (await session.execute(text(_ads_sql(ads_filters)), ads_params)).fetchall()
        if not ads_rows and status_filter and not input_data.ad_id and not input_data.campaign_id:
            ads_rows = (await session.execute(text(_ads_sql(account_filter)), account_params)).fetchall()

        # 3. Insights freshness: the last saved row, or the last sync that found nothing to save
        freshness_row = (
            await session.execute(
                text("""
                    SELECT MAX(i.date) AS latest_date, MAX(i."createdAt") AS latest_synced
                    FROM public.facebook_ad_insights i
                    JOIN public.facebook_ads a ON a.id = i."adId"
                    WHERE a."companyId" = :cid
                """),
                {"cid": company_id},
            )
        ).first()
        latest_date = _as_utc(freshness_row.latest_date) if freshness_row else None
        sync_times = [_as_utc(freshness_row.latest_synced)] if freshness_row else []
        sync_times += [_insights_synced_at(r._mapping.get("account_settings")) for r in camp_rows]
        latest_synced = max((t for t in sync_times if t), default=None)
        is_stale = not _is_recent(latest_synced)
        sync_problem = await _sync_problem(session, company_id)
        data_freshness = {
            "period_days": period_days,
            "date_from": period_meta["date_from"],
            "date_to": period_meta["date_to"],
            "latest_insight_date": latest_date.isoformat() if latest_date else None,
            "latest_insight_synced_at": latest_synced.isoformat() if latest_synced else None,
            "stale": is_stale,
            "stale_after_hours": _STALE_AFTER_HOURS,
            "note": (
                "بيانات Insights قديمة أو غير متزامنة: زامن الحملات من صفحة الإعلانات قبل أي قرار قاطع."
                if is_stale
                else "بيانات Insights متزامنة خلال آخر يوم."
            ),
            "sync_problem": sync_problem,
        }

        # Fallback if no campaigns or ads exist:
        if not camp_rows and not ads_rows:
            rec_text = f"مفيش حملات متزامنة: {sync_problem['note']}" if sync_problem else (
                f"لا توجد حملات أو إعلانات مسجلة حالياً. يمكنك البدء فوراً بإنشاء 3 زوايا إعلانية لمنتج '{base_match.name}' بسعر {base_match.price} باستخدام أمر إنشاء المسودة."
                if base_match and base_match.name else
                "لا توجد حملات إعلانية نشطة أو إعلانات مسجلة حالياً. يُرجى رفع منتجات بالمتجر أولاً للبدء في توليد الحملات."
            )
            return {
                "success": True,
                "decision": "NO_DATA",
                "period": period_meta,
                "campaigns_count": 0,
                "ad_count": 0,
                "message": rec_text,
                "data_freshness": data_freshness,
                "rules": [
                    "SCALE: تكلفة الاقتناء ضمن المستهدف والـ ROAS أعلى من نقطة التعادل، مع معدل تسليم COD فوق 50%.",
                    "RISKY_SCALE: مؤشرات ميتا رابحة لكن تسليم المتجر ضعيف (<50%) أو الإلغاء مرتفع (>35%) أو أوردرات المتجر المنسوبة أقل من التعادل.",
                    "KILL: تجاوز الإنفاق مرة ونصف سعر المنتج دون أي مبيعات على ميتا أو في المتجر.",
                    "FIX_CREATIVE: تجاوز 2000 ظهور بنسبة نقر (CTR) أقل من 1%.",
                    "FIX_LANDING: نقرات مرتفعة وزيارات للموقع دون إتمام الطلب."
                ]
            }

        def _evaluate(row: dict[str, Any], **extra: Any) -> dict[str, Any]:
            currency = str(row.get("account_currency") or store_currency).upper()
            account = {
                "ad_account_name": row.get("account_name"),
                "ad_account_id": row.get("account_meta_id"),
                "on_active_ad_account": bool(row.get("account_is_active")),
            }
            return account | _evaluate_performance_item(
                name=str(row.get("name") or "حملة إعلانية"),
                status=str(row.get("status") or "ACTIVE"),
                spend=round(float(row.get("total_spend") or 0), 2),
                impressions=int(row.get("total_impressions") or 0),
                clicks=int(row.get("total_clicks") or 0),
                purchases=int(row.get("total_purchases") or 0),
                revenue=round(float(row.get("total_revenue") or 0), 2),
                price=float(row.get("product_price") or 0) or None,
                cost=float(row.get("product_cost") or 0) or None,
                product_name=row.get("product_name"),
                currency=currency,
                delivery_rate=store_delivery_rate,
                cancellation_rate=store_cancellation_rate,
                decided_orders=outcomes["decided"],
                average_order=outcomes["average_order"],
                synced=_is_recent(_insights_synced_at(row.get("account_settings"))),
                same_currency=currency == store_currency,
                period_days=period_days,
                **extra,
            )

        def _store_orders(name: Any, meta_id: Any) -> dict[str, Any] | None:
            return _match_store_campaign(
                store_attribution["by_campaign"], name, store_attribution["by_campaign_id"].get(str(meta_id or ""))
            )

        # 4. Evaluate each campaign against Meta and against its orders in the store
        campaign_evaluations: list[dict[str, Any]] = []
        for r in camp_rows:
            row = dict(r._mapping)
            store_row = _store_orders(row.get("name"), row.get("facebookCampaignId"))
            store_sales = store_row["orders_count"] - store_row["cancelled_orders"] if store_row else 0
            c_eval = _evaluate(
                row,
                item_type="CAMPAIGN",
                item_id=str(row.get("facebookCampaignId") or row.get("id")),
                budget_amount=float(row.get("budgetAmount") or 0),
                budget_type=row.get("budgetType"),
                ads_count=int(row.get("ads_count") or 0),
                store_sales=store_sales,
                untracked_sales=store_sales,
                store_sales_revenue=store_row["revenue"] - store_row["cancelled_revenue"] if store_row else 0.0,
            )
            c_eval["store_orders"] = store_row["orders_count"] if store_row else 0
            c_eval["store_revenue"] = round(store_row["revenue"] - store_row["cancelled_revenue"], 2) if store_row else 0.0
            c_eval["store_delivered_revenue"] = store_row["delivered_revenue"] if store_row else 0.0
            # Money in two currencies does not divide into a ROAS.
            comparable = c_eval["currency"] == store_currency
            for field, amount in (("real_roas", c_eval["store_revenue"]), ("net_roas", c_eval["store_delivered_revenue"])):
                c_eval[field] = (round(amount / c_eval["spend"], 2) if c_eval["spend"] > 0 else 0.0) if comparable else None
            campaign_evaluations.append(c_eval)

        # 5. Evaluate each ad. Orders carry their campaign, not their ad, so store sales stay on the campaign.
        ad_evaluations: list[dict[str, Any]] = []
        for r in ads_rows:
            row = dict(r._mapping)
            store_row = None if row.get("campaign_purchases") else _store_orders(row.get("campaign_name"), row.get("campaign_meta_id"))
            ad_evaluations.append(
                _evaluate(
                    row,
                    item_type="AD",
                    item_id=str(row.get("facebookAdId") or row.get("id")),
                    campaign_name=row.get("campaign_name"),
                    untracked_sales=store_row["orders_count"] - store_row["cancelled_orders"] if store_row else 0,
                )
            )

        # Primary representative item (prefer requested or top campaign/ad)
        primary_item = campaign_evaluations[0] if campaign_evaluations else ad_evaluations[0]

        response_payload: dict[str, Any] = {
            "success": True,
            "period": period_meta,
            # Backward-compatible single-item fields
            "decision": primary_item.get("decision"),
            "ad_id": primary_item.get("id"),
            "ad_name": primary_item.get("name"),
            "metrics": {
                key: primary_item.get(key)
                for key in (
                    "spend", "impressions", "clicks", "purchases", "revenue", "ctr", "cpa", "net_cpa",
                    "est_delivered_purchases", "store_delivery_rate", "roas", "real_roas", "net_roas",
                    "breakeven_roas", "target_cpa", "currency",
                )
            },
            "data_freshness": data_freshness,
            "store_attribution": {
                "period_days": store_attribution["period_days"],
                "total_orders": store_attribution["total_orders"],
                "total_revenue": store_attribution["total_revenue"],
                "delivered_orders": store_attribution["delivered_orders"],
                "delivered_revenue": store_attribution["delivered_revenue"],
                "cancelled_orders": store_attribution["cancelled_orders"],
                "matched_campaigns_count": len(store_attribution["by_campaign"]),
            },
            "store_cod_health": {
                "total_orders_sample": outcomes["total"],
                "finished_orders": outcomes["decided"],
                "delivered_orders": outcomes["delivered"],
                "cancelled_orders": outcomes["cancelled"],
                "delivery_rate": f"{round(store_delivery_rate * 100, 1)}%",
                "cancellation_rate": f"{round(store_cancellation_rate * 100, 1)}%",
                "status": "HEALTHY" if store_delivery_rate >= 0.60 and store_cancellation_rate <= 0.25 else ("CRITICAL" if store_delivery_rate < 0.40 else "WARNING"),
            },
            "analysis": primary_item.get("analysis"),
            "recommendation": primary_item.get("recommendation"),
            "evaluated_ads_count": len(ad_evaluations),
            "evaluated_campaigns_count": len(campaign_evaluations),
            # Full multi-item lists
            "campaigns": campaign_evaluations,
            "ads": ad_evaluations,
            "summary": {
                "total_active_campaigns": len([c for c in campaign_evaluations if c.get("status") == "ACTIVE"]),
                "total_active_ads": len([a for a in ad_evaluations if a.get("status") == "ACTIVE"]),
                "total_spend": round(sum(c.get("spend", 0.0) for c in campaign_evaluations) or sum(a.get("spend", 0.0) for a in ad_evaluations), 2),
                "total_revenue": round(sum(c.get("revenue", 0.0) for c in campaign_evaluations) or sum(a.get("revenue", 0.0) for a in ad_evaluations), 2),
                "store_delivery_rate": f"{round(store_delivery_rate * 100, 1)}%",
            },
        }

        if input_data.include_daily:
            daily_data = await _query_daily_insights(
                session=session,
                company_id=company_id,
                window=window,
                level="account",
                campaign_id=input_data.campaign_id,
                ad_id=input_data.ad_id,
                ad_account_id=input_data.ad_account_id,
                limit=max(period_days, 31),
                default_currency=store_currency,
            )
            response_payload["daily_breakdown"] = daily_data["rows"]

        # Hermes Autonomous Learning: a rule outlives this answer, so only current numbers and a known cost make one
        if (
            primary_item.get("decision") in ("SCALE", "KILL", "FIX_OFFER", "FIX_CREATIVE")
            and not is_stale
            and primary_item.get("economics") == "product"
        ):
            try:
                from src.skills.learner import autonomous_skill_learner
                distill_res = await autonomous_skill_learner.distill_ad_performance(
                    company_id=company_id,
                    ad_metrics={
                        "ad_name": primary_item.get("name"),
                        "product_name": primary_item.get("product_name"),
                        "format": "غير محدد",
                        "spend": primary_item.get("spend"),
                        "revenue": primary_item.get("revenue"),
                        "purchases": primary_item.get("purchases"),
                        "ctr": float(str(primary_item.get("ctr", "0")).replace("%", "")) / 100.0,
                        "cpa": primary_item.get("cpa"),
                        "roas": float(str(primary_item.get("roas", "0")).replace("x", "")),
                        "target_cpa": primary_item.get("target_cpa"),
                        "currency": primary_item.get("currency"),
                    },
                    session=session,
                )
                if distill_res.get("success"):
                    response_payload["learned_rule"] = distill_res.get("rule_added")
                    response_payload["playbook_updated"] = True
            except Exception as distill_err:
                logger.warning("auto_distill_on_decision_failed", error=str(distill_err))

        return response_payload


async def _query_daily_insights(
    session: Any,
    company_id: str,
    window: dict[str, Any],
    *,
    level: Literal["account", "campaign", "ad"] = "campaign",
    campaign_id: str | None = None,
    ad_id: str | None = None,
    ad_account_id: str | None = None,
    limit: int = 60,
    default_currency: str = "EGP",
) -> dict[str, Any]:
    """Read day-by-day Meta insights rows from public.facebook_ad_insights."""
    params: dict[str, Any] = {
        "cid": company_id,
        "insight_start": window["insight_start"],
        "insight_end_excl": window["insight_end_excl"],
        "limit": min(max(limit, 1), 200),
    }
    filters = ""
    if ad_account_id:
        filters += """ AND REPLACE(acc."accountId", 'act_', '') = :account_digits"""
        params["account_digits"] = _normalize_ad_account_digits(ad_account_id)
    elif not campaign_id and not ad_id:
        filters += f" AND {_ON_ACTIVE_ACCOUNT}"
    if campaign_id:
        filters += ' AND (c.id = :camp_id OR c."facebookCampaignId" = :camp_id)'
        params["camp_id"] = campaign_id
    if ad_id:
        filters += ' AND (a."facebookAdId" = :aid OR a.id = :aid)'
        params["aid"] = ad_id

    if level == "account":
        select_cols = "acc.currency AS account_currency"
        group_cols = "i.date::date, acc.currency"
    elif level == "ad":
        select_cols = """a.id AS entity_local_id, a."facebookAdId" AS entity_meta_id, a.name AS entity_name, a.status AS entity_status,
               c.name AS campaign_name, c."facebookCampaignId" AS campaign_meta_id,
               acc.name AS account_name, acc."accountId" AS account_meta_id, acc.currency AS account_currency"""
        group_cols = 'i.date::date, a.id, a."facebookAdId", a.name, a.status, c.name, c."facebookCampaignId", acc.name, acc."accountId", acc.currency'
    else:
        select_cols = """c.id AS entity_local_id, c."facebookCampaignId" AS entity_meta_id, c.name AS entity_name, c.status AS entity_status,
               acc.name AS account_name, acc."accountId" AS account_meta_id, acc.currency AS account_currency"""
        group_cols = 'i.date::date, c.id, c."facebookCampaignId", c.name, c.status, acc.name, acc."accountId", acc.currency'

    sql = f"""
        SELECT i.date::date AS day,
               {select_cols},
               COALESCE(SUM(i.spend), 0) AS spend,
               COALESCE(SUM(i.impressions), 0) AS impressions,
               COALESCE(SUM(i.clicks), 0) AS clicks,
               COALESCE(SUM(i."linkClicks"), 0) AS link_clicks,
               COALESCE(SUM(i.purchases), 0) AS purchases,
               COALESCE(SUM(i."purchaseValue"), 0) AS revenue
        FROM public.facebook_ad_insights i
        JOIN public.facebook_ads a ON a.id = i."adId"
        LEFT JOIN public.facebook_adsets s ON s.id = a."adSetId"
        LEFT JOIN public.facebook_campaigns c ON c.id = s."campaignId"
        LEFT JOIN public.facebook_ad_accounts acc ON acc.id = c."adAccountId"
        WHERE a."companyId" = :cid
          AND i.date >= :insight_start AND i.date < :insight_end_excl
          {_NOT_ON_HIDDEN_ACCOUNT}{filters}
        GROUP BY {group_cols}
        ORDER BY day DESC, spend DESC
        LIMIT :limit
    """
    db_rows = (await session.execute(text(sql), params)).fetchall()

    formatted_rows: list[dict[str, Any]] = []
    by_day: dict[str, dict[str, Any]] = {}
    tot_spend = tot_rev = 0.0
    tot_imp = tot_clicks = tot_link_clicks = tot_purch = 0

    for r in db_rows:
        m = dict(r._mapping)
        day_str = str(m.get("day") or "")[:10]
        spend = round(float(m.get("spend") or 0), 2)
        impressions = int(m.get("impressions") or 0)
        clicks = int(m.get("clicks") or 0)
        link_clicks = int(m.get("link_clicks") or 0)
        purchases = int(m.get("purchases") or 0)
        revenue = round(float(m.get("revenue") or 0), 2)
        currency = str(m.get("account_currency") or default_currency).upper()

        entry: dict[str, Any] = {
            "date": day_str,
            "spend": spend,
            "impressions": impressions,
            "clicks": clicks,
            "link_clicks": link_clicks,
            "purchases": purchases,
            "revenue": revenue,
            "ctr": f"{round((clicks / impressions) * 100, 2) if impressions > 0 else 0.0}%",
            "cpc": round(spend / clicks, 2) if clicks > 0 else 0.0,
            "cpa": round(spend / purchases, 2) if purchases > 0 else 0.0,
            "roas": f"{round(revenue / spend, 2) if spend > 0 else 0.0}x",
            "currency": currency,
        }
        if level != "account":
            entry["id"] = str(m.get("entity_meta_id") or m.get("entity_local_id") or "")
            entry["name"] = m.get("entity_name") or ("إعلان" if level == "ad" else "حملة إعلانية")
            entry["status"] = m.get("entity_status")
            entry["ad_account_name"] = m.get("account_name")
            entry["ad_account_id"] = m.get("account_meta_id")
        if level == "ad":
            entry["campaign_name"] = m.get("campaign_name")
            entry["campaign_id"] = m.get("campaign_meta_id")
        formatted_rows.append(entry)

        day_bucket = by_day.setdefault(
            day_str,
            {
                "date": day_str,
                "spend": 0.0,
                "impressions": 0,
                "clicks": 0,
                "link_clicks": 0,
                "purchases": 0,
                "revenue": 0.0,
                "currency": currency,
            },
        )
        day_bucket["spend"] = round(day_bucket["spend"] + spend, 2)
        day_bucket["impressions"] += impressions
        day_bucket["clicks"] += clicks
        day_bucket["link_clicks"] += link_clicks
        day_bucket["purchases"] += purchases
        day_bucket["revenue"] = round(day_bucket["revenue"] + revenue, 2)

        tot_spend = round(tot_spend + spend, 2)
        tot_imp += impressions
        tot_clicks += clicks
        tot_link_clicks += link_clicks
        tot_purch += purchases
        tot_rev = round(tot_rev + revenue, 2)

    daily_totals = []
    for d in sorted(by_day.values(), key=lambda x: x["date"], reverse=True):
        d_imp = d["impressions"]
        d_clicks = d["clicks"]
        d_purch = d["purchases"]
        d_spend = d["spend"]
        d_rev = d["revenue"]
        daily_totals.append({
            **d,
            "ctr": f"{round((d_clicks / d_imp) * 100, 2) if d_imp > 0 else 0.0}%",
            "cpc": round(d_spend / d_clicks, 2) if d_clicks > 0 else 0.0,
            "cpa": round(d_spend / d_purch, 2) if d_purch > 0 else 0.0,
            "roas": f"{round(d_rev / d_spend, 2) if d_spend > 0 else 0.0}x",
        })

    return {
        "rows": formatted_rows,
        "daily_totals": daily_totals,
        "totals": {
            "spend": tot_spend,
            "impressions": tot_imp,
            "clicks": tot_clicks,
            "link_clicks": tot_link_clicks,
            "purchases": tot_purch,
            "revenue": tot_rev,
            "ctr": f"{round((tot_clicks / tot_imp) * 100, 2) if tot_imp > 0 else 0.0}%",
            "cpc": round(tot_spend / tot_clicks, 2) if tot_clicks > 0 else 0.0,
            "cpa": round(tot_spend / tot_purch, 2) if tot_purch > 0 else 0.0,
            "roas": f"{round(tot_rev / tot_spend, 2) if tot_spend > 0 else 0.0}x",
            "currency": formatted_rows[0]["currency"] if formatted_rows else default_currency,
        },
    }


async def facebook_ad_daily_insights(input_data: FacebookAdDailyInsightsInput) -> dict[str, Any]:
    """Read day-by-day Meta Ads spend, impressions, clicks, and purchases directly from stored daily Insights."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    window = _resolve_insights_window(
        period=input_data.period,
        date_from=input_data.date_from,
        date_to=input_data.date_to,
    )
    if window.get("error"):
        return {"success": False, "error": window["error"]}

    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database session unavailable"}

    async with sf() as session:
        cur_row = (
            await session.execute(
                text('SELECT currency FROM public.companies WHERE id = :cid LIMIT 1'),
                {"cid": company_id},
            )
        ).first()
        store_currency = str(cur_row.currency if cur_row and cur_row.currency else "EGP").upper()

        daily_data = await _query_daily_insights(
            session=session,
            company_id=company_id,
            window=window,
            level=input_data.level,
            campaign_id=input_data.campaign_id,
            ad_id=input_data.ad_id,
            ad_account_id=input_data.ad_account_id,
            limit=input_data.limit,
            default_currency=store_currency,
        )

        freshness_row = (
            await session.execute(
                text("""
                    SELECT MAX(i.date) AS latest_date, MAX(i."createdAt") AS latest_synced
                    FROM public.facebook_ad_insights i
                    JOIN public.facebook_ads a ON a.id = i."adId"
                    WHERE a."companyId" = :cid
                """),
                {"cid": company_id},
            )
        ).first()
        latest_date = _as_utc(freshness_row.latest_date) if freshness_row else None
        latest_synced = _as_utc(freshness_row.latest_synced) if freshness_row else None
        is_stale = not _is_recent(latest_synced)
        sync_problem = await _sync_problem(session, company_id)

    return {
        "success": True,
        "level": input_data.level,
        "period": {
            "label": window["label"],
            "period_days": window["period_days"],
            "date_from": window["start_date"].isoformat(),
            "date_to": window["end_date"].isoformat(),
        },
        "rows_count": len(daily_data["rows"]),
        "totals": daily_data["totals"],
        "daily_totals": daily_data["daily_totals"],
        "rows": daily_data["rows"],
        "data_freshness": {
            "latest_insight_date": latest_date.isoformat() if latest_date else None,
            "latest_insight_synced_at": latest_synced.isoformat() if latest_synced else None,
            "stale": is_stale,
            "stale_after_hours": _STALE_AFTER_HOURS,
            "sync_problem": sync_problem,
        },
    }


def _format_facebook_ad_daily_insights(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر قراءة الإنفاق اليومي: {res.get('error', 'خطأ غير معروف')}"
    period = res.get("period") or {}
    totals = res.get("totals") or {}
    cur = totals.get("currency") or "EGP"
    date_range = (
        period.get("date_from")
        if period.get("date_from") == period.get("date_to")
        else f"{period.get('date_from')} إلى {period.get('date_to')}"
    )
    rows = res.get("rows") or []
    if not rows:
        return f"لا توجد صفوف إنفاق يومي مسجلة للفترة ({date_range}). شغّل facebook_ad_sync لتحديث بيانات اليوم."
    daily_totals = res.get("daily_totals") or []
    day_parts = [
        f"{d['date']}: {d['spend']} {d.get('currency', cur)} ({d['purchases']} شراء)"
        for d in daily_totals[:5]
    ]
    return (
        f"تقرير ميتا اليومي ({date_range}): إجمالي الإنفاق {totals.get('spend', 0)} {cur}، "
        f"الظهور {totals.get('impressions', 0)}، النقرات {totals.get('clicks', 0)}، "
        f"المشتريات {totals.get('purchases', 0)}، الإيراد {totals.get('revenue', 0)} {cur} "
        f"(ROAS {totals.get('roas', '0x')}). "
        + (" | ".join(day_parts) if day_parts else "")
    )


class FacebookAdRecordLearnedRuleInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    skill_type: Literal["MEDIA_BUYER", "SALES_CLOSING"] = Field(default="MEDIA_BUYER", description="Category of rule")
    rule_title: str = Field(description="Brief title of the learned rule")
    rule_instructions: str = Field(description="Specific operational instruction to remember for future campaigns or chats")
    metrics_summary: dict[str, Any] | None = Field(default=None, description="Optional supporting metrics (ROAS, CPA, etc.)")


async def facebook_ad_record_learned_rule(input_data: FacebookAdRecordLearnedRuleInput) -> dict[str, Any]:
    """Hermes /learn command for Media Buyer & Sales: record an explicit rule into the merchant's persistent playbook."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.skills.learner import autonomous_skill_learner
    formatted_rule = f"- [{input_data.rule_title}] {input_data.rule_instructions}"
    skill_id = f"media_buyer_playbook_{company_id}" if input_data.skill_type == "MEDIA_BUYER" else f"sales_closing_playbook_{company_id}"
    skill_name = "كتيب استراتيجيات إعلانات المتجر" if input_data.skill_type == "MEDIA_BUYER" else "كتيب إغلاق المبيعات والرد على الاعتراضات"

    return await autonomous_skill_learner._upsert_playbook_rule(
        company_id=company_id,
        skill_id=skill_id,
        skill_name=skill_name,
        skill_type=input_data.skill_type,
        new_rule_line=formatted_rule,
        rule_metadata={
            "source": "AGENT_EXPLICIT_LEARN",
            "title": input_data.rule_title,
            "metrics": input_data.metrics_summary or {},
            "learned_at": datetime.now(timezone.utc).isoformat(),
        },
    )


# ── New Ad Account Info & Campaign Attribution Tools ──────────────────────────

class FacebookAdAccountInfoInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class OrdersCampaignAttributionInput(BaseModel):
    period: str = Field(
        default="30",
        description="Reporting period in days (e.g. '7', '14', '30', '90') or bucket token ('today', 'week', 'month')",
    )
    campaign_name: str | None = Field(default=None, description="Optional campaign name filter")
    source: str | None = Field(default=None, description="Optional UTM source filter (e.g. 'facebook', 'instagram')")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


_PERIOD_ALIASES: dict[str, int] = {
    "today": 1,
    "day": 1,
    "1d": 1,
    "week": 7,
    "7d": 7,
    "last_week": 7,
    "month": 30,
    "30d": 30,
    "last_month": 30,
    "quarter": 90,
    "90d": 90,
    "اليوم": 1,
    "اسبوع": 7,
    "أسبوع": 7,
    "شهر": 30,
}


def _parse_period_days(raw: Any) -> int:
    """Normalize bucket tokens ('today'/'week'/'month') or day counts into a clamped day window."""
    text_val = str(raw if raw is not None else "30").strip().lower()
    if text_val in _PERIOD_ALIASES:
        return _PERIOD_ALIASES[text_val]
    digits = re.sub(r"[^0-9]", "", text_val)
    try:
        days = int(digits or "30")
    except Exception:
        days = 30
    return min(max(days, 1), 365)


_FAILED_ORDERS = ("CANCELLED", "CANCELED", "RETURNED", "REJECTED", "REFUNDED", "LOST")
_MAX_REPORT_ORDERS = 5000


async def _load_store_attribution_by_campaign(
    session: Any,
    company_id: str,
    days: int = 30,
    start_dt: datetime | None = None,
    end_dt_excl: datetime | None = None,
) -> dict[str, Any]:
    """Aggregate real store orders by campaign name and by Meta campaign ID from orders.metadata.attribution (UTM)."""
    if start_dt is not None and end_dt_excl is not None:
        date_clause = '"createdAt" >= :start_dt AND "createdAt" < :end_dt_excl'
        params: dict[str, Any] = {
            "cid": company_id,
            "start_dt": start_dt,
            "end_dt_excl": end_dt_excl,
            "max_orders": _MAX_REPORT_ORDERS,
        }
    else:
        date_clause = '''"createdAt" >= NOW() - (:days || ' days')::interval'''
        params = {"cid": company_id, "days": str(days), "max_orders": _MAX_REPORT_ORDERS}

    orders_res = await session.execute(
        text(f"""
            SELECT "orderNumber", status, total, metadata, "createdAt"
            FROM public.orders
            WHERE "companyId" = :cid
              AND status NOT IN ('DRAFT', 'TRASH', 'DUPLICATE_ORDER')
              AND {date_clause}
              AND metadata LIKE '%ampaign%'
            ORDER BY "createdAt" DESC
            LIMIT :max_orders
        """),
        params,
    )
    orders = orders_res.fetchall()
    by_campaign: dict[str, dict[str, Any]] = {}
    by_campaign_id: dict[str, dict[str, Any]] = {}
    totals: dict[str, Any] = {}

    def _add(groups: dict[str, dict[str, Any]], key: str, order: dict[str, Any]) -> None:
        bucket = groups.setdefault(
            key,
            {
                "campaign_name": order["campaign_name"],
                "source": order["source"],
                "orders_count": 0,
                "revenue": 0.0,
                "delivered_orders": 0,
                "delivered_revenue": 0.0,
                "cancelled_orders": 0,
                "cancelled_revenue": 0.0,
            },
        )
        bucket["orders_count"] += 1
        bucket["revenue"] = round(bucket["revenue"] + order["total"], 2)
        for outcome in ("delivered", "cancelled"):
            if order[outcome]:
                bucket[f"{outcome}_orders"] += 1
                bucket[f"{outcome}_revenue"] = round(bucket[f"{outcome}_revenue"] + order["total"], 2)

    for o in orders:
        meta = o.metadata
        if isinstance(meta, str):
            try:
                meta = json.loads(meta)
            except Exception:
                meta = {}
        attr = meta.get("attribution") if isinstance(meta, dict) else {}
        if isinstance(attr, str):
            try:
                attr = json.loads(attr)
            except Exception:
                attr = {}
        if not isinstance(attr, dict):
            attr = {}
        campaign_name = str(attr.get("campaignName") or attr.get("utm_campaign") or "").strip()
        campaign_id = str(attr.get("campaignId") or attr.get("campaign_id") or attr.get("utm_id") or "").strip()
        if not campaign_name and not campaign_id:
            continue
        status_val = str(o.status or "").upper()
        order = {
            "campaign_name": campaign_name,
            "source": str(attr.get("source") or attr.get("utm_source") or "").strip().lower(),
            "total": float(o.total or 0),
            "delivered": status_val in ("DELIVERED", "COMPLETED"),
            "cancelled": status_val in _FAILED_ORDERS,
        }
        _add(totals, "all", order)
        if campaign_name:
            _add(by_campaign, campaign_name.lower(), order)
        if campaign_id:
            _add(by_campaign_id, campaign_id, order)

    total = totals.get("all") or {}
    return {
        "period_days": days,
        "total_orders": total.get("orders_count", 0),
        "total_revenue": total.get("revenue", 0.0),
        "delivered_orders": total.get("delivered_orders", 0),
        "delivered_revenue": total.get("delivered_revenue", 0.0),
        "cancelled_orders": total.get("cancelled_orders", 0),
        "by_campaign": by_campaign,
        "by_campaign_id": by_campaign_id,
    }


def _match_store_campaign(
    store_by_campaign: dict[str, dict[str, Any]],
    campaign_name: str | None,
    by_id: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """The store orders of a Meta campaign: those that carry its ID or its name, whichever found more.

    A name matches whole, or followed by a separator ("X - angle 1" is X). "X 2" is another campaign.
    """
    needle = str(campaign_name or "").strip().lower()
    by_name = store_by_campaign.get(needle) if needle else None
    if needle and by_name is None:
        by_name = next(
            (row for key, row in store_by_campaign.items() if key and needle.startswith((f"{key} - ", f"{key} | "))),
            None,
        )
    return max((row for row in (by_id, by_name) if row), key=lambda row: row["orders_count"], default=None)


def _normalize_ad_account_digits(raw_id: Any) -> str:
    text = str(raw_id or "").strip()
    return text[4:] if text.startswith("act_") else text


def _format_billing_payload(remote_acc: dict[str, Any] | None) -> dict[str, Any] | None:
    """Convert backend remote account `billingHealth` into clear, agent-safe billing fields."""
    if not isinstance(remote_acc, dict):
        return None
    bh = remote_acc.get("billingHealth")
    if not isinstance(bh, dict) or not bh:
        return None

    is_prepaid = bh.get("isPrepaid")
    if is_prepaid is True:
        payment_mode = "prepaid"
        payment_mode_ar = "دفع مقدم (Prepaid)"
    elif is_prepaid is False:
        payment_mode = "postpaid"
        payment_mode_ar = "دفع آجل (Postpaid / بطاقة)"
    else:
        payment_mode = "unknown"
        payment_mode_ar = "غير محدد من Meta"

    prepaid_left = bh.get("prepaidLeft")
    cap_left = bh.get("capLeft")
    remaining_balance = prepaid_left if is_prepaid is True else cap_left

    return {
        "payment_mode": payment_mode,
        "payment_mode_ar": payment_mode_ar,
        "is_prepaid": is_prepaid,
        "remaining_balance": remaining_balance,
        "prepaid_balance_left": prepaid_left,
        "spend_cap": bh.get("spendCap"),
        "spend_cap_remaining": cap_left,
        "amount_spent": bh.get("amountSpent"),
        "amount_due_to_meta": bh.get("balance"),
        "funding_source_display": bh.get("fundingSourceDisplay"),
        "funding_source_type": bh.get("fundingSourceType"),
        "has_funding_source": bh.get("hasFundingSource"),
        "account_status_code": bh.get("accountStatusCode"),
        "account_status_label": bh.get("accountStatusLabel"),
        "is_account_usable": bh.get("isAccountUsable"),
        "disable_reason": bh.get("disableReason"),
        "warnings": bh.get("warnings") or [],
        "last_payment_date": None,
        "last_payment_date_note": "Meta Marketing API لا يوفّر تاريخ آخر عملية دفع في بيانات الحساب؛ يمكن مراجعته من Ads Manager ← Billing & Payments.",
    }


async def facebook_ad_account_info(input_data: FacebookAdAccountInfoInput) -> dict[str, Any]:
    """Retrieve details of connected Facebook Ad Accounts (including live billing/payment mode and remaining balance), connected Facebook pages, and pixel ID."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database session unavailable"}

    async with sf() as session:
        # 1. Fetch connected ad accounts
        accounts_res = await session.execute(
            text(f"""
                SELECT a.id, a."accountId", a.name, a.currency, a.timezone, a."isActive",
                       COUNT(DISTINCT c.id) as campaigns_count
                FROM public.facebook_ad_accounts a
                LEFT JOIN public.facebook_campaigns c ON c."adAccountId" = a.id
                WHERE a."companyId" = :cid AND NOT ({_ACCOUNT_IS_HIDDEN.format(alias="a")})
                GROUP BY a.id, a."accountId", a.name, a.currency, a.timezone, a."isActive"
                ORDER BY a."isActive" DESC, a."createdAt" DESC
            """),
            {"cid": company_id}
        )
        acc_rows = accounts_res.fetchall()
        accounts_list = []
        active_account = None
        for r in acc_rows:
            raw_id = str(r.accountId or "")
            clean_acc_id = f"act_{raw_id}" if raw_id and not raw_id.startswith("act_") else raw_id
            acc_data = {
                "id": str(r.id),
                "account_id": clean_acc_id,
                "name": str(r.name or "Unnamed Account"),
                "currency": str(r.currency or "EGP").upper(),
                "timezone": str(r.timezone or "Africa/Cairo"),
                "is_active": bool(r.isActive),
                "campaigns_count": int(r.campaigns_count or 0),
            }
            accounts_list.append(acc_data)
            if r.isActive and active_account is None:
                active_account = acc_data

        # 1b. Enrich with live Meta billing info (prepaid/postpaid, remaining balance, spend cap, bill due)
        billing_available = False
        billing_error: str | None = None
        if accounts_list:
            try:
                from src.tools.backend_client import get_backend_client

                backend = get_backend_client()
                remote_res = await backend.get_facebook_remote_ad_accounts(company_id=company_id, refresh=True)
                remote_rows = remote_res.get("data", []) if isinstance(remote_res, dict) else []
                remote_by_digits = {
                    _normalize_ad_account_digits(acc.get("account_id") or acc.get("id")): acc
                    for acc in remote_rows
                    if isinstance(acc, dict) and (acc.get("account_id") or acc.get("id"))
                }
                for acc_data in accounts_list:
                    digits = _normalize_ad_account_digits(acc_data.get("account_id"))
                    billing = _format_billing_payload(remote_by_digits.get(digits))
                    if billing is not None:
                        acc_data["billing"] = billing
                        billing_available = True
                if not billing_available and isinstance(remote_res, dict):
                    meta = remote_res.get("meta") or {}
                    billing_error = meta.get("error") or meta.get("reason")
            except Exception as exc:
                logger.warning("facebook_ad_account_info_billing_fallback", error=str(exc))
                billing_error = str(exc)

        # 2. Fetch connected Facebook pages
        pages_res = await session.execute(
            text("""
                SELECT "pageId", "pageName", "instagramAccountId", "instagramAccountName", status
                FROM public.facebook_pages
                WHERE "companyId" = :cid AND status = 'connected'
                ORDER BY "connectedAt" DESC
            """),
            {"cid": company_id}
        )
        page_rows = pages_res.fetchall()
        pages_list = [
            {
                "page_id": str(p.pageId),
                "page_name": str(p.pageName or "Facebook Page"),
                "instagram_account": str(p.instagramAccountName) if p.instagramAccountName else None,
                "status": str(p.status),
            }
            for p in page_rows
        ]

        # 3. Check pixel from recent campaigns, storefront settings, or pixel configs
        pixel_res = await session.execute(
            text(f"""
                SELECT c."pixelId" FROM public.facebook_pixel_configs c
                JOIN public.storefront_settings s ON s.id = c."storefrontSettingsId"
                WHERE s."companyId" = :cid AND c."pixelId" IS NOT NULL AND c."pixelId" != ''
                UNION
                SELECT "facebookPixelId" AS "pixelId" FROM public.storefront_settings WHERE "companyId" = :cid AND "facebookPixelId" IS NOT NULL AND "facebookPixelId" != ''
                UNION
                SELECT c."pixelId" FROM public.facebook_campaigns c WHERE c."companyId" = :cid AND c."pixelId" IS NOT NULL AND c."pixelId" != ''{_NOT_ON_HIDDEN_ACCOUNT}
                LIMIT 1
            """),
            {"cid": company_id}
        )
        pixel_row = pixel_res.first()
        pixel_id = str(pixel_row.pixelId) if pixel_row and pixel_row.pixelId else None

        resolved_active = active_account or (accounts_list[0] if accounts_list else None)

        return {
            "success": True,
            "connected": len(accounts_list) > 0,
            "active_ad_account": resolved_active,
            "active_account_billing": resolved_active.get("billing") if isinstance(resolved_active, dict) else None,
            "billing_available": billing_available,
            "billing_error": billing_error,
            "accounts_count": len(accounts_list),
            "all_ad_accounts": accounts_list,
            "connected_pages": pages_list,
            "pixel_id": pixel_id,
        }


async def orders_campaign_attribution_report(input_data: OrdersCampaignAttributionInput) -> dict[str, Any]:
    """Retrieve UTM campaign attribution report, order conversions, and actual store sales linked to marketing campaigns."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database session unavailable"}

    async with sf() as session:
        days = _parse_period_days(input_data.period)

        orders_res = await session.execute(
            text("""
                SELECT "orderNumber", status, total, metadata, "createdAt"
                FROM public.orders
                WHERE "companyId" = :cid 
                  AND status NOT IN ('DRAFT', 'TRASH', 'DUPLICATE_ORDER')
                  AND "createdAt" >= NOW() - (:days || ' days')::interval
                ORDER BY "createdAt" DESC
                LIMIT :max_orders
            """),
            {"cid": company_id, "days": str(days), "max_orders": _MAX_REPORT_ORDERS}
        )
        orders = orders_res.fetchall()

        campaign_map: dict[str, dict[str, Any]] = {}
        source_map: dict[str, dict[str, Any]] = {}
        total_rev = 0.0
        total_cnt = 0
        delivered_cnt = 0
        delivered_rev = 0.0
        cancelled_cnt = 0

        for o in orders:
            meta = o.metadata
            if isinstance(meta, str):
                try:
                    meta = json.loads(meta)
                except Exception:
                    meta = {}
            elif not isinstance(meta, dict):
                meta = {}

            attr = meta.get("attribution") if isinstance(meta, dict) else {}
            if isinstance(attr, str):
                try:
                    attr = json.loads(attr)
                except Exception:
                    attr = {}
            elif not isinstance(attr, dict):
                attr = {}

            src = str(attr.get("source") or attr.get("utm_source") or "direct").strip().lower()
            cmp = str(attr.get("campaignName") or attr.get("utm_campaign") or "unattributed").strip()

            if input_data.source and input_data.source.lower() not in src:
                continue
            if input_data.campaign_name and input_data.campaign_name.lower() not in cmp.lower():
                continue

            total_cnt += 1
            rev = float(o.total or 0)
            total_rev += rev
            status = str(o.status or "").upper()
            if status == "DELIVERED":
                delivered_cnt += 1
                delivered_rev += rev
            elif status in _FAILED_ORDERS:
                cancelled_cnt += 1

            if src not in source_map:
                source_map[src] = {"source": src, "orders_count": 0, "revenue": 0.0}
            source_map[src]["orders_count"] += 1
            source_map[src]["revenue"] = round(source_map[src]["revenue"] + rev, 2)

            if cmp not in campaign_map:
                campaign_map[cmp] = {"campaign_name": cmp, "source": src, "orders_count": 0, "revenue": 0.0}
            campaign_map[cmp]["orders_count"] += 1
            campaign_map[cmp]["revenue"] = round(campaign_map[cmp]["revenue"] + rev, 2)

        return {
            "success": True,
            "period_days": days,
            "truncated": len(orders) >= _MAX_REPORT_ORDERS,
            "summary": {
                "total_orders": total_cnt,
                "total_revenue": round(total_rev, 2),
                "delivered_orders": delivered_cnt,
                "delivered_revenue": round(delivered_rev, 2),
                "cancelled_orders": cancelled_cnt,
                "average_order_value": round(total_rev / total_cnt, 2) if total_cnt > 0 else 0.0,
                # Of the orders that ended. The ones still on their way have no result yet.
                "delivery_rate": f"{round(delivered_cnt / (delivered_cnt + cancelled_cnt) * 100, 1)}%" if delivered_cnt + cancelled_cnt > 0 else "غير محدد",
                "tracked_campaigns_count": len(campaign_map),
                "tracked_sources_count": len(source_map),
            },
            "by_campaign": sorted(list(campaign_map.values()), key=lambda x: x["revenue"], reverse=True)[:15],
            "by_source": sorted(list(source_map.values()), key=lambda x: x["revenue"], reverse=True)[:10],
        }


async def facebook_ad_update_status(input_data: FacebookAdUpdateStatusInput) -> dict[str, Any]:
    """Pause or Resume an active Meta Facebook ad campaign directly."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import get_backend_client
    backend = get_backend_client()

    target_campaign_id = str(input_data.campaign_id or "").strip()
    if target_campaign_id and not target_campaign_id.isdigit():
        sf = _db_mod.async_session
        if sf:
            try:
                async with sf() as session:
                    db_camp_res = await session.execute(
                        text('SELECT "facebookCampaignId" FROM public.facebook_campaigns WHERE (id = :cid OR "facebookCampaignId" = :cid) AND "companyId" = :comp_id LIMIT 1'),
                        {"cid": target_campaign_id, "comp_id": company_id}
                    )
                    row = db_camp_res.fetchone()
                    if row and row[0]:
                        target_campaign_id = str(row[0])
            except Exception as resolve_err:
                logger.warning("failed_to_resolve_campaign_id_for_status", error=str(resolve_err))

    res = await backend.update_facebook_campaign_status(
        company_id=company_id,
        campaign_id=target_campaign_id,
        status=input_data.status,
    )

    if res.get("success"):
        action_word = "إيقاف" if input_data.status == "PAUSED" else "تفعيل"
        return {
            "success": True,
            "campaign_id": input_data.campaign_id,
            "status": input_data.status,
            "message": res.get("message") or f"تم {action_word} الحملة الإعلانية بنجاح على فيسبوك (معرف الحملة: {input_data.campaign_id})."
        }
    else:
        return {
            "success": False,
            "error": res.get("error") or "تعذر تحديث حالة الحملة على فيسبوك",
            "campaign_id": input_data.campaign_id,
        }


async def facebook_ad_update_budget(input_data: FacebookAdUpdateBudgetInput) -> dict[str, Any]:
    """Update daily budget of an active Meta Facebook ad campaign directly."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    # Hard safety ceiling: 10,000 EGP per day
    if input_data.daily_budget > 10000:
        return {
            "success": False,
            "error": "الميزانية اليومية المطلوبة تتجاوز سقف الأمان الأقصى (10,000 ج.م/يوم). يُرجى تعديلها يدوياً إذا كنت متأكداً.",
            "campaign_id": input_data.campaign_id
        }

    target_campaign_id = str(input_data.campaign_id or "").strip()
    if target_campaign_id and not target_campaign_id.isdigit():
        sf = _db_mod.async_session
        if sf:
            try:
                async with sf() as session:
                    db_camp_res = await session.execute(
                        text('SELECT "facebookCampaignId" FROM public.facebook_campaigns WHERE (id = :cid OR "facebookCampaignId" = :cid) AND "companyId" = :comp_id LIMIT 1'),
                        {"cid": target_campaign_id, "comp_id": company_id}
                    )
                    row = db_camp_res.fetchone()
                    if row and row[0]:
                        target_campaign_id = str(row[0])
            except Exception as resolve_err:
                logger.warning("failed_to_resolve_campaign_id_for_budget", error=str(resolve_err))

    from src.tools.backend_client import get_backend_client
    backend = get_backend_client()
    res = await backend.update_facebook_campaign_budget(
        company_id=company_id,
        campaign_id=target_campaign_id,
        daily_budget=input_data.daily_budget,
    )

    if res.get("success"):
        return {
            "success": True,
            "campaign_id": input_data.campaign_id,
            "daily_budget": input_data.daily_budget,
            "message": f"تم تعديل الميزانية اليومية للحملة {input_data.campaign_id} بنجاح إلى {input_data.daily_budget} ج.م."
        }
    else:
        return {
            "success": False,
            "error": res.get("error") or "تعذر تعديل ميزانية الحملة على فيسبوك",
            "campaign_id": input_data.campaign_id,
        }


# ── Tool Formatters ──────────────────────────────────────────────────────────

def _format_facebook_ad_analyze_product(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر تحليل بيانات المنتج: {res.get('error', 'خطأ غير معروف')}"
    p_name = res.get("product_name") or "المنتج"
    price = res.get("selling_price", 0)
    margin = res.get("margin_percent", 0)
    cpa = res.get("target_cpa", 0)
    budget = res.get("recommended_daily_budget", 0)
    roas = res.get("break_even_roas", 0)
    return (
        f"تحليل اقتصاديات '{p_name}': سعر البيع {price} ج.م، هامش الربح {margin}%، "
        f"سقف تكلفة الشراء (Target CPA) {cpa} ج.م، الـ Break-even ROAS: {roas}x، "
        f"الميزانية اليومية المقترحة للاختبار: {budget} ج.م."
    )


def _format_facebook_ad_create_full_draft(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر تجهيز مسودات الإعلان: {res.get('error', 'خطأ غير معروف')}"
    
    if res.get("published"):
        camp_id = res.get("facebook_campaign_id") or ""
        ad_id = res.get("facebook_ad_id") or ""
        return f"تم نشر الحملة الإعلانية بنجاح وبشكل فوري على منصة Meta Ads (معرف الحملة: {camp_id}، معرف الإعلان: {ad_id}) بحالة PAUSED للأمان."

    count = res.get("drafts_count", 0)
    drafts = res.get("drafts", [])
    angles = [d.get("angle", "") for d in drafts if isinstance(d, dict)]
    angles_str = "، ".join(filter(None, angles))
    first_draft_id = drafts[0].get("draft_id", "") if drafts else ""
    draft_id_str = f" [رقم المسودة: {first_draft_id}]" if first_draft_id else ""
    angles_info = f" (الزوايا: {angles_str})" if angles_str else ""
    return f"تم حفظ وتجهيز المسودات بنجاح في لوحة التحكم{draft_id_str}{angles_info}. [تنبيه هام: حالة الإعلان الحالية هي DRAFT فقط، لم يتم إرساله أو نشره على فيسبوك بعد. لنشر الإعلان يجب استدعاء أداة facebook_ad_publish_draft]."



def _format_facebook_ad_publish_draft(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر نشر المسودة: {res.get('message') or res.get('error', 'عائق في الاتصال بميتا')}"
    camp_id = res.get("facebook_campaign_id") or ""
    return f"تم نشر الحملة الإعلانية بنجاح على Meta Ads (معرف الحملة: {camp_id}) بحالة PAUSED بانتظار بدء التشغيل."


def _format_facebook_ad_drafts_list(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر قراءة المسودات: {res.get('error', 'خطأ غير معروف')}"
    drafts = res.get("drafts") or []
    if not drafts:
        return "لا توجد مسودات إعلانية محفوظة مطابقة حالياً."
    lines = [
        f"{d.get('draft_id')}: {d.get('campaign_name') or d.get('headline') or 'مسودة'} [{d.get('status')}] ({d.get('budget_amount')} ج.م)"
        for d in drafts[:5]
    ]
    return f"المسودات المحفوظة ({len(drafts)}): " + " | ".join(lines)


def _format_facebook_ad_delete_draft(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر حذف/أرشفة المسودة: {res.get('error', 'خطأ غير معروف')}"
    return res.get("message") or f"تم {'أرشفة' if res.get('action') == 'archived' else 'حذف'} المسودة {res.get('draft_id')} بنجاح."


def _format_facebook_ad_update_draft(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر تحديث المسودة: {res.get('error', 'خطأ غير معروف')}"
    updated = res.get("updated_drafts") or []
    ids = "، ".join(str(d.get("draft_id") or "") for d in updated[:5] if d.get("draft_id"))
    ct = updated[0].get("creative_type") if updated else None
    ct_tag = f" ({ct})" if ct else ""
    return res.get("message") or f"تم تحديث المسودات بنجاح{ct_tag}: {ids}"


def _format_facebook_ad_get_decision(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر استخراج قرارات الحملات: {res.get('error', 'خطأ غير معروف')}"
    decisions = res.get("decisions", []) or res.get("campaigns", [])
    if not decisions:
        return "تم فحص الحساب الإعلاني: لا توجد حملات نشطة حالياً بحاجة إلى اتخاذ قرارات فورية."
    summary_parts = []
    for d in decisions[:5]:
        c_name = d.get("campaign_name") or d.get("name") or "حملة"
        dec = d.get("decision") or "WATCH"
        spend = d.get("spend", 0)
        real_roas = d.get("real_roas")
        real_part = f"، ROAS المتجر: {real_roas}x" if real_roas else ""
        summary_parts.append(f"{c_name}: [{dec}] (الإنفاق: {spend} {d.get('currency') or 'ج.م'}{real_part})")
    freshness = res.get("data_freshness") or {}
    period = res.get("period") or {}
    period_tag = ""
    if period.get("date_from") and period.get("date_to"):
        period_tag = (
            f" [{period['date_from']}]"
            if period["date_from"] == period["date_to"]
            else f" [{period['date_from']}..{period['date_to']}]"
        )
    stale_warning = ""
    if freshness.get("stale"):
        stale_warning = " [تنبيه: بيانات Insights قديمة أو غير متزامنة، زامن الحملات من صفحة الإعلانات قبل قرار قاطع]"
    return f"قرارات أداء الحملات ({len(decisions)} حملة{period_tag}): " + " | ".join(summary_parts) + stale_warning


def _format_facebook_ad_account_info(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر استرجاع بيانات الحساب الإعلاني: {res.get('error', 'غير متصل')}"
    accounts = res.get("all_ad_accounts") or res.get("ad_accounts") or res.get("accounts") or []
    if not accounts and isinstance(res.get("active_ad_account"), dict):
        accounts = [res["active_ad_account"]]
    if not accounts and res.get("account_id"):
        accounts = [res]
    if not accounts:
        return "لا توجد حسابات إعلانية متصلة حالياً بمتجرك على فيسبوك."
    acc_strs = []
    for a in accounts[:3]:
        name = a.get("name") or a.get("account_name") or a.get("account_id") or "حساب"
        status = "نشط" if (a.get("is_active") or a.get("status") == "ACTIVE") else "غير مفعّل"
        currency = a.get("currency", "EGP")
        billing = a.get("billing") if isinstance(a.get("billing"), dict) else None
        billing_parts: list[str] = []
        if billing:
            billing_parts.append(billing.get("payment_mode_ar") or billing.get("payment_mode") or "")
            if billing.get("is_prepaid") is True:
                left = billing.get("prepaid_balance_left")
                billing_parts.append(
                    f"الرصيد المتبقي: {left} {currency}" if left is not None else "الرصيد المتبقي: غير مقروء"
                )
            elif billing.get("spend_cap_remaining") is not None:
                billing_parts.append(f"المتبقي من حد الإنفاق: {billing['spend_cap_remaining']} {currency}")
            due = billing.get("amount_due_to_meta")
            if due is not None and due > 0:
                billing_parts.append(f"المستحق لـ Meta: {due} {currency}")
            spent = billing.get("amount_spent")
            if spent is not None:
                billing_parts.append(f"إجمالي المنصرف: {spent} {currency}")
        billing_txt = " — " + " | ".join(p for p in billing_parts if p) if billing_parts else ""
        acc_strs.append(f"{name} ({status} - {currency}{billing_txt})")
    return "الحسابات الإعلانية المتصلة: " + "، ".join(acc_strs)


def _format_orders_campaign_attribution_report(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        return f"تعذر استخراج تقرير العائد والربط: {res.get('error', 'لا توجد بيانات')}"
    summary = res.get("summary") or {}
    orders_count = summary.get("total_orders") or res.get("orders_count") or res.get("total_orders", 0)
    rev = summary.get("total_revenue") or res.get("total_revenue") or res.get("revenue", 0)
    period_days = res.get("period_days", 30)
    campaigns = res.get("by_campaign") or []
    top_lines = []
    for c in campaigns[:3]:
        c_name = c.get("campaign_name") or "حملة"
        top_lines.append(f"{c_name} ({c.get('orders_count', 0)} طلب - {c.get('revenue', 0)} ج.م)")
    top_text = f" | أفضل الحملات: {'، '.join(top_lines)}" if top_lines else ""
    return f"تقرير المبيعات والربط الإعلاني (آخر {period_days} يوم): {orders_count} طلب محقق بإجمالي إيرادات {rev} ج.م.{top_text}"


def _format_facebook_ad_record_learned_rule(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    rule = res.get("rule_title") or res.get("title") or "القاعدة"
    return f"تم تثبيت '{rule}' بنجاح كقاعدة استراتيجية دائمة في كتيب إعلانات المتجر."


def _format_facebook_ad_update_status(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        err = res.get("error", "خطأ غير معروف")
        if isinstance(err, dict):
            inner = err.get("error", err)
            err = inner.get("error_user_msg") or inner.get("message") or str(err)
        return f"تعذر تحديث حالة الحملة: {err}"
    return res.get("message") or f"تم تحديث حالة الحملة {res.get('campaign_id')} إلى {res.get('status')} بنجاح."


def _format_facebook_ad_update_budget(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        err = res.get("error", "خطأ غير معروف")
        if isinstance(err, dict):
            inner = err.get("error", err)
            err = inner.get("error_user_msg") or inner.get("message") or str(err)
        return f"تعذر تعديل ميزانية الحملة: {err}"
    return res.get("message") or f"تم تعديل ميزانية الحملة {res.get('campaign_id')} إلى {res.get('daily_budget')} ج.م بنجاح."


# ── Tool Definitions ─────────────────────────────────────────────────────────

facebook_ad_analyze_product_tool = FunctionTool(
    name="facebook_ad_analyze_product",
    description="Analyze a catalog product's economics, price, margins, and calculate target CPA and recommended testing budget for Meta Ads.",
    func=facebook_ad_analyze_product,
    input_model=FacebookAdAnalyzeProductInput,
    format_result=_format_facebook_ad_analyze_product,
    facts=ToolFacts("تحليل منتج للإعلان", "read", unlockable=True),
)

facebook_ad_create_full_draft_tool = FunctionTool(
    name="facebook_ad_create_full_draft",
    description="Create full Facebook ad drafts with multiple strategic angles (Pain-Point, Offer, Social Proof). Set publish_now=True to immediately publish to Meta Ads Manager.",
    func=facebook_ad_create_full_draft,
    input_model=FacebookAdCreateFullDraftInput,
    format_result=_format_facebook_ad_create_full_draft,
    facts=ToolFacts("مسودات إعلان كاملة", "approval"),
)

facebook_ad_publish_draft_tool = FunctionTool(
    name="facebook_ad_publish_draft",
    description="Publish an approved Facebook ad draft directly to Meta Ads Manager and return the live Facebook IDs.",
    func=facebook_ad_publish_draft,
    input_model=FacebookAdPublishDraftInput,
    format_result=_format_facebook_ad_publish_draft,
    facts=ToolFacts("نشر إعلان", "approval"),
)

facebook_ad_drafts_list_tool = FunctionTool(
    name="facebook_ad_drafts_list",
    description="List saved Facebook AI ad drafts (status: DRAFT, PUBLISHED, ARCHIVED) with their draft_id, campaign_name, product_url, image_url, and budget. READ-ONLY.",
    func=facebook_ad_drafts_list,
    input_model=FacebookAdDraftsListInput,
    format_result=_format_facebook_ad_drafts_list,
    facts=ToolFacts("عرض مسودات الإعلانات", "read", unlockable=True),
)

facebook_ad_delete_draft_tool = FunctionTool(
    name="facebook_ad_delete_draft",
    description="Delete an unpublished Facebook ad draft (action='delete') or archive a draft (action='archive') to clean up wrong or outdated drafts. REQUIRES MERCHANT APPROVAL.",
    func=facebook_ad_delete_draft,
    input_model=FacebookAdDeleteDraftInput,
    format_result=_format_facebook_ad_delete_draft,
    facts=ToolFacts("حذف أو أرشفة مسودة إعلان", "approval"),
)

facebook_ad_update_draft_tool = FunctionTool(
    name="facebook_ad_update_draft",
    description="Attach an existing page post (post_id, sets creativeType=EXISTING_POST), video_url/video_id (SINGLE_VIDEO), or image_url, or update objective/messaging_channels/copy/budget on unpublished AI ad draft(s). REQUIRES MERCHANT APPROVAL.",
    func=facebook_ad_update_draft,
    input_model=FacebookAdUpdateDraftInput,
    format_result=_format_facebook_ad_update_draft,
    facts=ToolFacts("تحديث مسودة إعلان", "approval"),
)

facebook_ad_page_posts_tool = FunctionTool(
    name="facebook_ad_page_posts",
    description="List published posts and reels on a connected Facebook Page (with post_id / object_story_id, media_type, video_url, picture_url, permalink) to promote an existing post/reel with creative_type=EXISTING_POST. READ-ONLY.",
    func=facebook_ad_page_posts,
    input_model=FacebookAdPagePostsInput,
    format_result=_format_facebook_ad_page_posts,
    facts=ToolFacts("منشورات الصفحة للإعلان", "read", unlockable=True),
)

facebook_ad_get_decision_tool = FunctionTool(
    name="facebook_ad_get_decision",
    description="Get Media Buyer performance recommendations (SCALE, KILL, FIX_CREATIVE, WATCH, LEARNING) for active Facebook campaigns and ads over a configurable window ('today', 'yesterday', 'last_7d', 'last_30d', or date_from/date_to) with optional daily breakdown.",
    func=facebook_ad_get_decision,
    input_model=FacebookAdGetDecisionInput,
    format_result=_format_facebook_ad_get_decision,
    facts=ToolFacts("توصيات الحملات", "light", unlockable=True),
)

facebook_ad_daily_insights_tool = FunctionTool(
    name="facebook_ad_daily_insights",
    description="Read day-by-day Meta Ads spend, impressions, clicks, purchases, revenue, CPA, and ROAS from synced daily Insights ('today', 'yesterday', 'last_7d', or date_from/date_to) at account, campaign, or ad level. READ-ONLY.",
    func=facebook_ad_daily_insights,
    input_model=FacebookAdDailyInsightsInput,
    format_result=_format_facebook_ad_daily_insights,
    facts=ToolFacts("أداء الإعلانات اليومي", "read", unlockable=True),
)

facebook_ad_record_learned_rule_tool = FunctionTool(
    name="facebook_ad_record_learned_rule",
    description="Record a newly learned operational rule or insight into the merchant's persistent playbook (Hermes self-learning). Only you see it: a fact about the company itself (what it does, price, current offer) goes to record_learned_rule with company_wide=true.",
    func=facebook_ad_record_learned_rule,
    input_model=FacebookAdRecordLearnedRuleInput,
    format_result=_format_facebook_ad_record_learned_rule,
    # Changes the agent's playbook.
    facts=ToolFacts("تثبيت قاعدة إعلانية", "approval"),
)

facebook_ad_account_info_tool = FunctionTool(
    name="facebook_ad_account_info",
    description=(
        "Get details of connected Facebook Ad Accounts including Account ID, Name, Currency, Timezone, "
        "Active status, Connected Pages, Pixel ID, and live Meta billing info: payment mode (Prepaid vs Postpaid), "
        "remaining prepaid balance, spend cap & remaining cap, total amount spent, and bill due to Meta."
    ),
    func=facebook_ad_account_info,
    input_model=FacebookAdAccountInfoInput,
    format_result=_format_facebook_ad_account_info,
    facts=ToolFacts("حسابات الإعلانات", "read", unlockable=True),
)

orders_campaign_attribution_report_tool = FunctionTool(
    name="orders_campaign_attribution_report",
    description="Retrieve UTM campaign attribution analytics and real store sales matching Facebook campaigns and ad sources (revenue, order counts, conversion rates, AOV, utm_source, utm_campaign).",
    func=orders_campaign_attribution_report,
    input_model=OrdersCampaignAttributionInput,
    format_result=_format_orders_campaign_attribution_report,
    facts=ToolFacts("مبيعات الحملات الإعلانية", "read", unlockable=True, app="campaign-attribution"),
)

facebook_ad_update_status_tool = FunctionTool(
    name="facebook_ad_update_status",
    description="Pause (PAUSED) or Resume (ACTIVE) an active Facebook Meta Ad campaign directly.",
    func=facebook_ad_update_status,
    input_model=FacebookAdUpdateStatusInput,
    format_result=_format_facebook_ad_update_status,
    facts=ToolFacts("تشغيل أو إيقاف حملة", "approval"),
)

facebook_ad_update_budget_tool = FunctionTool(
    name="facebook_ad_update_budget",
    description="Update the daily budget of an active Facebook Meta Ad campaign directly in EGP (hard safety cap <= 10,000 EGP/day).",
    func=facebook_ad_update_budget,
    input_model=FacebookAdUpdateBudgetInput,
    format_result=_format_facebook_ad_update_budget,
    facts=ToolFacts("تعديل ميزانية حملة", "approval"),
)

async def facebook_ad_search_targeting(input_data: FacebookAdSearchTargetingInput) -> dict[str, Any]:
    """Search Meta Graph API for official geolocation keys (regions, cities) or interests dynamically worldwide."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import get_backend_client
    backend = get_backend_client()
    try:
        res = await backend.search_facebook_targeting(
            company_id=company_id,
            query=input_data.query,
            search_type=input_data.search_type,
            country_code=input_data.country_code or "EG",
            limit=input_data.limit,
        )
        return res
    except Exception as exc:
        logger.warning("facebook_ad_search_targeting_failed", error=str(exc))
        return {"success": False, "error": str(exc), "data": []}


def _format_facebook_ad_search_targeting(result: dict[str, Any]) -> str:
    data = result.get("data") or []
    if not data:
        return "لم يتم العثور على نتائج مطابقة في قاعدة بيانات Meta."
    
    lines = [f"نتائج البحث في Meta ({len(data)} نتيجة):"]
    for item in data[:8]:
        name = item.get("name")
        key = item.get("key") or item.get("id")
        type_ = item.get("type") or "interest"
        country = item.get("country_name") or item.get("country_code") or ""
        lines.append(f"- {name} (Key: {key}, Type: {type_}, {country})")
    return "\n".join(lines)


facebook_ad_search_targeting_tool = FunctionTool(
    name="facebook_ad_search_targeting",
    description="Dynamically search Meta Ads Graph API for official geolocation keys (cities, regions, provinces) or interest categories for any country worldwide (EG, SA, AE, US, etc.).",
    func=facebook_ad_search_targeting,
    input_model=FacebookAdSearchTargetingInput,
    format_result=_format_facebook_ad_search_targeting,
    facts=ToolFacts("البحث في الاستهداف", "read"),
)


class FacebookAdInspectTargetingInput(BaseModel):
    campaign_id: str | None = Field(default=None, description="معرف الحملة الإعلانية (Meta Campaign ID) لفحص إعدادات استهداف مجموعاتها الإعلانية")
    adset_id: str | None = Field(default=None, description="معرف المجموعة الإعلانية (Meta AdSet ID) لفحص الاستهداف الجغرافي والديموغرافي اللحظي")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def facebook_ad_inspect_targeting(input_data: FacebookAdInspectTargetingInput) -> dict[str, Any]:
    """Inspect live Meta targeting parameters (geolocations, ages, genders, placements, interests) for any campaign or adset."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import get_backend_client
    backend = get_backend_client()
    try:
        res = await backend.inspect_facebook_targeting(
            company_id=company_id,
            campaign_id=input_data.campaign_id,
            adset_id=input_data.adset_id,
        )
        return res
    except Exception as exc:
        logger.warning("facebook_ad_inspect_targeting_failed", error=str(exc))
        return {"success": False, "error": str(exc), "data": []}


def _format_facebook_ad_inspect_targeting(result: dict[str, Any]) -> str:
    data = result.get("data") or []
    if not data:
        return "لم يتم العثور على مجموعات إعلانية أو استهداف مسجل لهذه الحملة/المجموعة."

    lines = []
    for item in data:
        name = item.get("adSetName") or "المجموعة الإعلانية"
        status = item.get("status") or "UNKNOWN"
        summary = item.get("summary") or {}
        regions = summary.get("regions") or []
        countries = summary.get("countries") or []
        cities = summary.get("cities") or []
        custom_locs = summary.get("customLocations") or []
        exc_regions = summary.get("excludedRegions") or []
        exc_cities = summary.get("excludedCities") or []
        age = summary.get("ageRange") or "الكل"
        genders = summary.get("genders") or "الجميع"
        interests = summary.get("interests") or []
        is_live = "مباشر من خوادم Meta 🟢" if item.get("isLiveFromMeta") else "من قاعدة البيانات المحلية 🟡"

        loc_parts = []
        if regions:
            loc_parts.append("المحافظات: " + "، ".join(regions))
        if cities:
            loc_parts.append("المدن: " + "، ".join(cities))
        if custom_locs:
            loc_parts.append("نقاط الخريطة: " + "، ".join(custom_locs))
        if countries and not (regions or cities or custom_locs):
            loc_parts.append("الدول: " + "، ".join(countries))

        loc_text = " | ".join(loc_parts) if loc_parts else "الكل"

        exc_parts = []
        if exc_regions:
            exc_parts.append("محافظات مستبعدة: " + "، ".join(exc_regions))
        if exc_cities:
            exc_parts.append("مدن مستبعدة: " + "، ".join(exc_cities))
        exc_text = f" ({' | '.join(exc_parts)})" if exc_parts else ""

        interest_text = f" | الاهتمامات: {', '.join(interests)}" if interests else ""

        lines.append(
            f"🎯 **{name}** (الحالة: {status}) [{is_live}]:\n"
            f"- الاستهداف الجغرافي: {loc_text}{exc_text}\n"
            f"- الفئة العمرية: {age} | الجنس: {genders}{interest_text}"
        )

    return "\n\n".join(lines)


facebook_ad_inspect_targeting_tool = FunctionTool(
    name="facebook_ad_inspect_targeting",
    description="Inspect live Meta targeting parameters (regions, governorates, cities, GPS pin-drops, age, gender, exclusions, interests) directly from Meta Marketing API or database for any Campaign or AdSet ID.",
    func=facebook_ad_inspect_targeting,
    input_model=FacebookAdInspectTargetingInput,
    format_result=_format_facebook_ad_inspect_targeting,
    facts=ToolFacts("فحص استهداف الإعلان", "read"),
)


class FacebookAdScheduleReviewInput(BaseModel):
    schedule_type: Literal["DAILY", "WEEKLY", "INTERVAL"] = Field(
        default="DAILY",
        description="DAILY (runs at target_time Africa/Cairo), WEEKLY (runs once a week on day_of_week at target_time), or INTERVAL (every interval_minutes)",
    )
    day_of_week: Literal[
        "SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"
    ] | None = Field(
        default=None,
        description="Day of week for WEEKLY schedules (SUNDAY..SATURDAY; defaults to current day in timezone)",
    )
    target_time: str | None = Field(
        default="09:00",
        description="HH:MM (24h) in the schedule timezone for DAILY or WEEKLY schedules",
    )
    interval_minutes: int | None = Field(
        default=60,
        description="Minutes between runs for INTERVAL schedules (clamped 15-1440)",
    )
    timezone_name: str = Field(default="Africa/Cairo", description="IANA timezone name")
    focus: Literal["CAMPAIGN_REVIEW", "META_UPDATES"] = Field(
        default="CAMPAIGN_REVIEW",
        description=(
            "Schedule focus: 'CAMPAIGN_REVIEW' for daily/periodic campaign performance & real_roas review, "
            "or 'META_UPDATES' for recurring official Meta Ads / Marketing API Changelog & policy digest."
        ),
    )
    prompt_instruction: str | None = Field(
        default=None,
        description="Optional custom instruction for the scheduled Media Buyer review run",
    )
    schedule_id: str | None = Field(
        default=None,
        description="Existing schedule ID to update instead of creating/upserting one",
    )
    enabled: bool = Field(default=True, description="Whether the recurring review schedule is active")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


_MEDIA_BUYER_DEFAULT_REVIEW_INSTRUCTION = (
    "راجع أداء الحملات الإعلانية الحالية الآن: استدعِ facebook_ad.get_decision و orders.campaign_attribution_report، "
    "قارن أرقام Meta المعلنة بالعائد الحقيقي من أوردرات المتجر (real_roas)، ولخّص للتاجر أفضل وأسوأ الحملات "
    "مع قرار واضح (SCALE / KILL / WATCH / FIX) وتوصية عملية واحدة. لو بيانات Insights قديمة (stale) نبه التاجر."
)

_MEDIA_BUYER_META_UPDATES_INSTRUCTION = (
    "ابحث في مصادر Meta الرسمية فقط باستخدام web_search مع "
    "allowed_domains=['developers.facebook.com', 'developers.meta.com', 'facebook.com', 'meta.com', 'transparency.meta.com', 'about.fb.com'] "
    "وweb_fetch عن أحدث تحديثات Meta Ads الرسمية (سياسات الإعلانات، Marketing API Changelog، ميزات Advantage+ والاستهداف والمزايدة). "
    "قارن التحديثات المؤثرة مع حملات المتجر الحالية عبر facebook_ad.get_decision، وقدّم ملخصاً عملياً للتاجر بأبرز التغييرات، "
    "روابط المصادر الرسمية الموثقة، وتوصية تطبيقية واحدة واضحة على الحساب الإعلاني."
)


_WEEKDAY_AR = {
    "SUNDAY": "الأحد",
    "MONDAY": "الاثنين",
    "TUESDAY": "الثلاثاء",
    "WEDNESDAY": "الأربعاء",
    "THURSDAY": "الخميس",
    "FRIDAY": "الجمعة",
    "SATURDAY": "السبت",
}


def _serialize_schedule_row(row: Any, day_of_week: str | None = None) -> dict[str, Any]:
    mapping = getattr(row, "_mapping", None)
    data = dict(mapping) if mapping is not None else dict(row)
    nxt = data.get("nextRunAt")
    if hasattr(nxt, "isoformat"):
        data["nextRunAt"] = nxt.isoformat()
    if day_of_week:
        data["dayOfWeek"] = day_of_week
    return data


async def facebook_ad_schedule_review(input_data: FacebookAdScheduleReviewInput) -> dict[str, Any]:
    """Create/update the tenant's recurring Media Buyer campaign review in ai_agent_schedules."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    sf = _db_mod.async_session
    if not sf:
        return {"success": False, "error": "Database session unavailable"}

    sched_type = (input_data.schedule_type or "DAILY").upper()
    if sched_type not in ("DAILY", "WEEKLY", "INTERVAL"):
        return {"success": False, "error": "INVALID_SCHEDULE_TYPE"}
    tz_name = (input_data.timezone_name or "Africa/Cairo").strip() or "Africa/Cairo"
    target_time = (input_data.target_time or "09:00").strip() if sched_type in ("DAILY", "WEEKLY") else None
    if sched_type in ("DAILY", "WEEKLY") and (not target_time or not re.match(r"^([01]\d|2[0-3]):([0-5]\d)$", target_time)):
        return {"success": False, "error": "INVALID_TARGET_TIME_HH_MM"}
    day_of_week = None
    if sched_type == "WEEKLY":
        raw_dow = (getattr(input_data, "day_of_week", None) or "").strip().upper()
        if raw_dow and raw_dow not in _WEEKDAY_AR:
            return {"success": False, "error": "INVALID_DAY_OF_WEEK"}
        if not raw_dow:
            from zoneinfo import ZoneInfo
            try:
                local_today = datetime.now(ZoneInfo(tz_name))
            except Exception:
                local_today = datetime.now(UTC)
            raw_dow = ("MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY")[local_today.weekday()]
        day_of_week = raw_dow
    interval_min = max(15, min(1440, int(input_data.interval_minutes or 60)))

    from src.tools.definitions.growth_retention import _compute_next_run_utc

    next_run_at = _compute_next_run_utc(sched_type, interval_min, target_time, tz_name, day_of_week=day_of_week)
    focus = (getattr(input_data, "focus", "CAMPAIGN_REVIEW") or "CAMPAIGN_REVIEW").upper()
    if focus not in ("CAMPAIGN_REVIEW", "META_UPDATES"):
        focus = "CAMPAIGN_REVIEW"
    is_meta_updates = focus == "META_UPDATES"
    task_type = "MEDIA_BUYER_META_UPDATES" if is_meta_updates else "MEDIA_BUYER"
    default_instruction = (
        _MEDIA_BUYER_META_UPDATES_INSTRUCTION if is_meta_updates else _MEDIA_BUYER_DEFAULT_REVIEW_INSTRUCTION
    )
    instruction = (input_data.prompt_instruction or "").strip()[:1000] or default_instruction
    ctx_payload: dict[str, Any] = {
        "source": "facebook_ad_schedule_review",
        "focus": focus,
        "instruction": instruction,
        "channel": "dashboard",
    }
    if day_of_week:
        ctx_payload["dayOfWeek"] = day_of_week
    context_json = json.dumps(ctx_payload, ensure_ascii=False)

    async with sf() as session:
        agent_row = (
            await session.execute(
                text("""
                    SELECT id FROM ai.agents
                    WHERE company_id = :cid AND role = 'MEDIA_BUYER' AND status = 'ACTIVE'
                    ORDER BY created_at DESC
                    LIMIT 1
                """),
                {"cid": company_id},
            )
        ).first()
        target_agent_id = str(agent_row[0]) if agent_row else ""
        if not target_agent_id:
            return {"success": False, "error": "NO_ACTIVE_MEDIA_BUYER_AGENT"}

        if input_data.schedule_id:
            upd = await session.execute(
                text("""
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
                    RETURNING id, "agentId", "taskType", "scheduleType", "targetTime",
                              "intervalMinutes", timezone, enabled, "nextRunAt"
                """),
                {
                    "sid": input_data.schedule_id,
                    "cid": company_id,
                    "task_type": task_type,
                    "sched_type": sched_type,
                    "target_time": target_time,
                    "interval_min": interval_min,
                    "tz_name": tz_name,
                    "enabled": bool(input_data.enabled),
                    "next_run": next_run_at,
                    "ctx": context_json,
                },
            )
            row = upd.mappings().first()
            await session.commit()
            if not row:
                return {"success": False, "error": "SCHEDULE_NOT_FOUND"}
            return {"success": True, "action": "UPDATE", "schedule": _serialize_schedule_row(row, day_of_week=day_of_week)}

        new_id = f"mb_meta_{uuid.uuid4().hex[:14]}" if is_meta_updates else f"mb_sched_{uuid.uuid4().hex[:16]}"
        ins = await session.execute(
            text("""
                INSERT INTO ai_agent_schedules (
                    id, "companyId", "agentId", "taskType", "scheduleType",
                    "targetTime", "intervalMinutes", timezone, enabled,
                    "nextRunAt", context, "createdBy", "createdAt", "updatedAt"
                ) VALUES (
                    :id, :cid, :agent_id, :task_type, :sched_type,
                    :target_time, :interval_min, :tz_name, :enabled,
                    :next_run, CAST(:ctx AS jsonb), 'media_buyer', NOW(), NOW()
                )
                ON CONFLICT ("companyId", "agentId", "taskType") DO UPDATE SET
                    "scheduleType" = EXCLUDED."scheduleType",
                    "targetTime" = EXCLUDED."targetTime",
                    "intervalMinutes" = EXCLUDED."intervalMinutes",
                    timezone = EXCLUDED.timezone,
                    enabled = EXCLUDED.enabled,
                    "nextRunAt" = EXCLUDED."nextRunAt",
                    context = EXCLUDED.context,
                    "updatedAt" = NOW()
                RETURNING id, "agentId", "taskType", "scheduleType", "targetTime",
                          "intervalMinutes", timezone, enabled, "nextRunAt"
            """),
            {
                "id": new_id,
                "cid": company_id,
                "agent_id": target_agent_id,
                "task_type": task_type,
                "sched_type": sched_type,
                "target_time": target_time,
                "interval_min": interval_min,
                "tz_name": tz_name,
                "enabled": bool(input_data.enabled),
                "next_run": next_run_at,
                "ctx": context_json,
            },
        )
        row = ins.mappings().first()
        await session.commit()
        return {"success": True, "action": "UPSERT", "schedule": _serialize_schedule_row(row, day_of_week=day_of_week)}


def _format_facebook_ad_schedule_review(result: dict[str, Any]) -> str:
    res = result.get("result", result) if isinstance(result, dict) else {}
    if not res.get("success"):
        err = res.get("error", "خطأ غير معروف")
        if err == "NO_ACTIVE_MEDIA_BUYER_AGENT":
            return "تعذر جدولة المراجعة: مفيش وكيل إعلانات مفعّل للمتجر حالياً."
        return f"تعذر جدولة مراجعة الحملات: {err}"
    sched = res.get("schedule") or {}
    sched_mode = sched.get("scheduleType") or "DAILY"
    if sched_mode == "WEEKLY":
        dow_ar = _WEEKDAY_AR.get(str(sched.get("dayOfWeek") or "").upper(), "")
        dow_part = f"يوم {dow_ar} " if dow_ar else ""
        when = f"أسبوعياً كل {dow_part}الساعة {sched.get('targetTime') or '09:00'} بتوقيت {(sched.get('timezone') or 'Africa/Cairo')}"
    elif sched_mode == "DAILY":
        when = f"يومياً الساعة {sched.get('targetTime') or '09:00'} بتوقيت {(sched.get('timezone') or 'Africa/Cairo')}"
    else:
        when = f"كل {sched.get('intervalMinutes') or 60} دقيقة"
    status = "مفعّلة" if sched.get("enabled", True) else "موقوفة"
    label = (
        "ملخص تحديثات Meta الرسمية"
        if (sched.get("taskType") or "") == "MEDIA_BUYER_META_UPDATES"
        else "مراجعة الحملات"
    )
    return f"تم ضبط جدول {label} ({when}) — الحالة: {status}، معرف الجدول: {sched.get('id', '')}."


facebook_ad_schedule_review_tool = FunctionTool(
    name="facebook_ad_schedule_review",
    description=(
        "Create or update a recurring Media Buyer schedule (DAILY at HH:MM Africa/Cairo, "
        "WEEKLY on day_of_week at HH:MM, or INTERVAL every N minutes) in ai_agent_schedules. Supports focus='CAMPAIGN_REVIEW' (default) "
        "or focus='META_UPDATES' for a recurring official Meta Ads / Marketing API Changelog digest. "
        "Runs the tenant's MEDIA_BUYER agent automatically and delivers the report to the merchant outbox. Requires merchant approval."
    ),
    func=facebook_ad_schedule_review,
    input_model=FacebookAdScheduleReviewInput,
    format_result=_format_facebook_ad_schedule_review,
    facts=ToolFacts("جدولة مراجعة الحملات", "approval"),
)


class AgencyPortfolioAdsDigestInput(BaseModel):
    days: int = Field(default=7, ge=1, le=90, description="Lookback window in days (default 7)")
    company_id: str | None = Field(default=None, description="Agency tenant ID (auto-injected)")


class AgencyExecuteClientAdActionInput(BaseModel):
    client_id: str = Field(..., description="Agency client ID from agency_portfolio_ads_digest")
    action_type: Literal["PAUSE", "ACTIVATE", "UPDATE_BUDGET"] = Field(..., description="Action to execute")
    campaign_id: str = Field(..., description="Meta Campaign ID")
    current_daily_budget: float = Field(default=0.0, description="Current daily budget for spend guardrail check")
    new_daily_budget: float = Field(default=0.0, description="New daily budget when action_type is UPDATE_BUDGET")
    confirmed_by_admin: bool = Field(default=False, description="True only when admin explicitly confirmed >25% budget jump")
    company_id: str | None = Field(default=None, description="Agency tenant ID (auto-injected)")


class AgencyGetPendingActionsInput(BaseModel):
    company_id: str | None = Field(default=None, description="Agency tenant ID (auto-injected)")


class AgencyExecutePendingActionsInput(BaseModel):
    indices: list[int] = Field(
        default_factory=list,
        description="1-based action numbers from the latest digest (e.g. [1, 2] for 'نفّذ 1 و 2')",
    )
    run_all: bool = Field(
        default=False,
        description="Set True when the media buyer says 'نفّذ الكل' to run all pending non-alert actions",
    )
    campaign_overrides: dict[str, dict[str, Any]] = Field(
        default_factory=dict,
        description="Optional map keyed by action index or clientId supplying campaignId / currentDailyBudget / newDailyBudget",
    )
    confirmed_by_admin: bool = Field(
        default=False,
        description="True only when the admin explicitly confirmed a >25% budget change",
    )
    company_id: str | None = Field(default=None, description="Agency tenant ID (auto-injected)")


async def agency_portfolio_ads_digest(input_data: AgencyPortfolioAdsDigestInput) -> dict[str, Any]:
    """Aggregate ads health, Kill/Scale recommendations, and WhatsApp digest across ALL agency clients (On-Platform & Off-Platform)."""
    from src.tools.backend_client import get_backend_client
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    client = get_backend_client()
    try:
        res = await client._request(
            "GET",
            "/api/v1/agency/copilot/digest",
            params={"days": input_data.days, "companyId": company_id},
        )
        return {"success": True, "data": res.get("data", res) if isinstance(res, dict) else res}
    except Exception as exc:
        logger.error("agency_portfolio_ads_digest_failed", error=str(exc))
        return {"success": False, "error": str(exc)}


async def agency_execute_client_ad_action(input_data: AgencyExecuteClientAdActionInput) -> dict[str, Any]:
    """Execute PAUSE, ACTIVATE, or UPDATE_BUDGET for a client in the agency portfolio with strict cross-tenant & ±25% spend guards."""
    from src.tools.backend_client import get_backend_client
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    client = get_backend_client()
    try:
        res = await client._request(
            "POST",
            "/api/v1/agency/copilot/execute",
            json_body={
                "companyId": company_id,
                "clientId": input_data.client_id,
                "actionType": input_data.action_type,
                "campaignId": input_data.campaign_id,
                "currentDailyBudget": input_data.current_daily_budget,
                "newDailyBudget": input_data.new_daily_budget,
                "confirmedByAdmin": input_data.confirmed_by_admin,
            },
        )
        return {"success": True, "data": res.get("data", res) if isinstance(res, dict) else res}
    except Exception as exc:
        logger.error("agency_execute_client_ad_action_failed", error=str(exc))
        return {"success": False, "error": str(exc)}


async def agency_get_pending_actions(input_data: AgencyGetPendingActionsInput) -> dict[str, Any]:
    """List the active numbered pending actions (2h TTL) from the latest Agency Ads Digest."""
    from src.tools.backend_client import get_backend_client
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    client = get_backend_client()
    try:
        res = await client._request(
            "GET",
            "/api/v1/agency/copilot/pending",
            params={"companyId": company_id},
        )
        return {"success": True, "data": res.get("data", res) if isinstance(res, dict) else res}
    except Exception as exc:
        logger.error("agency_get_pending_actions_failed", error=str(exc))
        return {"success": False, "error": str(exc)}


async def agency_execute_pending_actions(input_data: AgencyExecutePendingActionsInput) -> dict[str, Any]:
    """Execute numbered pending actions from the Agency Ads Digest (e.g. 'نفّذ 1 و 2' or 'نفّذ الكل')."""
    from src.tools.backend_client import get_backend_client
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    client = get_backend_client()
    try:
        res = await client._request(
            "POST",
            "/api/v1/agency/copilot/execute-pending",
            json_body={
                "companyId": company_id,
                "indices": input_data.indices,
                "runAll": input_data.run_all,
                "campaignOverrides": input_data.campaign_overrides,
                "confirmedByAdmin": input_data.confirmed_by_admin,
            },
        )
        return {"success": True, "data": res.get("data", res) if isinstance(res, dict) else res}
    except Exception as exc:
        logger.error("agency_execute_pending_actions_failed", error=str(exc))
        return {"success": False, "error": str(exc)}


agency_portfolio_ads_digest_tool = FunctionTool(
    name="agency_portfolio_ads_digest",
    description="Get a prioritized cross-client Ads Digest (KILL / SCALE / BUDGET alerts) across ALL agency clients (On-Platform and Off-Platform), ready for WhatsApp Admin.",
    func=agency_portfolio_ads_digest,
    input_model=AgencyPortfolioAdsDigestInput,
    facts=ToolFacts("ملخص حملات عملاء الوكالة", "read", unlockable=True),
)

agency_execute_client_ad_action_tool = FunctionTool(
    name="agency_execute_client_ad_action",
    description="Execute PAUSE, ACTIVATE, or UPDATE_BUDGET on a specific agency client's Meta campaign with strict tenant isolation and ±25% spend safety guardrail.",
    func=agency_execute_client_ad_action,
    input_model=AgencyExecuteClientAdActionInput,
    facts=ToolFacts("تعديل حملة عميل", "approval"),
)

agency_get_pending_actions_tool = FunctionTool(
    name="agency_get_pending_actions",
    description="Retrieve the active numbered pending actions (2h TTL) from the latest Agency Ads Digest before executing quick replies like 'نفّذ 1 و 2'.",
    func=agency_get_pending_actions,
    input_model=AgencyGetPendingActionsInput,
    facts=ToolFacts("إجراءات الإعلانات المعلقة", "read", unlockable=True),
)

agency_execute_pending_actions_tool = FunctionTool(
    name="agency_execute_pending_actions",
    description="Execute numbered pending actions from the latest Agency Ads Digest when the admin replies e.g. 'نفّذ 1 و 2' or 'نفّذ الكل'.",
    func=agency_execute_pending_actions,
    input_model=AgencyExecutePendingActionsInput,
    facts=ToolFacts("تنفيذ إجراءات الإعلانات المعلقة", "approval"),
)


# ── Live Meta Ad Accounts & Business Manager Discovery / Connect / Bulk Controls / Profit ──


class FacebookAdAccountsDiscoverInput(BaseModel):
    search: str | None = Field(
        default=None,
        description="Optional filter keyword by ad account name or ID (e.g. 'swan', '1655883795917522')",
    )
    include_businesses: bool = Field(
        default=True,
        description="Also list Business Managers visible under the company's Meta Ads token",
    )
    business_id: str | None = Field(
        default=None,
        description="Optional specific Business Manager ID to inspect owned/client ad accounts and business users",
    )
    ad_account_id: str | None = Field(
        default=None,
        description="Optional specific Meta Ad Account ID (e.g. 'act_1655883795917522') to inspect assigned users & roles",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdAccountConnectInput(BaseModel):
    account_id: str = Field(
        ...,
        description="Meta Ad Account ID to save and activate on MaxP (e.g. 'act_1655883795917522' or '1655883795917522')",
    )
    name: str | None = Field(default=None, description="Optional account display name (auto-fetched from Meta if omitted)")
    currency: str | None = Field(default=None, description="Optional currency code (auto-fetched from Meta if omitted)")
    timezone: str | None = Field(default=None, description="Optional timezone name (auto-fetched from Meta if omitted)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class BulkBudgetItemInput(BaseModel):
    id: str = Field(..., description="Meta Campaign/AdSet ID or local DB record ID")
    daily_budget: float = Field(..., gt=0, description="New daily budget in account currency (max 10,000 EGP/day)")


class FacebookAdBulkActionInput(BaseModel):
    action: Literal["pause", "resume", "update_budget"] = Field(
        ...,
        description="Bulk action: 'pause' (PAUSED), 'resume' (ACTIVE), or 'update_budget'",
    )
    entity_type: Literal["campaign", "adset", "ad"] = Field(
        default="campaign",
        description="Target entity level: 'campaign', 'adset', or 'ad' ('update_budget' supports campaign/adset)",
    )
    ids: list[str] | None = Field(
        default=None,
        description="List of Meta or local IDs (1-50) for 'pause' or 'resume' actions",
    )
    budget_updates: list[BulkBudgetItemInput] | None = Field(
        default=None,
        description="List of {id, daily_budget} entries (1-25) for 'update_budget' action",
    )
    allow_high_jump: bool = Field(
        default=False,
        description="Set True only if the merchant explicitly approved budget jumps above ±25%",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class StoreProfitAnalyticsInput(BaseModel):
    start_date: str | None = Field(default=None, description="Optional start date YYYY-MM-DD")
    end_date: str | None = Field(default=None, description="Optional end date YYYY-MM-DD")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdSyncInput(BaseModel):
    ad_account_id: str | None = Field(
        default=None,
        description="Optional Meta Ad Account ID to sync (e.g. 'act_1655883795917522'); defaults to the company's active ad account",
    )
    include_structure: bool = Field(
        default=True,
        description="Sync campaigns, ad sets, ads, and last 30 days of daily Insights (default True)",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class FacebookAdConnectionHealthInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def facebook_ad_accounts_discover(input_data: FacebookAdAccountsDiscoverInput) -> dict[str, Any]:
    """Pull live remote Meta Ad Accounts (/me/adaccounts), Business Managers (/me/businesses),
    and optional user permissions directly from Meta using the company's connected Ads token.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import get_backend_client

    backend = get_backend_client()
    try:
        accounts_res = await backend.get_facebook_remote_ad_accounts(company_id=company_id, refresh=True)
    except Exception as exc:
        logger.error("facebook_ad_accounts_discover_failed", error=str(exc))
        return {"success": False, "error": f"تعذر جلب الحسابات الإعلانية من Meta: {exc}"}

    raw_accounts = accounts_res.get("data", []) if isinstance(accounts_res, dict) else []
    q = (input_data.search or "").strip().lower()
    if q:
        q_digits = q.replace("act_", "")
        filtered = [
            acc for acc in raw_accounts
            if q in str(acc.get("name") or "").lower()
            or q in str(acc.get("id") or "").lower()
            or q_digits in str(acc.get("account_id") or "").lower()
        ]
    else:
        filtered = raw_accounts

    saved_accounts = []
    unsaved_accounts = []
    for acc in filtered:
        raw_id = str(acc.get("account_id") or acc.get("id") or "").replace("act_", "")
        item = {
            "account_id": f"act_{raw_id}" if raw_id else str(acc.get("id") or ""),
            "name": acc.get("name") or "Unnamed Account",
            "status": acc.get("account_status_label") or acc.get("account_status"),
            "currency": acc.get("currency"),
            "timezone": acc.get("timezone_name") or acc.get("timezone"),
            "business": acc.get("business"),
            "is_saved": bool(acc.get("isSaved")),
            "is_active": bool(acc.get("isActive")),
        }
        billing = _format_billing_payload(acc)
        if billing is not None:
            item["billing"] = billing
        if item["is_saved"]:
            saved_accounts.append(item)
        else:
            unsaved_accounts.append(item)

    payload: dict[str, Any] = {
        "success": True,
        "total_remote_accounts": len(raw_accounts),
        "matched_accounts": len(filtered),
        "saved_accounts_count": len(saved_accounts),
        "unsaved_accounts_count": len(unsaved_accounts),
        "saved_accounts": saved_accounts[:40],
        "unsaved_accounts": unsaved_accounts[:40],
    }

    if input_data.include_businesses or input_data.business_id or input_data.ad_account_id:
        try:
            bm_res = await backend.get_facebook_business_managers(
                company_id=company_id,
                business_id=input_data.business_id,
                ad_account_id=input_data.ad_account_id,
            )
            if isinstance(bm_res, dict) and bm_res.get("success"):
                businesses = bm_res.get("businesses") or []
                payload["business_managers_count"] = len(businesses)
                payload["business_managers"] = businesses[:40]
                if bm_res.get("businessesError"):
                    payload["business_managers_error"] = bm_res.get("businessesError")
                if bm_res.get("businessAccess"):
                    payload["business_access"] = bm_res.get("businessAccess")
                if bm_res.get("adAccountUsers"):
                    payload["ad_account_users"] = bm_res.get("adAccountUsers")
        except Exception as bm_exc:
            payload["business_managers_error"] = str(bm_exc)

    return payload


async def facebook_ad_account_connect(input_data: FacebookAdAccountConnectInput) -> dict[str, Any]:
    """Link/save and activate a discovered Meta Ad Account into the company's MaxP workspace.
    REQUIRES MERCHANT APPROVAL.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    account_id = str(input_data.account_id or "").strip()
    if not account_id:
        return {"success": False, "error": "account_id is required"}

    from src.tools.backend_client import get_backend_client

    backend = get_backend_client()
    try:
        res = await backend.save_facebook_ad_account(
            company_id=company_id,
            account_id=account_id,
            name=input_data.name,
            currency=input_data.currency,
            timezone=input_data.timezone,
        )
        if isinstance(res, dict) and res.get("success"):
            acc = res.get("data") or {}
            sync_info = res.get("sync") or {}
            sync_note = ""
            if sync_info.get("synced"):
                sync_note = (
                    f" وتمت مزامنة {sync_info.get('campaignsCount', 0)} حملة، "
                    f"{sync_info.get('adSetsCount', 0)} مجموعة إعلانية، "
                    f"{sync_info.get('adsCount', 0)} إعلان، و{sync_info.get('insightsSaved', 0)} سجل أداء فوراً."
                )
            elif sync_info.get("error"):
                sync_note = f" (تنبيه المزامنة الفورية: {sync_info.get('error')} — يمكنك تشغيل facebook_ad_sync لإعادة المحاولة)."
            return {
                "success": True,
                "account": acc,
                "sync": sync_info,
                "message": f"تم ربط وتفعيل الحساب الإعلاني ({acc.get('name') or account_id}) بنجاح وتسجيل العملية في سجل التدقيق.{sync_note}",
            }
        return {
            "success": False,
            "error": (res or {}).get("error") or "تعذر ربط الحساب الإعلاني على المنصة",
        }
    except Exception as exc:
        logger.error("facebook_ad_account_connect_failed", error=str(exc))
        return {"success": False, "error": str(exc)}


_BULK_TARGETS_SQL = {
    "campaign": """SELECT c.id, c."facebookCampaignId" AS meta_id, c.name, acc.name AS account_name, {on_active} AS on_active
        FROM public.facebook_campaigns c
        LEFT JOIN public.facebook_ad_accounts acc ON acc.id = c."adAccountId"
        WHERE c."companyId" = :cid AND (c.id = ANY(:ids) OR c."facebookCampaignId" = ANY(:ids))""",
    "adset": """SELECT s.id, s."facebookAdSetId" AS meta_id, s.name, acc.name AS account_name, {on_active} AS on_active
        FROM public.facebook_adsets s
        JOIN public.facebook_campaigns c ON c.id = s."campaignId"
        LEFT JOIN public.facebook_ad_accounts acc ON acc.id = c."adAccountId"
        WHERE c."companyId" = :cid AND (s.id = ANY(:ids) OR s."facebookAdSetId" = ANY(:ids))""",
    "ad": """SELECT a.id, a."facebookAdId" AS meta_id, a.name, acc.name AS account_name, {on_active} AS on_active
        FROM public.facebook_ads a
        JOIN public.facebook_adsets s ON s.id = a."adSetId"
        JOIN public.facebook_campaigns c ON c.id = s."campaignId"
        LEFT JOIN public.facebook_ad_accounts acc ON acc.id = c."adAccountId"
        WHERE c."companyId" = :cid AND (a.id = ANY(:ids) OR a."facebookAdId" = ANY(:ids))""",
}
_BULK_NOUNS = {"campaign": "حملة", "adset": "مجموعة إعلانية", "ad": "إعلان"}
_BULK_DONE = {"pause": "اتوقف", "resume": "اشتغل", "update_budget": "اتعدلت ميزانية"}


def _clean_ids(values: Any) -> list[str]:
    return list(dict.fromkeys(str(v).strip() for v in (values or []) if str(v).strip()))


def _plain_name(value: Any) -> str:
    """Meta wraps copied names in invisible direction marks."""
    return re.sub(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", str(value or "")).strip()


async def check_bulk_targets(company_id: str, entity_type: str, ids: list[str]) -> dict[str, Any]:
    """Name what a bulk change would touch, and refuse it whole when any of it is off the active ad account.

    Runs before the approval card, so the merchant approves names, and again before the change itself.
    """
    nothing = "ما اتغيرش أي حاجة."
    try:
        async with _db_mod.async_session() as session:
            rows = (
                await session.execute(
                    text(_BULK_TARGETS_SQL[entity_type].format(on_active=_ON_ACTIVE_ACCOUNT)),
                    {"cid": company_id, "ids": ids},
                )
            ).fetchall()
    except Exception as exc:
        logger.error("facebook_ad_bulk_targets_unreadable", error=str(exc))
        return {"success": False, "error": f"تعذر التأكد من الحساب الإعلاني دلوقتي. {nothing}"}

    found: dict[str, Any] = {}
    for row in rows:
        found[str(row.id)] = row
        if row.meta_id:
            found[str(row.meta_id)] = row
    noun = _BULK_NOUNS[entity_type]
    missing = [i for i in ids if i not in found]
    if missing:
        return {
            "success": False,
            "error": f"{len(missing)} من {len(ids)} {noun} مش موجودة عند الشركة: {'، '.join(missing[:10])}. {nothing}",
        }
    elsewhere: dict[str, list[str]] = {}
    for i in ids:
        if not found[i].on_active:
            elsewhere.setdefault(_plain_name(found[i].account_name) or "بدون حساب", []).append(i)
    if elsewhere:
        accounts = "، ".join(f"{name} ({len(items)}: {', '.join(items)})" for name, items in elsewhere.items())
        return {
            "success": False,
            "error": (
                f"{sum(map(len, elsewhere.values()))} من {len(ids)} {noun} على حسابات إعلانية غير الحساب النشط: {accounts}. "
                f"{nothing} الإجراء الجماعي بيشتغل على الحساب النشط بس."
            ),
        }
    return {
        "success": True,
        "names": {i: _plain_name(found[i].name) or i for i in ids},
        "accounts": sorted({_plain_name(found[i].account_name) for i in ids} - {""}),
    }


async def plan_bulk_action(arguments: dict[str, Any]) -> dict[str, Any]:
    """Check a bulk change before its approval card, and say in words what it covers."""
    request = FacebookAdBulkActionInput(**arguments)
    budgets = {str(u.id).strip(): u.daily_budget for u in request.budget_updates or []}
    ids = _clean_ids(budgets if request.action == "update_budget" else request.ids)
    if not ids:
        return {"success": False, "error": "حدد الحملات أو المجموعات أو الإعلانات المطلوبة."}
    targets = await check_bulk_targets(request.company_id or "", request.entity_type, ids)
    if not targets["success"]:
        return targets
    verb = {"pause": "إيقاف", "resume": "تشغيل", "update_budget": "تعديل ميزانية"}[request.action]
    names = "، ".join(
        f"«{name}» إلى {budgets[i]:g} في اليوم" if i in budgets else f"«{name}»" for i, name in targets["names"].items()
    )
    account = f" على حساب {'، '.join(targets['accounts'])}" if targets["accounts"] else ""
    return {"success": True, "summary": f"{verb} {len(ids)} {_BULK_NOUNS[request.entity_type]}{account}: {names}"}


def _bulk_error_text(error: Any) -> str:
    """Meta answers with {"error": {"message": ...}}; the platform with plain text."""
    while isinstance(error, dict):
        error = error.get("error_user_msg") or error.get("message") or error.get("error")
    return str(error or "سبب غير معروف")[:120]


def _bulk_outcome(input_data: FacebookAdBulkActionInput, res: dict[str, Any], targets: dict[str, Any]) -> dict[str, Any]:
    """What really changed on Meta, item by item. Some done and some refused is a partial result, not a failure."""
    results = res.get("results") or []
    names = targets["names"]
    done = [names.get(str(r.get("id")), str(r.get("id"))) for r in results if r.get("success")]
    failed = [
        f"«{names.get(str(r.get('id')), str(r.get('id')))}» ({_bulk_error_text(r.get('error'))})"
        for r in results
        if not r.get("success")
    ]
    total, noun = len(results), _BULK_NOUNS[input_data.entity_type]
    account = f" على حساب {'، '.join(targets['accounts'])}" if targets["accounts"] else ""
    if done:
        message = f"{_BULK_DONE[input_data.action]} {len(done)} من {total} {noun}{account}."
    else:
        message = f"ما اتنفذش على أي {noun}{account}."
    if failed:
        message += f" ما اتنفذش على {len(failed)}: {'، '.join(failed)}."
    if done:
        message += f" اللي اتنفذ: {'، '.join(f'«{name}»' for name in done)}."
    return {
        "success": bool(done),
        "partial": bool(done and failed),
        "action": input_data.action,
        "entity_type": input_data.entity_type,
        "updated_count": len(done),
        "failed_count": len(failed),
        "results": results,
        "audit_logged": True,
        "message": message,
        **({} if done else {"error": message}),
    }


_BULK_NO_ANSWER = (
    "الاتصال اتقطع قبل ما توصل النتيجة، فممكن جزء يكون اتنفذ على فيسبوك وجزء لأ. راجع حالة الحملات الأول قبل أي محاولة تانية."
)


async def facebook_ad_bulk_action(input_data: FacebookAdBulkActionInput) -> dict[str, Any]:
    """Execute bulk pause, resume, or daily budget updates across multiple Meta campaigns/adsets/ads
    of the active ad account in one audited step. REQUIRES MERCHANT APPROVAL.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import BackendAPIError, get_backend_client

    backend = get_backend_client()

    if input_data.action in ("pause", "resume"):
        clean_ids = _clean_ids(input_data.ids)
        if not clean_ids:
            return {"success": False, "error": "يرجى تمرير قائمة معرفات (ids) للحملات أو المجموعات أو الإعلانات المطلوبة."}
        if len(clean_ids) > 50:
            return {"success": False, "error": "الحد الأقصى للتنفيذ الجماعي في خطوة واحدة هو 50 عنصراً."}
        status = "PAUSED" if input_data.action == "pause" else "ACTIVE"
        targets = await check_bulk_targets(company_id, input_data.entity_type, clean_ids)
        if not targets["success"]:
            return targets
        try:
            res = await backend.bulk_update_facebook_ads_status(
                company_id=company_id,
                entity_type=input_data.entity_type,
                ids=clean_ids,
                status=status,
            )
            return {"status": status, **_bulk_outcome(input_data, res, targets)}
        except BackendAPIError as exc:
            logger.error("facebook_ad_bulk_status_failed", error=str(exc))
            return {"success": False, "error": str(exc) if exc.status_code and exc.status_code < 500 else _BULK_NO_ANSWER}
        except Exception as exc:
            logger.error("facebook_ad_bulk_status_failed", error=str(exc))
            return {"success": False, "error": _BULK_NO_ANSWER}

    # action == "update_budget"
    if input_data.entity_type == "ad":
        return {"success": False, "error": "تعديل الميزانية الجماعي متاح على مستوى الحملات (campaign) أو المجموعات (adset) فقط."}

    updates = input_data.budget_updates or []
    if not updates:
        return {"success": False, "error": "يرجى تمرير قائمة budget_updates تحتوي على id و daily_budget لكل عنصر."}
    if len(updates) > 25:
        return {"success": False, "error": "الحد الأقصى لتعديل الميزانيات في خطوة واحدة هو 25 عنصراً."}
    for item in updates:
        if item.daily_budget > 10000:
            return {
                "success": False,
                "error": f"الميزانية اليومية المطلوبة للعنصر {item.id} ({item.daily_budget}) تتجاوز سقف الأمان الأقصى (10,000 ج.م/يوم).",
            }

    targets = await check_bulk_targets(company_id, input_data.entity_type, _clean_ids(u.id for u in updates))
    if not targets["success"]:
        return targets
    try:
        res = await backend.bulk_update_facebook_ads_budget(
            company_id=company_id,
            entity_type=input_data.entity_type,
            items=[{"id": u.id, "dailyBudget": u.daily_budget} for u in updates],
            allow_high_jump=input_data.allow_high_jump,
        )
        return _bulk_outcome(input_data, res, targets)
    except BackendAPIError as exc:
        logger.error("facebook_ad_bulk_budget_failed", error=str(exc))
        return {"success": False, "error": str(exc) if exc.status_code and exc.status_code < 500 else _BULK_NO_ANSWER}
    except Exception as exc:
        logger.error("facebook_ad_bulk_budget_failed", error=str(exc))
        return {"success": False, "error": _BULK_NO_ANSWER}


async def store_profit_analytics(input_data: StoreProfitAnalyticsInput) -> dict[str, Any]:
    """Read real store net profit analytics (revenue, product COGS, shipping cost, net profit & margin)
    for delivered orders over an optional date range.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import get_backend_client

    backend = get_backend_client()
    try:
        res = await backend.get_store_profit_analytics(
            company_id=company_id,
            start_date=input_data.start_date,
            end_date=input_data.end_date,
        )
        if isinstance(res, dict):
            return {"success": True, "data": res.get("data", res)}
        return {"success": False, "error": "استجابة غير متوقعة من خدمة تحليلات الأرباح"}
    except Exception as exc:
        logger.error("store_profit_analytics_failed", error=str(exc))
        return {"success": False, "error": str(exc)}


async def facebook_ad_sync(input_data: FacebookAdSyncInput) -> dict[str, Any]:
    """Trigger immediate Meta Graph API sync for the active or requested ad account:
    pulls live campaigns, ad sets, ads, and last 30 days of daily Insights into MaxP DB.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import get_backend_client

    backend = get_backend_client()
    try:
        res = await backend.sync_facebook_ad_account(
            company_id=company_id,
            ad_account_id=input_data.ad_account_id,
            include_structure=input_data.include_structure,
        )
        if isinstance(res, dict) and res.get("success"):
            meta = res.get("meta") or {}
            insights = meta.get("insights") or {}
            campaigns = res.get("data") or []
            return {
                "success": True,
                "ad_account": meta.get("adAccount"),
                "campaigns_count": len(campaigns) if isinstance(campaigns, list) else 0,
                "ad_sets_count": meta.get("syncedAdSets", 0),
                "ads_count": meta.get("syncedAds", 0),
                "insights_saved": insights.get("saved", 0) if isinstance(insights, dict) else 0,
                "insights_success": bool(insights.get("success")) if isinstance(insights, dict) else False,
                "insights_range": {
                    "since": insights.get("since"),
                    "until": insights.get("until"),
                } if isinstance(insights, dict) else None,
                "warnings": meta.get("structureSyncWarnings") or [],
                "message": res.get("message") or "تمت مزامنة حملات وبيانات أداء الحساب الإعلاني بنجاح من Meta.",
            }
        return {
            "success": False,
            "error": (res or {}).get("error") or "تعذر مزامنة الحساب الإعلاني من Meta",
        }
    except Exception as exc:
        logger.error("facebook_ad_sync_failed", error=str(exc))
        return {"success": False, "error": str(exc)}


async def facebook_ad_connection_health(input_data: FacebookAdConnectionHealthInput) -> dict[str, Any]:
    """Inspect live Meta Ads connection health: token permissions, Business Managers,
    saved vs unsaved remote ad accounts, active account sync freshness, and actionable alerts.
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import get_backend_client

    backend = get_backend_client()
    try:
        res = await backend.get_facebook_ads_connection_health(company_id=company_id)
        if isinstance(res, dict) and res.get("success"):
            return {"success": True, "health": res.get("data") or {}}
        return {
            "success": False,
            "error": (res or {}).get("error") or "تعذر فحص صحة ربط إعلانات Meta",
        }
    except Exception as exc:
        logger.error("facebook_ad_connection_health_failed", error=str(exc))
        return {"success": False, "error": str(exc)}


facebook_ad_sync_tool = FunctionTool(
    name="facebook_ad_sync",
    description=(
        "Immediately backfill and sync live Meta campaigns, ad sets, ads, and last 30 days of Insights "
        "via direct Meta Graph API for the company's active or specified ad account. Use whenever a "
        "newly connected account shows 0 campaigns or stale insights."
    ),
    func=facebook_ad_sync,
    input_model=FacebookAdSyncInput,
    facts=ToolFacts("تحديث بيانات الإعلانات", "light"),
)

facebook_ad_connection_health_tool = FunctionTool(
    name="facebook_ad_connection_health",
    description=(
        "Run a live Meta Ads connection health audit: checks granted/missing OAuth permissions, "
        "Business Managers count, saved vs unsaved remote ad accounts (e.g. inactive/unlinked accounts), "
        "and active account campaign/insights sync freshness with actionable Arabic alerts. READ-ONLY."
    ),
    func=facebook_ad_connection_health,
    input_model=FacebookAdConnectionHealthInput,
    facts=ToolFacts("فحص ربط إعلانات فيسبوك", "read"),
)


facebook_ad_accounts_discover_tool = FunctionTool(
    name="facebook_ad_accounts_discover",
    description=(
        "Fetch ALL remote Meta Ad Accounts (/me/adaccounts) and Business Managers (/me/businesses) "
        "accessible to the company's connected Meta Ads token, showing saved vs unsaved accounts "
        "(e.g. swan-2 / act_...), and optionally inspecting BM or ad-account users and roles. READ-ONLY."
    ),
    func=facebook_ad_accounts_discover,
    input_model=FacebookAdAccountsDiscoverInput,
    facts=ToolFacts("البحث عن حسابات إعلانية", "read"),
)

facebook_ad_account_connect_tool = FunctionTool(
    name="facebook_ad_account_connect",
    description=(
        "Save/link and activate a discovered Meta Ad Account (e.g. act_1655883795917522) into the "
        "company's MaxP workspace with an audit trail. REQUIRES MERCHANT APPROVAL."
    ),
    func=facebook_ad_account_connect,
    input_model=FacebookAdAccountConnectInput,
    facts=ToolFacts("ربط حساب إعلاني", "approval", only=("staff",)),
)

facebook_ad_bulk_action_tool = FunctionTool(
    name="facebook_ad_bulk_action",
    description=(
        "Execute audited bulk ad controls in one step across multiple Meta campaigns, ad sets, or ads: "
        "pause/resume (up to 50) or update daily budgets (up to 25, with ±25% and 10,000 EGP safety guards). "
        "Works on the active ad account only and refuses the whole list otherwise. When 'partial' is true, some "
        "items changed and some did not: report both from 'message'. REQUIRES MERCHANT APPROVAL."
    ),
    func=facebook_ad_bulk_action,
    input_model=FacebookAdBulkActionInput,
    facts=ToolFacts("إجراء جماعي على الإعلانات", "approval", only=("staff",)),
)

class StorefrontPixelInspectInput(BaseModel):
    ad_account_id: str | None = Field(default=None, description="Optional Meta Ad Account ID (e.g. act_1655883795917522) to list its pixels")
    verify_with_meta: bool = Field(default=True, description="Run live Meta Graph API ownership/status test on the active storefront pixel")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class StorefrontPixelConfigureInput(BaseModel):
    pixel_id: str = Field(description="14-18 digit Meta Pixel ID to install and enable on the MaxP storefront")
    pixel_name: str | None = Field(default=None, description="Display name for this pixel (e.g. 'Swan Main Pixel')")
    enable_pixel: bool = Field(default=True, description="Enable Meta Pixel script injection on the storefront")
    set_primary: bool = Field(default=True, description="Set this pixel as the storefront's primary pixel")
    track_page_view: bool = Field(default=True, description="Track PageView events")
    track_view_content: bool = Field(default=True, description="Track ViewContent events")
    track_add_to_cart: bool = Field(default=True, description="Track AddToCart events")
    track_initiate_checkout: bool = Field(default=True, description="Track InitiateCheckout events")
    track_purchase: bool = Field(default=True, description="Track Purchase events")
    track_search: bool | None = Field(default=None, description="Track Search events (defaults to enable_pixel when omitted)")
    enable_capi: bool | None = Field(default=None, description="Optionally toggle Conversions API (CAPI)")
    verify_after_save: bool = Field(default=True, description="Verify pixel with Meta Graph API after saving")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def storefront_pixel_inspect(input_data: StorefrontPixelInspectInput) -> dict[str, Any]:
    """Inspect Meta Pixels installed on the MaxP storefront, compare against Ad Account pixels,
    verify Meta Graph status, and inspect recent 7-day storefront conversion events (PageView/AddToCart/Purchase).
    """
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.tools.backend_client import get_backend_client

    backend = get_backend_client()
    pixels_res: dict[str, Any] = {}
    diag_res: dict[str, Any] = {}
    ad_pixels_res: dict[str, Any] = {}
    meta_test_res: dict[str, Any] | None = None

    try:
        pixels_res = await backend.get_storefront_pixels(company_id)
    except Exception as exc:
        logger.warning("storefront_pixel_inspect_pixels_failed", error=str(exc))

    try:
        diag_res = await backend.get_storefront_pixel_diagnostics(company_id)
    except Exception as exc:
        logger.warning("storefront_pixel_inspect_diag_failed", error=str(exc))

    try:
        ad_pixels_res = await backend.get_facebook_ad_pixels(company_id, ad_account_id=input_data.ad_account_id)
    except Exception as exc:
        logger.warning("storefront_pixel_inspect_ad_pixels_failed", error=str(exc))

    configured_pixels = ((pixels_res.get("data") or {}).get("pixels") or []) if isinstance(pixels_res, dict) else []
    diag_data = (diag_res.get("data") or {}) if isinstance(diag_res, dict) else {}
    pixel_diag = diag_data.get("pixel") or {}
    capi_diag = diag_data.get("capi") or {}
    events_diag = diag_data.get("events") or {}
    ad_account_pixels = (ad_pixels_res.get("data") or []) if isinstance(ad_pixels_res, dict) else []

    if input_data.verify_with_meta and pixel_diag.get("pixelId"):
        try:
            primary_cfg = next((p for p in configured_pixels if p.get("isPrimary")), None) or (
                configured_pixels[0] if configured_pixels else None
            )
            meta_test_res = await backend.test_storefront_pixel(
                company_id,
                pixel_record_id=primary_cfg.get("id") if isinstance(primary_cfg, dict) else None,
            )
        except Exception as exc:
            meta_test_res = {"success": False, "error": str(exc)}

    storefront_url = None
    recent_events: list[dict[str, Any]] = []
    sf = _db_mod.async_session
    if sf:
        try:
            async with sf() as session:
                comp_row = (
                    await session.execute(
                        text('SELECT slug, "customDomain" FROM public.companies WHERE id = :cid LIMIT 1'),
                        {"cid": company_id},
                    )
                ).first()
                if comp_row:
                    if comp_row.customDomain:
                        storefront_url = f"https://{comp_row.customDomain}"
                    elif comp_row.slug:
                        storefront_url = f"https://{comp_row.slug}.maxp.online"

                ev_rows = (
                    await session.execute(
                        text("""
                            SELECT "eventType", COUNT(*)::int AS cnt, MAX("createdAt") AS last_at
                            FROM public.conversion_events
                            WHERE "companyId" = :cid AND "createdAt" >= NOW() - INTERVAL '7 days'
                            GROUP BY "eventType"
                            ORDER BY cnt DESC
                        """),
                        {"cid": company_id},
                    )
                ).fetchall()
                recent_events = [
                    {
                        "event_type": str(r.eventType),
                        "count_7d": int(r.cnt or 0),
                        "last_seen_at": r.last_at.isoformat() if r.last_at else None,
                    }
                    for r in ev_rows
                ]
        except Exception as exc:
            logger.warning("storefront_pixel_inspect_db_failed", error=str(exc))

    installed_id = pixel_diag.get("pixelId")
    ad_pixel_ids = [str(p.get("id")) for p in ad_account_pixels if isinstance(p, dict) and p.get("id")]
    matches_ad_account = bool(installed_id and str(installed_id) in ad_pixel_ids) if ad_pixel_ids else None

    return {
        "success": True,
        "storefront_url": storefront_url,
        "storefront_pixel_id": installed_id,
        "pixel_enabled": bool(pixel_diag.get("configured")),
        "pixel_verified": bool(pixel_diag.get("verified")) or bool((meta_test_res or {}).get("success")),
        "pixel_status": "active" if (meta_test_res or {}).get("success") else pixel_diag.get("status"),
        "capi_configured": bool(capi_diag.get("configured")),
        "capi_status": capi_diag.get("status"),
        "tracked_pixel_events": events_diag.get("pixelEvents") or [],
        "tracked_capi_events": events_diag.get("capiEvents") or [],
        "configured_pixels": configured_pixels,
        "ad_account_pixels": ad_account_pixels,
        "matches_active_ad_account_pixel": matches_ad_account,
        "meta_verification": meta_test_res,
        "recent_conversion_events_7d": recent_events,
    }


async def storefront_pixel_configure(input_data: StorefrontPixelConfigureInput) -> dict[str, Any]:
    """Install or update a Meta Pixel on the MaxP storefront, enable event tracking, and verify with Meta."""
    company_id = input_data.company_id or ""
    pixel_id = str(input_data.pixel_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    if not re.match(r"^\d{14,18}$", pixel_id):
        return {"success": False, "error": "Pixel ID يجب أن يتكون من 14 إلى 18 رقماً"}

    from src.tools.backend_client import get_backend_client

    backend = get_backend_client()
    existing_pixels_res = await backend.get_storefront_pixels(company_id)
    existing_pixels = ((existing_pixels_res.get("data") or {}).get("pixels") or []) if isinstance(existing_pixels_res, dict) else []
    existing_match = next(
        (p for p in existing_pixels if isinstance(p, dict) and str(p.get("pixelId") or "") == pixel_id),
        None,
    )

    effective_track_search = input_data.enable_pixel if input_data.track_search is None else input_data.track_search

    pixel_payload = {
        "pixelId": pixel_id,
        "pixelName": (input_data.pixel_name or (existing_match or {}).get("pixelName") or f"Meta Pixel {pixel_id}").strip(),
        "isActive": input_data.enable_pixel,
        "isPrimary": input_data.set_primary if input_data.enable_pixel else False,
        "trackPageView": input_data.track_page_view if input_data.enable_pixel else False,
        "trackViewContent": input_data.track_view_content if input_data.enable_pixel else False,
        "trackAddToCart": input_data.track_add_to_cart if input_data.enable_pixel else False,
        "trackInitiateCheckout": input_data.track_initiate_checkout if input_data.enable_pixel else False,
        "trackPurchase": input_data.track_purchase if input_data.enable_pixel else False,
        "trackSearch": effective_track_search if input_data.enable_pixel else False,
    }

    if existing_match and existing_match.get("id"):
        saved_res = await backend.update_storefront_pixel(company_id, str(existing_match["id"]), pixel_payload)
        pixel_record_id = str(existing_match["id"])
        operation = "updated"
    else:
        saved_res = await backend.add_storefront_pixel(company_id, pixel_payload)
        pixel_record_id = str(((saved_res.get("data") or {}).get("id")) or "")
        operation = "created"

    settings_payload: dict[str, Any] = {
        "facebookPixelEnabled": input_data.enable_pixel,
        "pixelTrackPageView": pixel_payload["trackPageView"],
        "pixelTrackViewContent": pixel_payload["trackViewContent"],
        "pixelTrackAddToCart": pixel_payload["trackAddToCart"],
        "pixelTrackInitiateCheckout": pixel_payload["trackInitiateCheckout"],
        "pixelTrackPurchase": pixel_payload["trackPurchase"],
        "pixelTrackSearch": pixel_payload["trackSearch"],
    }
    if not input_data.enable_pixel:
        settings_payload["facebookPixelId"] = None
    elif input_data.set_primary:
        settings_payload["facebookPixelId"] = pixel_id
    if input_data.enable_capi is not None:
        settings_payload["facebookConvApiEnabled"] = input_data.enable_capi

    await backend.update_storefront_settings(company_id, settings_payload)

    verify_res = None
    if input_data.verify_after_save and input_data.enable_pixel:
        try:
            verify_res = await backend.test_storefront_pixel(company_id, pixel_record_id or None)
        except Exception as exc:
            verify_res = {"success": False, "error": str(exc)}

    try:
        from src.tools.repositories.audit_repository import log_agent_audit_event
        await log_agent_audit_event(
            company_id=company_id,
            action="STOREFRONT_PIXEL_CONFIGURED",
            description=f"تم {'تحديث' if operation == 'updated' else 'تركيب'} بيكسل ميتا ({pixel_id}) على المتجر وتفعيل التتبع",
            category="TRACKING",
            severity="MEDIUM",
            metadata={
                "tool": "storefront_pixel_configure",
                "pixelId": pixel_id,
                "pixelRecordId": pixel_record_id,
                "operation": operation,
                "enablePixel": input_data.enable_pixel,
                "setPrimary": input_data.set_primary,
                "verified": bool((verify_res or {}).get("success")),
            },
        )
    except Exception:
        pass

    return {
        "success": True,
        "operation": operation,
        "pixel_id": pixel_id,
        "pixel_record_id": pixel_record_id,
        "pixel_enabled": input_data.enable_pixel,
        "is_primary": input_data.set_primary,
        "saved": saved_res,
        "meta_verification": verify_res,
    }


storefront_pixel_inspect_tool = FunctionTool(
    name="storefront_pixel_inspect",
    description=(
        "Inspect the store's installed Meta Pixels, CAPI diagnostics, active Ad Account pixels, "
        "live Meta Graph verification, and recent 7-day storefront events (PageView/AddToCart/Purchase). READ-ONLY."
    ),
    func=storefront_pixel_inspect,
    input_model=StorefrontPixelInspectInput,
    facts=ToolFacts("فحص بيكسل ميتا على المتجر", "light", unlockable=True),
)

storefront_pixel_configure_tool = FunctionTool(
    name="storefront_pixel_configure",
    description=(
        "Install, update, and enable a Meta Pixel ID on the MaxP storefront (PageView, ViewContent, "
        "AddToCart, InitiateCheckout, Purchase) and verify ownership with Meta Graph API. REQUIRES MERCHANT APPROVAL."
    ),
    func=storefront_pixel_configure,
    input_model=StorefrontPixelConfigureInput,
    facts=ToolFacts("تركيب وتفعيل بيكسل ميتا", "approval", only=("staff",)),
)


store_profit_analytics_tool = FunctionTool(
    name="store_profit_analytics",
    description=(
        "Read real store net profit analytics (delivered revenue, product COGS, shipping costs, net profit & margin) "
        "over an optional date range. Pair with orders_campaign_attribution_report for true ROAS/profitability."
    ),
    func=store_profit_analytics,
    input_model=StoreProfitAnalyticsInput,
    facts=ToolFacts("أرباح المتجر", "read"),
)


__all_tools__ = [
    facebook_ad_analyze_product_tool,
    facebook_ad_create_full_draft_tool,
    facebook_ad_update_draft_tool,
    facebook_ad_page_posts_tool,
    facebook_ad_publish_draft_tool,
    facebook_ad_drafts_list_tool,
    facebook_ad_delete_draft_tool,
    facebook_ad_get_decision_tool,
    facebook_ad_daily_insights_tool,
    facebook_ad_record_learned_rule_tool,
    facebook_ad_account_info_tool,
    facebook_ad_accounts_discover_tool,
    facebook_ad_account_connect_tool,
    facebook_ad_sync_tool,
    facebook_ad_connection_health_tool,
    facebook_ad_bulk_action_tool,
    storefront_pixel_inspect_tool,
    storefront_pixel_configure_tool,
    store_profit_analytics_tool,
    orders_campaign_attribution_report_tool,
    facebook_ad_update_status_tool,
    facebook_ad_update_budget_tool,
    facebook_ad_search_targeting_tool,
    facebook_ad_inspect_targeting_tool,
    facebook_ad_schedule_review_tool,
    agency_portfolio_ads_digest_tool,
    agency_execute_client_ad_action_tool,
    agency_get_pending_actions_tool,
    agency_execute_pending_actions_tool,
]



