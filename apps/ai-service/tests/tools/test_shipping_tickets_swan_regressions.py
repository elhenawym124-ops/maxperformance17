from __future__ import annotations

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.definitions.shipping_threads import (
    ShippingCustomerAnswerInput,
    shipping_customer_answer,
)


class _MockClient:
    def __init__(self, response=None, exc=None):
        self._response = response
        self._exc = exc
        self.calls: list[tuple[str, str]] = []

    async def track_shipment_by_code(self, company_id, code):
        self.calls.append((company_id, code))
        if self._exc is not None:
            raise self._exc
        return self._response


def _use_client(monkeypatch, client):
    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: client)


@pytest.mark.asyncio
async def test_customer_answer_accepts_normalized_turbo_tracking_code(monkeypatch):
    """Swan live shape: backend /track returns normalized Turbo shipment fields."""
    client = _MockClient(response={
        "success": True,
        "data": {
            "code": "39351598",
            "barCode": None,
            "status": "قيد التنفيذ",
            "statusCode": 3,
            "internalStatus": "processing",
            "returnReason": None,
            "delayReason": None,
            "branch": "الضبعة الرئيسي 1",
            "captain": None,
            "captainNumber1": None,
            "captainNumber2": None,
            "invoiceNumber": "ORD-316775-185",
        },
    })
    _use_client(monkeypatch, client)

    res = await shipping_customer_answer(ShippingCustomerAnswerInput(
        order_or_tracking_code="39351598", company_id="comp_qa",
    ))

    assert client.calls == [("comp_qa", "39351598")]
    assert res["success"] is True
    assert res["found"] is True
    assert res["statusArabic"] == "قيد التنفيذ"
    assert "Turbo" in res["carrier"]
    assert "تربو" in res["answer"]
    assert "شركة الشحن" not in res["answer"]
    assert "محدث قريباً" not in res["answer"]
    assert "39351598" in res["answer"]


@pytest.mark.asyncio
async def test_customer_answer_translates_internal_status_and_reads_captain(monkeypatch):
    client = _MockClient(response={
        "success": True,
        "data": {
            "status": "تم الشحن",
            "internalStatus": "out_for_delivery",
            "captain": "كابتن تجريبي",
            "captainNumber1": "01000000000",
        },
    })
    _use_client(monkeypatch, client)

    res = await shipping_customer_answer(ShippingCustomerAnswerInput(
        order_or_tracking_code="ORD-TEST-001", company_id="comp_qa",
    ))

    assert res["found"] is True
    assert res["statusArabic"] == "خرجت مع المندوب للتسليم اليوم"
    assert "Turbo" in res["carrier"]
    assert "كابتن تجريبي" in res["answer"]
    assert "01000000000" in res["answer"]


@pytest.mark.asyncio
async def test_customer_answer_404_is_clean_not_found(monkeypatch):
    client = _MockClient(exc=BackendAPIError("Order not found", status_code=404))
    _use_client(monkeypatch, client)

    res = await shipping_customer_answer(ShippingCustomerAnswerInput(
        order_or_tracking_code="39351598", company_id="comp_qa",
    ))

    assert res["success"] is True
    assert res["found"] is False
    assert "error" not in res
    assert "لم يتم العثور" in res["answer"]


@pytest.mark.asyncio
async def test_customer_answer_upstream_failure_is_reported_as_failed(monkeypatch):
    client = _MockClient(exc=BackendAPIError("upstream timeout", status_code=503))
    _use_client(monkeypatch, client)

    res = await shipping_customer_answer(ShippingCustomerAnswerInput(
        order_or_tracking_code="39351598", company_id="comp_qa",
    ))

    assert res["success"] is False
    assert res["found"] is False
    assert res["error"] == "upstream timeout"
    assert "تعذر" in res["answer"]
