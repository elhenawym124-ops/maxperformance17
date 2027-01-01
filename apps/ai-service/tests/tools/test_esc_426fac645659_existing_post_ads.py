"""Regression tests for esc_426fac645659: EXISTING_POST boosting, page posts tool, and messaging objective."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.tools.definitions import facebook_ads as fb_def


@pytest.mark.asyncio
async def test_facebook_ad_page_posts_resolves_page_and_filters_query(monkeypatch):
    class _Res:
        def first(self):
            return SimpleNamespace(pageId="1326374173892679")

    class _Sess:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def execute(self, sql, params=None):
            return _Res()

    monkeypatch.setattr(fb_def._db_mod, "async_session", lambda: _Sess())

    posts_mock = AsyncMock(
        return_value={
            "success": True,
            "posts": [
                {
                    "id": "1326374173892679_999111",
                    "objectStoryId": "1326374173892679_999111",
                    "message": "27 ديسمبر — قصة أسنان الأطفال مع دكتور أحمد",
                    "createdTime": "2026-12-27T18:00:00+0000",
                    "pictureUrl": "https://cdn.example/thumb1.jpg",
                    "permalinkUrl": "https://facebook.com/reel/999111",
                    "sharesCount": 4,
                    "mediaType": "reel",
                    "videoId": "888777",
                    "videoUrl": "https://video.example/reel.mp4",
                },
                {
                    "id": "1326374173892679_111222",
                    "objectStoryId": "1326374173892679_111222",
                    "message": "بوست آخر عن العناية بالبشرة",
                    "createdTime": "2026-12-20T12:00:00+0000",
                    "mediaType": "photo",
                },
            ],
        }
    )
    monkeypatch.setattr(
        "src.tools.backend_client.get_backend_client",
        lambda: SimpleNamespace(get_facebook_page_posts=posts_mock),
    )

    out = await fb_def.facebook_ad_page_posts(
        fb_def.FacebookAdPagePostsInput(
            company_id="c_ribat",
            query="أسنان الأطفال",
            limit=20,
        )
    )

    assert out["success"] is True
    assert out["page_id"] == "1326374173892679"
    assert out["count"] == 1
    post = out["posts"][0]
    assert post["post_id"] == "1326374173892679_999111"
    assert post["object_story_id"] == "1326374173892679_999111"
    assert post["media_type"] == "reel"
    assert post["video_url"] == "https://video.example/reel.mp4"
    posts_mock.assert_awaited_once_with(company_id="c_ribat", page_id="1326374173892679", limit=20)


@pytest.mark.asyncio
async def test_create_full_draft_existing_post_messages_without_product(monkeypatch):
    inserted_drafts: list[dict] = []

    class _Res:
        def first(self):
            return None

    class _Sess:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def execute(self, sql, params=None):
            if "INSERT INTO public.facebook_ads_ai_drafts" in str(sql):
                inserted_drafts.append(params)
            return _Res()

        async def commit(self):
            return None

    monkeypatch.setattr(fb_def._db_mod, "async_session", lambda: _Sess())

    out = await fb_def.facebook_ad_create_full_draft(
        fb_def.FacebookAdCreateFullDraftInput(
            company_id="c_ribat",
            ad_account_id="act_1007678321887103",
            page_id="1326374173892679",
            objective="MESSAGES",
            messaging_channels=["MESSENGER", "INSTAGRAM"],
            angles=[
                fb_def.AdAngleDraft(
                    angle="existing_post",
                    campaign_name="Ribat Kids Dental Messages",
                    adset_name="Libya Parents",
                    ad_name="Reel 27 Dec",
                    post_id="1326374173892679_999111",
                    target_country="LY",
                    budget_amount=250,
                )
            ],
        )
    )

    assert out["success"] is True
    draft = out["drafts"][0]
    assert draft["creative_type"] == "EXISTING_POST"
    assert draft["post_id"] == "1326374173892679_999111"
    assert draft["objective"] == "OUTCOME_ENGAGEMENT"
    assert draft["optimization_goal"] == "CONVERSATIONS"
    assert draft["messaging_channels"] == ["MESSENGER", "INSTAGRAM_DIRECT"]

    payload = json.loads(inserted_drafts[0]["createFullAdData"])
    assert payload["creativeType"] == "EXISTING_POST"
    assert payload["postId"] == "1326374173892679_999111"
    assert payload["objective"] == "OUTCOME_ENGAGEMENT"
    assert payload["optimizationGoal"] == "CONVERSATIONS"
    assert payload["messagingChannels"] == ["MESSENGER", "INSTAGRAM_DIRECT"]
    assert payload["imageUrl"] is None
    assert payload["pixelId"] is None
    assert "conversionEvent" not in payload


@pytest.mark.asyncio
async def test_update_draft_attaches_existing_post_and_messaging(monkeypatch):
    update_mock = AsyncMock(
        return_value={
            "success": True,
            "data": {
                "id": "draft_123",
                "status": "DRAFT",
                "createFullAdData": json.dumps({
                    "creativeType": "EXISTING_POST",
                    "postId": "1326374173892679_999111",
                    "objective": "OUTCOME_ENGAGEMENT",
                }),
            },
        }
    )
    monkeypatch.setattr(
        "src.tools.backend_client.get_backend_client",
        lambda: SimpleNamespace(update_facebook_ad_draft=update_mock),
    )

    res = await fb_def.facebook_ad_update_draft(
        fb_def.FacebookAdUpdateDraftInput(
            company_id="c_ribat",
            draft_id="draft_123",
            post_id="1326374173892679_999111",
            objective="MESSAGES",
            messaging_channels=["MESSENGER", "INSTAGRAM"],
        )
    )

    assert res["success"] is True
    assert res["updated_drafts"][0]["creative_type"] == "EXISTING_POST"
    assert res["updated_drafts"][0]["post_id"] == "1326374173892679_999111"
    update_mock.assert_awaited_once_with(
        "c_ribat",
        "draft_123",
        {
            "postId": "1326374173892679_999111",
            "objective": "OUTCOME_ENGAGEMENT",
            "messagingChannels": ["MESSENGER", "INSTAGRAM_DIRECT"],
        },
    )


@pytest.mark.asyncio
async def test_drafts_list_reports_existing_post_and_objective(monkeypatch):
    row = SimpleNamespace(
        _mapping={
            "id": "draft_post_1",
            "runId": "run_1",
            "angle": "existing_post",
            "campaignName": "Ribat Messages",
            "adSetName": "Libya",
            "adName": "Reel",
            "headline": "",
            "budgetAmount": 250,
            "targetCountry": "LY",
            "status": "DRAFT",
            "productUrl": "",
            "facebookCampaignId": None,
            "createdAt": None,
            "createFullAdData": json.dumps({
                "postId": "1326374173892679_999111",
                "creativeType": "EXISTING_POST",
                "objective": "OUTCOME_ENGAGEMENT",
                "optimizationGoal": "CONVERSATIONS",
                "messagingChannels": ["MESSENGER", "INSTAGRAM_DIRECT"],
            }),
        }
    )

    class _Res:
        def fetchall(self):
            return [row]

    class _Sess:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def execute(self, sql, params=None):
            return _Res()

    monkeypatch.setattr(fb_def._db_mod, "async_session", lambda: _Sess())

    out = await fb_def.facebook_ad_drafts_list(fb_def.FacebookAdDraftsListInput(company_id="c_ribat"))
    assert out["success"] is True
    assert out["drafts"][0]["creative_type"] == "EXISTING_POST"
    assert out["drafts"][0]["post_id"] == "1326374173892679_999111"
    assert out["drafts"][0]["objective"] == "OUTCOME_ENGAGEMENT"
    assert out["drafts"][0]["messaging_channels"] == ["MESSENGER", "INSTAGRAM_DIRECT"]
