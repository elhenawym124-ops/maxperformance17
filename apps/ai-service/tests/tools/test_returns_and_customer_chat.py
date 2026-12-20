from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from src.pipeline.stages.skills_pipeline import _filter_skills_for_agent
from src.tools.definitions.customer_chat import (
    CustomerChatHistoryInput,
    customer_chat_history,
)
from src.tools.definitions.returns import (
    ReturnCourierAuditInput,
    ReturnRequestUpdateInput,
    return_courier_audit,
    return_request_update,
)
from src.tools.registry import get_skill_registry, unclassified_mutating_tools
from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, merge_role_shipping_tools


def test_no_unclassified_mutating_tools():
    assert unclassified_mutating_tools() == []


def test_merge_role_shipping_tools_populates_returns_and_chat_for_support():
    merged = merge_role_shipping_tools(["order_lookup", "shipping_ticket_list"], "SUPPORT")
    for tool_name in (
        "return_requests_list",
        "return_request_get",
        "return_options_list",
        "return_request_update",
        "return_contact_record",
        "return_courier_audit",
        "customer_chat_history",
    ):
        assert tool_name in merged


def test_merchant_only_tools_blocked_on_customer_channel():
    registry = get_skill_registry()
    agent = SimpleNamespace(
        id="agent_1",
        name="ياسمين",
        role="SUPPORT",
        allowed_skills=[],
        allowed_tools=[
            "product_search",
            "return_requests_list",
            "return_request_update",
            "return_courier_audit",
            "customer_chat_history",
        ],
    )

    for tool_name in ("return_requests_list", "return_request_update", "return_courier_audit", "customer_chat_history"):
        assert tool_name in MERCHANT_OPS_ONLY_TOOLS

    customer_ctx = SimpleNamespace(agent=agent, is_customer_channel=True, channel="whatsapp", memory_context={})
    customer_tools = {t.name for t in _filter_skills_for_agent(customer_ctx, registry)}
    assert "product_search" in customer_tools
    assert "return_requests_list" not in customer_tools
    assert "return_request_update" not in customer_tools
    assert "return_courier_audit" not in customer_tools
    assert "customer_chat_history" not in customer_tools

    merchant_ctx = SimpleNamespace(agent=agent, is_customer_channel=False, channel="dashboard", memory_context={})
    merchant_tools = {t.name for t in _filter_skills_for_agent(merchant_ctx, registry)}
    assert {
        "return_requests_list",
        "return_request_update",
        "return_courier_audit",
        "customer_chat_history",
    }.issubset(merchant_tools)


def test_return_request_update_sends_all_fields():
    mock_client = SimpleNamespace(
        request_capability=AsyncMock(
            side_effect=[
                {"data": [{"id": "ret_1", "order": {"orderNumber": "ORD-417662-747"}}]},
                {"id": "ret_1", "order": {"orderNumber": "ORD-417662-747"}},
                {"id": "ret_1", "isReviewed": True, "responsibleParty": "SHIPPING"},
            ]
        )
    )
    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = asyncio.run(
            return_request_update(
                ReturnRequestUpdateInput(
                    company_id="comp_1",
                    return_id_or_order="ORD-417662-747",
                    is_reviewed=True,
                    responsible_party="SHIPPING",
                    reason_id="rsn_1",
                    return_type_id="rtype_sender",
                    shipping_company_id="sc_turbo",
                    shipping_return_cost=70.0,
                    settlement_amount=0.0,
                    admin_notes="المندوب لم يذهب للعميل",
                )
            )
        )
    assert res["result"]["success"] is True
    put_call = mock_client.request_capability.call_args_list[-1]
    assert put_call.args[0] == "PUT"
    assert put_call.args[1] == "/api/v1/returns/requests/ret_1"
    body = put_call.kwargs["json_body"]
    assert body["responsibleParty"] == "SHIPPING"
    assert body["returnTypeId"] == "rtype_sender"
    assert body["shippingReturnCost"] == 70.0
    assert body["isReviewed"] is True


def test_return_courier_audit_flags_fraud_discrepancy():
    mock_client = SimpleNamespace(
        request_capability=AsyncMock(
            side_effect=[
                {
                    "data": [
                        {
                            "id": "ret_1",
                            "trackingNumber": "39440526",
                            "order": {"orderNumber": "ORD-417662-747", "turboTrackingNumber": "39440526"},
                            "customer": {"phone": "01223506237"},
                        }
                    ]
                },
                {
                    "id": "ret_1",
                    "customerNotes": "رفض الاستلام",
                    "order": {"orderNumber": "ORD-417662-747", "turboTrackingNumber": "39440526"},
                    "customer": {"phone": "01223506237"},
                },
            ]
        ),
        track_shipment_by_code=AsyncMock(
            return_value={
                "success": True,
                "data": {
                    "code": "39440526",
                    "status": "returned_to_company",
                    "captainName": "محمود",
                    "receivedAmount": 75.0,
                    "returnReason": "العميل لا يرد ورفض الاستلام",
                },
            }
        ),
        get_customer_chat_history=AsyncMock(
            return_value={
                "success": True,
                "counts": {"whatsapp": 1, "messenger": 0, "notifications": 1},
                "timeline": [
                    {
                        "channel": "WHATSAPP",
                        "isFromCustomer": True,
                        "content": "المندوب مجاش ليا وانا دفعت مصاريف الشحن",
                    }
                ],
                "notificationLogs": [],
            }
        ),
        get_shipment_conversation_messages=AsyncMock(
            return_value={"success": True, "messages": []}
        ),
    )

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = asyncio.run(
            return_courier_audit(
                ReturnCourierAuditInput(company_id="comp_1", return_id_or_order="ORD-417662-747")
            )
        )
    codes = {f["code"] for f in res["flags"]}
    assert "TURBO_RECEIVED_AMOUNT_POSITIVE" in codes
    assert "CUSTOMER_CLAIMS_PAID_VS_COURIER_REFUSAL" in codes
    assert "NO_VISIT_OR_CONTACT_DISCREPANCY" in codes


def test_customer_chat_history_calls_internal_endpoint():
    mock_client = SimpleNamespace(
        get_customer_chat_history=AsyncMock(return_value={"success": True, "found": True, "counts": {"whatsapp": 2}})
    )
    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = asyncio.run(
            customer_chat_history(
                CustomerChatHistoryInput(company_id="comp_1", phone="01223506237", channel="ALL")
            )
        )
    assert res["success"] is True
    assert res["counts"]["whatsapp"] == 2
