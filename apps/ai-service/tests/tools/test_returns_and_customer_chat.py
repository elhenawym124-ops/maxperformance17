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


_REASONS = [
    {"id": "rsn_1", "reason": "رفض الاستلام", "returnReasonCategory": {"name": "العميل", "defaultRole": "CUSTOMER"}},
    {"id": "rsn_ship", "reason": "مرتجع بسبب الشحن", "returnReasonCategory": {"name": "مرتجع بسبب الشحن", "defaultRole": "SHIPPING"}},
    {"id": "rsn_noans_cust", "reason": "العميل لا يرد", "returnReasonCategory": {"name": "العميل", "defaultRole": "CUSTOMER"}},
    {"id": "rsn_noans_ship", "reason": "العميل لا يرد", "returnReasonCategory": {"name": "الشحن", "defaultRole": "SHIPPING"}},
]
_COMPANIES = {"data": [{"id": "sc_turbo", "name": "Turbo", "slug": "turbo"}]}


def test_return_request_update_sends_all_fields():
    def _route(method, path, **kwargs):
        if method == "PUT" and path == "/api/v1/returns/requests/ret_1":
            return {"id": "ret_1", "isReviewed": True, "responsibleParty": "SHIPPING"}
        return {
            "/api/v1/returns/requests": {"data": [{"id": "ret_1", "order": {"orderNumber": "ORD-417662-747"}}]},
            "/api/v1/returns/requests/ret_1": {"id": "ret_1", "order": {"orderNumber": "ORD-417662-747"}},
            "/api/v1/returns/reasons": _REASONS,
            "/api/v1/returns/return-shipping-companies": _COMPANIES,
            "/api/v1/returns/return-types": _RETURN_TYPES,
        }[path]

    mock_client = SimpleNamespace(request_capability=AsyncMock(side_effect=_route))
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
    assert body["reasonId"] == "rsn_1"
    assert body["returnTypeId"] == "rtype_sender"
    assert body["shippingReturnCost"] == 70.0
    assert body["isReviewed"] is True


_RETURN_TYPES = {
    "success": True,
    "data": [
        {"id": "rt_generic_sender", "name": "علي الراسل", "code": "SENDER_PAYS", "shippingCompanyId": None},
        {"id": "rt_turbo_sender", "name": "على الراسل", "code": "SENDER_PAYS", "costModel": "FIXED", "fixedAmount": 75, "shippingCompanyId": "sc_turbo",
         "shippingCompany": {"name": "Turbo"}},
        {"id": "rt_turbo_customer", "name": "علي العميل", "code": "RECIPIENT_PAYS", "costModel": "NONE", "shippingCompanyId": "sc_turbo"},
    ],
}


def test_return_options_list_includes_return_types():
    from src.tools.definitions.returns import ReturnOptionsListInput, return_options_list

    def _route(method, path, **_):
        return {
            "/api/v1/returns/reasons": [{"id": "rsn_1", "reason": "رفض الاستلام", "returnReasonCategory": {"name": "العميل", "defaultRole": "CUSTOMER"}}],
            "/api/v1/returns/return-shipping-companies": {"data": [{"id": "sc_turbo", "name": "Turbo"}]},
            "/api/v1/returns/return-types": _RETURN_TYPES,
        }[path]

    mock_client = SimpleNamespace(request_capability=AsyncMock(side_effect=_route))
    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = asyncio.run(return_options_list(ReturnOptionsListInput(company_id="comp_1")))
    by_id = {t["id"]: t for t in res["returnTypes"]}
    assert set(by_id) == {"rt_generic_sender", "rt_turbo_sender", "rt_turbo_customer"}
    assert by_id["rt_turbo_sender"]["codeLabel"] == "علي الراسل"
    assert by_id["rt_turbo_sender"]["shippingCompany"] == "Turbo"
    assert by_id["rt_turbo_sender"]["fixedAmount"] == 75.0
    assert res["reasons"][0]["reason"] == "رفض الاستلام"


def _update_client(types_response, reasons_response=_REASONS):
    def _route(method, path, **_):
        if method == "PUT" and path == "/api/v1/returns/requests/ret_1":
            return {"id": "ret_1"}
        return {
            "/api/v1/returns/requests": {"data": [{"id": "ret_1", "shippingCompanyId": "sc_turbo", "order": {"orderNumber": "ORD-1", "shipping": 70}}]},
            "/api/v1/returns/requests/ret_1": {"id": "ret_1", "shippingCompanyId": "sc_turbo", "order": {"orderNumber": "ORD-1", "shipping": 70}},
            "/api/v1/returns/reasons": reasons_response,
            "/api/v1/returns/return-shipping-companies": _COMPANIES,
            "/api/v1/returns/return-types": types_response,
        }[path]

    return SimpleNamespace(request_capability=AsyncMock(side_effect=_route))


def test_return_request_update_resolves_return_type_label_for_shipping_company():
    mock_client = _update_client(_RETURN_TYPES)
    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = asyncio.run(
            return_request_update(
                ReturnRequestUpdateInput(company_id="comp_1", return_id_or_order="ORD-1", return_type_id="علي الراسل")
            )
        )
    assert res["result"]["success"] is True
    put_call = mock_client.request_capability.call_args_list[-1]
    assert put_call.args[0] == "PUT"
    assert put_call.kwargs["json_body"]["returnTypeId"] == "rt_turbo_sender"
    assert put_call.kwargs["json_body"]["shippingReturnCost"] == 75.0


def test_return_request_update_resolves_reason_name_and_requires_reason_when_reviewed():
    mock_client = _update_client(_RETURN_TYPES)
    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res_missing = asyncio.run(
            return_request_update(
                ReturnRequestUpdateInput(
                    company_id="comp_1",
                    return_id_or_order="ORD-1",
                    responsible_party="SHIPPING",
                    is_reviewed=True,
                )
            )
        )
        res_unknown = asyncio.run(
            return_request_update(
                ReturnRequestUpdateInput(
                    company_id="comp_1",
                    return_id_or_order="ORD-1",
                    reason_id="سبب غير موجود",
                    is_reviewed=True,
                )
            )
        )
        res_ok = asyncio.run(
            return_request_update(
                ReturnRequestUpdateInput(
                    company_id="comp_1",
                    return_id_or_order="ORD-1",
                    responsible_party="SHIPPING",
                    reason_id="مرتجع بسبب الشحن - مرتجع بسبب الشحن",
                    shipping_company_id="Turbo",
                    return_type_id="علي الراسل",
                    is_reviewed=True,
                )
            )
        )
    assert res_missing["result"]["error"] == "RETURN_REASON_REQUIRED"
    assert res_unknown["result"]["error"] == "RETURN_REASON_NOT_FOUND"
    assert res_ok["result"]["success"] is True
    put_body = mock_client.request_capability.call_args_list[-1].kwargs["json_body"]
    assert put_body["reasonId"] == "rsn_ship"
    assert put_body["shippingCompanyId"] == "sc_turbo"
    assert put_body["returnTypeId"] == "rt_turbo_sender"
    assert put_body["shippingReturnCost"] == 75.0


def test_return_request_update_rejects_unknown_return_type_without_saving():
    mock_client = _update_client(_RETURN_TYPES)
    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = asyncio.run(
            return_request_update(
                ReturnRequestUpdateInput(company_id="comp_1", return_id_or_order="ORD-1", return_type_id="rt_made_up",
                                         is_reviewed=True)
            )
        )
    assert res["result"]["success"] is False
    assert res["result"]["error"] == "RETURN_TYPE_NOT_FOUND"
    assert len(res["result"]["returnTypes"]) == 3
    assert all(c.args[0] != "PUT" for c in mock_client.request_capability.call_args_list)


_TYPES_WITH_EXCHANGE = {
    "success": True,
    "data": [
        *_RETURN_TYPES["data"],
        {"id": "rt_exchange", "name": "استبدال", "code": "EXCHANGE", "shippingCompanyId": "sc_turbo"},
    ],
}


def test_exchange_return_type_is_excluded_from_options_and_cannot_be_selected():
    from src.tools.definitions.returns import ReturnOptionsListInput, return_options_list

    def _route(method, path, **_):
        return {
            "/api/v1/returns/reasons": _REASONS,
            "/api/v1/returns/return-shipping-companies": _COMPANIES,
            "/api/v1/returns/return-types": _TYPES_WITH_EXCHANGE,
        }[path]

    mock_client = SimpleNamespace(request_capability=AsyncMock(side_effect=_route))
    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = asyncio.run(return_options_list(ReturnOptionsListInput(company_id="comp_1")))
    assert "rt_exchange" not in {t["id"] for t in res["returnTypes"]}

    update_client = _update_client(_TYPES_WITH_EXCHANGE)
    with patch("src.tools.backend_client.get_backend_client", return_value=update_client):
        update_res = asyncio.run(
            return_request_update(
                ReturnRequestUpdateInput(
                    company_id="comp_1",
                    return_id_or_order="ORD-1",
                    reason_id="rsn_1",
                    return_type_id="استبدال",
                    is_reviewed=True,
                )
            )
        )
    assert update_res["result"]["success"] is False
    assert update_res["result"]["error"] == "RETURN_TYPE_NOT_FOUND"
    assert all(c.args[0] != "PUT" for c in update_client.request_capability.call_args_list)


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


def test_return_courier_audit_skips_turbo_apis_for_non_turbo_carrier():
    mock_client = SimpleNamespace(
        request_capability=AsyncMock(
            side_effect=[
                {
                    "data": [
                        {
                            "id": "ret_b1",
                            "trackingNumber": "BST-555111",
                            "order": {
                                "orderNumber": "ORD-B-100",
                                "trackingNumber": "BST-555111",
                                "providerKey": "BOSTA",
                                "status": "RETURNED",
                            },
                            "customer": {"phone": "01011112222"},
                        }
                    ]
                },
                {
                    "id": "ret_b1",
                    "customerNotes": "العميل لم يرد",
                    "order": {
                        "orderNumber": "ORD-B-100",
                        "trackingNumber": "BST-555111",
                        "providerKey": "BOSTA",
                        "status": "RETURNED",
                    },
                    "customer": {"phone": "01011112222"},
                },
            ]
        ),
        track_shipment_by_code=AsyncMock(side_effect=AssertionError("Turbo track must not run for Bosta")),
        get_shipment_conversation_messages=AsyncMock(side_effect=AssertionError("Turbo conv must not run for Bosta")),
        get_customer_chat_history=AsyncMock(
            return_value={
                "success": True,
                "counts": {"whatsapp": 1, "messenger": 0, "notifications": 0},
                "timeline": [
                    {"channel": "WHATSAPP", "isFromCustomer": True, "content": "المندوب مكلمنيش خالص"},
                ],
                "notificationLogs": [],
            }
        ),
    )

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = asyncio.run(
            return_courier_audit(
                ReturnCourierAuditInput(company_id="comp_bosta", return_id_or_order="ORD-B-100")
            )
        )
    assert res["success"] is True
    assert res["tracking"]["carrier"] == "BOSTA"
    assert res["tracking"]["trackingCode"] == "BST-555111"
    codes = {f["code"] for f in res["flags"]}
    assert "NON_TURBO_CARRIER_LIMITED_AUDIT" in codes
    assert mock_client.track_shipment_by_code.call_count == 0
    assert mock_client.get_shipment_conversation_messages.call_count == 0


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


def test_agent_scope_attribution_and_signing():
    import base64
    from src.pipeline.agent_scope import (
        agent_attribution_headers,
        agent_scope,
        current_agent_short_name,
        sign_agent_message,
    )
    from src.tools.definitions.shipping import (
        ShipmentConversationSendInput,
        ShippingTicketReplyInput,
        shipment_conversation_send,
        shipping_ticket_reply,
    )

    assert current_agent_short_name() is None
    assert agent_attribution_headers() == {}
    assert sign_agent_message("مرحبا") == "مرحبا"

    mock_client = SimpleNamespace(
        reply_shipping_ticket=AsyncMock(return_value={"success": True}),
        send_shipment_conversation_message=AsyncMock(return_value={"success": True}),
        request_capability=AsyncMock(return_value={"id": "ret_1", "order": {"orderNumber": "ORD-1"}}),
    )

    with agent_scope("agent_y", "SUPPORT", "ياسمين — مسؤولة الدعم الفني"):
        assert current_agent_short_name() == "ياسمين"
        hdrs = agent_attribution_headers()
        assert hdrs["x-agent-id"] == "agent_y"
        assert base64.b64decode(hdrs["x-agent-name-b64"]).decode("utf-8") == "ياسمين"
        assert sign_agent_message("برجاء المتابعة") == "برجاء المتابعة\n— ياسمين"
        assert sign_agent_message("برجاء المتابعة\n— ياسمين") == "برجاء المتابعة\n— ياسمين"

        with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
            asyncio.run(
                shipping_ticket_reply(
                    ShippingTicketReplyInput(company_id="comp_1", ticket_id="3196810", message="تم المتابعة")
                )
            )
            asyncio.run(
                shipment_conversation_send(
                    ShipmentConversationSendInput(company_id="comp_1", code="39440565", message="برجاء إعادة المحاولة")
                )
            )
            asyncio.run(
                return_request_update(
                    ReturnRequestUpdateInput(company_id="comp_1", return_id_or_order="ret_1", admin_notes="مراجعة دقيقة")
                )
            )
            asyncio.run(
                return_request_update(
                    ReturnRequestUpdateInput(company_id="comp_1", return_id_or_order="ret_1", admin_notes="")
                )
            )

    assert mock_client.reply_shipping_ticket.call_args.kwargs["message"] == "تم المتابعة\n— ياسمين"
    assert mock_client.send_shipment_conversation_message.call_args.kwargs["message"] == "برجاء إعادة المحاولة\n— ياسمين"
    first_put = mock_client.request_capability.call_args_list[1].kwargs["json_body"]
    assert first_put["adminNotes"] == "مراجعة دقيقة [بواسطة: ياسمين]"
    second_put = mock_client.request_capability.call_args_list[3].kwargs["json_body"]
    assert second_put["adminNotes"] == ""

