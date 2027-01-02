from __future__ import annotations

import json
from typing import Any

import pytest

from src.context.assembler import _arabic_gender_guidance
from src.pipeline.stages.validate_reply import _line_has_garbled_arabic, _strip_internal_tags
from src.tools.definitions import facebook_ads as fb_def
from src.workflows import approval as approval_wf


class _Row:
    def __init__(self, data: dict[str, Any]):
        self._mapping = data
        for k, v in data.items():
            setattr(self, k, v)


class _Result:
    def __init__(self, rows: list[dict[str, Any]]):
        self._rows = [_Row(r) for r in rows]

    def first(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return self._rows


class _Session:
    def __init__(self, handler):
        self._handler = handler
        self.committed = False

    async def execute(self, sql, params=None):
        return self._handler(str(sql), params or {})

    async def commit(self):
        self.committed = True

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _SessionFactory:
    def __init__(self, handler):
        self._handler = handler

    def __call__(self):
        return _Session(self._handler)


async def _noop(**_kwargs):
    return None


@pytest.mark.asyncio
async def test_storefront_pixel_disable_clears_pixel_id_and_track_search(monkeypatch):
    captured: dict[str, Any] = {}

    class _FakeBackend:
        async def get_storefront_pixels(self, cid):
            return {"data": {"pixels": [{"id": "px_row_1", "pixelId": "1862423701461124", "pixelName": "Ribat"}]}}

        async def update_storefront_pixel(self, cid, pid, payload):
            captured["pixel_payload"] = payload
            return {"data": {"id": pid}}

        async def update_storefront_settings(self, cid, payload):
            captured["settings_payload"] = payload
            return {"success": True}

        async def test_storefront_pixel(self, cid, pid):
            captured["verified_called"] = True
            return {"success": True}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _noop)

    res = await fb_def.storefront_pixel_configure(
        fb_def.StorefrontPixelConfigureInput(
            company_id="c_ribat",
            pixel_id="1862423701461124",
            enable_pixel=False,
            set_primary=False,
            enable_capi=False,
        )
    )
    assert res["success"] is True
    assert captured["pixel_payload"]["isActive"] is False
    assert captured["pixel_payload"]["isPrimary"] is False
    assert captured["pixel_payload"]["trackSearch"] is False
    assert captured["pixel_payload"]["trackPageView"] is False
    assert captured["settings_payload"]["facebookPixelEnabled"] is False
    assert captured["settings_payload"]["pixelTrackSearch"] is False
    assert captured["settings_payload"]["facebookPixelId"] is None
    assert captured.get("verified_called") is None


@pytest.mark.asyncio
async def test_service_messaging_draft_succeeds_without_product_and_skips_pixel(monkeypatch):
    import src.db.session as db_mod

    inserted_runs: list[dict[str, Any]] = []
    inserted_drafts: list[dict[str, Any]] = []
    pixel_queries: list[str] = []

    def handler(sql: str, params: dict[str, Any]):
        if "facebook_pixel_configs" in sql:
            pixel_queries.append(sql)
            return _Result([{"pixelId": "1862423701461124"}])
        if "FROM public.facebook_ad_accounts" in sql:
            return _Result([{"accountId": "1007678321887103", "id": "acc_1"}])
        if "FROM public.facebook_pages" in sql:
            return _Result([{"pageId": "1326374173892679"}])
        if "INSERT INTO public.facebook_ads_ai_draft_runs" in sql:
            inserted_runs.append(params)
            return _Result([])
        if "INSERT INTO public.facebook_ads_ai_drafts" in sql:
            inserted_drafts.append(params)
            return _Result([])
        return _Result([])

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(handler))
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _noop)

    res = await fb_def.facebook_ad_create_full_draft(
        fb_def.FacebookAdCreateFullDraftInput(
            company_id="c_ribat",
            angles=[
                fb_def.AdAngleDraft(
                    angle="pain_point",
                    campaign_name="RIBAT B2B — نظام الحجز",
                    adset_name="مصر — القاهرة والجيزة — 25-55",
                    ad_name="زاوية 1",
                    primary_text="نظام حجز وملفات مرضى لعيادتك",
                    headline="نظام حجز لعيادتك",
                    call_to_action="MESSAGE_PAGE",
                    age_min=25,
                    age_max=55,
                )
            ],
        )
    )

    assert res["success"] is True
    assert pixel_queries == []  # Messaging campaign must NEVER query/inject pixel
    assert len(inserted_runs) == 1
    assert inserted_runs[0]["pixelId"] is None
    assert inserted_runs[0]["ageMin"] == 25
    assert inserted_runs[0]["ageMax"] == 55
    assert len(inserted_drafts) == 1
    payload = json.loads(inserted_drafts[0]["createFullAdData"])
    assert payload["objective"] == "OUTCOME_ENGAGEMENT"
    assert payload["optimizationGoal"] == "CONVERSATIONS"
    assert payload["messagingChannels"] == ["MESSENGER", "INSTAGRAM_DIRECT"]
    assert payload["pixelId"] is None
    assert "conversionEvent" not in payload


@pytest.mark.asyncio
async def test_sales_draft_pixel_sql_filters_active_pixels_only(monkeypatch):
    import src.db.session as db_mod

    pixel_queries: list[str] = []

    def handler(sql: str, params: dict[str, Any]):
        if "facebook_pixel_configs" in sql:
            pixel_queries.append(sql)
            return _Result([])
        if "FROM public.facebook_ad_accounts" in sql:
            return _Result([{"accountId": "1007678321887103", "id": "acc_1"}])
        if "FROM public.facebook_pages" in sql:
            return _Result([{"pageId": "1326374173892679"}])
        return _Result([])

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(handler))
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _noop)

    res = await fb_def.facebook_ad_create_full_draft(
        fb_def.FacebookAdCreateFullDraftInput(
            company_id="c_store",
            product_url="https://store.example.com/product/boot",
            objective="OUTCOME_SALES",
            angles=[
                fb_def.AdAngleDraft(
                    angle="offer",
                    campaign_name="Boot Sale",
                    adset_name="Egypt 25-45",
                    ad_name="Ad 1",
                    primary_text="عرض اليوم",
                    headline="اطلب الآن",
                    call_to_action="SHOP_NOW",
                )
            ],
        )
    )
    assert res["success"] is True
    assert len(pixel_queries) == 1
    assert 'c."isActive"' in pixel_queries[0]
    assert 'facebookPixelEnabled' in pixel_queries[0]


def test_arabic_gender_guidance_and_garbled_arabic_detector():
    maha_g = _arabic_gender_guidance("مها")
    assert "مؤنث" in maha_g and "مها" in maha_g
    sara_g = _arabic_gender_guidance("سارة — خدمة عملاء الصفحات")
    assert "مؤنث" in sara_g and "سارة" in sara_g
    assert _arabic_gender_guidance("عمر — القائد التنفيذي") == ""
    assert _arabic_gender_guidance("مدحت — مدير إعلانات") == ""

    assert _line_has_garbled_arabic("رحلة ت Aleksية طويلة", "") is True
    assert _line_has_garbled_arabic("Bكسل المتجر مقابل بكسل الحساب", "") is True
    assert _line_has_garbled_arabic("هوك + صل\ufffd + هيدلاين", "") is True
    assert _strip_internal_tags("صل\ufffd") == "صل"

    # Valid bilingual Arabic + acronyms/URLs/code must NOT false-positive
    assert _line_has_garbled_arabic("الموقع ribat-ar.com وGPS وCTA وYouTube وAdvantage+", "") is False
    assert _line_has_garbled_arabic("رقم الـ ID، وحساب Meta، وكود `Bكسل` في التقرير", "") is False


@pytest.mark.asyncio
async def test_create_approval_draft_supersedes_stale_ad_drafts_in_same_thread(monkeypatch):
    superseded_calls: list[dict[str, Any]] = []

    class _FakeRepo:
        def __init__(self, _sess):
            pass

        async def get_by_request_key(self, _key):
            return None

        async def find_pending_by_fingerprint(self, **_kw):
            return None

        async def supersede_pending_in_thread(self, **kw):
            superseded_calls.append(kw)
            return 1

        async def create(self, **kw):
            class _App:
                draft_id = kw["draft_id"]
                status = "pending"
            return _App()

    monkeypatch.setattr(approval_wf, "ApprovalRepository", _FakeRepo)
    res = await approval_wf.create_approval_draft(
        action_type="facebook_ad_create_full_draft",
        action_args={"angles": [{"ad_name": "v2"}]},
        company_id="c_ribat",
        customer_id="u_1",
        thread_id="thread_1",
        session=None,  # type: ignore[arg-type]
        notify=False,
    )
    assert res["status"] == "pending"
    assert len(superseded_calls) == 1
    assert superseded_calls[0] == {
        "company_id": "c_ribat",
        "thread_id": "thread_1",
        "action_type": "facebook_ad_create_full_draft",
    }
