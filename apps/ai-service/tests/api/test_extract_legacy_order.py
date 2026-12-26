"""Tests for AI-first legacy chat order extraction and legacy agent tool inheritance."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from src.agents.base import BaseAgent, BaseAgentConfig
from src.api.admin.orders import (
    LegacyCatalogProductInput,
    LegacyChatAudioInput,
    LegacyChatImageInput,
    LegacyChatMessageInput,
    LegacyOrderExtractRequest,
    extract_legacy_order_from_chat,
)


def _sample_request(**overrides) -> LegacyOrderExtractRequest:
    base = {
        "company_id": "comp_queen",
        "conversation_id": "conv_1",
        "customer_name": "Mona Eldin",
        "customer_phone": None,
        "has_pre_connection_history": True,
        "page_connected_at": "2026-12-21T13:48:42.000Z",
        "messages": [
            LegacyChatMessageInput(
                sender="customer",
                content="اكبر مقاس 3xL اللون النبيتي مني احمد 01001987509 كمبوند المدينة المنورة عمارة 22 حدايق اكتوبر",
                created_at="2026-12-25T17:57:31Z",
            ),
            LegacyChatMessageInput(
                sender="page",
                content="تم حجز الاوردر سوت لون نبيتي مقاس 3xL الشحن 70 السعر 550 اجمالي 620",
                created_at="2026-12-25T17:59:48Z",
            ),
        ],
        "products": [
            LegacyCatalogProductInput(id="p_set3", name="طقم بالتة شمواه + سوت ريب 3 قطع", price=850),
            LegacyCatalogProductInput(id="p_suit2", name="سوت ريب شتوي قطعتين", price=550),
        ],
    }
    base.update(overrides)
    return LegacyOrderExtractRequest(**base)


@pytest.mark.asyncio
async def test_ai_extract_legacy_order_returns_clean_structured_order(monkeypatch):
    ai_json = {
        "has_order": True,
        "order_status": "confirmed_or_active",
        "status_note": "تم تأكيد حجز الأوردر في الشات ولم يُسجّل في النظام بعد",
        "customer_name": "منى أحمد",
        "customer_phone": "٠١٠٠١٩٨٧٥٠٩",
        "product_id": "p_suit2",
        "product_name": "سوت ريب شتوي قطعتين",
        "product_color": "نبيتي",
        "product_size": "3XL",
        "product_price": 550,
        "shipping_cost": 70,
        "quantity": 1,
        "city": "الجيزة",
        "customer_address": "كمبوند المدينة المنورة، عمارة 22، حدائق أكتوبر",
        "confidence": 0.98,
        "booking_evidence": [
            {"sender": "page", "text": "تم حجز الاوردر سوت لون نبيتي مقاس 3xL الشحن 70 السعر 550"}
        ],
    }

    class FakeClient:
        async def get_response(self, messages, options):
            return SimpleNamespace(text=f"```json\n{json.dumps(ai_json, ensure_ascii=False)}\n```")

    async def fake_build_provider(**kwargs):
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    res = await extract_legacy_order_from_chat(_sample_request())
    assert res["success"] is True
    assert res["extraction_source"] == "ai"
    data = res["data"]
    assert data["has_order"] is True
    assert data["order_status"] == "confirmed_or_active"
    s = data["suggestion"]
    assert s["productId"] == "p_suit2"
    assert s["productName"] == "سوت ريب شتوي قطعتين"
    assert s["productPrice"] == 550.0
    assert s["shippingCost"] == 70.0
    assert s["customerPhone"] == "01001987509"
    assert s["customerAddress"] == "كمبوند المدينة المنورة، عمارة 22، حدائق أكتوبر"
    assert s["extractionSource"] == "ai"


@pytest.mark.asyncio
async def test_ai_extract_preserves_conditional_cancel_with_warning(monkeypatch):
    ai_json = {
        "has_order": True,
        "order_status": "conditional_cancel",
        "status_note": "العميلة حذرت بإلغاء الطلب لو موصلش بحلول السبت (إلغاء مشروط)",
        "customer_name": "سارة جمال",
        "customer_phone": "01285620036",
        "product_id": None,
        "product_name": "سوت شتوي",
        "product_color": "أسود",
        "product_size": "XL",
        "product_price": 550,
        "shipping_cost": None,
        "quantity": 1,
        "city": "القاهرة",
        "customer_address": "المعادي شارع 9",
        "confidence": 0.85,
        "booking_evidence": [{"sender": "customer", "text": "لو مجاش النهارده او السبت الغيه"}],
    }

    class FakeClient:
        async def get_response(self, messages, options):
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(**kwargs):
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    res = await extract_legacy_order_from_chat(_sample_request())
    assert res["data"]["has_order"] is True
    assert res["data"]["order_status"] == "conditional_cancel"
    assert "مشروط" in res["data"]["suggestion"]["statusNote"]


@pytest.mark.asyncio
async def test_ai_extract_rejects_definitive_cancelled_order(monkeypatch):
    ai_json = {
        "has_order": False,
        "order_status": "cancelled",
        "status_note": "ألغت العميلة الأوردر نهائياً وأكدت الصفحة",
    }

    class FakeClient:
        async def get_response(self, messages, options):
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(**kwargs):
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    res = await extract_legacy_order_from_chat(_sample_request())
    assert res["data"]["has_order"] is False
    assert res["data"]["order_status"] == "cancelled"
    assert res["data"]["suggestion"] is None


def test_legacy_company_commerce_agents_inherit_order_and_escalation_tools():
    """Existing company agents with older allowed_tools snapshots still inherit phone lookup & escalation."""
    for role in ("FACEBOOK_SALES_SUPPORT", "SUPPORT", "SALES", "SMART_SELLER", "SALES_REP"):
        agent = BaseAgent(
            BaseAgentConfig(
                id=f"legacy_{role}",
                name=f"Legacy {role}",
                role=role,
                company_id="comp_existing",
                allowed_tools=["product_search", "order_lookup"],
                allowed_skills=[],
                model="",
            )
        )
        names = {t.name for t in agent._resolve_tools()}
        assert "order_lookup_by_phone" in names, f"{role} missing order_lookup_by_phone"
        assert "shipment_track" in names, f"{role} missing shipment_track"
        assert "escalate_to_human" in names, f"{role} missing escalate_to_human"


@pytest.mark.asyncio
async def test_ai_extract_reconciles_quantity_from_stated_total_for_two_sizes_tryon(monkeypatch):
    """If LLM under-counts quantity=1 when stated_total=1560 = 2*745 + 70 shipping, reconcile to quantity=2."""
    ai_json = {
        "has_order": True,
        "order_status": "conditional_cancel",
        "status_note": "طلب قطعتين مع مقاسين للاختيار (بني وأسود) وإلغاء مشروط لو موصلش السبت",
        "customer_name": "ساره عبدالعزيز",
        "customer_phone": "01285620036",
        "product_id": "p_suit2",
        "product_name": "سوت ريب شتوي قطعتين",
        "product_color": "بني وأسود",
        "product_size": "لارج / اكس لارج",
        "product_price": 745,
        "shipping_cost": 70,
        "stated_total": 1560,
        "quantity": 1,
        "city": "القاهرة الجديدة",
        "customer_address": "مجموعه 127 عماره 19 الرحاب",
        "confidence": 0.95,
        "booking_evidence": [{"sender": "page", "text": "2بني و2اسود 1560 وطلب مقاسيين للاختيار"}],
    }

    class FakeClient:
        async def get_response(self, messages, options):
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(**kwargs):
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    req = _sample_request(
        products=[LegacyCatalogProductInput(id="p_suit2", name="سوت ريب شتوي قطعتين", price=745)]
    )
    res = await extract_legacy_order_from_chat(req)
    s = res["data"]["suggestion"]
    assert s["quantity"] == 2
    assert s["productPrice"] == 745.0
    assert s["shippingCost"] == 70.0


@pytest.mark.asyncio
async def test_ai_extract_prevents_double_charge_when_llm_puts_subtotal_in_product_price(monkeypatch):
    """If LLM sets product_price=1490 (2*745) AND quantity=2, normalize unit price back to 745."""
    ai_json = {
        "has_order": True,
        "order_status": "confirmed_or_active",
        "status_note": "طلب قطعتين",
        "customer_name": "ساره",
        "customer_phone": "01285620036",
        "product_id": "p_suit2",
        "product_name": "سوت ريب شتوي قطعتين",
        "product_price": 1490,
        "shipping_cost": 70,
        "stated_total": 1560,
        "quantity": 2,
        "confidence": 0.95,
        "booking_evidence": [],
    }

    class FakeClient:
        async def get_response(self, messages, options):
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(**kwargs):
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    req = _sample_request(
        products=[LegacyCatalogProductInput(id="p_suit2", name="سوت ريب شتوي قطعتين", price=745)]
    )
    res = await extract_legacy_order_from_chat(req)
    s = res["data"]["suggestion"]
    assert s["quantity"] == 2
    assert s["productPrice"] == 745.0


@pytest.mark.asyncio
async def test_ai_extract_uses_vision_first_with_multimodal_images(monkeypatch):
    """When chat images are provided, routes to GOOGLE:gemini-2.5-flash first with multimodal image_url parts."""
    called_providers: list[tuple[str, str]] = []
    captured_user_content: list = []

    ai_json = {
        "has_order": True,
        "order_status": "confirmed_or_active",
        "status_note": "تم قراءة صورة إيصال الحجز والمنتج من الشات",
        "customer_name": "هبه السيد",
        "customer_phone": "01023307996",
        "product_id": None,
        "product_name": "بنطلون جوخ شتوي",
        "product_color": "أسود",
        "product_size": "XL",
        "product_price": 385,
        "shipping_cost": 75,
        "quantity": 1,
        "city": "القاهرة",
        "customer_address": "حي الاوركيد الشروق عمارة 54",
        "confidence": 0.92,
        "booking_evidence": [{"sender": "customer", "text": "صورة المنتج + العنوان"}],
    }

    class FakeClient:
        async def get_response(self, messages, options):
            captured_user_content.append(messages[1]["content"])
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(provider_type, model, company_id):
        called_providers.append((provider_type, model))
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    req = _sample_request(
        messages=[
            LegacyChatMessageInput(
                sender="customer",
                content="https://maxp.online/uploads/chat-media/2026-12-26/sample.jpg",
                type="IMAGE",
                created_at="2026-12-26T07:47:44Z",
                image_indices=[1],
            ),
            LegacyChatMessageInput(
                sender="customer",
                content="الاستاذه هبه السيد حي الاوركيد الشروق 01023307996",
                type="TEXT",
                created_at="2026-12-26T07:53:26Z",
            ),
        ],
        images=[
            LegacyChatImageInput(
                index=1,
                sender="customer",
                created_at="2026-12-26T07:47:44Z",
                data_url="data:image/jpeg;base64,/9j/4AAQSkZJRg==",
                mime_type="image/jpeg",
            )
        ],
    )

    res = await extract_legacy_order_from_chat(req)
    assert called_providers[0] == ("GOOGLE", "gemini-2.5-flash")
    assert res["images_analyzed"] == 1
    assert res["data"]["images_analyzed"] == 1
    assert res["data"]["suggestion"]["imagesAnalyzed"] == 1
    assert isinstance(captured_user_content[0], list)
    assert any(p.get("type") == "image_url" for p in captured_user_content[0])
    assert "[صورة #1 مرفقة" in captured_user_content[0][0]["text"]


@pytest.mark.asyncio
async def test_ai_extract_falls_back_to_text_only_when_vision_providers_fail(monkeypatch):
    """If multimodal vision calls fail, falls back gracefully to text-only extraction instead of 502."""
    attempts_seen: list[tuple[str, str, bool]] = []

    ai_json = {
        "has_order": False,
        "order_status": "inquiry_only",
        "status_note": "استفسار فقط",
    }

    class FakeClient:
        def __init__(self, prov, mdl):
            self.prov = prov
            self.mdl = mdl

        async def get_response(self, messages, options):
            is_multimodal = isinstance(messages[1]["content"], list)
            attempts_seen.append((self.prov, self.mdl, is_multimodal))
            if is_multimodal:
                raise RuntimeError("vision temporarily unavailable")
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(provider_type, model, company_id):
        return FakeClient(provider_type, model)

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    req = _sample_request(
        images=[
            LegacyChatImageInput(
                index=1,
                sender="customer",
                data_url="data:image/jpeg;base64,/9j/4AAQSkZJRg==",
            )
        ]
    )
    res = await extract_legacy_order_from_chat(req)
    assert res["success"] is True
    assert res["images_analyzed"] == 0
    assert attempts_seen[0] == ("GOOGLE", "gemini-2.5-flash", True)
    assert attempts_seen[1] == ("DEEPSEEK", "deepseek-flash", True)
    assert attempts_seen[2][2] is False


@pytest.mark.asyncio
async def test_ai_extract_classifies_waitlist_or_preorder_with_warning(monkeypatch):
    """Out-of-stock pre-order / waitlist chats return order_status='waitlist_or_preorder'."""
    ai_json = {
        "has_order": True,
        "order_status": "waitlist_or_preorder",
        "status_note": "اللون الأسود غير متوفر حالياً (حجز انتظار لإبلاغ العميلة عند التوفر قبل الشحن)",
        "customer_name": "هبه السيد",
        "customer_phone": "01023307996",
        "product_id": None,
        "product_name": "بنطلون وايد ليج جوخ شتوي",
        "product_color": "أسود",
        "product_size": "XL",
        "product_price": 385,
        "shipping_cost": 75,
        "quantity": 1,
        "city": "القاهرة",
        "customer_address": "حي الاوركيد الشروق عمارة 54",
        "confidence": 0.95,
        "booking_evidence": [{"sender": "page", "text": "خلص حالياً ابعتي بياناتك نبعته أول ما يتوفر"}],
    }

    class FakeClient:
        async def get_response(self, messages, options):
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(**kwargs):
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    res = await extract_legacy_order_from_chat(_sample_request())
    assert res["data"]["has_order"] is True
    assert res["data"]["order_status"] == "waitlist_or_preorder"
    assert res["data"]["suggestion"]["orderStatus"] == "waitlist_or_preorder"


@pytest.mark.asyncio
async def test_ai_extract_supports_multi_item_mixed_product_orders(monkeypatch):
    """Multi-product orders preserve all items in suggestion.items[] without breaking unit prices."""
    ai_json = {
        "has_order": True,
        "order_status": "confirmed_or_active",
        "status_note": "طلب مكون من منتجين: سوت وبنطلون",
        "customer_name": "منى",
        "customer_phone": "01001987509",
        "product_id": "p_suit2",
        "product_name": "سوت ريب شتوي قطعتين",
        "product_price": 550,
        "shipping_cost": 70,
        "stated_total": 1005,
        "quantity": 1,
        "items": [
            {
                "product_id": "p_suit2",
                "product_name": "سوت ريب شتوي قطعتين",
                "product_color": "نبيتي",
                "product_size": "3XL",
                "product_price": 550,
                "quantity": 1,
            },
            {
                "product_id": None,
                "product_name": "بنطلون جوخ",
                "product_color": "أسود",
                "product_size": "XL",
                "product_price": 385,
                "quantity": 1,
            },
        ],
        "city": "الجيزة",
        "customer_address": "حدائق أكتوبر",
        "confidence": 0.96,
    }

    class FakeClient:
        async def get_response(self, messages, options):
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(**kwargs):
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    res = await extract_legacy_order_from_chat(_sample_request())
    items = res["data"]["suggestion"]["items"]
    assert len(items) == 2
    assert items[0]["productId"] == "p_suit2"
    assert items[0]["productPrice"] == 550.0
    assert items[1]["productName"] == "بنطلون جوخ"
    assert items[1]["productPrice"] == 385.0


@pytest.mark.asyncio
async def test_ai_extract_transcribes_voice_notes_and_injects_into_transcript(monkeypatch):
    """Voice notes are transcribed via Gemini and injected inline before LLM extraction."""
    captured_prompt: list[str] = []

    async def fake_transcribe(mime, b64, instruction):
        return "ايوه يا فندم رقمي 01099887766 والعنوان مدينة نصر شارع مكرم عبيد عمارة 12"

    ai_json = {
        "has_order": True,
        "order_status": "confirmed_or_active",
        "status_note": "تم استخراج العنوان والرقم من الرسالة الصوتية",
        "customer_name": "سلمى",
        "customer_phone": "01099887766",
        "product_name": "سوت شتوي",
        "product_price": 550,
        "quantity": 1,
        "city": "القاهرة",
        "customer_address": "مدينة نصر شارع مكرم عبيد عمارة 12",
        "confidence": 0.93,
    }

    class FakeClient:
        async def get_response(self, messages, options):
            captured_prompt.append(str(messages[1]["content"]))
            return SimpleNamespace(text=json.dumps(ai_json, ensure_ascii=False))

    async def fake_build_provider(**kwargs):
        return FakeClient()

    monkeypatch.setattr("src.api.admin.orders._transcribe_or_parse_via_gemini", fake_transcribe)
    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    req = _sample_request(
        messages=[
            LegacyChatMessageInput(
                sender="customer",
                content="https://maxp.online/uploads/chat-media/voice1.ogg",
                type="AUDIO",
                audio_indices=[1],
            )
        ],
        audios=[
            LegacyChatAudioInput(
                index=1,
                sender="customer",
                data_url="data:audio/ogg;base64,T2dnUw==",
                mime_type="audio/ogg",
            )
        ],
    )

    res = await extract_legacy_order_from_chat(req)
    assert res["audios_analyzed"] == 1
    assert res["data"]["suggestion"]["audiosAnalyzed"] == 1
    assert res["data"]["suggestion"]["customerPhone"] == "01099887766"
    assert "[رسالة صوتية #1 مفرّغة]:" in captured_prompt[0]
    assert "01099887766" in captured_prompt[0]


@pytest.mark.asyncio
async def test_ai_extract_retries_next_provider_when_first_returns_truncated_json(monkeypatch):
    """If provider #1 returns truncated/invalid JSON, retries provider #2 instead of failing with 502."""
    called: list[tuple[str, str]] = []
    valid_json = {
        "has_order": True,
        "order_status": "confirmed_or_active",
        "status_note": "طلب مؤكد",
        "customer_name": "منى",
        "customer_phone": "01001987509",
        "product_name": "سوت",
        "product_price": 550,
        "shipping_cost": 70,
        "quantity": 1,
        "confidence": 0.95,
    }

    class FakeClient:
        def __init__(self, prov, mdl):
            self.prov = prov
            self.mdl = mdl

        async def get_response(self, messages, options):
            assert options.get("max_tokens", 0) >= 2000
            if len(called) == 1:
                return SimpleNamespace(text='{"has_order": true, "status_note": "مقطوع')
            return SimpleNamespace(text=json.dumps(valid_json, ensure_ascii=False))

    async def fake_build_provider(provider_type, model, company_id):
        called.append((provider_type, model))
        return FakeClient(provider_type, model)

    monkeypatch.setattr("src.api.admin.orders.build_provider_client_async", fake_build_provider)

    res = await extract_legacy_order_from_chat(_sample_request())
    assert res["success"] is True
    assert len(called) == 2
    assert called[0] == ("GOOGLE", "gemini-2.5-flash")
    assert called[1] == ("DEEPSEEK", "deepseek-flash")
    assert res["data"]["suggestion"]["productPrice"] == 550.0
