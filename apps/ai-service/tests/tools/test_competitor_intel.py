"""Tests for Phase 1 multi-channel competitor intelligence tools (Instagram, YouTube, Tech Stack, Battlecard, Timeline)."""
from __future__ import annotations

import pytest

from src.tools.definitions.competitor_intel import (
    CompetitorAdCreativeAnalyzeInput,
    CompetitorBattlecardInput,
    CompetitorGoogleMapsCheckInput,
    CompetitorInstagramInspectInput,
    CompetitorScanTechInput,
    CompetitorTimelineInput,
    CompetitorYouTubeAnalyzeInput,
    competitor_ad_creative_analyze,
    competitor_battlecard,
    competitor_google_maps_check,
    competitor_instagram_inspect,
    competitor_scan_tech,
    competitor_timeline,
    competitor_youtube_analyze,
)
from src.tools.registry import ADVANCED_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool


def test_phase1_intel_tools_are_registered_as_read_tools():
    expected = [
        "competitor_instagram_inspect",
        "competitor_youtube_analyze",
        "competitor_scan_tech",
        "competitor_battlecard",
        "competitor_timeline",
        "competitor_ad_creative_analyze",
        "competitor_google_maps_check",
    ]
    for name in expected:
        assert get_tool(name) is not None, f"{name} not registered"
        assert name in ADVANCED_TOOL_NAMES
        assert name not in WRITE_TOOL_NAMES


@pytest.mark.asyncio
async def test_competitor_instagram_and_youtube_tools_delegate_to_backend(monkeypatch):
    calls: list[tuple] = []

    class _FakeClient:
        async def request_capability(self, method, path, params=None, json_body=None):
            calls.append((method, path, params, json_body))
            if path.endswith("/social-sync/instagram"):
                return {
                    "success": True,
                    "status": "SYNCED",
                    "source": "instagram_business_discovery",
                    "profile": {"username": "ischooltech", "followersCount": 42000, "engagementRate": 3.4},
                    "posts": [{"postId": "ig1", "caption": "تعلم البرمجة", "likesCount": 500}],
                }
            if path.endswith("/social-sync/youtube"):
                return {
                    "success": True,
                    "status": "SYNCED",
                    "source": "youtube_data_api_v3 (company_byok)",
                    "channel": {"title": "iSchool", "subscribersCount": 15000},
                    "videos": [{"videoId": "v1", "title": "Python Kids", "viewsCount": 9000}],
                    "commentInsights": {"totalAnalyzed": 12, "painPointSamples": ["السعر غالي شوية"]},
                    "sampleComments": [{"text": "بكام الكورس؟", "likes": 4}],
                }
            if path.endswith("/scan-tech"):
                return {"success": True, "data": {"tech": ["Next.js", "Meta Pixel", "Paymob", "WhatsApp Chat"], "tech_scanned": "2026-12-25"}}
            if path.endswith("/battlecard"):
                return {"success": True, "data": {"competitor": {"name": "3C"}, "techStack": ["Meta Pixel"], "metrics": {"theirProducts": 12}}}
            if path.endswith("/timeline"):
                return {"success": True, "data": {"competitorId": "c1", "totalEvents": 1, "events": [{"type": "PAGE_CHANGE", "title": "سعر تغير"}]}}
            if path.endswith("/ads/analyze"):
                return {
                    "success": True,
                    "data": {
                        "competitorId": "c1",
                        "totalAds": 3,
                        "winningCandidatesCount": 1,
                        "dominantAngle": "free_trial_lead",
                        "winningAds": [{"id": "ad1", "hook": "احجز حصة مجانية", "daysActive": 21}],
                    },
                }
            if path.endswith("/google-maps/check"):
                return {
                    "success": True,
                    "status": "GOOGLE_MAPS_KEY_REQUIRED",
                    "googleMapsSearchUrl": "https://www.google.com/maps/search/?api=1&query=3C",
                }
            raise AssertionError(f"Unexpected call: {method} {path}")

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeClient())

    ig = await competitor_instagram_inspect(CompetitorInstagramInspectInput(company_id="mine", username="ischooltech"))
    assert ig["success"] is True and ig["profile"]["followersCount"] == 42000 and ig["untrusted"] is True

    yt = await competitor_youtube_analyze(CompetitorYouTubeAnalyzeInput(company_id="mine", channel="@ischool"))
    assert yt["success"] is True and yt["channel"]["subscribersCount"] == 15000
    assert yt["commentInsights"]["painPointSamples"] == ["السعر غالي شوية"]

    tech = await competitor_scan_tech(CompetitorScanTechInput(company_id="mine", competitor_id="c1"))
    assert tech["success"] is True and "Paymob" in tech["tech"] and "Meta Pixel" in tech["tech"]

    bc = await competitor_battlecard(CompetitorBattlecardInput(company_id="mine", competitor_id="c1"))
    assert bc["success"] is True and bc["battlecard"]["competitor"]["name"] == "3C"

    tl = await competitor_timeline(CompetitorTimelineInput(company_id="mine", competitor_id="c1"))
    assert tl["success"] is True and tl["totalEvents"] == 1 and tl["events"][0]["type"] == "PAGE_CHANGE"

    ad_ana = await competitor_ad_creative_analyze(CompetitorAdCreativeAnalyzeInput(company_id="mine", competitor_id="c1"))
    assert ad_ana["success"] is True and ad_ana["winningCandidatesCount"] == 1
    assert ad_ana["dominantAngle"] == "free_trial_lead"

    gm = await competitor_google_maps_check(CompetitorGoogleMapsCheckInput(company_id="mine", query="3C Coding", location="الإسكندرية"))
    assert gm["success"] is True and gm["status"] == "GOOGLE_MAPS_KEY_REQUIRED"
    assert "google.com/maps/search" in gm["googleMapsSearchUrl"]
