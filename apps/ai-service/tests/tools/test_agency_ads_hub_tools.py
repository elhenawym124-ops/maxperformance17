"""Unit tests for Phase 3 multi-client agency ad tools and Off-Platform product analysis."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.tools.definitions.agency import (
    AgencyClientAdProfileGetInput,
    AgencyClientAdProfileUpdateInput,
    AgencyCreateClientAdDraftInput,
    AgencyExecuteClientAdActionInput,
    AgencyPortfolioAdsDigestInput,
    AgencyPublishClientAdInput,
    agency_client_ad_profile_get,
    agency_client_ad_profile_update,
    agency_create_client_ad_draft,
    agency_execute_client_ad_action,
    agency_portfolio_ads_digest,
    agency_publish_client_ad,
)
from src.tools.definitions.facebook_ads import (
    FacebookAdAnalyzeProductInput,
    facebook_ad_analyze_product,
)


@pytest.mark.asyncio
async def test_agency_multi_client_ad_tools_route_to_client_scoped_endpoints():
    mock_client = AsyncMock()
    mock_client._request = AsyncMock(return_value={"success": True, "data": {"ok": True}})

    with patch("src.tools.definitions.agency.get_backend_client", return_value=mock_client):
        await agency_client_ad_profile_get(AgencyClientAdProfileGetInput(company_id="ag_1", client_id="cli_1"))
        await agency_client_ad_profile_update(
            AgencyClientAdProfileUpdateInput(
                company_id="ag_1",
                client_id="cli_1",
                platforms={"tiktok": {"advertiserId": "tt_1"}},
            )
        )
        await agency_portfolio_ads_digest(AgencyPortfolioAdsDigestInput(company_id="ag_1", days=7))
        await agency_create_client_ad_draft(
            AgencyCreateClientAdDraftInput(
                company_id="ag_1",
                client_id="cli_1",
                platform="tiktok",
                campaign_name="Summer",
                daily_budget=300,
                primary_text="عرض الصيف",
                headline="اطلب الآن",
                destination_url="https://client.store/p1",
            )
        )
        await agency_publish_client_ad(AgencyPublishClientAdInput(company_id="ag_1", client_id="cli_1", draft_id="d_1"))
        await agency_execute_client_ad_action(
            AgencyExecuteClientAdActionInput(
                company_id="ag_1",
                client_id="cli_1",
                action_type="PAUSE",
                campaign_id="camp_1",
            )
        )

    calls = mock_client._request.await_args_list
    assert len(calls) == 6
    assert calls[0].args == ("GET", "/api/v1/agency/clients/cli_1/ad-profile")
    assert calls[1].args == ("PUT", "/api/v1/agency/clients/cli_1/ad-profile")
    assert calls[2].args == ("GET", "/api/v1/agency/ads/portfolio-digest")
    assert calls[3].args == ("POST", "/api/v1/agency/clients/cli_1/ads/draft")
    assert calls[4].args == ("POST", "/api/v1/agency/clients/cli_1/ads/publish")
    assert calls[5].args == ("POST", "/api/v1/agency/clients/cli_1/ads/action")
    for call in calls:
        assert call.kwargs["headers"] == {"x-company-id": "ag_1"}


@pytest.mark.asyncio
async def test_facebook_ad_analyze_product_supports_off_platform_external_url():
    res = await facebook_ad_analyze_product(
        FacebookAdAnalyzeProductInput(
            company_id="ag_1",
            product_name="Vitamin C Serum",
            external_product_url="https://noor.shop/vitamin-c",
            unit_price=500.0,
            unit_cost=200.0,
            currency="EGP",
        )
    )
    assert res["success"] is True
    assert res["mode"] == "OFF_PLATFORM"
    assert res["economics"]["gross_margin"] == 300.0
    assert res["economics"]["target_cpa"] == 135.0
    assert res["economics"]["breakeven_roas"] == 1.67
    assert res["product"]["product_url"] == "https://noor.shop/vitamin-c"
