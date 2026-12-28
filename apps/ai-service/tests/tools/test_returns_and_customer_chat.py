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
                    return_type_id="rt_turbo_sender",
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
    assert body["returnTypeId"] == "rt_turbo_sender"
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
                                         reason_id="rsn_1", is_reviewed=True)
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


# ── The return type is who paid the shipping, not who is at fault ──────────────

_TWO_CARRIERS = {"data": [
    {"id": "sc_mega", "name": "Mega", "slug": "mega", "providerKey": "MEGA"},
    {"id": "sc_turbo", "name": "Turbo", "slug": "turbo", "providerKey": "TURBO"},
]}
_TWO_CARRIER_TYPES = {"data": [
    {"id": "rt_mega_sender", "name": "علي الراسل", "code": "SENDER_PAYS", "costModel": "FIXED", "fixedAmount": 40, "shippingCompanyId": "sc_mega"},
    {"id": "rt_mega_customer", "name": "علي العميل", "code": "RECIPIENT_PAYS", "costModel": "NONE", "shippingCompanyId": "sc_mega"},
    *_RETURN_TYPES["data"][1:],
]}


def _swan_client(request_row, *, received=None, chat="", listed=None):
    def _route(method, path, **_):
        if method == "PUT":
            return {"id": request_row["id"]}
        return {
            "/api/v1/returns/requests": {"data": listed or [request_row]},
            f"/api/v1/returns/requests/{request_row['id']}": request_row,
            "/api/v1/returns/reasons": _REASONS,
            "/api/v1/returns/return-shipping-companies": _TWO_CARRIERS,
            "/api/v1/returns/return-types": _TWO_CARRIER_TYPES,
        }[path]

    timeline = [{"isFromCustomer": True, "content": chat}] if chat else []
    return SimpleNamespace(
        request_capability=AsyncMock(side_effect=_route),
        track_shipment_by_code=AsyncMock(return_value={"success": True, "data": {
            "code": "39440526", "receivedAmount": received, "returnReason": "رفض الاستلام"}}),
        get_customer_chat_history=AsyncMock(return_value={"success": True, "counts": {}, "timeline": timeline}),
        get_shipment_conversation_messages=AsyncMock(return_value={"success": True, "messages": []}),
    )


# Opened by a status change: no carrier saved on the return itself.
_NO_CARRIER_ROW = {
    "id": "ret_9",
    "shippingCompanyId": None,
    "order": {"orderNumber": "ORD-9", "turboTrackingNumber": "39440526", "total": "500", "shipping": 70},
}


def _run(client, coro_fn):
    with patch("src.tools.backend_client.get_backend_client", return_value=client):
        return asyncio.run(coro_fn())


def _audit(row, **kwargs):
    client = _swan_client(row, **kwargs)
    res = _run(client, lambda: return_courier_audit(
        ReturnCourierAuditInput(company_id="comp_1", return_id_or_order=row["order"]["orderNumber"])))
    return client, res


def _put_body(client):
    return next((c.kwargs["json_body"] for c in client.request_capability.call_args_list if c.args[0] == "PUT"), None)


def test_audit_suggests_return_type_from_what_the_courier_collected():
    from src.tools.definitions.returns import _format_return_courier_audit

    _, refused = _audit(_NO_CARRIER_ROW, received=0)
    assert refused["suggestedReturnType"]["code"] == "SENDER_PAYS"
    assert refused["suggestedReturnType"]["id"] == "rt_turbo_sender"
    assert "return_type_id = rt_turbo_sender" in _format_return_courier_audit(refused)

    _, paid = _audit(_NO_CARRIER_ROW, received=70)
    assert paid["suggestedReturnType"]["id"] == "rt_turbo_customer"
    assert {f["code"]: f["severity"] for f in paid["flags"]}["TURBO_RECEIVED_AMOUNT_POSITIVE"] == "INFO"

    _, unknown = _audit(_NO_CARRIER_ROW, received=None)
    assert unknown["suggestedReturnType"] is None


def test_audit_reads_a_partial_return_from_the_original_shipment():
    row = {"id": "ret_p", "order": {"orderNumber": "R-ORD-9", "turboTrackingNumber": "R39440526", "total": "0"}}
    client, res = _audit(row, received=300)
    assert client.track_shipment_by_code.call_args.args == ("comp_1", "ORD-9")
    assert res["suggestedReturnType"]["id"] == "rt_turbo_customer"


def test_audit_leaves_a_paid_or_not_dispute_to_the_owner():
    def codes(chat):
        return {f["code"] for f in _audit(_NO_CARRIER_ROW, received=0, chat=chat)[1]["flags"]}

    assert "CUSTOMER_CLAIMS_PAID_VS_ZERO_COLLECTED" in codes("المندوب خد مني الشحن ومشي")
    assert "CUSTOMER_CLAIMS_PAID_VS_ZERO_COLLECTED" in codes("انا دفعت مصاريف الشحن")
    for not_paid in ("مدفعتش حاجة للمندوب", "ما دفعت شي", "عايزة اخد مقاس اكبر"):
        assert "CUSTOMER_CLAIMS_PAID_VS_ZERO_COLLECTED" not in codes(not_paid)


def _update(row, listed=None, **fields):
    client = _swan_client(row, listed=listed)
    res = _run(client, lambda: return_request_update(
        ReturnRequestUpdateInput(company_id="comp_1", return_id_or_order="ORD-9", **fields)))
    return res["result"], _put_body(client)


def test_update_uses_the_orders_carrier_when_the_return_has_none():
    res, body = _update(_NO_CARRIER_ROW, return_type_id="علي الراسل", reason_id="rsn_1", is_reviewed=True)
    assert res["success"] is True
    assert body["shippingCompanyId"] == "sc_turbo"
    assert body["returnTypeId"] == "rt_turbo_sender"
    assert body["shippingReturnCost"] == 75.0


def test_update_swaps_another_carriers_type_and_refreshes_the_old_cost():
    row = {**_NO_CARRIER_ROW, "shippingCompanyId": "sc_turbo", "returnTypeId": "rt_turbo_customer", "shippingReturnCost": "0"}
    res, body = _update(row, return_type_id="rt_mega_sender")
    assert res["success"] is True
    assert body["returnTypeId"] == "rt_turbo_sender"
    assert body["shippingReturnCost"] == 75.0
    assert "shippingCompanyId" not in body


def test_update_requires_a_return_type_before_marking_reviewed():
    res, body = _update(_NO_CARRIER_ROW, reason_id="rsn_1", is_reviewed=True)
    assert res["error"] == "RETURN_TYPE_REQUIRED"
    assert body is None


def test_update_never_saves_on_a_return_that_only_looks_similar():
    similar = [{"id": f"ret_{n}", "order": {"orderNumber": f"ORD-9{n}"}} for n in (1, 2)]
    res, body = _update(_NO_CARRIER_ROW, listed=similar, admin_notes="ملاحظة")
    assert res["error"] == "RETURN_NOT_FOUND"
    assert body is None
