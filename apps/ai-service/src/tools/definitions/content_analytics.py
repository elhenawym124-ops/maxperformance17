"""Content & Publishing Results Analytics tools (/publishing).

Read-only tools for the Content Results Analysis Agent (`CONTENT_ANALYST`),
`MARKETING`, `MEDIA_BUYER`, and `EXECUTIVE_ASSISTANT`:
  - `content_analytics_overview`: cross-platform organic summary, format & timing insights, publishing ops
  - `content_top_posts`: top & bottom performing posts ranked by engagement / views / reach / likes / comments
  - `content_post_detail`: deep metrics & recent comments for a specific post or external post ID
  - `content_automation_performance`: Comment-to-DM automation rules & delivery breakdown
  - `content_publishing_readiness`: connected channels, tokens & publishing readiness diagnostics
"""

from __future__ import annotations

from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import get_backend_client
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)


def _unwrap_data(res: Any) -> dict[str, Any]:
    if not isinstance(res, dict):
        return {}
    inner = res.get("data")
    if isinstance(inner, dict):
        return inner
    return res


def _safe_int(value: Any, default: int, min_val: int, max_val: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return max(min_val, min(max_val, parsed))


# ── 1. Cross-Platform Content Overview ────────────────────────────────────────
class ContentAnalyticsOverviewInput(BaseModel):
    days: int = Field(
        default=30,
        description="Number of days to analyze (1 to 90, default 30).",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def content_analytics_overview(input_data: ContentAnalyticsOverviewInput) -> dict[str, Any]:
    """Get unified content performance overview across Facebook, Instagram, YouTube, TikTok, publishing ops, formats, timing, and automations."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    days = _safe_int(input_data.days, 30, 1, 90)
    client = get_backend_client()
    try:
        res = await client._request(
            "GET",
            "/api/v1/social-publishing/analytics/overview",
            params={"companyId": company_id, "days": days},
        )
        data = _unwrap_data(res)
        return {
            "success": True,
            "days": days,
            "overview": data,
        }
    except Exception as exc:
        logger.error("content_analytics_overview_failed", company_id=company_id, error=str(exc))
        return {
            "success": False,
            "error": str(exc),
            "message": f"تعذر جلب ملخص تحليلات المحتوى: {exc}",
        }


# ── 2. Top & Bottom Performing Content ────────────────────────────────────────
class ContentTopPostsInput(BaseModel):
    days: int = Field(default=30, description="Lookback window in days (1 to 90, default 30).")
    platform: Literal["ALL", "FACEBOOK", "INSTAGRAM", "YOUTUBE", "TIKTOK"] = Field(
        default="ALL",
        description="Filter by platform: ALL, FACEBOOK, INSTAGRAM, YOUTUBE, or TIKTOK.",
    )
    sort_by: Literal["engagement", "views", "reach", "likes", "comments", "recent"] = Field(
        default="engagement",
        description="Ranking metric: engagement (total interactions), views, reach, likes, comments, or recent.",
    )
    limit: int = Field(default=15, description="Max posts to return (1 to 50, default 15).")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def content_top_posts(input_data: ContentTopPostsInput) -> dict[str, Any]:
    """Rank top and bottom performing organic posts across social platforms by engagement, views, reach, likes, or comments."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    days = _safe_int(input_data.days, 30, 1, 90)
    limit = _safe_int(input_data.limit, 15, 1, 50)
    platform = str(input_data.platform or "ALL").upper()
    sort_by = str(input_data.sort_by or "engagement").lower()

    client = get_backend_client()
    try:
        res = await client._request(
            "GET",
            "/api/v1/social-publishing/analytics/posts",
            params={
                "companyId": company_id,
                "days": days,
                "platform": platform,
                "sortBy": sort_by,
                "limit": limit,
            },
        )
        data = _unwrap_data(res)
        return {
            "success": True,
            "filter": data.get("filter") or {"days": days, "platform": platform, "sortBy": sort_by, "limit": limit},
            "totalFound": data.get("totalFound", 0),
            "posts": data.get("posts") if isinstance(data.get("posts"), list) else [],
            "bottomPosts": data.get("bottomPosts") if isinstance(data.get("bottomPosts"), list) else [],
            "platformStatus": data.get("platformStatus") or {},
        }
    except Exception as exc:
        logger.error("content_top_posts_failed", company_id=company_id, error=str(exc))
        return {
            "success": False,
            "error": str(exc),
            "message": f"تعذر جلب ترتيب أداء المنشورات: {exc}",
        }


# ── 3. Deep Post Detail & Audience Comments ───────────────────────────────────
class ContentPostDetailInput(BaseModel):
    post_id: str | None = Field(
        default=None,
        description="Internal SocialPost ID from /publishing (preferred when analyzing a post created in MaxP).",
    )
    platform: Literal["FACEBOOK", "INSTAGRAM", "YOUTUBE", "TIKTOK"] | None = Field(
        default=None,
        description="Platform name when inspecting an external post ID directly.",
    )
    external_id: str | None = Field(
        default=None,
        description="External platform post/media/video ID (used together with platform if post_id is not given).",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def content_post_detail(input_data: ContentPostDetailInput) -> dict[str, Any]:
    """Inspect live metrics and recent audience comments for a single /publishing post or external platform post."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    post_id = (input_data.post_id or "").strip() or None
    platform = str(input_data.platform).upper() if input_data.platform else None
    external_id = (input_data.external_id or "").strip() or None

    if not post_id and not (platform and external_id):
        return {
            "success": False,
            "error": "Provide either post_id or both platform and external_id.",
        }

    params: dict[str, Any] = {"companyId": company_id}
    if post_id:
        params["postId"] = post_id
    if platform:
        params["platform"] = platform
    if external_id:
        params["externalId"] = external_id

    client = get_backend_client()
    try:
        res = await client._request(
            "GET",
            "/api/v1/social-publishing/analytics/post-detail",
            params=params,
        )
        data = _unwrap_data(res)
        return {
            "success": True,
            "post": data.get("post"),
            "targets": data.get("targets") if isinstance(data.get("targets"), list) else [],
        }
    except Exception as exc:
        logger.error("content_post_detail_failed", company_id=company_id, error=str(exc))
        return {
            "success": False,
            "error": str(exc),
            "message": f"تعذر جلب تفاصيل أداء المنشور: {exc}",
        }


# ── 4. Social Interactions Automation Analytics ───────────────────────────────
class ContentAutomationPerformanceInput(BaseModel):
    days: int = Field(default=30, description="Lookback window in days (1 to 90, default 30).")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def content_automation_performance(
    input_data: ContentAutomationPerformanceInput,
) -> dict[str, Any]:
    """Analyze Comment-to-Reply and Comment-to-DM automation rules, delivery rate, top triggered keywords, and opt-outs."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    days = _safe_int(input_data.days, 30, 1, 90)
    client = get_backend_client()
    try:
        res = await client._request(
            "GET",
            "/api/v1/social-publishing/analytics/automations",
            params={"companyId": company_id, "days": days},
        )
        data = _unwrap_data(res)
        return {
            "success": True,
            "days": days,
            "summary": data.get("summary") or {},
            "rules": data.get("rules") if isinstance(data.get("rules"), list) else [],
            "topKeywords": data.get("topKeywords") if isinstance(data.get("topKeywords"), list) else [],
            "topSkipOrFailReasons": (
                data.get("topSkipOrFailReasons") if isinstance(data.get("topSkipOrFailReasons"), list) else []
            ),
        }
    except Exception as exc:
        logger.error("content_automation_performance_failed", company_id=company_id, error=str(exc))
        return {
            "success": False,
            "error": str(exc),
            "message": f"تعذر جلب تحليلات أتمتة التفاعل: {exc}",
        }


# ── 5. Publishing Channels & Readiness Diagnostics ────────────────────────────
class ContentPublishingReadinessInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


# An oversized result reaches the model cut to its beginning, so one platform with
# hundreds of pages hid every platform after it. ``readiness`` already names every
# connected account; past this many, ``targets`` lists a sample and the total.
_TARGETS_PER_PLATFORM = 20


def _sample_targets(block: Any) -> Any:
    listed = block.get("targets") if isinstance(block, dict) else None
    if not isinstance(listed, list) or len(listed) <= _TARGETS_PER_PLATFORM:
        return block
    return {**block, "total": len(listed), "targets": listed[:_TARGETS_PER_PLATFORM]}


async def content_publishing_readiness(
    input_data: ContentPublishingReadinessInput,
) -> dict[str, Any]:
    """Check which social platforms (Facebook, Instagram, TikTok, YouTube, Telegram, WhatsApp) are connected and ready, or missing permissions/tokens."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    client = get_backend_client()
    params = {"companyId": company_id}
    try:
        readiness_res = await client._request("GET", "/api/v1/social-publishing/readiness", params=params)
        targets_res = await client._request("GET", "/api/v1/social-publishing/targets", params=params)
        readiness = readiness_res.get("data") if isinstance(readiness_res, dict) else readiness_res
        targets = targets_res.get("data") if isinstance(targets_res, dict) else targets_res
        return {
            "success": True,
            "readiness": readiness if isinstance(readiness, (dict, list)) else [],
            "targets": [_sample_targets(block) for block in targets] if isinstance(targets, list) else [],
        }
    except Exception as exc:
        logger.error("content_publishing_readiness_failed", company_id=company_id, error=str(exc))
        return {
            "success": False,
            "error": str(exc),
            "message": f"تعذر فحص جاهزية قنوات النشر: {exc}",
        }


# ── FunctionTool Instances ────────────────────────────────────────────────────
content_analytics_overview_tool = FunctionTool(
    name="content_analytics_overview",
    description=(
        "Get unified organic content and publishing performance overview across Facebook, Instagram, YouTube, "
        "and TikTok: publishing success rates, reach/impressions/views/likes/comments/shares/saves, "
        "format comparison (VIDEO vs IMAGE vs CAROUSEL vs TEXT), best posting days/hours, and automation summary."
    ),
    func=content_analytics_overview,
    input_model=ContentAnalyticsOverviewInput,
    facts=ToolFacts("ملخص نتائج المحتوى", "read", unlockable=True),
)

content_top_posts_tool = FunctionTool(
    name="content_top_posts",
    description=(
        "List top and bottom performing organic posts across Facebook, Instagram, YouTube, and TikTok, "
        "ranked by engagement, views, reach, likes, comments, or recency."
    ),
    func=content_top_posts,
    input_model=ContentTopPostsInput,
    facts=ToolFacts("أعلى وأضعف المنشورات", "read", unlockable=True),
)

content_post_detail_tool = FunctionTool(
    name="content_post_detail",
    description=(
        "Inspect detailed live performance metrics and recent audience comments for a single /publishing post "
        "(by post_id) or external platform post (by platform + external_id) to analyze feedback and sentiment."
    ),
    func=content_post_detail,
    input_model=ContentPostDetailInput,
    facts=ToolFacts("تفاصيل منشور", "read", unlockable=True),
)

content_automation_performance_tool = FunctionTool(
    name="content_automation_performance",
    description=(
        "Analyze Comment-to-Reply and Comment-to-DM social interaction automation rules: SENT/SKIPPED/FAILED counts, "
        "delivery rate, top triggered keywords, skip/fail reasons, and opt-outs."
    ),
    func=content_automation_performance,
    input_model=ContentAutomationPerformanceInput,
    facts=ToolFacts("أداء الرد على التعليقات", "read", unlockable=True),
)

content_publishing_readiness_tool = FunctionTool(
    name="content_publishing_readiness",
    description=(
        "Inspect connected social publishing channels (Facebook, Instagram, TikTok, YouTube, Telegram, WhatsApp), "
        "their readiness status, and any missing OAuth tokens or permissions."
    ),
    func=content_publishing_readiness,
    input_model=ContentPublishingReadinessInput,
    facts=ToolFacts("جاهزية قنوات النشر", "read", unlockable=True),
)

__all_tools__ = [
    content_analytics_overview_tool,
    content_top_posts_tool,
    content_post_detail_tool,
    content_automation_performance_tool,
    content_publishing_readiness_tool,
]
