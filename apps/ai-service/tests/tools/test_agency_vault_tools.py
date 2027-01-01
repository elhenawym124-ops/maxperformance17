"""Regression tests for Agency Credentials Vault tools (esc_80e0f4f05b95)."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.tools import registry
from src.tools.definitions.agency import (
    AgencyVaultListInput,
    AgencyVaultRequestInput,
    agency_vault_list,
    agency_vault_request,
)


def test_vault_tools_registered_and_granted_to_agency_roles():
    for name in ("agency_vault_list", "agency_vault_request"):
        tool = registry.get_tool(name)
        assert tool is not None, f"{name} must be registered"
        assert tool.approval_mode == "never_require"
        assert name in registry.ADVANCED_TOOL_NAMES
        assert name in registry.READ_TOOL_NAMES

    for role in ("AGENCY_MANAGER", "MEDIA_BUYER", "SUPER_ORCHESTRATOR"):
        role_tools = registry.get_tool_names_for_role(role)
        assert "agency_vault_list" in role_tools, f"{role} missing agency_vault_list"
        assert "agency_vault_request" in role_tools, f"{role} missing agency_vault_request"


@pytest.mark.asyncio
async def test_agency_vault_list_returns_masked_entries_and_counts():
    fake_backend_response = {
        "success": True,
        "data": {
            "credentials": [
                {
                    "id": "vault_1",
                    "label": "توكن BM الخاص بالوكالة",
                    "credentialType": "META_ACCESS_TOKEN",
                    "secretMasked": "EAA••••9xK2",
                    "status": "ACTIVE",
                    "usageCount": 4,
                },
                {
                    "id": "vault_2",
                    "label": "توكن قديم",
                    "credentialType": "META_ACCESS_TOKEN",
                    "secretMasked": "EAA••••1111",
                    "status": "EXPIRED",
                    "lastError": "Session has expired",
                },
            ],
            "requests": [
                {
                    "id": "vreq_1",
                    "label": "توكن عميل جديد",
                    "status": "PENDING",
                }
            ],
        },
    }

    with patch(
        "src.tools.definitions.agency._agency_get",
        new=AsyncMock(return_value=fake_backend_response),
    ) as mock_get:
        res = await agency_vault_list(
            AgencyVaultListInput(
                company_id="comp_1",
                client_id="client_swan",
                credential_type="META_ACCESS_TOKEN",
            )
        )

    assert res["success"] is True
    assert res["active_count"] == 1
    assert res["failed_or_expired_count"] == 1
    assert res["pending_requests_count"] == 1
    assert res["secure_vault_url"] == "/agency?tab=settings#agency-vault"
    mock_get.assert_awaited_once_with(
        "comp_1",
        "/vault",
        {
            "includeRevoked": "false",
            "clientId": "client_swan",
            "credentialType": "META_ACCESS_TOKEN",
        },
    )


@pytest.mark.asyncio
async def test_agency_vault_request_creates_secure_card_and_warns_against_chat_secrets():
    fake_req = {
        "success": True,
        "data": {
            "id": "vreq_abc123",
            "label": "توكن Meta لعميل سوان",
            "credentialType": "META_ACCESS_TOKEN",
            "clientId": "client_swan",
            "clientName": "Swan",
            "status": "PENDING",
            "secureInputUrl": "/agency?tab=settings&vaultRequest=vreq_abc123",
        },
    }

    with patch(
        "src.tools.definitions.agency._agency_post",
        new=AsyncMock(return_value=fake_req),
    ) as mock_post:
        res = await agency_vault_request(
            AgencyVaultRequestInput(
                company_id="comp_1",
                label="توكن Meta لعميل سوان",
                credential_type="META_ACCESS_TOKEN",
                client_id="client_swan",
                client_name="Swan",
                reason="لمزامنة الإنفاق الإعلاني تلقائيًا",
            )
        )

    assert res["success"] is True
    assert res["vault_request_card"] is True
    assert res["request_id"] == "vreq_abc123"
    assert res["secure_input_url"] == "/agency?tab=settings&vaultRequest=vreq_abc123"
    assert "ممنوع" in res["security_notice"]
    mock_post.assert_awaited_once()


@pytest.mark.asyncio
async def test_agency_vault_request_validates_required_fields():
    res_no_company = await agency_vault_request(AgencyVaultRequestInput(label="توكن"))
    assert res_no_company["success"] is False
    assert res_no_company["error"] == "MISSING_COMPANY_ID"

    res_no_label = await agency_vault_request(
        AgencyVaultRequestInput(company_id="comp_1", label="   ")
    )
    assert res_no_label["success"] is False
    assert res_no_label["error"] == "LABEL_REQUIRED"
