"""Regression tests for esc_032acc72d5ad: chat video upload + SINGLE_VIDEO ad drafts & draft update."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.context.multimodal import build_user_content
from src.tools.definitions import facebook_ads as fb_def


def test_build_user_content_includes_video_url_without_images():
    out = build_user_content(
        "اربط الفيديو ده بالمسودات",
        [
            {
                "type": "video",
                "mimeType": "video/mp4",
                "name": "reel-31.mp4",
                "url": "https://maxp.online/uploads/media/media-reel-31.mp4",
            }
        ],
    )
    assert isinstance(out, str)
    assert "[video_url (reel-31.mp4): https://maxp.online/uploads/media/media-reel-31.mp4]" in out


@pytest.mark.asyncio
async def test_create_full_draft_resolves_uploads_video_against_maxp_for_external_site(monkeypatch):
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
            product_url="https://ribat-ar.com",
            ad_account_id="act_1007678321887103",
            page_id="1326374173892679",
            angles=[
                fb_def.AdAngleDraft(
                    angle="pain_point",
                    campaign_name="Ribat B2B",
                    adset_name="Egypt Doctors",
                    ad_name="Reels 31 Dec",
                    primary_text="هل لديك نظام حجز؟",
                    headline="نظام حجز وملفات مرضى",
                    video_url="/uploads/media/media-reel-31.mp4",
                )
            ],
        )
    )

    assert out["success"] is True
    assert out["drafts"][0]["creative_type"] == "SINGLE_VIDEO"
    assert out["drafts"][0]["video_url"] == "https://maxp.online/uploads/media/media-reel-31.mp4"
    payload = json.loads(inserted_drafts[0]["createFullAdData"])
    assert payload["creativeType"] == "SINGLE_VIDEO"
    assert payload["videoUrl"] == "https://maxp.online/uploads/media/media-reel-31.mp4"


@pytest.mark.asyncio
async def test_facebook_ad_update_draft_attaches_video_to_multiple_drafts(monkeypatch):
    update_mock = AsyncMock(
        side_effect=[
            {
                "success": True,
                "data": {
                    "id": "draft_08c2ce99925345bb",
                    "status": "DRAFT",
                    "createFullAdData": json.dumps({
                        "creativeType": "SINGLE_VIDEO",
                        "videoUrl": "https://maxp.online/uploads/media/media-reel-31.mp4",
                    }),
                },
            },
            {
                "success": True,
                "data": {
                    "id": "draft_a847a68d43aa4b65",
                    "status": "DRAFT",
                    "createFullAdData": json.dumps({
                        "creativeType": "SINGLE_VIDEO",
                        "videoUrl": "https://maxp.online/uploads/media/media-reel-31.mp4",
                    }),
                },
            },
        ]
    )
    monkeypatch.setattr(
        "src.tools.backend_client.get_backend_client",
        lambda: SimpleNamespace(update_facebook_ad_draft=update_mock),
    )

    assert fb_def.facebook_ad_update_draft_tool.approval_mode == "always_require"

    res = await fb_def.facebook_ad_update_draft(
        fb_def.FacebookAdUpdateDraftInput(
            company_id="c_ribat",
            draft_ids=["draft_08c2ce99925345bb", "draft_a847a68d43aa4b65"],
            video_url="/uploads/media/media-reel-31.mp4",
        )
    )

    assert res["success"] is True
    assert res["updated_count"] == 2
    assert update_mock.await_count == 2
    update_mock.assert_any_await(
        "c_ribat",
        "draft_08c2ce99925345bb",
        {"videoUrl": "https://maxp.online/uploads/media/media-reel-31.mp4"},
    )
