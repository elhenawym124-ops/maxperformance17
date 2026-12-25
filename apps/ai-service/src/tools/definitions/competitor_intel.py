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

    return {"success": True, "battlecard": res.get("data") or {}}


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


competitor_instagram_inspect_tool = FunctionTool(
    name="competitor_instagram_inspect",
    description=(
        "Inspect a competitor's public Instagram Business/Creator account via Meta's official Business Discovery API: "
        "followers, bio, website, engagement rate, and recent posts/Reels. Works with competitor_id or standalone username."
    ),
    func=competitor_instagram_inspect,
    input_model=CompetitorInstagramInspectInput,
)

competitor_youtube_analyze_tool = FunctionTool(
    name="competitor_youtube_analyze",
    description=(
        "Analyze a competitor's public YouTube channel via YouTube Data API v3: subscribers, views, recent videos, "
        "and audience comment sentiment/pain-point mining. Uses only ~4-6 quota units per call."
    ),
    func=competitor_youtube_analyze,
    input_model=CompetitorYouTubeAnalyzeInput,
)

competitor_scan_tech_tool = FunctionTool(
    name="competitor_scan_tech",
    description=(
        "Scan a tracked competitor's website to detect their marketing & tech stack (Meta Pixel, TikTok Pixel, "
        "Google Analytics/GTM, Shopify/WooCommerce/Salla/Zid, Paymob, Fawry, InstaPay, WhatsApp Chat)."
    ),
    func=competitor_scan_tech,
    input_model=CompetitorScanTechInput,
)

competitor_battlecard_tool = FunctionTool(
    name="competitor_battlecard",
    description=(
        "Get a live sales battlecard for a tracked competitor combining price comparison, product gaps, tech stack, "
        "recent page changes, social stats, and customer sentiment to arm sales teams against price objections."
    ),
    func=competitor_battlecard,
    input_model=CompetitorBattlecardInput,
)

competitor_timeline_tool = FunctionTool(
    name="competitor_timeline",
    description=(
        "View a competitor's unified chronological timeline combining website/price snapshot diffs, ads, "
        "Instagram/YouTube posts, and generated reports."
    ),
    func=competitor_timeline,
    input_model=CompetitorTimelineInput,
)

competitor_ad_creative_analyze_tool = FunctionTool(
    name="competitor_ad_creative_analyze",
    description=(
        "Analyze a competitor's archived/swiped ads (Swipe File) to surface winning candidates (active >= 14 days or "
        "multiple active variants), top Hooks, marketing Angles, CTAs, and landing pages — ready to build counter-ad briefs."
    ),
    func=competitor_ad_creative_analyze,
    input_model=CompetitorAdCreativeAnalyzeInput,
)

competitor_google_maps_check_tool = FunctionTool(
    name="competitor_google_maps_check",
    description=(
        "Check a competitor's Google Maps profile (rating, reviews count, address, phone) and analyze customer pain points "
        "from recent reviews (via official Places API / Serper Maps, or direct Google Maps link when no key is configured)."
    ),
    func=competitor_google_maps_check,
    input_model=CompetitorGoogleMapsCheckInput,
)

__all_tools__ = [
    competitor_instagram_inspect_tool,
    competitor_youtube_analyze_tool,
    competitor_scan_tech_tool,
    competitor_battlecard_tool,
    competitor_timeline_tool,
    competitor_ad_creative_analyze_tool,
    competitor_google_maps_check_tool,
]
