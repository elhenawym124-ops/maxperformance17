from __future__ import annotations

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.definitions.shipping import (
    ShippingTicketCreateInput,
    ShippingTicketGetInput,
    ShippingTicketReplyInput,
    shipping_ticket_create,
    shipping_ticket_get,
    shipping_ticket_reply,
)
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


class _TicketClient:
    def __init__(self, ticket=None):
        self._ticket = ticket or {}
        self.sent: list[str] = []
        self.created: list[dict] = []

    async def get_shipping_ticket(self, company_id, ticket_id):
        return {"success": True, "ticket": self._ticket}

    async def reply_shipping_ticket(self, *, company_id, ticket_id, message):
        self.sent.append(message)
        return {"success": True}

    async def get_shipping_ticket_categories(self, company_id):
        return {}

    async def create_shipping_ticket(self, **kwargs):
        self.created.append(kwargs)
        return {"success": True, "ticketId": 1}


@pytest.mark.asyncio
@pytest.mark.parametrize(("code", "expected"), [("3199577", ""), ("HZ6003228", "HZ6003228"), (None, "")])
async def test_ticket_number_is_never_reported_as_shipment_code(monkeypatch, code, expected):
    """Live ticket 3199577 (2026-12-24): Turbo echoed the ticket number as `code`."""
    _use_client(monkeypatch, _TicketClient({"code": code, "messages": []}))
    res = await shipping_ticket_get(ShippingTicketGetInput(ticket_id="3199577", company_id="comp_qa"))
    assert res["code"] == expected


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("message", "is_sent"),
    [
        ("صباح الخير يا فندم، كود الشحنة هو 3199577 — برجاء التأكيد", False),
        ("كود الشحنة الصحيح هو 3199577، وبرجاء تأكيد الموعد", False),
        ("3199577 — العميلة طلبت استلام الشحنة يوم السبت", False),
        ("كود الشحنة HZ6003228، والتذكرة 3199577 لسه مفتوحة", True),
        ("متابعة الشحنة في التذكرة 3199577 لسه مفتوحة", True),
        ("المتجر هيبعت كود الشحنة، برجاء إبقاء التذكرة مفتوحة", True),
    ],
)
async def test_reply_never_sends_ticket_number_as_shipment_code(monkeypatch, message, is_sent):
    client = _TicketClient()
    _use_client(monkeypatch, client)
    res = await shipping_ticket_reply(ShippingTicketReplyInput(
        ticket_id=3199577, message=message, company_id="comp_qa",
    ))
    assert res["result"]["success"] is is_sent
    assert bool(client.sent) is is_sent


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("fields", "is_created"),
    [({}, False), ({"code": " "}, False), ({"code": "HZ6003228"}, True), ({"related_to": "others"}, True)],
)
async def test_shipment_ticket_needs_a_code(monkeypatch, fields, is_created):
    client = _TicketClient()
    _use_client(monkeypatch, client)
    res = await shipping_ticket_create(ShippingTicketCreateInput(
        content="العميلة تطلب استلام الشحنة يوم السبت.", category_id=22, company_id="comp_qa", **fields,
    ))
    assert res["result"]["success"] is is_created
    assert bool(client.created) is is_created


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("carriers", "is_created"),
    [(["MEGA"], False), (["MEGA", "TURBO"], True), (["TURBO"], True), (["MANUAL"], True), ([], True)],
)
async def test_turbo_ticket_is_refused_for_another_carriers_shipment(monkeypatch, carriers, is_created):
    """Live tickets 3199558/3200641/3200710: Mega shipments were reported to Turbo."""
    client = _TicketClient()
    _use_client(monkeypatch, client)

    async def _order(company_id, code):
        return {"shipments": [{"carrierCode": c, "shippingCompany": c.title()} for c in carriers]}

    monkeypatch.setattr("src.tools.definitions.shipping._load_order_for_appointment_guard", _order)
    res = await shipping_ticket_create(ShippingTicketCreateInput(
        content="الشحنة رجعت مرتجع", code="HZ6003228", category_id=67, company_id="comp_qa",
    ))
    assert res["result"]["success"] is is_created
    assert bool(client.created) is is_created
    if not is_created:
        assert res["result"]["errorCode"] == "WRONG_CARRIER"
        assert "Mega" in res["result"]["error"]


@pytest.mark.asyncio
async def test_customer_answer_uses_local_non_turbo_carrier_without_hitting_turbo(monkeypatch):
    client = _MockClient(exc=AssertionError("Turbo tracking must not be called for Bosta orders"))
    _use_client(monkeypatch, client)

    class _CtxMgr:
        async def __aenter__(self):
            return object()

        async def __aexit__(self, *args):
            return False

    class _FakeOrderRepo:
        def __init__(self, _sess):
            pass

        async def get_order(self, company_id, code):
            return {
                "orderNumber": "ORD-BOSTA-1",
                "trackingNumber": "BST-100200",
                "shippingCarrier": "BOSTA",
                "shippingCompany": "بوسطة (Bosta)",
                "shipmentStatus": "OUT_FOR_DELIVERY",
                "captainName": "أحمد",
                "captainPhone": "01099998888",
            }

    import src.db.session as _db_mod
    import src.tools.repositories.order_repository as _repo_mod

    monkeypatch.setattr(_db_mod, "async_session", lambda: _CtxMgr())
    monkeypatch.setattr(_repo_mod, "OrderRepository", _FakeOrderRepo)

    res = await shipping_customer_answer(ShippingCustomerAnswerInput(
        order_or_tracking_code="ORD-BOSTA-1", company_id="comp_bosta",
    ))

    assert client.calls == []
    assert res["success"] is True
    assert res["found"] is True
    assert res["carrier"] == "بوسطة (Bosta)"
    assert "تربو" not in res["answer"]
    assert "BST-100200" in res["answer"]
    assert "أحمد" in res["answer"]
