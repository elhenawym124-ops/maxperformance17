"""Tests for AI-first legacy chat order extraction and legacy agent tool inheritance."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from src.agents.base import BaseAgent, BaseAgentConfig
from src.api.admin.orders import (
    LegacyCatalogProductInput,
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
