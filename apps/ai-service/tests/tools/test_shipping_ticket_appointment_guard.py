from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest

from src.tools.definitions.order import _format_order_lookup
from src.tools.definitions.shipping import (
    ShipmentConversationGetInput,
    ShippingTicketCreateInput,
    _format_shipment_track,
    shipment_conversation_get,
    shipping_ticket_create,
)
from src.tools.definitions.shipping_threads import (
    ShippingCustomerAnswerInput,
    shipping_customer_answer,
)
from src.tools.shipping_appointments import (
    appointment_from_messages,
    appointment_info,
    is_delay_courier_ticket,
    parse_postponement_date,
)


def test_delay_courier_ticket_detection():
    assert is_delay_courier_ticket(category_id=19, explicit_category=True) is True
    assert is_delay_courier_ticket(category_id="26", explicit_category=True) is True
    # Explicit non-delay category wins even if the wording mentions the courier.
    assert is_delay_courier_ticket(
        category_id=22, explicit_category=True, content="المندوب مكلمنيش"
    ) is False
    assert is_delay_courier_ticket(
        category_id=19, explicit_category=False, content="العميل يطلب تعديل عنوان"
    ) is False
    assert is_delay_courier_ticket(
        explicit_category=False, content="العميل بيقول المندوب مكلمنيش ومتأخر"
    ) is True


def test_appointment_info_flags_future_and_past_appointments():
    now = datetime(2026, 12, 23, 10, 0, tzinfo=timezone.utc)

    future = appointment_info(
        {
            "isScheduled": True,
            "scheduledDeliveryDate": now + timedelta(hours=5),
            "scheduledNotes": "العميل موجود بعد العصر",
        },
        now_utc=now,
    )
    assert future["isScheduled"] is True
    assert future["appointmentNotDue"] is True
    assert future["scheduledNotes"] == "العميل موجود بعد العصر"
    assert future["scheduledDeliveryLabel"]

    past = appointment_info(
        {"isScheduled": True, "scheduledDeliveryDate": now - timedelta(hours=2)},
        now_utc=now,
    )
    assert past["appointmentNotDue"] is False

    unscheduled = appointment_info(
        {"isScheduled": False, "scheduledDeliveryDate": now + timedelta(days=1)},
        now_utc=now,
    )
    assert unscheduled["isScheduled"] is False
    assert unscheduled["appointmentNotDue"] is False


def test_date_only_appointment_stays_due_until_end_of_day():
    now = datetime(2026, 12, 23, 10, 0, tzinfo=timezone.utc)
    date_only = datetime(2026, 12, 23, 0, 0, tzinfo=timezone.utc)
    info = appointment_info(
        {"isScheduled": True, "scheduledDeliveryDate": date_only},
        now_utc=now,
    )
    assert info["appointmentNotDue"] is True


def test_parse_postponement_date_from_carrier_message():
    parsed = parse_postponement_date("تأجيل إلى (20-12-2026) والسبب هو (العميل لا يستجيب للتواصل)")
    assert parsed is not None
    assert parsed.date().isoformat() == "2026-12-20"
    assert parse_postponement_date("تأجيل إلى (٢٠-١٢-٢٠٢٦)") is not None
    assert parse_postponement_date("تاريخ الشحن 20-12-2026") is None

    now = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)
    info = appointment_from_messages(
        [{"message": "تأجيل إلى (20-12-2026) والسبب هو (العميل لا يستجيب للتواصل)"}],
        now_utc=now,
    )
    assert info["appointmentNotDue"] is True
    assert "2026-12-20" in info["scheduledDeliveryDate"]

    after = appointment_from_messages(
        [{"message": "تأجيل إلى (20-12-2026)"}],
        now_utc=datetime(2026, 12, 21, 10, 0, tzinfo=timezone.utc),
    )
    assert after["appointmentNotDue"] is False


def test_appointment_info_falls_back_to_delay_reason_text():
    now = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)
    info = appointment_info(
        {"isScheduled": False, "delayReason": "تأجيل إلى (20-12-2026) والسبب هو (العميل لا يستجيب)"},
        now_utc=now,
    )
    assert info["isScheduled"] is True
    assert info["appointmentNotDue"] is True


@pytest.mark.asyncio
async def test_shipping_ticket_create_blocks_early_courier_late_ticket():
    future_date = datetime.now(timezone.utc) + timedelta(days=1)
    fake_client = AsyncMock()

    with patch("src.db.session.async_session") as mock_factory, \
         patch(
             "src.tools.repositories.order_repository.OrderRepository.get_order",
             new_callable=AsyncMock,
         ) as mock_get_order, \
         patch("src.tools.backend_client.get_backend_client", return_value=fake_client):
        mock_factory.return_value.__aenter__.return_value = AsyncMock()
        mock_get_order.return_value = {
            "isScheduled": True,
            "scheduledDeliveryDate": future_date,
            "scheduledNotes": "العميل موجود بعد العصر",
        }

        res = await shipping_ticket_create(ShippingTicketCreateInput(
            company_id="comp_1",
            code="ORD-1",
            content="المندوب مكلمنيش ومتأخر",
            category_id=26,
        ))

    inner = res["result"]
    assert inner["success"] is False
    assert inner["errorCode"] == "APPOINTMENT_NOT_DUE"
    assert "الميعاد" in inner["error"]
    assert inner["appointment"]["scheduledDeliveryDate"]
    fake_client.create_shipping_ticket.assert_not_awaited()


@pytest.mark.asyncio
async def test_shipping_ticket_create_blocks_postponed_conversation_before_appointment():
    future = datetime.now(timezone.utc) + timedelta(days=2)
    future_text = future.strftime("%d-%m-%Y")
    fake_client = AsyncMock()
    fake_client.get_shipment_conversation_messages.return_value = {
        "success": True,
        "messages": [
            {"message": f"تأجيل إلى ({future_text}) والسبب هو (العميل لا يستجيب للتواصل)", "your_message": 0}
        ],
    }

    with patch("src.db.session.async_session") as mock_factory, \
         patch(
             "src.tools.repositories.order_repository.OrderRepository.get_order",
             new_callable=AsyncMock,
         ) as mock_get_order, \
         patch("src.tools.backend_client.get_backend_client", return_value=fake_client):
        mock_factory.return_value.__aenter__.return_value = AsyncMock()
        mock_get_order.return_value = {
            "isScheduled": False,
            "turboTrackingNumber": "39370588",
        }

        res = await shipping_ticket_create(ShippingTicketCreateInput(
            company_id="comp_1",
            code="ORD-1",
            content="المندوب مكلمنيش ومتأخر",
            category_id=26,
        ))

    inner = res["result"]
    assert inner["success"] is False
    assert inner["errorCode"] == "APPOINTMENT_NOT_DUE"
    assert inner["appointment"]["scheduledDeliveryDate"]
    fake_client.create_shipping_ticket.assert_not_awaited()


@pytest.mark.asyncio
async def test_shipment_conversation_get_exposes_postponement_appointment():
    future = datetime.now(timezone.utc) + timedelta(days=2)
    future_text = future.strftime("%d-%m-%Y")

    class _Client:
        async def get_shipment_conversation_messages(self, company_id, code):
            return {
                "success": True,
                "can_send": True,
                "messages": [
                    {"sender_name": "تربو", "message": f"تأجيل إلى ({future_text})", "your_message": 0}
                ],
                "matchedOrder": {"orderNumber": "ORD-1"},
            }

    with patch("src.tools.backend_client.get_backend_client", return_value=_Client()):
        res = await shipment_conversation_get(ShipmentConversationGetInput(code="39370588", company_id="comp_1"))

    assert res["success"] is True
    assert res["appointmentNotDue"] is True
    assert res["postponedAppointmentDate"]
    assert future.strftime("%Y-%m-%d") in res["postponedAppointmentLabel"]


@pytest.mark.asyncio
async def test_shipping_ticket_create_allows_after_appointment_passes():
    past_date = datetime.now(timezone.utc) - timedelta(days=2)
    fake_client = AsyncMock()
    fake_client.create_shipping_ticket.return_value = {"ticketId": 999, "message": "ok"}

    with patch("src.db.session.async_session") as mock_factory, \
         patch(
             "src.tools.repositories.order_repository.OrderRepository.get_order",
             new_callable=AsyncMock,
         ) as mock_get_order, \
         patch("src.tools.backend_client.get_backend_client", return_value=fake_client):
        mock_factory.return_value.__aenter__.return_value = AsyncMock()
        mock_get_order.return_value = {
            "isScheduled": True,
            "scheduledDeliveryDate": past_date,
        }

        res = await shipping_ticket_create(ShippingTicketCreateInput(
            company_id="comp_1",
            code="ORD-1",
            content="المندوب مكلمنيش ومتأخر",
            category_id=26,
        ))

    assert res["result"]["success"] is True
    fake_client.create_shipping_ticket.assert_awaited_once()


@pytest.mark.asyncio
async def test_shipping_ticket_create_allows_non_delay_ticket_before_appointment():
    future_date = datetime.now(timezone.utc) + timedelta(days=1)
    fake_client = AsyncMock()
    fake_client.create_shipping_ticket.return_value = {"ticketId": 1000, "message": "ok"}

    with patch("src.db.session.async_session") as mock_factory, \
         patch(
             "src.tools.repositories.order_repository.OrderRepository.get_order",
             new_callable=AsyncMock,
         ) as mock_get_order, \
         patch("src.tools.backend_client.get_backend_client", return_value=fake_client):
        mock_factory.return_value.__aenter__.return_value = AsyncMock()
        mock_get_order.return_value = {
            "isScheduled": True,
            "scheduledDeliveryDate": future_date,
        }

        res = await shipping_ticket_create(ShippingTicketCreateInput(
            company_id="comp_1",
            code="ORD-1",
            content="العميل يطلب تغيير العنوان",
            category_id=22,
        ))

    assert res["result"]["success"] is True
    mock_get_order.assert_not_awaited()
    fake_client.create_shipping_ticket.assert_awaited_once()


def test_shipment_track_formatter_includes_appointment():
    text = _format_shipment_track({
        "result": {
            "found": True,
            "orderNumber": "ORD-1",
            "shippingCompany": "تربو للشحن (Turbo)",
            "trackingNumber": "123",
            "status": "قيد التنفيذ",
            "scheduledDeliveryDate": "2026-12-24T15:00:00+00:00",
            "scheduledDeliveryLabel": "الثلاثاء 2026-12-24 05:00 PM",
            "scheduledNotes": "بعد العصر",
        }
    })
    assert "موعد التوصيل المتفق عليه" in text
    assert "بعد العصر" in text


def test_order_lookup_formatter_includes_appointment():
    text = _format_order_lookup({
        "order": {
            "found": True,
            "orderNumber": "ORD-1",
            "status": "CONFIRMED",
            "scheduledDeliveryDate": "2026-12-24T15:00:00+00:00",
            "scheduledDeliveryLabel": "الثلاثاء 2026-12-24 05:00 PM",
            "scheduledNotes": "بعد العصر",
        }
    })
    assert "موعد التوصيل المتفق عليه" in text
    assert "بعد العصر" in text


@pytest.mark.asyncio
async def test_customer_answer_surfaces_appointment(monkeypatch):
    future_date = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()

    class _Client:
        async def track_shipment_by_code(self, company_id, code):
            return {
                "success": True,
                "data": {
                    "status": "قيد التنفيذ",
                    "internalStatus": "processing",
                    "isScheduled": True,
                    "scheduledDeliveryDate": future_date,
                    "scheduledNotes": "العميل موجود بعد العصر",
                },
            }

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _Client())
    res = await shipping_customer_answer(ShippingCustomerAnswerInput(
        order_or_tracking_code="123", company_id="comp_1",
    ))
    assert "موعد التوصيل المتفق عليه" in res["answer"]
    assert res["appointmentNotDue"] is True
