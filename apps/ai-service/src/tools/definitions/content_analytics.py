"""Content & Publishing tools (/publishing).

Read & approval-gated write tools for the Content Results Analysis Agent (`CONTENT_ANALYST`),
`MARKETING`, `MEDIA_BUYER`, `SUPER_ORCHESTRATOR`, and `EXECUTIVE_ASSISTANT`:
  - `content_analytics_overview`: cross-platform organic summary, format & timing insights, publishing ops
  - `content_top_posts`: top & bottom performing posts ranked by engagement / views / reach / likes / comments
  - `content_post_detail`: deep metrics & recent comments for a specific post or external post ID
  - `content_automation_performance`: Comment-to-DM automation rules & delivery breakdown
  - `content_publishing_readiness`: connected channels, tokens & publishing readiness diagnostics
  - `content_publish_post`: approval-gated immediate or draft multi-channel organic post/reel/video publish
  - `content_schedule_post`: approval-gated scheduled multi-channel organic post/reel/video publish
"""

from __future__ import annotations

from datetime import datetime, timezone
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

# ── 6 & 7. Approval-Gated Organic Multi-Channel Publishing & Scheduling ───────
_SUPPORTED_PUBLISH_PLATFORMS = {"FACEBOOK", "INSTAGRAM", "YOUTUBE", "TIKTOK", "TELEGRAM", "WHATSAPP"}


class SocialPublishTargetItem(BaseModel):
    platform: Literal["FACEBOOK", "INSTAGRAM", "YOUTUBE", "TIKTOK", "TELEGRAM", "WHATSAPP"] = Field(
        description="Target platform (FACEBOOK, INSTAGRAM, YOUTUBE, TIKTOK, TELEGRAM, WHATSAPP)."
    )
    ref: str = Field(description="Connected target ID/ref from content_publishing_readiness (e.g. Facebook Page ID or IG Account ID).")
    name: str | None = Field(default=None, description="Optional display name of the target page/account.")


class ContentPublishPostInput(BaseModel):
    body: str = Field(default="", description="Caption / post text to publish across selected channels.")
    media_urls: list[str] = Field(
        default_factory=list,
        description="List of public image or video URLs (for photo posts, carousels, reels, or YouTube videos).",
    )
    link_url: str | None = Field(default=None, description="Optional link URL to attach (supported on Facebook/Telegram/WhatsApp).")
    targets: list[SocialPublishTargetItem] = Field(
        default_factory=list,
        description="Explicit target accounts [{platform, ref, name}]. If omitted, pass platforms to auto-resolve connected targets.",
    )
    platforms: list[str] = Field(
        default_factory=list,
        description="Convenience list of platforms (e.g. ['FACEBOOK', 'INSTAGRAM']) to auto-resolve connected publishing targets when targets is omitted.",
    )
    as_draft: bool = Field(
        default=False,
        description="If true, saves as DRAFT in /publishing without dispatching immediately.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ContentSchedulePostInput(BaseModel):
    body: str = Field(default="", description="Caption / post text to schedule across selected channels.")
    scheduled_at: str = Field(
        ...,
        description="Future publish timestamp in ISO-8601 format (e.g. '2027-01-05T18:00:00+02:00').",
    )
    media_urls: list[str] = Field(
        default_factory=list,
        description="List of public image or video URLs (for photo posts, carousels, reels, or YouTube videos).",
    )
    link_url: str | None = Field(default=None, description="Optional link URL to attach.")
    targets: list[SocialPublishTargetItem] = Field(
        default_factory=list,
        description="Explicit target accounts [{platform, ref, name}]. If omitted, pass platforms to auto-resolve connected targets.",
    )
    platforms: list[str] = Field(
        default_factory=list,
        description="Convenience list of platforms (e.g. ['FACEBOOK', 'INSTAGRAM']) to auto-resolve connected publishing targets when targets is omitted.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def _resolve_publish_targets(
    client: Any,
    company_id: str,
    explicit_targets: list[SocialPublishTargetItem],
    platforms: list[str],
) -> tuple[list[dict[str, Any]], list[str]]:
    """Build normalized target payload; auto-resolves connected targets when only platform names are given."""
    resolved: list[dict[str, Any]] = []
    missing_platforms: list[str] = []

    if explicit_targets:
        for t in explicit_targets:
            plat = str(t.platform).strip().upper()
            ref = str(t.ref).strip()
            if plat in _SUPPORTED_PUBLISH_PLATFORMS and ref:
                item: dict[str, Any] = {"platform": plat, "ref": ref}
                if t.name:
                    item["name"] = str(t.name).strip()
                resolved.append(item)
        return resolved, missing_platforms

    requested_platforms = [
        str(p).strip().upper()
        for p in (platforms or [])
        if str(p).strip().upper() in _SUPPORTED_PUBLISH_PLATFORMS
    ]
    if not requested_platforms:
        return [], []

    targets_res = await client._request(
        "GET",
        "/api/v1/social-publishing/targets",
        params={"companyId": company_id},
    )
    blocks = targets_res.get("data") if isinstance(targets_res, dict) else targets_res
    by_platform: dict[str, list[dict[str, Any]]] = {}
    if isinstance(blocks, list):
        for block in blocks:
            if not isinstance(block, dict):
                continue
            plat = str(block.get("platform") or "").strip().upper()
            items = block.get("targets") if isinstance(block.get("targets"), list) else []
            if plat:
                by_platform[plat] = [x for x in items if isinstance(x, dict)]

    for plat in dict.fromkeys(requested_platforms):
        plat_targets = by_platform.get(plat) or []
        if not plat_targets:
            missing_platforms.append(plat)
            continue
        first = plat_targets[0]
        ref = str(first.get("ref") or first.get("id") or first.get("targetRef") or "").strip()
        if not ref:
            missing_platforms.append(plat)
            continue
        item = {"platform": plat, "ref": ref}
        if first.get("name"):
            item["name"] = str(first["name"]).strip()
        resolved.append(item)

    return resolved, missing_platforms


async def _submit_social_post(
    *,
    company_id: str,
    body: str,
    media_urls: list[str],
    link_url: str | None,
    explicit_targets: list[SocialPublishTargetItem],
    platforms: list[str],
    scheduled_at: str | None = None,
    as_draft: bool = False,
) -> dict[str, Any]:
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    text_body = (body or "").strip()
    clean_media = [str(u).strip() for u in (media_urls or []) if str(u).strip()]
    if not text_body and not clean_media:
        return {"success": False, "error": "اكتب نص المنشور أو أضف رابط صورة/فيديو واحدة على الأقل."}

    if scheduled_at is not None:
        raw_sched = str(scheduled_at).strip()
        try:
            parsed_dt = datetime.fromisoformat(raw_sched.replace("Z", "+00:00"))
        except ValueError:
            return {"success": False, "error": "صيغة موعد الجدولة غير صالحة — استخدم صيغة ISO-8601 مثل 2027-01-05T18:00:00+02:00"}
        now_utc = datetime.now(timezone.utc)
        if parsed_dt.tzinfo is None:
            parsed_dt = parsed_dt.replace(tzinfo=timezone.utc)
        if parsed_dt <= now_utc:
            return {"success": False, "error": "موعد الجدولة يجب أن يكون في المستقبل."}

    client = get_backend_client()
    try:
        resolved_targets, missing_platforms = await _resolve_publish_targets(
            client, company_id, explicit_targets, platforms
        )
    except Exception as exc:
        logger.error("social_publish_targets_resolve_failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": f"تعذر جلب قنوات النشر المتصلة: {exc}"}

    if not resolved_targets:
        if missing_platforms:
            return {
                "success": False,
                "code": "MISSING_CONNECTED_TARGETS",
                "missing_platforms": missing_platforms,
                "error": (
                    f"لا توجد قنوات نشر مربوطة حالياً للمنصات المطلوبة: {', '.join(missing_platforms)}. "
                    "افحص الجاهزية عبر content_publishing_readiness أو اربط القناة أولاً من إعدادات النشر."
                ),
            }
        return {"success": False, "error": "حدد وجهة نشر واحدة على الأقل عبر targets أو platforms (مثل ['FACEBOOK', 'INSTAGRAM'])."}

    payload: dict[str, Any] = {
        "body": text_body,
        "mediaUrls": clean_media,
        "targets": resolved_targets,
    }
    if link_url and str(link_url).strip():
        payload["linkUrl"] = str(link_url).strip()
    if scheduled_at:
        payload["scheduledAt"] = str(scheduled_at).strip()
    if as_draft:
        payload["status"] = "DRAFT"

    try:
        res = await client._request(
            "POST",
            "/api/v1/social-publishing/posts",
            json_body=payload,
            params={"companyId": company_id},
            headers={"x-company-id": company_id},
        )
        post = _unwrap_data(res)
        return {
            "success": True,
            "post_id": post.get("id"),
            "status": post.get("status"),
            "scheduled_at": post.get("scheduledAt"),
            "targets": post.get("targets") if isinstance(post.get("targets"), list) else resolved_targets,
            "skipped_unconnected_platforms": missing_platforms,
            "message": (
                "تم حفظ المنشور كمسودة في وحدة النشر."
                if as_draft
                else (
                    f"تمت جدولة المنشور بنجاح للموعد {post.get('scheduledAt') or scheduled_at}."
                    if scheduled_at
                    else "تم إرسال المنشور للنشر الفوري على القنوات المحددة."
                )
            ),
        }
    except Exception as exc:
        logger.error("social_publish_post_failed", company_id=company_id, error=str(exc))
        return {
            "success": False,
            "error": str(exc),
            "message": f"تعذر إنشاء/نشر المنشور الاجتماعي: {exc}",
        }


async def content_publish_post(input_data: ContentPublishPostInput) -> dict[str, Any]:
    """Publish (or save as draft) a single organic post/reel/video across one or more connected social channels (Facebook, Instagram, YouTube, TikTok, etc.). REQUIRES OWNER/MANAGER APPROVAL."""
    return await _submit_social_post(
        company_id=(input_data.company_id or "").strip(),
        body=input_data.body,
        media_urls=input_data.media_urls,
        link_url=input_data.link_url,
        explicit_targets=input_data.targets,
        platforms=input_data.platforms,
        scheduled_at=None,
        as_draft=input_data.as_draft,
    )


async def content_schedule_post(input_data: ContentSchedulePostInput) -> dict[str, Any]:
    """Schedule a single organic post/reel/video across one or more connected social channels for a future ISO timestamp. REQUIRES OWNER/MANAGER APPROVAL."""
    return await _submit_social_post(
        company_id=(input_data.company_id or "").strip(),
        body=input_data.body,
        media_urls=input_data.media_urls,
        link_url=input_data.link_url,
        explicit_targets=input_data.targets,
        platforms=input_data.platforms,
        scheduled_at=input_data.scheduled_at,
        as_draft=False,
    )


content_publish_post_tool = FunctionTool(
    name="content_publish_post",
    description=(
        "Publish (or save as draft) a single organic post, photo, reel, or video across one or more connected "
        "social publishing channels (Facebook, Instagram, YouTube, TikTok, Telegram, WhatsApp) in one step. "
        "REQUIRES MANDATORY OWNER/MANAGER APPROVAL for every publish."
    ),
    func=content_publish_post,
    input_model=ContentPublishPostInput,
    facts=ToolFacts("نشر منشور اجتماعي", "approval", always_ask=True),
)

content_schedule_post_tool = FunctionTool(
    name="content_schedule_post",
    description=(
        "Schedule a single organic post, photo, reel, or video for a future ISO-8601 timestamp across one or "
        "more connected social publishing channels (Facebook, Instagram, YouTube, TikTok, Telegram, WhatsApp). "
        "REQUIRES MANDATORY OWNER/MANAGER APPROVAL."
    ),
    func=content_schedule_post,
    input_model=ContentSchedulePostInput,
    facts=ToolFacts("جدولة منشور اجتماعي", "approval", always_ask=True),
)

__all_tools__ = [
    content_analytics_overview_tool,
    content_top_posts_tool,
    content_post_detail_tool,
    content_automation_performance_tool,
    content_publishing_readiness_tool,
    content_publish_post_tool,
    content_schedule_post_tool,
]
