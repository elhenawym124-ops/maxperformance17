"""Regression tests for esc_10f99baec39d: visual search, chat image creatives, draft cleanup, and creative editing."""
from __future__ import annotations

import base64
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.pipeline.context import PipelineContext
from src.pipeline.stages.visual_match import match_product_by_image
from src.tools import vector_product_search as vps
from src.tools.definitions import facebook_ads as fb_def
from src.tools.definitions import image_generation as img_def
from src.tools.definitions import product as prod_def


@pytest.mark.asyncio
async def test_rerank_visual_succeeds_without_logging_nameerror(monkeypatch):
    """Regression: _rerank_visual previously crashed with NameError: name '_logging' is not defined."""
    monkeypatch.setattr("src.llm.key_resolver.get_active_key", AsyncMock(return_value="fake-google-key"))
    monkeypatch.setattr("src.config.get_settings", lambda: SimpleNamespace(maxp_api_url="https://maxp.online"))

    class _Resp:
        def __init__(self, status_code=200, content=b"img", json_data=None, text=""):
            self.status_code = status_code
            self.is_success = 200 <= status_code < 300
            self.content = content
            self._json = json_data or {}
            self.text = text

        def json(self):
            return self._json

    class _AsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url):
            return _Resp(200, content=b"prod-img-bytes")

        async def post(self, url, **kwargs):
            return _Resp(
                200,
                json_data={
                    "candidates": [
                        {"content": {"parts": [{"text": '{"1": 0.42, "2": 0.94}'}]}}
                    ]
                },
            )

    monkeypatch.setattr("httpx.AsyncClient", _AsyncClient)

    candidates = [
        {"id": "p1", "name": "Shoe A", "image_url": "/uploads/products/a.webp", "score": 0.5},
        {"id": "p2", "name": "Shoe B", "image_url": "https://cdn.example.com/b.jpg", "score": 0.4},
    ]
    ranked = await vps._rerank_visual(b"query-bytes", "image/jpeg", candidates, limit=2)
    assert ranked[0]["name"] == "Shoe B"
    assert ranked[0]["score"] == 0.94
    assert ranked[0]["rerank"] is True


@pytest.mark.asyncio
async def test_download_image_url_supports_data_url_and_internal_uploads_while_blocking_ssrf(monkeypatch):
    monkeypatch.setattr("src.config.get_settings", lambda: SimpleNamespace(maxp_api_url="http://127.0.0.1:3007"))

    raw = base64.b64encode(b"\x89PNG\r\n\x1a\nhello").decode()
    data_res = await prod_def._download_image_url(f"data:image/png;base64,{raw}")
    assert data_res == (b"\x89PNG\r\n\x1a\nhello", "image/png")

    # External localhost SSRF must still be blocked
    assert await prod_def._download_image_url("http://127.0.0.1:8080/secret.png") is None

    # Trusted /uploads/... path resolves via maxp_api_url
    requested_urls: list[str] = []

    class _StreamResp:
        status_code = 200
        headers = {"content-type": "image/webp"}

        def raise_for_status(self):
            return None

        async def aiter_bytes(self):
            yield b"RIFFwebpdata"

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

    class _Client:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method, url, **kwargs):
            requested_urls.append(url)
            return _StreamResp()

    monkeypatch.setattr(prod_def.httpx, "AsyncClient", _Client)
    upload_res = await prod_def._download_image_url("/uploads/products/chat-shoe.webp")
    assert upload_res == (b"RIFFwebpdata", "image/webp")
    assert requested_urls == ["http://127.0.0.1:3007/uploads/products/chat-shoe.webp"]


@pytest.mark.asyncio
async def test_visual_match_handles_data_url_chat_attachment(monkeypatch):
    captured: dict = {}

    async def _fake_vps(**kwargs):
        captured.update(kwargs)
        return [{"name": "Swan Aura", "price": 699, "image_url": "https://swan.maxp.online/p.jpg", "score": 0.93}]

    monkeypatch.setattr("src.pipeline.stages.visual_match.vector_product_search", _fake_vps)
    monkeypatch.setattr("src.pipeline.stages.visual_match._attach_candidate_images", lambda ctx, res: 0)
    monkeypatch.setattr("src.config.get_settings", lambda: SimpleNamespace(maxp_api_url="https://maxp.online"))

    b64 = base64.b64encode(b"fake-shoe-photo").decode()
    ctx = PipelineContext(
        message="دورلي على المنتج ده",
        thread_id="t1",
        company_id="c_swan",
        customer_id="u1",
        attachments=[{"type": "image", "data_url": f"data:image/jpeg;base64,{b64}", "mime_type": "image/jpeg"}],
    )
    out = await match_product_by_image(ctx)
    assert captured["image_bytes"] == b"fake-shoe-photo"
    assert "Swan Aura" in out.message


@pytest.mark.asyncio
async def test_create_full_draft_uploads_data_url_and_resolves_relative_uploads(monkeypatch):
    inserted_drafts: list[dict] = []

    class _Row:
        def __init__(self, mapping):
            self._mapping = mapping
            for k, v in mapping.items():
                setattr(self, k, v)

    class _Res:
        def __init__(self, rows):
            self._rows = rows

        def first(self):
            return self._rows[0] if self._rows else None

    class _Sess:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def execute(self, sql, params=None):
            s = str(sql)
            if "FROM public.products" in s:
                return _Res([_Row({
                    "id": "prod_1",
                    "slug": "swan-aura",
                    "customDomain": None,
                    "companySlug": "swan",
                    "name": "Swan Aura",
                    "price": 699,
                    "mainImage": "/uploads/products/default.webp",
                    "images": [],
                })])
            if "INSERT INTO public.facebook_ads_ai_drafts" in s:
                inserted_drafts.append(params)
            return _Res([])

        async def commit(self):
            return None

    monkeypatch.setattr(fb_def._db_mod, "async_session", lambda: _Sess())
    monkeypatch.setattr(
        "src.tools.backend_client.get_backend_client",
        lambda: SimpleNamespace(
            upload_product_image=AsyncMock(return_value={"success": True, "url": "/uploads/products/uploaded-chat.webp"})
        ),
    )

    out = await fb_def.facebook_ad_create_full_draft(
        fb_def.FacebookAdCreateFullDraftInput(
            company_id="c_swan",
            product_id="prod_1",
            angles=[
                fb_def.AdAngleDraft(
                    angle="direct_offer",
                    campaign_name="Swan Aura",
                    adset_name="Egypt Women",
                    ad_name="Ad 1",
                    primary_text="كوتشي سوان أورا",
                    headline="اطلبي الآن",
                    image_url="data:image/png;base64,AAAA",
                )
            ],
        )
    )
    assert out["success"] is True
    payload = json.loads(inserted_drafts[0]["createFullAdData"])
    assert payload["imageUrl"] == "https://swan.maxp.online/uploads/products/uploaded-chat.webp"


@pytest.mark.asyncio
async def test_facebook_ad_drafts_list_and_delete_draft(monkeypatch):
    class _Row:
        def __init__(self, mapping):
            self._mapping = mapping

    class _Res:
        def __init__(self, rows):
            self._rows = rows

        def fetchall(self):
            return self._rows

    class _Sess:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def execute(self, sql, params=None):
            assert "d.status != 'ARCHIVED'" in str(sql)
            return _Res([
                _Row({
                    "id": "draft_wrong_1",
                    "runId": "run_1",
                    "angle": "offer",
                    "campaignName": "Wrong Draft",
                    "adSetName": "AdSet",
                    "adName": "Ad",
                    "headline": "Headline",
                    "budgetAmount": 200,
                    "targetCountry": "EG",
                    "status": "DRAFT",
                    "productUrl": "https://swan.maxp.online/product/wrong",
                    "createFullAdData": json.dumps({"productName": "Wrong", "imageUrl": "https://swan.maxp.online/x.jpg"}),
                    "facebookCampaignId": None,
                    "createdAt": None,
                })
            ])

    monkeypatch.setattr(fb_def._db_mod, "async_session", lambda: _Sess())
    listed = await fb_def.facebook_ad_drafts_list(fb_def.FacebookAdDraftsListInput(company_id="c_swan"))
    assert listed["success"] is True
    assert listed["count"] == 1
    assert listed["drafts"][0]["draft_id"] == "draft_wrong_1"

    delete_mock = AsyncMock(return_value={"success": True, "data": {"action": "deleted", "draftId": "draft_wrong_1"}, "message": "تم الحذف"})
    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: SimpleNamespace(delete_facebook_ad_draft=delete_mock))

    deleted = await fb_def.facebook_ad_delete_draft(
        fb_def.FacebookAdDeleteDraftInput(company_id="c_swan", draft_id="draft_wrong_1", action="delete")
    )
    assert deleted["success"] is True
    assert deleted["action"] == "deleted"
    delete_mock.assert_awaited_once_with("c_swan", "draft_wrong_1", mode="delete")
    assert fb_def.facebook_ad_delete_draft_tool.approval_mode == "always_require"


@pytest.mark.asyncio
async def test_edit_social_image_and_source_image_generation(monkeypatch):
    mock = AsyncMock(return_value={"success": True, "data": {"imageUrl": "/uploads/ai-images/c1/edited.png", "model": "google/gemini-3.1-flash-image"}})
    monkeypatch.setattr(img_def, "get_backend_client", lambda: SimpleNamespace(generate_image=mock))
    monkeypatch.setattr(img_def, "get_settings", lambda: SimpleNamespace(maxp_api_url="https://maxp.online"))

    res = await img_def.edit_social_image(
        img_def.EditSocialImageInput(
            company_id="c1",
            source_image_url="/uploads/products/shoe-logo.webp",
            edit_instructions="Remove the external brand logo cleanly from the side of the shoe",
        )
    )
    assert res["status"] == "success"
    assert res["image_url"] == "https://maxp.online/uploads/ai-images/c1/edited.png"
    assert mock.await_args.kwargs["productImage"] == "/uploads/products/shoe-logo.webp"
    assert mock.await_args.kwargs["editMode"] is True


@pytest.mark.asyncio
async def test_visual_search_falls_back_to_vision_catalog_when_embedding_is_pseudo(monkeypatch):
    """When gemini-embedding-2 hits 429 cooldown (is_pseudo=True), image search must still match via Gemini Vision."""
    monkeypatch.setattr(
        vps,
        "_generate_query_embedding",
        AsyncMock(return_value={"vector": [0.0] * 8, "provider": "pseudo", "is_pseudo": True}),
    )
    monkeypatch.setattr(vps, "_log_search_analytic", AsyncMock())
    monkeypatch.setattr(
        vps,
        "_fallback_catalog_visual_candidates",
        AsyncMock(
            return_value=[
                {"id": "p1", "name": "Heel A", "image_url": "/uploads/products/a.jpg", "score": 0.0, "_needs_vision_score": True},
                {"id": "p2", "name": "Boot B", "image_url": "/uploads/products/b.jpg", "score": 0.0, "_needs_vision_score": True},
            ]
        ),
    )

    async def _fake_rerank(img_bytes, mime, candidates, limit):
        candidates[0]["score"] = 0.20
        candidates[0]["rerank"] = True
        candidates[1]["score"] = 0.96
        candidates[1]["rerank"] = True
        return [candidates[1], candidates[0]]

    monkeypatch.setattr(vps, "_rerank_visual", _fake_rerank)

    # Image query succeeds via Vision fallback
    img_res = await vps.vector_product_search(
        company_id="c_swan",
        query="",
        limit=3,
        image_bytes=b"query-photo",
        mime_type="image/jpeg",
    )
    assert len(img_res) == 1
    assert img_res[0]["name"] == "Boot B"
    assert img_res[0]["score"] == 0.96

    # Text-only query still returns [] on pseudo embedding
    txt_res = await vps.vector_product_search(company_id="c_swan", query="كوتشي", limit=3)
    assert txt_res == []


@pytest.mark.asyncio
async def test_visual_search_drops_unscored_candidates_when_vision_fails(monkeypatch):
    monkeypatch.setattr(
        vps,
        "_generate_query_embedding",
        AsyncMock(return_value={"vector": [0.0] * 8, "provider": "pseudo", "is_pseudo": True}),
    )
    monkeypatch.setattr(vps, "_log_search_analytic", AsyncMock())
    monkeypatch.setattr(
        vps,
        "_fallback_catalog_visual_candidates",
        AsyncMock(
            return_value=[
                {"id": "p1", "name": "Heel A", "image_url": "/uploads/products/a.jpg", "score": 0.0, "_needs_vision_score": True},
            ]
        ),
    )
    monkeypatch.setattr(vps, "_rerank_visual", AsyncMock(side_effect=lambda b, m, c, l: c))

    res = await vps.vector_product_search(
        company_id="c_swan",
        query="",
        limit=3,
        image_bytes=b"query-photo",
        mime_type="image/jpeg",
    )
    assert res == []


@pytest.mark.asyncio
async def test_rerank_visual_batches_beyond_16_catalog_products(monkeypatch):
    """Ensure catalogs >16 products (e.g. Swan's 21 active shoes) are all visually scored across batches."""
    monkeypatch.setattr("src.llm.key_resolver.get_active_key", AsyncMock(return_value="fake-google-key"))
    monkeypatch.setattr("src.config.get_settings", lambda: SimpleNamespace(maxp_api_url="https://maxp.online"))

    batch_calls = 0

    class _Resp:
        def __init__(self, status_code=200, content=b"img", json_data=None):
            self.status_code = status_code
            self.is_success = True
            self.content = content
            self._json = json_data or {}
            self.text = ""

        def json(self):
            return self._json

    class _AsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url):
            return _Resp(200, content=b"img")

        async def post(self, url, **kwargs):
            nonlocal batch_calls
            batch_calls += 1
            parts = kwargs["json"]["contents"][0]["parts"]
            # Second batch has 5 items; give item 4 (index 19 overall -> Product 20) score 0.97
            is_second = any("[5]" in p.get("text", "") and "Product 21" in p.get("text", "") for p in parts if isinstance(p, dict))
            scores = {"4": 0.97} if is_second else {"1": 0.15}
            return _Resp(200, json_data={"candidates": [{"content": {"parts": [{"text": json.dumps(scores)}]}}]})

    monkeypatch.setattr("httpx.AsyncClient", _AsyncClient)

    candidates = [
        {
            "id": f"p{i}",
            "name": f"Product {i}",
            "image_url": f"/uploads/products/{i}.jpg",
            "score": 0.0,
            "_needs_vision_score": True,
        }
        for i in range(1, 22)
    ]
    ranked = await vps._rerank_visual(b"query", "image/jpeg", candidates, limit=3)
    assert batch_calls == 2
    assert ranked[0]["name"] == "Product 20"
    assert ranked[0]["score"] == 0.97


@pytest.mark.asyncio
async def test_rerank_visual_falls_back_to_openrouter_on_google_429(monkeypatch):
    """When direct Google Gemini Vision returns 429, _rerank_visual falls back to OpenRouter Vision."""
    monkeypatch.setattr(vps, "_google_vision_cooldown_until", 0.0)
    async def _fake_key(provider="GOOGLE"):
        return "google-key" if provider == "GOOGLE" else "openrouter-key"

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _fake_key)
    monkeypatch.setattr("src.config.get_settings", lambda: SimpleNamespace(maxp_api_url="https://maxp.online"))

    called_urls: list[str] = []

    class _Resp:
        def __init__(self, status_code=200, content=b"img", json_data=None):
            self.status_code = status_code
            self.is_success = 200 <= status_code < 300
            self.content = content
            self._json = json_data or {}
            self.text = "quota exceeded" if status_code == 429 else ""

        def json(self):
            return self._json

    class _AsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url):
            return _Resp(200, content=b"catalog-img")

        async def post(self, url, **kwargs):
            called_urls.append(url)
            if "googleapis.com" in url:
                return _Resp(429)
            return _Resp(
                200,
                json_data={
                    "choices": [
                        {"message": {"content": '{"1": 0.22, "2": 0.93}'}}
                    ]
                },
            )

    monkeypatch.setattr("httpx.AsyncClient", _AsyncClient)

    candidates = [
        {"id": "p1", "name": "Shoe A", "image_url": "/uploads/products/a.jpg", "score": 0.0, "_needs_vision_score": True},
        {"id": "p2", "name": "Shoe B", "image_url": "/uploads/products/b.jpg", "score": 0.0, "_needs_vision_score": True},
    ]
    ranked = await vps._rerank_visual(b"recompressed-query", "image/jpeg", candidates, limit=2)
    assert any("openrouter.ai" in u for u in called_urls)
    assert ranked[0]["name"] == "Shoe B"
    assert ranked[0]["score"] == 0.93


@pytest.mark.asyncio
async def test_rerank_visual_short_circuits_on_exact_image_bytes(monkeypatch):
    """Exact catalog photo bytes match immediately with score 1.0 even without calling external Vision APIs."""
    monkeypatch.setattr("src.llm.key_resolver.get_active_key", AsyncMock(return_value=None))
    monkeypatch.setattr("src.config.get_settings", lambda: SimpleNamespace(maxp_api_url="https://maxp.online"))

    class _Resp:
        def __init__(self, content):
            self.status_code = 200
            self.content = content

    class _AsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url):
            return _Resp(b"exact-shoe-bytes" if url.endswith("/b.jpg") else b"other-bytes")

    monkeypatch.setattr("httpx.AsyncClient", _AsyncClient)
    candidates = [
        {"id": "p1", "name": "Shoe A", "image_url": "/uploads/products/a.jpg", "score": 0.0, "_needs_vision_score": True},
        {"id": "p2", "name": "Shoe B", "image_url": "/uploads/products/b.jpg", "score": 0.0, "_needs_vision_score": True},
    ]
    ranked = await vps._rerank_visual(b"exact-shoe-bytes", "image/jpeg", candidates, limit=2)
    assert ranked[0]["name"] == "Shoe B"
    assert ranked[0]["score"] == 1.0
    assert ranked[0]["rerank"] is True
