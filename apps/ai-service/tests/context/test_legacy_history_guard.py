"""Tests for legacy pre-connection Facebook history guard & phone/delivered-order resolution."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from src.context.assembler import ContextAssembler
from src.context.providers.active_order import (
    _normalize_eg_phone_match,
    resolve_order_identifiers,
)
from src.pipeline.stages.skills_pipeline import _build_active_order_block


def _make_ctx(**overrides):
    base = {
        "company_id": "comp_1",
        "customer_id": None,
        "conversation_id": None,
        "thread_id": "conv_1",
        "channel": "FACEBOOK",
        "message": "فين الأوردر اللي طلبته الأسبوع اللي فات؟",
        "user_message": "فين الأوردر اللي طلبته الأسبوع اللي فات؟",
        "session": None,
        "agent": None,
        "system_prompt": "Base support prompt.",
        "rag_evidence": "",
        "episodic_memories": [],
        "external_memory_context": {},
        "session_state": None,
        "is_customer_channel": True,
    }
    base.update(overrides)
    return SimpleNamespace(**base)


@pytest.mark.asyncio
async def test_assembler_injects_legacy_history_guard_in_dynamic_tail():
    assembler = ContextAssembler()
    ctx = _make_ctx(
        external_memory_context={
            "hasPreConnectionHistory": True,
            "pageConnectedAt": "2026-10-10T00:00:00.000Z",
            "extractedPhone": "01012345678",
            "historySyncInProgress": True,
        }
    )

    static_prefix, dynamic_tail = await assembler.build_system_prompt_parts(ctx)

    assert "<legacy_history_guard>" not in static_prefix
    assert "<legacy_history_guard>" in dynamic_tail
    assert "2026-10-10T00:00:00.000Z" in dynamic_tail
    assert "01012345678" in dynamic_tail
    assert "order_lookup_by_phone" in dynamic_tail
    assert "escalate_to_human" in dynamic_tail


@pytest.mark.asyncio
async def test_assembler_omits_legacy_history_guard_for_fresh_customer():
    assembler = ContextAssembler()
    ctx = _make_ctx(external_memory_context={"customerName": "أحمد"})

    static_prefix, dynamic_tail = await assembler.build_system_prompt_parts(ctx)

    assert "<legacy_history_guard>" not in static_prefix
    assert "<legacy_history_guard>" not in dynamic_tail


@pytest.mark.asyncio
async def test_assembler_injects_cached_legacy_order_summary_and_waitlist_warning():
    assembler = ContextAssembler()
    ctx = _make_ctx(
        external_memory_context={
            "hasPreConnectionHistory": True,
            "extractedPhone": "01023307996",
            "legacyChatOrderSummary": {
                "productName": "بنطلون وايد ليج جوخ شتوي",
                "productColor": "أسود",
                "productSize": "XL",
                "productPrice": 385,
                "shippingCost": 75,
                "quantity": 1,
                "customerAddress": "حي الاوركيد الشروق عمارة 54",
                "orderStatus": "waitlist_or_preorder",
                "statusNote": "اللون الأسود غير متوفر حالياً (حجز انتظار)",
            },
        }
    )

    static_prefix, dynamic_tail = await assembler.build_system_prompt_parts(ctx)
    assert "<legacy_history_guard>" not in static_prefix
    assert "بنطلون وايد ليج جوخ شتوي" in dynamic_tail
    assert "waitlist_or_preorder" in dynamic_tail
    assert "تنبيه حجز انتظار" in dynamic_tail
    assert "حي الاوركيد الشروق عمارة 54" in dynamic_tail


def test_normalize_eg_phone_match_handles_arabic_and_country_code():
    assert _normalize_eg_phone_match("٠١٠٠١٢٣٤٥٦٧") == "01001234567"
    assert _normalize_eg_phone_match("+201112345678") == "01112345678"
    assert _normalize_eg_phone_match("00201212345678") == "01212345678"


@pytest.mark.asyncio
async def test_resolve_order_identifiers_picks_extracted_phone_from_memory_context():
    ctx = _make_ctx(
        external_memory_context={"extractedPhone": "٠١٠٩٨٧٦٥٤٣٢"},
    )
    ids = await resolve_order_identifiers(ctx)
    assert ids["phone"] == "01098765432"


@pytest.mark.asyncio
async def test_active_order_query_includes_recently_delivered_fallback(monkeypatch):
    captured_sql: list[str] = []

    class FakeResult:
        def __init__(self, value):
            self._value = value

        def mappings(self):
            return self

        def first(self):
            return self._value

        def all(self):
            return self._value or []

    class FakeSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def execute(self, query, params):
            sql = str(query)
            captured_sql.append(sql)
            if "FROM public.orders o" in sql:
                return FakeResult({
                    "orderNumber": "ORD-DELIV-1",
                    "status": "DELIVERED",
                    "payment_method": "CASH",
                    "payment_status": "PAID",
                    "total": 450.0,
                    "currency": "EGP",
                    "address": "المعادي",
                    "governorate": "القاهرة",
                    "city": "المعادي",
                    "created_at": "2026-10-08",
                })
            return FakeResult([])

    async def fake_ids(ctx):
        return {"conv": None, "cust": None, "phone": "01098765432"}

    monkeypatch.setattr(
        "src.pipeline.stages.skills_pipeline._resolve_order_identifiers", fake_ids
    )
    import src.db.session as db_session
    monkeypatch.setattr(db_session, "async_session", lambda: FakeSession())

    block = await _build_active_order_block(_make_ctx())
    assert "ORD-DELIV-1" in block
    assert "DELIVERED" in block
    assert any("interval '14 days'" in q and "CASE WHEN o.status = 'DELIVERED'" in q for q in captured_sql)
