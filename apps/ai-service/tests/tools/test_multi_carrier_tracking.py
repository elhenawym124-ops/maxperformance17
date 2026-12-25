"""Unit tests for multi-carrier live shipment tracking (Bosta + QP Express + Turbo)."""

from __future__ import annotations

from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, patch

import pytest

from src.tools.definitions.shipping import (
    ShipmentTrackInput,
    _normalize_bosta_tracking,
    _normalize_qp_express_tracking,
    shipment_track,
)
from src.tools.definitions.shipping_threads import (
    ShippingCustomerAnswerInput,
    shipping_customer_answer,
)


def _fake_session_factory():
    @asynccontextmanager
    async def _ctx():
        yield object()

    return _ctx


def test_normalize_bosta_tracking_maps_state_and_courier():
    normalized = _normalize_bosta_tracking(
        {
            "success": True,
            "data": {
                "CurrentStatus": {
                    "state": "Delivering",
                    "timestamp": "2026-12-25T10:30:00Z",
                    "hub": "Maadi Hub",
                },
                "courier": {"name": "أحمد علي", "phone": "01099887766"},
                "TransitEvents": [
                    {"state": "Picked up", "timestamp": "2026-12-24T12:00:00Z", "hub": "Cairo Hub"},
                    {"state": "Delivering", "timestamp": "2026-12-25T10:30:00Z", "hub": "Maadi Hub"},
                ],
            },
        }
    )
    assert normalized is not None
    assert normalized["provider"] == "BOSTA"
    assert normalized["internalStatus"] == "OUT_FOR_DELIVERY"
    assert normalized["captainName"] == "أحمد علي"
    assert normalized["captainPhone"] == "01099887766"
    assert normalized["branchName"] == "Maadi Hub"
    assert len(normalized["orderStatusHistory"]) == 2


def test_normalize_qp_express_tracking_maps_driver_and_status():
    normalized = _normalize_qp_express_tracking(
        {
            "success": True,
            "data": {
                "found": True,
                "trackingNumber": "QP-9910",
                "status": "OUT_FOR_DELIVERY",
                "statusLabel": "خارج للتسليم",
                "driverName": "محمد حسن",
                "driverPhone": "01122334455",
                "city": "الإسكندرية",
                "updatedDate": "2026-12-25 14:00",
            },
        }
    )
    assert normalized is not None
    assert normalized["provider"] == "QP_EXPRESS"
    assert normalized["internalStatus"] == "OUT_FOR_DELIVERY"
    assert normalized["captainName"] == "محمد حسن"
    assert normalized["captainPhone"] == "01122334455"
    assert normalized["branchName"] == "الإسكندرية"

    assert _normalize_qp_express_tracking({"success": True, "data": {"found": False}}) is None


@pytest.mark.asyncio
async def test_shipment_track_dispatches_to_bosta_without_calling_turbo():
    local_order = {
        "orderNumber": "ORD-BOSTA-1",
        "status": "SHIPPED",
        "shipmentStatus": "IN_TRANSIT",
        "shippingCarrier": "BOSTA",
        "shippingCompany": "بوستا (Bosta)",
        "trackingNumber": "7741209",
    }
    fake_client = AsyncMock()
    fake_client.track_bosta_shipment = AsyncMock(
        return_value={
            "success": True,
            "data": {
                "CurrentStatus": {"state": "Delivering", "hub": "Nasr City"},
                "courier": {"name": "محمود", "phone": "01011223344"},
            },
        }
    )
    fake_client.track_shipment_by_code = AsyncMock()

    with (
        patch("src.db.session.async_session", _fake_session_factory()),
        patch(
            "src.tools.repositories.order_repository.OrderRepository.get_order",
            AsyncMock(return_value=local_order),
        ),
        patch("src.tools.backend_client.get_backend_client", return_value=fake_client),
    ):
        res = await shipment_track(ShipmentTrackInput(tracking_code="ORD-BOSTA-1", company_id="comp_bosta"))

    assert res["found"] is True
    assert res["shippingCarrier"] == "BOSTA"
    assert res["status"] == "OUT_FOR_DELIVERY"
    assert res["captainName"] == "محمود"
    assert res["branchName"] == "Nasr City"
    fake_client.track_bosta_shipment.assert_awaited_once_with("comp_bosta", "7741209")
    fake_client.track_shipment_by_code.assert_not_awaited()


@pytest.mark.asyncio
async def test_shipment_track_dispatches_to_qp_express_and_falls_back_on_api_error():
    local_order = {
        "orderNumber": "ORD-QP-1",
        "status": "SHIPPED",
        "shipmentStatus": "IN_TRANSIT",
        "shippingCarrier": "QP_EXPRESS",
        "shippingCompany": "كيو بي إكسبريس",
        "trackingNumber": "QP-8821",
    }
    fake_client = AsyncMock()
    fake_client.track_qp_express_shipment = AsyncMock(side_effect=RuntimeError("QP timeout"))
    fake_client.track_shipment_by_code = AsyncMock()

    with (
        patch("src.db.session.async_session", _fake_session_factory()),
        patch(
            "src.tools.repositories.order_repository.OrderRepository.get_order",
            AsyncMock(return_value=local_order),
        ),
        patch("src.tools.backend_client.get_backend_client", return_value=fake_client),
    ):
        res = await shipment_track(ShipmentTrackInput(tracking_code="ORD-QP-1", company_id="comp_qp"))

    # Falls back cleanly to local DB order/shipment state without crashing or hitting Turbo.
    assert res["found"] is True
    assert res["shippingCarrier"] == "QP_EXPRESS"
    assert res["status"] == "IN_TRANSIT"
    assert res["trackingNumber"] == "QP-8821"
    fake_client.track_qp_express_shipment.assert_awaited_once_with("comp_qp", "QP-8821")
    fake_client.track_shipment_by_code.assert_not_awaited()


@pytest.mark.asyncio
async def test_shipping_customer_answer_uses_live_bosta_status():
    local_order = {
        "orderNumber": "ORD-BOSTA-2",
        "status": "SHIPPED",
        "shipmentStatus": "PICKED_UP",
        "shippingCarrier": "BOSTA",
        "shippingCompany": "بوستا (Bosta)",
        "trackingNumber": "8899001",
    }
    fake_client = AsyncMock()
    fake_client.track_bosta_shipment = AsyncMock(
        return_value={
            "success": True,
            "data": {
                "CurrentStatus": {"state": "Delivering", "timestamp": "2026-12-25T11:00:00Z"},
                "courier": {"name": "طارق", "phone": "01200001111"},
            },
        }
    )
    fake_client.track_shipment_by_code = AsyncMock()

    with (
        patch("src.db.session.async_session", _fake_session_factory()),
        patch(
            "src.tools.repositories.order_repository.OrderRepository.get_order",
            AsyncMock(return_value=local_order),
        ),
        patch("src.tools.backend_client.get_backend_client", return_value=fake_client),
    ):
        res = await shipping_customer_answer(
            ShippingCustomerAnswerInput(order_or_tracking_code="ORD-BOSTA-2", company_id="comp_bosta")
        )

    assert res["success"] is True
    assert res["found"] is True
    assert res["liveTracked"] is True
    assert res["status"] == "OUT_FOR_DELIVERY"
    assert "بوستا" in res["answer"]
    assert "خرجت مع المندوب للتسليم اليوم" in res["answer"]
    assert "طارق" in res["answer"]
    fake_client.track_shipment_by_code.assert_not_awaited()


@pytest.mark.asyncio
async def test_shipment_track_skips_bosta_api_when_order_has_no_tracking_number():
    local_order = {
        "orderNumber": "ORD-UNSHIPPED-1",
        "status": "CONFIRMED",
        "shipmentStatus": "",
        "shippingCarrier": "BOSTA",
        "shippingCompany": "بوستا (Bosta)",
        "trackingNumber": "",
    }
    fake_client = AsyncMock()
    fake_client.track_bosta_shipment = AsyncMock()
    fake_client.track_shipment_by_code = AsyncMock()

    with (
        patch("src.db.session.async_session", _fake_session_factory()),
        patch(
            "src.tools.repositories.order_repository.OrderRepository.get_order",
            AsyncMock(return_value=local_order),
        ),
        patch("src.tools.backend_client.get_backend_client", return_value=fake_client),
    ):
        res = await shipment_track(ShipmentTrackInput(tracking_code="ORD-UNSHIPPED-1", company_id="comp_bosta"))

    assert res["found"] is True
    assert res["status"] == "CONFIRMED"
    fake_client.track_bosta_shipment.assert_not_awaited()
    fake_client.track_shipment_by_code.assert_not_awaited()


@pytest.mark.asyncio
async def test_backend_client_url_encodes_tracking_codes():
    from src.tools.backend_client import BackendClient

    client = BackendClient.__new__(BackendClient)
    client._request = AsyncMock(return_value={"success": True, "data": {}})

    await client.track_bosta_shipment("c1", "../cancel/123?x=1#frag")
    await client.track_qp_express_shipment("c1", "QP/99 88")
    await client.track_shipment_by_code("c1", "ORD#42/1")

    paths = [call.args[1] for call in client._request.await_args_list]
    assert paths[0] == "/api/v1/bosta/track/..%2Fcancel%2F123%3Fx%3D1%23frag"
    assert paths[1] == "/api/v1/qp-express/track/QP%2F99%2088"
    assert paths[2] == "/api/v1/turbo/orders/ORD%2342%2F1/track"

