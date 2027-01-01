from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest


def test_media_buyer_has_product_and_store_conversion_tools():
    from src.tools.registry import get_tool_names_for_role
    from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, held_tools

    role_tools = set(get_tool_names_for_role("MEDIA_BUYER"))
    expected = {
        "product_read_conversion",
        "product_configure_conversion",
        "conversion_tools_read",
        "conversion_tool_toggle",
        "conversion_tool_set_threshold",
    }
    assert expected <= role_tools

    legacy_merged = set(held_tools(["facebook_ad_account_info"], role="MEDIA_BUYER"))
    assert expected <= legacy_merged

    assert {"product_configure_conversion", "conversion_tool_toggle", "conversion_tool_set_threshold"} <= set(
        MERCHANT_OPS_ONLY_TOOLS
    )


def test_agency_manager_runtime_inventory_includes_all_agency_read_and_write_tools():
    from src.tools.runtime_inventory import held_tools

    merged = set(held_tools([], role="AGENCY_MANAGER"))
    for name in (
        "agency_overview",
        "agency_clients_list",
        "agency_client_report",
        "agency_invoices_list",
        "agency_collections",
        "agency_activity_list",
        "agency_client_create",
        "agency_client_update",
        "agency_client_link_company",
        "workspace_apps_list",
        "workspace_app_manage",
        "agency_tasks_list",
        "agency_task_create",
        "agency_task_update",
    ):
        assert name in merged, name


@pytest.mark.asyncio
async def test_quantity_tier_supports_enable_free_shipping_and_invalidates_cache():
    from src.tools.definitions.product import ProductConfigureConversionInput, ProductQuantityTierInput
    from src.tools.repositories.product_repository import ProductRepository

    inp = ProductConfigureConversionInput(
        product_id="p-1",
        quantity_tiers=[
            ProductQuantityTierInput(
                quantity=2,
                unit_price=450,
                label="عرض قطعتين + شحن مجاني",
                enable_free_shipping=True,
            )
        ],
    )
    assert inp.quantity_tiers[0].enable_free_shipping is True

    session = MagicMock()
    session.execute = AsyncMock()
    session.commit = AsyncMock()
    repo = ProductRepository(session)
    repo.resolve_product_by_identifier = AsyncMock(
        return_value={"id": "p-1", "name": "بوت شتوي", "price": 650, "metadata": {}, "showFakeStock": False, "comparePrice": None}
    )
    repo.get_product_conversion_settings = AsyncMock(return_value={"found": True, "productId": "p-1"})
    repo._invalidate_storefront_cache = AsyncMock()

    res = await repo.update_product_conversion_settings(
        "p-1",
        "c-1",
        {"quantity_tiers": [t.model_dump() for t in inp.quantity_tiers]},
    )
    assert res["success"] is True
    repo._invalidate_storefront_cache.assert_awaited_once_with("c-1", "p-1")

    # Verify stored quantityOffers payload includes enableFreeShipping=True
    update_call = session.execute.await_args_list[-1]
    meta_arg = json.loads(update_call.args[1]["meta"])
    assert meta_arg["quantityOffers"][0]["enableFreeShipping"] is True
    assert meta_arg["quantityOffers"][0]["unitPrice"] == 450.0


@pytest.mark.asyncio
async def test_platform_tools_catalog_and_store_designer_preview_urls():
    from src.tools.definitions.store_design import (
        StoreDesignDraftSaveInput,
        StoreThemeSearchInput,
        store_design_draft_save,
        store_theme_search,
    )
    from src.tools.definitions.tool_search import PlatformToolsCatalogInput, platform_tools_catalog
    from src.tools.registry import get_tool_names_for_role

    assert {"search_tools", "platform_tools_catalog"} <= set(get_tool_names_for_role("STORE_DESIGNER"))

    ctx = SimpleNamespace(agent_role="STORE_DESIGNER")
    cat = await platform_tools_catalog(
        PlatformToolsCatalogInput(query="store_design_read", limit=10),
        ctx=ctx,
    )
    assert cat["success"] is True
    assert cat["count"] >= 1
    match = next(t for t in cat["tools"] if t["name"] == "store_design_read")
    assert match["enabledForCurrentRole"] is True
    assert "STORE_DESIGNER" in match["roles"]

    with patch("src.tools.definitions.store_design._call", new_callable=AsyncMock) as mock_call:
        mock_call.return_value = {
            "success": True,
            "data": [{"themeId": "elessi-classic", "name": "إليسي", "previewPath": "/?previewTheme=elessi-classic"}],
        }
        themes_res = await store_theme_search(StoreThemeSearchInput(query="إليسي", company_id="c1"))
        assert themes_res["themes"][0]["previewUrl"] == "https://maxp.online/?previewTheme=elessi-classic"

        mock_call.return_value = {
            "success": True,
            "data": {
                "draft": {"themeId": "elessi-classic", "updatedAt": "2026-12-29T12:00:00Z"},
                "editorPath": "/settings/storefront/editor?draft=1&theme=elessi-classic",
                "previewPath": "/?previewTheme=elessi-classic&previewSource=settings&draft=1",
            },
        }
        draft_res = await store_design_draft_save(StoreDesignDraftSaveInput(company_id="c1", dry_run=True))
        assert draft_res["previewUrl"] == "https://maxp.online/?previewTheme=elessi-classic&previewSource=settings&draft=1"


def test_skills_pipeline_records_inactive_app_slugs_for_expired_apps():
    from src.pipeline.stages.skills_pipeline import _filter_skills_for_agent
    from src.skills.registry import get_skill_registry

    ctx = SimpleNamespace(
        company_id="h2m",
        channel="dashboard",
        is_customer_channel=False,
        metadata={},
        active_app_slugs={"store"},  # marketing-agency-pro is missing/expired
        active_carrier_capabilities=None,
        agent=SimpleNamespace(
            id="ag-1",
            name="ريم",
            role="AGENCY_MANAGER",
            allowed_tools=["agency_clients_list", "workspace_apps_list"],
            allowed_skills=[],
        ),
    )
    filtered = _filter_skills_for_agent(ctx, get_skill_registry())
    filtered_names = {s.name for s in filtered}
    assert "agency_clients_list" not in filtered_names
    assert "workspace_apps_list" in filtered_names
    assert "marketing-agency-pro" in ctx.metadata.get("inactive_tool_apps", [])


def test_media_buyer_has_shipping_tools_and_runtime_merge():
    from src.tools.registry import get_tool_names_for_role
    from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, held_tools

    expected = {
        "shipping_rates",
        "shipping_zone_set",
        "shipping_companies_list",
        "shipping_company_governorates",
        "shipping_company_areas",
        "search_area_by_text",
    }
    role_tools = set(get_tool_names_for_role("MEDIA_BUYER"))
    assert expected <= role_tools

    legacy_merged = set(held_tools(["facebook_ad_account_info"], role="MEDIA_BUYER"))
    assert expected <= legacy_merged
    assert "shipping_zone_set" in MERCHANT_OPS_ONLY_TOOLS


@pytest.mark.asyncio
async def test_shipping_rates_lists_all_zones_when_governorate_omitted_or_all():
    from src.tools.definitions.shipping import ShippingRatesInput, shipping_rates

    fake_zones = [
        {"id": "sz_1", "name": "القاهرة", "governorates": ["القاهرة"], "price": 50.0, "deliveryTime": "1-2 يوم", "freeShippingThreshold": 1000.0, "pricingType": "flat", "pricingTiers": [], "isActive": True},
        {"id": "sz_2", "name": "الإسكندرية", "governorates": ["الإسكندرية"], "price": 65.0, "deliveryTime": "2-3 أيام", "freeShippingThreshold": None, "pricingType": "flat", "pricingTiers": [], "isActive": True},
    ]

    with (
        patch("src.db.session.init_db", new_callable=AsyncMock),
        patch("src.db.session.async_session") as mock_session_factory,
        patch("src.tools.repositories.shipping_repository.ShippingRepository.list_zones", new_callable=AsyncMock, return_value=fake_zones) as mock_list,
        patch("src.tools.repositories.shipping_repository.ShippingRepository.find_zone_for_governorate", new_callable=AsyncMock, return_value=fake_zones[0]) as mock_find,
    ):
        mock_session_factory.return_value.__aenter__.return_value = AsyncMock()

        res_omitted = await shipping_rates(ShippingRatesInput(company_id="comp_1"))
        assert res_omitted["found"] is True
        assert res_omitted["mode"] == "all_zones"
        assert res_omitted["count"] == 2
        assert res_omitted["activeCount"] == 2
        assert res_omitted["zones"] == fake_zones

        res_all = await shipping_rates(ShippingRatesInput(governorate="all", company_id="comp_1"))
        assert res_all["mode"] == "all_zones"
        assert mock_list.await_count == 2

        res_one = await shipping_rates(ShippingRatesInput(governorate="القاهرة", company_id="comp_1"))
        assert res_one["found"] is True
        assert res_one["price"] == "50.0"
        assert res_one["freeShippingThreshold"] == 1000.0
        mock_find.assert_awaited_once_with("comp_1", "القاهرة")


def test_store_designer_has_mcp_tools_and_runtime_merge():
    from src.tools.registry import get_tool, get_tool_names_for_role
    from src.tools.runtime_inventory import held_tools

    expected = {
        "company_connections_list",
        "remote_mcp_tools_list",
        "remote_mcp_call_tool",
        "desktop_local_mcp_list",
        "desktop_local_mcp_call",
    }
    assert expected <= set(get_tool_names_for_role("STORE_DESIGNER"))
    merged = set(held_tools(["store_design_read"], role="STORE_DESIGNER"))
    assert expected <= merged

    assert get_tool("remote_mcp_call_tool").approval_mode == "always_require"
    assert get_tool("desktop_local_mcp_call").approval_mode == "always_require"


@pytest.mark.asyncio
async def test_company_connections_list_includes_sales_channels_and_filters():
    from src.tools.definitions.connections import CompanyConnectionsListInput, company_connections_list

    fake_backend = MagicMock()
    fake_backend.request_capability = AsyncMock(
        return_value={
            "success": True,
            "connections": [
                {"id": "c1", "provider": "email_smtp", "label": "SMTP", "config": {"passEncrypted": "••••••"}},
            ],
            "salesChannels": [
                {
                    "id": "mc1",
                    "platform": "amazon",
                    "country": "EGY",
                    "storeName": "Cairo Deals",
                    "sellerId": "A2SELLER999",
                    "status": "CONNECTED",
                    "connected": True,
                },
                {
                    "id": "mc2",
                    "platform": "noon",
                    "country": "EGY",
                    "storeName": "Cairo Noon",
                    "projectCode": "PRJ_1",
                    "status": "CONNECTED",
                    "connected": True,
                },
            ],
            "gmailAvailable": True,
        }
    )

    with patch("src.tools.backend_client.get_backend_client", return_value=fake_backend):
        all_res = await company_connections_list(CompanyConnectionsListInput(company_id="comp_1"))
        assert all_res["success"] is True
        assert all_res["count"] == 3
        assert len(all_res["connections"]) == 1
        assert len(all_res["sales_channels"]) == 2
        assert all_res["sales_channels"][0]["storeName"] == "Cairo Deals"

        amz_res = await company_connections_list(CompanyConnectionsListInput(company_id="comp_1", provider="amazon"))
        assert amz_res["count"] == 1
        assert amz_res["connections"] == []
        assert [c["platform"] for c in amz_res["sales_channels"]] == ["amazon"]

        smtp_res = await company_connections_list(CompanyConnectionsListInput(company_id="comp_1", provider="email_smtp"))
        assert smtp_res["count"] == 1
        assert len(smtp_res["connections"]) == 1
        assert smtp_res["sales_channels"] == []
