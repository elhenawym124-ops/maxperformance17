"""Regression tests for platform escalations batch 2:
- Agency client creation & company workspace linking tools + approval classification
- Telegram owner direct channel (telegram_admin) identity, policy & runtime inventory
- TikTok Ad Library, Google Ads Transparency, and Amazon.eg / Noon marketplace handling
"""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.context.conversation_identity import build_conversation_context_block
from src.pipeline.agent_scope import asking_user_scope
from src.pipeline.reply_policy import AUDIENCE_MERCHANT, audience_for_channel, is_customer_channel
from src.tools.definitions.agency import (
    AgencyClientCreateInput,
    AgencyClientLinkCompanyInput,
    agency_client_create,
    agency_client_link_company,
)
from src.tools.definitions.competitor_intel import (
    CompetitorGoogleAdsTransparencyInput,
    CompetitorTikTokAdLibrarySearchInput,
    competitor_google_ads_transparency,
    competitor_tiktok_ad_library_search,
)
from src.tools.definitions.competitor_store import (
    CompetitorReadStoreInput,
    competitor_read_store,
)
from src.tools.registry import (
    READ_TOOL_NAMES,
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
    unclassified_mutating_tools,
)
from src.tools.runtime_inventory import (
    is_owner_whatsapp,
    merge_role_shipping_tools,
    signed_in_user,
)


def test_no_unclassified_mutating_tools_after_additions() -> None:
    unclassified = set(unclassified_mutating_tools())
    for new_tool in (
        "agency_client_create",
        "agency_client_link_company",
        "competitor_tiktok_ad_library_search",
        "competitor_google_ads_transparency",
    ):
        assert new_tool not in unclassified


def test_agency_new_tools_classified_and_bound_to_agency_manager() -> None:
    assert "agency_client_create" in WRITE_TOOL_NAMES
    assert "agency_client_link_company" in WRITE_TOOL_NAMES

    create_tool = get_tool("agency_client_create")
    link_tool = get_tool("agency_client_link_company")
    digest_tool = get_tool("agency_portfolio_ads_digest")
    assert create_tool is not None and create_tool.approval_mode == "always_require"
    assert link_tool is not None and link_tool.approval_mode == "always_require"
    assert digest_tool is not None

    role_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    for expected in (
        "agency_client_create",
        "agency_client_link_company",
        "agency_portfolio_ads_digest",
        "agency_client_ad_profile_get",
        "agency_client_ad_drafts_list",
        "web_search",
        "web_fetch",
    ):
        assert expected in role_tools

    merged = merge_role_shipping_tools(["agency_overview"], role="AGENCY_MANAGER")
    assert "agency_client_create" in merged
    assert "agency_client_link_company" in merged
    assert "web_search" in merged


@pytest.mark.asyncio
async def test_agency_client_create_and_link_forward_expected_payload_and_asker_header() -> None:
    fake_client = SimpleNamespace(_request=AsyncMock(return_value={"success": True, "data": {"id": "cli_99"}}))
    with patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client):
        res = await agency_client_create(
            AgencyClientCreateInput(
                company_id="comp_h2m",
                name="Swan Brand",
                acquisition_source="إحالة",
                base_retainer=5000,
                monthly_budget=30000,
            )
        )
    assert res["success"] is True
    call_args = fake_client._request.await_args
    assert call_args.args == ("POST", "/api/v1/agency/clients")
    assert call_args.kwargs["json_body"]["acquisitionSource"] == "إحالة"
    assert call_args.kwargs["headers"] == {"x-company-id": "comp_h2m"}

    fake_client._request.reset_mock()
    with (
        patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client),
        asking_user_scope("usr_owner_1", "comp_h2m"),
    ):
        link_res = await agency_client_link_company(
            AgencyClientLinkCompanyInput(
                company_id="comp_h2m",
                client_id="cli_99",
                link_existing_company_name="Swan",
            )
        )
    assert link_res["success"] is True
    link_call = fake_client._request.await_args
    assert link_call.args == ("POST", "/api/v1/agency/clients/cli_99/provision-workspace")
    assert link_call.kwargs["json_body"]["linkExistingCompanyName"] == "Swan"
    assert link_call.kwargs["headers"] == {
        "x-company-id": "comp_h2m",
        "x-asking-user-id": "usr_owner_1",
    }


def test_telegram_admin_channel_owner_permissions_and_identity() -> None:
    assert is_owner_whatsapp("telegram_admin") is True
    assert is_owner_whatsapp("TELEGRAM_ADMIN") is True
    assert is_owner_whatsapp("telegram") is False

    ctx_owner = SimpleNamespace(channel="telegram_admin", asking_user_id="usr_owner_42", customer_id="cust_tg")
    assert signed_in_user(ctx_owner) == "usr_owner_42"

    ctx_customer = SimpleNamespace(channel="telegram", asking_user_id="usr_owner_42", customer_id="cust_tg")
    assert signed_in_user(ctx_customer) is None

    assert audience_for_channel("telegram_admin") == AUDIENCE_MERCHANT
    assert is_customer_channel("telegram_admin") is False

    block = build_conversation_context_block(
        channel="telegram_admin",
        account_label="H2m Bot — @h2m_bot",
        is_customer_channel=False,
    )
    assert "verified Telegram account" in block
    assert "تليجرام" in block


def test_competitor_tiktok_and_google_tools_registered_and_merged() -> None:
    assert "competitor_tiktok_ad_library_search" in READ_TOOL_NAMES
    assert "competitor_google_ads_transparency" in READ_TOOL_NAMES
    assert get_tool("competitor_tiktok_ad_library_search") is not None
    assert get_tool("competitor_google_ads_transparency") is not None

    comp_role = set(get_tool_names_for_role("COMPETITOR"))
    assert "competitor_tiktok_ad_library_search" in comp_role
    assert "competitor_google_ads_transparency" in comp_role

    merged = merge_role_shipping_tools(["competitor_search"], role="COMPETITOR")
    assert "competitor_tiktok_ad_library_search" in merged
    assert "competitor_google_ads_transparency" in merged


@pytest.mark.asyncio
async def test_tiktok_and_google_tools_delegate_to_backend() -> None:
    fake_client = SimpleNamespace(
        request_capability=AsyncMock(return_value={"success": True, "status": "SYNCED", "data": [{"id": "ad1"}]})
    )
    with patch("src.tools.backend_client.get_backend_client", return_value=fake_client):
        tt = await competitor_tiktok_ad_library_search(
            CompetitorTikTokAdLibrarySearchInput(company_id="comp_swan", search_terms="Deja", country="EG")
        )
        assert tt["success"] is True
        assert fake_client.request_capability.await_args.args == ("GET", "/api/v1/competitors/ads/tiktok-library/search")

        gg = await competitor_google_ads_transparency(
            CompetitorGoogleAdsTransparencyInput(
                company_id="comp_swan",
                competitor_id="c_deja",
                domain="deja.shoes",
                sync=True,
            )
        )
        assert gg["success"] is True
        assert fake_client.request_capability.await_args.args == (
            "POST",
            "/api/v1/competitors/ads/google-transparency/sync/c_deja",
        )


@pytest.mark.asyncio
async def test_competitor_read_store_routes_amazon_and_noon_without_anti_bot_bypass() -> None:
    fake_client = SimpleNamespace(
        request_capability=AsyncMock(
            return_value={
                "success": False,
                "status": "MARKETPLACE_ANTI_BOT_BLOCKED",
                "marketplace": "noon_eg",
                "message": "نون محمي ضد البوتات",
                "clipperDownloadUrl": "https://maxp.online/downloads/maxp-competitor-clipper.zip",
            }
        )
    )
    with patch("src.tools.backend_client.get_backend_client", return_value=fake_client):
        res = await competitor_read_store(
            CompetitorReadStoreInput(company_id="comp_swan", url="https://www.noon.com/egypt-ar/N12345678A/p/")
        )
    assert res["success"] is False
    assert res["error"] == "MARKETPLACE_ANTI_BOT_BLOCKED"
    assert res["marketplace"] == "noon_eg"
    assert fake_client.request_capability.await_args.args == ("POST", "/api/v1/competitors/marketplace/price")
