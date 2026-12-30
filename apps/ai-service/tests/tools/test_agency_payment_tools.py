"""Regression tests for agency payment recording (AD_CUSTODY alias) and reversal (esc_615da3fb8adc / esc_534b4d216625)."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.agency_approval_policy import AGENCY_APPROVAL_ACTIONS
from src.tools.definitions.agency import (
    AgencyPaymentRecordInput,
    AgencyPaymentReverseInput,
    agency_payment_record,
    agency_payment_reverse,
)
from src.tools.registry import (
    DIRECT_WRITE_TOOL_NAMES,
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
    unclassified_mutating_tools,
)
from src.tools.runtime_inventory import merge_role_shipping_tools


def test_agency_payment_tools_registered_gated_and_exposed_to_agency_manager() -> None:
    unclassified = set(unclassified_mutating_tools())
    for name in ("agency_payment_record", "agency_payment_reverse"):
        assert name not in unclassified
        tool = get_tool(name)
        assert tool is not None
        assert tool.approval_mode == "always_require"
        assert name in WRITE_TOOL_NAMES
        assert name not in DIRECT_WRITE_TOOL_NAMES
        assert name in AGENCY_APPROVAL_ACTIONS

    role_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    assert "agency_payment_record" in role_tools
    assert "agency_payment_reverse" in role_tools

    merged = set(merge_role_shipping_tools(["agency_overview"], role="AGENCY_MANAGER"))
    assert "agency_payment_record" in merged
    assert "agency_payment_reverse" in merged


@pytest.mark.asyncio
async def test_agency_payment_record_normalizes_ad_custody_and_bank_transfer() -> None:
    fake_client = SimpleNamespace(
        _request=AsyncMock(return_value={"success": True, "data": {"id": "pay_1", "kind": "AD_FUNDING"}})
    )
    with patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client):
        res = await agency_payment_record(
            AgencyPaymentRecordInput(
                company_id="comp_1",
                client_id="cli_1",
                amount=4000,
                kind="AD_CUSTODY",
                method="BANK_TRANSFER",
                month="2026-12",
            )
        )

    assert res["success"] is True
    assert fake_client._request.await_args.args == ("POST", "/api/v1/agency/clients/cli_1/payments")
    body = fake_client._request.await_args.kwargs["json_body"]
    assert body["kind"] == "AD_FUNDING"
    assert body["method"] == "BANK"
    assert body["amount"] == 4000
    assert fake_client._request.await_args.kwargs["headers"] == {"x-company-id": "comp_1"}


@pytest.mark.asyncio
async def test_agency_payment_reverse_validates_and_calls_delete_endpoint() -> None:
    missing_payment = await agency_payment_reverse(
        AgencyPaymentReverseInput(company_id="comp_1", client_id="cli_1", payment_id="   ")
    )
    assert missing_payment == {"success": False, "error": "PAYMENT_ID_REQUIRED"}

    fake_client = SimpleNamespace(_request=AsyncMock(return_value={"success": True, "message": "تم حذف الدفعة"}))
    with patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client):
        res = await agency_payment_reverse(
            AgencyPaymentReverseInput(
                company_id="comp_1",
                client_id="cli_1",
                payment_id="pay_wrong_1",
                reason="تسجيل خطأ كفاتورة",
            )
        )

    assert res["success"] is True
    assert fake_client._request.await_args.args == (
        "DELETE",
        "/api/v1/agency/clients/cli_1/payments/pay_wrong_1",
    )
    assert fake_client._request.await_args.kwargs["json_body"] == {"reason": "تسجيل خطأ كفاتورة"}
    assert fake_client._request.await_args.kwargs["headers"] == {"x-company-id": "comp_1"}
