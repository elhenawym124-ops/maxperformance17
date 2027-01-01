"""Multi-channel Competitor Intelligence tools (Instagram Business Discovery, YouTube Data API v3,
Tech Stack Scanner, Live Sales Battlecard, and Unified Competitor Timeline).

Every tool delegates to the authenticated MaxP backend endpoints so tenant isolation,
encrypted BYOK/platform key resolution, and Prisma persistence stay centralized.
"""
from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.definitions.competitor import fit_rows
from src.tools.definitions.competitor_video import extract_competitor_pain_points
from src.tools.facts import ToolFacts


class CompetitorInstagramInspectInput(BaseModel):
    competitor_id: str | None = Field(
        default=None,
        description="Tracked competitor ID (optional if username is provided; saves synced profile/posts when given)",
    )
    username: str | None = Field(
        default=None,
        description="Public Instagram Business/Creator username or profile URL (e.g. 'ischooltech' or 'https://instagram.com/ischooltech')",
    )
    limit: int = Field(default=12, ge=1, le=25, description="Number of recent posts/Reels to inspect (1-25)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorYouTubeAnalyzeInput(BaseModel):
    competitor_id: str | None = Field(
        default=None,
        description="Tracked competitor ID (optional if channel is provided; saves synced profile/videos/sentiment when given)",
    )
    channel: str | None = Field(
        default=None,
        description="YouTube channel URL, @handle, or UC... channel ID",
    )
    max_videos: int = Field(default=10, ge=1, le=20, description="Number of recent videos to analyze (1-20)")
    include_comments: bool = Field(
        default=True,
        description="Fetch top comments from recent videos to mine customer pain points and audience questions",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorScanTechInput(BaseModel):
    competitor_id: str = Field(description="Tracked competitor ID whose website tech stack should be scanned")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorBattlecardInput(BaseModel):
    competitor_id: str = Field(description="Tracked competitor ID to build a live sales battlecard for")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorTimelineInput(BaseModel):
    competitor_id: str = Field(description="Tracked competitor ID to view the unified activity timeline for")
    limit: int = Field(default=25, ge=1, le=60, description="Maximum timeline events to return")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorAdCreativeAnalyzeInput(BaseModel):
    competitor_id: str = Field(
        description="Tracked competitor ID whose saved/swiped ads should be analyzed for winning longevity, Hooks, Angles, and CTAs"
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorGoogleMapsCheckInput(BaseModel):
    competitor_id: str | None = Field(
        default=None,
        description="Tracked competitor ID (optional if query is given; updates Google Business rating summary when given)",
    )
    query: str | None = Field(
        default=None,
        description="Business name to check on Google Maps (e.g. '3C Coding School')",
    )
    location: str | None = Field(
        default=None,
        description="City or country hint (e.g. 'الإسكندرية' or 'مصر')",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorTikTokAdLibrarySearchInput(BaseModel):
    competitor_id: str | None = Field(
        default=None,
        description="Optional tracked competitor ID (when sync=True, saves new/stopped TikTok ads into Swipe File, Timeline, and Alerts)",
    )
    search_terms: str | None = Field(
        default=None,
        description="Competitor brand or advertiser name to search on TikTok Ad Library & Creative Center",
    )
    advertiser_id: str | None = Field(
        default=None,
        description="Optional TikTok advertiser ID",
    )
    country: str = Field(default="EG", description="2-letter country/region code (default 'EG' for Egypt)")
    format: str | None = Field(default=None, description="Optional ad format filter: video | image")
    sync: bool = Field(
        default=False,
        description="When True with competitor_id, sync TikTok ads into CompetitorAd Swipe File + Timeline + Alerts",
    )
    limit: int = Field(default=25, ge=1, le=50, description="Max ads to return (1-50)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CompetitorGoogleAdsTransparencyInput(BaseModel):
    competitor_id: str | None = Field(
        default=None,
        description="Optional tracked competitor ID (auto-uses its domain & name; when sync=True saves into Swipe File, Timeline, and Alerts)",
    )
    search_terms: str | None = Field(
        default=None,
        description="Competitor brand name in Arabic or English (automatically normalized)",
    )
    domain: str | None = Field(
        default=None,
        description="Competitor website domain (e.g. 'brand.com' — highest accuracy on Google Ads Transparency Center)",
    )
    advertiser_id: str | None = Field(
        default=None,
        description="Optional Google Ads Transparency advertiser ID (e.g. AR...)",
    )
    region: str = Field(default="EG", description="2-letter region code (default 'EG' for Egypt)")
    platform: str | None = Field(
        default=None,
        description="Optional Google surface filter: search | youtube | shopping | play | maps",
    )
    ad_format: str | None = Field(
        default=None,
        description="Optional creative format filter: text | image | video",
    )
    sync: bool = Field(
        default=False,
        description="When True with competitor_id, sync Google ads into CompetitorAd Swipe File + Timeline + Alerts",
    )
    limit: int = Field(default=25, ge=1, le=50, description="Max ads to return (1-50)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def competitor_instagram_inspect(input_data: CompetitorInstagramInspectInput) -> dict[str, Any]:
    """Inspect a competitor's public Instagram Business/Creator profile and recent posts via official Business Discovery API."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    if not input_data.competitor_id and not (input_data.username or "").strip():
        return {"success": False, "error": "competitor_id or username is required"}

    body: dict[str, Any] = {"companyId": company_id, "limit": input_data.limit}
    if input_data.competitor_id:
        body["competitorId"] = input_data.competitor_id
    if input_data.username:
        body["username"] = input_data.username.strip()

    try:
        res = await get_backend_client().request_capability(
            "POST", "/api/v1/competitors/social-sync/instagram", json_body=body
        )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "INSTAGRAM_INSPECT_FAILED",
            "message": f"تعذر فحص حساب إنستجرام المنافس: {exc.message}",
        }
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc)[:180],
            "message": f"تعذر الاتصال بخدمة إنستجرام حالياً: {str(exc)[:180]}",
        }

    if isinstance(res.get("posts"), list):
        res["posts"] = fit_rows(res["posts"])
    res["untrusted"] = True
    return res


async def competitor_youtube_analyze(input_data: CompetitorYouTubeAnalyzeInput) -> dict[str, Any]:
    """Analyze a competitor's public YouTube channel, recent videos, and audience comments via official YouTube Data API v3."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    if not input_data.competitor_id and not (input_data.channel or "").strip():
        return {"success": False, "error": "competitor_id or channel is required"}

    body: dict[str, Any] = {
        "companyId": company_id,
        "maxVideos": input_data.max_videos,
        "includeComments": bool(input_data.include_comments),
    }
    if input_data.competitor_id:
        body["competitorId"] = input_data.competitor_id
    if input_data.channel:
        body["channel"] = input_data.channel.strip()

    try:
        res = await get_backend_client().request_capability(
            "POST", "/api/v1/competitors/social-sync/youtube", json_body=body
        )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "YOUTUBE_ANALYZE_FAILED",
            "message": f"تعذر تحليل قناة يوتيوب المنافس: {exc.message}",
        }
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc)[:180],
            "message": f"تعذر الاتصال بخدمة يوتيوب حالياً: {str(exc)[:180]}",
        }

    if isinstance(res.get("videos"), list):
        res["videos"] = fit_rows(res["videos"])
    if isinstance(res.get("sampleComments"), list):
        res["sampleComments"] = fit_rows(res["sampleComments"], 4000)
    res["untrusted"] = True
    return res


async def competitor_scan_tech(input_data: CompetitorScanTechInput) -> dict[str, Any]:
    """Detect marketing pixels, e-commerce platforms, and Egyptian payment/chat stack on a competitor website."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id or not input_data.competitor_id:
        return {"success": False, "error": "company_id and competitor_id are required"}

    try:
        res = await get_backend_client().request_capability(
            "POST",
            f"/api/v1/competitors/{input_data.competitor_id}/scan-tech",
            json_body={"companyId": company_id},
        )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "TECH_SCAN_FAILED",
            "message": f"تعذر فحص تقنيات موقع المنافس: {exc.message}",
        }

    data = res.get("data") or {}
    return {
        "success": True,
        "competitorId": input_data.competitor_id,
        "tech": data.get("tech") or [],
        "scannedAt": data.get("tech_scanned"),
    }


async def competitor_battlecard(input_data: CompetitorBattlecardInput) -> dict[str, Any]:
    """Build a live sales battlecard combining pricing comparison, gaps, tech stack, recent changes, and audience sentiment."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id or not input_data.competitor_id:
        return {"success": False, "error": "company_id and competitor_id are required"}

    try:
        res = await get_backend_client().request_capability(
            "GET",
            f"/api/v1/competitors/{input_data.competitor_id}/battlecard",
            params={"companyId": company_id},
        )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "BATTLECARD_FAILED",
            "message": f"تعذر بناء بطاقة المعركة للمنافس: {exc.message}",
        }

    card = res.get("data") or {}
    if isinstance(card, dict) and not card.get("customerPainPoints"):
        review_texts: list[str] = []
        for field in ("sampleComments", "reviews", "customerReviews", "weaknesses", "complaints"):
            raw_list = card.get(field)
            if isinstance(raw_list, list):
                for entry in raw_list:
                    if isinstance(entry, str):
                        review_texts.append(entry)
                    elif isinstance(entry, dict):
                        txt = entry.get("text") or entry.get("comment") or entry.get("body") or entry.get("snippet")
                        if isinstance(txt, str):
                            review_texts.append(txt)
        pain_points = extract_competitor_pain_points(review_texts)
        if pain_points:
            card = {**card, "customerPainPoints": pain_points}
    return {"success": True, "battlecard": card}


async def competitor_timeline(input_data: CompetitorTimelineInput) -> dict[str, Any]:
    """View a competitor's unified timeline (Panoramata-style): price/page diffs, ads, social posts, and reports."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id or not input_data.competitor_id:
        return {"success": False, "error": "company_id and competitor_id are required"}

    try:
        res = await get_backend_client().request_capability(
            "GET",
            f"/api/v1/competitors/{input_data.competitor_id}/timeline",
            params={"companyId": company_id, "limit": input_data.limit},
        )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "TIMELINE_FAILED",
            "message": f"تعذر جلب الخط الزمني للمنافس: {exc.message}",
        }

    data = res.get("data") or {}
    if isinstance(data.get("events"), list):
        data["events"] = fit_rows(data["events"])
    return {"success": True, **data, "untrusted": True}


async def competitor_ad_creative_analyze(input_data: CompetitorAdCreativeAnalyzeInput) -> dict[str, Any]:
    """Analyze a competitor's Swipe File ads for longevity (Days Active), winning candidates, Hooks, Angles, and CTAs."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id or not input_data.competitor_id:
        return {"success": False, "error": "company_id and competitor_id are required"}

    try:
        res = await get_backend_client().request_capability(
            "GET",
            f"/api/v1/competitors/{input_data.competitor_id}/ads/analyze",
            params={"companyId": company_id},
        )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "AD_CREATIVE_ANALYZE_FAILED",
            "message": f"تعذر تحليل إعلانات المنافس: {exc.message}",
        }

    data = res.get("data") or {}
    if isinstance(data.get("winningAds"), list):
        data["winningAds"] = fit_rows(data["winningAds"])
    return {"success": True, **data, "untrusted": True}


async def competitor_google_maps_check(input_data: CompetitorGoogleMapsCheckInput) -> dict[str, Any]:
    """Check a competitor's Google Maps rating, review count, and ephemeral customer review pain-points."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}
    if not input_data.competitor_id and not (input_data.query or "").strip():
        return {"success": False, "error": "competitor_id or query is required"}

    body: dict[str, Any] = {"companyId": company_id}
    if input_data.competitor_id:
        body["competitorId"] = input_data.competitor_id
    if input_data.query:
        body["query"] = input_data.query.strip()
    if input_data.location:
        body["location"] = input_data.location.strip()

    try:
        res = await get_backend_client().request_capability(
            "POST", "/api/v1/competitors/google-maps/check", json_body=body
        )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "GOOGLE_MAPS_CHECK_FAILED",
            "message": f"تعذر فحص نشاط المنافس على خرائط جوجل: {exc.message}",
        }
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc)[:180],
            "message": f"تعذر الاتصال بخدمة خرائط جوجل حالياً: {str(exc)[:180]}",
        }

    res["untrusted"] = True
    return res


async def competitor_tiktok_ad_library_search(input_data: CompetitorTikTokAdLibrarySearchInput) -> dict[str, Any]:
    """Search or sync competitor ads on TikTok Ad Library & Creative Center (Egypt & global)."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    competitor_id = (input_data.competitor_id or "").strip() or None
    search_terms = (input_data.search_terms or "").strip() or None
    advertiser_id = (input_data.advertiser_id or "").strip() or None
    country = (input_data.country or "EG").strip().upper() or "EG"

    if not competitor_id and not search_terms and not advertiser_id:
        return {"success": False, "error": "competitor_id, search_terms, or advertiser_id is required"}

    try:
        if competitor_id and input_data.sync:
            body: dict[str, Any] = {
                "companyId": company_id,
                "country": country,
                "limit": input_data.limit,
            }
            if search_terms:
                body["searchTerms"] = search_terms
            if advertiser_id:
                body["advertiserId"] = advertiser_id
            if input_data.format:
                body["format"] = input_data.format.strip().lower()
            res = await get_backend_client().request_capability(
                "POST", f"/api/v1/competitors/ads/tiktok-library/sync/{competitor_id}", json_body=body
            )
        else:
            params: dict[str, Any] = {
                "companyId": company_id,
                "country": country,
                "limit": input_data.limit,
            }
            if search_terms:
                params["searchTerms"] = search_terms
            if advertiser_id:
                params["advertiserId"] = advertiser_id
            if input_data.format:
                params["format"] = input_data.format.strip().lower()
            if not search_terms and not advertiser_id and competitor_id:
                res = await get_backend_client().request_capability(
                    "POST", f"/api/v1/competitors/ads/tiktok-library/sync/{competitor_id}", json_body={
                        "companyId": company_id,
                        "country": country,
                        "limit": input_data.limit,
                    }
                )
            else:
                res = await get_backend_client().request_capability(
                    "GET", "/api/v1/competitors/ads/tiktok-library/search", params=params
                )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "TIKTOK_AD_LIBRARY_FAILED",
            "message": f"تعذر الاستعلام عن إعلانات تيك توك للمنافس: {exc.message}",
        }
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc)[:180],
            "message": f"تعذر الاتصال برادار تيك توك حالياً: {str(exc)[:180]}",
        }

    if isinstance(res.get("data"), list):
        res["data"] = fit_rows(res["data"])
    if isinstance(res.get("savedAds"), list):
        res["savedAds"] = fit_rows(res["savedAds"], 4000)
    res["untrusted"] = True
    return res


async def competitor_google_ads_transparency(input_data: CompetitorGoogleAdsTransparencyInput) -> dict[str, Any]:
    """Search or sync competitor ads on Google Ads Transparency Center (Search, Shopping, YouTube, Display)."""
    from src.tools.backend_client import BackendAPIError, get_backend_client

    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    competitor_id = (input_data.competitor_id or "").strip() or None
    search_terms = (input_data.search_terms or "").strip() or None
    domain = (input_data.domain or "").strip() or None
    advertiser_id = (input_data.advertiser_id or "").strip() or None
    region = (input_data.region or "EG").strip().upper() or "EG"

    if not competitor_id and not search_terms and not domain and not advertiser_id:
        return {"success": False, "error": "competitor_id, search_terms, domain, or advertiser_id is required"}

    try:
        if competitor_id and (input_data.sync or (not search_terms and not domain and not advertiser_id)):
            body: dict[str, Any] = {
                "companyId": company_id,
                "region": region,
                "limit": input_data.limit,
            }
            if search_terms:
                body["searchTerms"] = search_terms
            if domain:
                body["domain"] = domain
            if advertiser_id:
                body["advertiserId"] = advertiser_id
            if input_data.platform:
                body["platform"] = input_data.platform.strip().lower()
            if input_data.ad_format:
                body["adFormat"] = input_data.ad_format.strip().lower()
            res = await get_backend_client().request_capability(
                "POST", f"/api/v1/competitors/ads/google-transparency/sync/{competitor_id}", json_body=body
            )
        else:
            params: dict[str, Any] = {
                "companyId": company_id,
                "region": region,
                "limit": input_data.limit,
            }
            if search_terms:
                params["searchTerms"] = search_terms
            if domain:
                params["domain"] = domain
            if advertiser_id:
                params["advertiserId"] = advertiser_id
            if input_data.platform:
                params["platform"] = input_data.platform.strip().lower()
            if input_data.ad_format:
                params["adFormat"] = input_data.ad_format.strip().lower()
            res = await get_backend_client().request_capability(
                "GET", "/api/v1/competitors/ads/google-transparency/search", params=params
            )
    except BackendAPIError as exc:
        return {
            "success": False,
            "error": exc.message or "GOOGLE_ADS_TRANSPARENCY_FAILED",
            "message": f"تعذر الاستعلام عن إعلانات Google Ads Transparency للمنافس: {exc.message}",
        }
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc)[:180],
            "message": f"تعذر الاتصال برادار إعلانات جوجل حالياً: {str(exc)[:180]}",
        }

    if isinstance(res.get("data"), list):
        res["data"] = fit_rows(res["data"])
    if isinstance(res.get("savedAds"), list):
        res["savedAds"] = fit_rows(res["savedAds"], 4000)
    res["untrusted"] = True
    return res


competitor_instagram_inspect_tool = FunctionTool(
    name="competitor_instagram_inspect",
    description=(
        "Inspect a competitor's public Instagram Business/Creator account via Meta's official Business Discovery API: "
        "followers, bio, website, engagement rate, and recent posts/Reels. Works with competitor_id or standalone username."
    ),
    func=competitor_instagram_inspect,
    input_model=CompetitorInstagramInspectInput,
    facts=ToolFacts("تحليل إنستجرام منافس", "light", unlockable=True),
)

competitor_youtube_analyze_tool = FunctionTool(
    name="competitor_youtube_analyze",
    description=(
        "Analyze a competitor's public YouTube channel via YouTube Data API v3: subscribers, views, recent videos, "
        "and audience comment sentiment/pain-point mining. Uses only ~4-6 quota units per call."
    ),
    func=competitor_youtube_analyze,
    input_model=CompetitorYouTubeAnalyzeInput,
    facts=ToolFacts("تحليل يوتيوب وتعليقات منافس", "light", unlockable=True),
)

competitor_scan_tech_tool = FunctionTool(
    name="competitor_scan_tech",
    description=(
        "Scan a tracked competitor's website to detect their marketing & tech stack (Meta Pixel, TikTok Pixel, "
        "Google Analytics/GTM, Shopify/WooCommerce/Salla/Zid, Paymob, Fawry, InstaPay, WhatsApp Chat)."
    ),
    func=competitor_scan_tech,
    input_model=CompetitorScanTechInput,
    facts=ToolFacts("فحص تقنيات موقع منافس", "light", unlockable=True),
)

competitor_battlecard_tool = FunctionTool(
    name="competitor_battlecard",
    description=(
        "Get a live sales battlecard for a tracked competitor combining price comparison, product gaps, tech stack, "
        "recent page changes, social stats, and customer sentiment to arm sales teams against price objections."
    ),
    func=competitor_battlecard,
    input_model=CompetitorBattlecardInput,
    facts=ToolFacts("بطاقة المعركة التنافسية", "read", unlockable=True),
)

competitor_timeline_tool = FunctionTool(
    name="competitor_timeline",
    description=(
        "View a competitor's unified chronological timeline combining website/price snapshot diffs, ads, "
        "Instagram/YouTube posts, and generated reports."
    ),
    func=competitor_timeline,
    input_model=CompetitorTimelineInput,
    facts=ToolFacts("الخط الزمني للمنافس", "read", unlockable=True),
)

competitor_ad_creative_analyze_tool = FunctionTool(
    name="competitor_ad_creative_analyze",
    description=(
        "Analyze a competitor's archived/swiped ads (Swipe File) to surface winning candidates (active >= 14 days or "
        "multiple active variants), top Hooks, marketing Angles, CTAs, and landing pages — ready to build counter-ad briefs."
    ),
    func=competitor_ad_creative_analyze,
    input_model=CompetitorAdCreativeAnalyzeInput,
    facts=ToolFacts("تحليل إعلانات وHooks المنافس", "read", unlockable=True),
)

competitor_google_maps_check_tool = FunctionTool(
    name="competitor_google_maps_check",
    description=(
        "Check a competitor's Google Maps profile (rating, reviews count, address, phone) and analyze customer pain points "
        "from recent reviews (via official Places API / Serper Maps, or direct Google Maps link when no key is configured)."
    ),
    func=competitor_google_maps_check,
    input_model=CompetitorGoogleMapsCheckInput,
    facts=ToolFacts("تقييمات خرائط جوجل للمنافس", "light", unlockable=True),
)

competitor_tiktok_ad_library_search_tool = FunctionTool(
    name="competitor_tiktok_ad_library_search",
    description=(
        "Search or sync a competitor's ads on TikTok Ad Library & TikTok Creative Center for Egypt (country='EG') or other "
        "countries via SearchApi/Apify (BYOK or platform key), or return direct TikTok Ad Library / Creative Center links "
        "plus saved TikTok Swipe File ads and Chrome Clipper instructions when no paid provider key is configured."
    ),
    func=competitor_tiktok_ad_library_search,
    input_model=CompetitorTikTokAdLibrarySearchInput,
    facts=ToolFacts("رادار مكتبة إعلانات تيك توك", "light", unlockable=True),
)

competitor_google_ads_transparency_tool = FunctionTool(
    name="competitor_google_ads_transparency",
    description=(
        "Search or sync a competitor's active ads on Google Ads Transparency Center (Search, Shopping, YouTube, Display) "
        "for Egypt (region='EG') with Arabic/English brand & domain normalization. Uses SearchApi (BYOK or platform key), "
        "or returns direct Google Ads Transparency links plus saved Google ads and Chrome Clipper guidance."
    ),
    func=competitor_google_ads_transparency,
    input_model=CompetitorGoogleAdsTransparencyInput,
    facts=ToolFacts("رادار إعلانات جوجل الشفافة", "light", unlockable=True),
)

__all_tools__ = [
    competitor_instagram_inspect_tool,
    competitor_youtube_analyze_tool,
    competitor_scan_tech_tool,
    competitor_battlecard_tool,
    competitor_timeline_tool,
    competitor_ad_creative_analyze_tool,
    competitor_google_maps_check_tool,
    competitor_tiktok_ad_library_search_tool,
    competitor_google_ads_transparency_tool,
]
