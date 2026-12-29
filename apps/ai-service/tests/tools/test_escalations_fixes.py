from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest


def test_media_buyer_has_product_and_store_conversion_tools():
    from src.tools.registry import get_tool_names_for_role
    from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, merge_role_shipping_tools

    role_tools = set(get_tool_names_for_role("MEDIA_BUYER"))
    expected = {
        "product_read_conversion",
        "product_configure_conversion",
        "conversion_tools_read",
        "conversion_tool_toggle",
        "conversion_tool_set_threshold",
    }
    assert expected <= role_tools

    legacy_merged = set(merge_role_shipping_tools(["facebook_ad_account_info"], role="MEDIA_BUYER"))
    assert expected <= legacy_merged

    assert {"product_configure_conversion", "conversion_tool_toggle", "conversion_tool_set_threshold"} <= set(
        MERCHANT_OPS_ONLY_TOOLS
    )


def test_agency_manager_runtime_inventory_includes_all_agency_read_and_write_tools():
    from src.tools.runtime_inventory import merge_role_shipping_tools

    merged = set(merge_role_shipping_tools([], role="AGENCY_MANAGER"))
    for name in (
        "agency_overview",
        "agency_clients_list",
        "agency_client_report",
        "agency_invoices_list",
        "agency_collections",
        "agency_activity_list",
        "agency_client_create",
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
