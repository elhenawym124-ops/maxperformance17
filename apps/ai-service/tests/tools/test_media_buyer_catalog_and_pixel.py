from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

import pytest

from src.context.multimodal import build_user_content
from src.tools.definitions import facebook_ads as fb
from src.tools.definitions import inventory as inv_def
from src.tools.definitions import product as prod_def
from src.tools.registry import WRITE_TOOL_NAMES, get_tool
from src.tools.role_config import get_tool_names_for_role
from src.tools.repositories.inventory_repository import InventoryRepository
from src.tools.repositories.product_repository import ProductRepository
from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, merge_role_shipping_tools


class _Row:
    def __init__(self, data: dict[str, Any]):
        self._mapping = data
        for k, v in data.items():
            setattr(self, k, v)


class _Result:
    def __init__(self, rows: list[dict[str, Any]] | None = None):
        self._rows = [_Row(r) for r in (rows or [])]

    def first(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)

    def mappings(self):
        return self

    def all(self):
        return [r._mapping for r in self._rows]

    def __iter__(self):
        return iter(self._rows)


class _DummySession:
    def __init__(self, handler):
        self._handler = handler
        self.committed = False

    async def execute(self, stmt, params=None):
        sql = str(stmt)
        res = self._handler(sql, params or {})
        return res if res is not None else _Result([])

    async def commit(self):
        self.committed = True


class _SessionFactory:
    def __init__(self, handler):
        self._handler = handler

    def __call__(self):
        return self

    async def __aenter__(self):
        return _DummySession(self._handler)

    async def __aexit__(self, exc_type, exc, tb):
        return False


def test_media_buyer_has_catalog_and_pixel_tools_and_approval_gates():
    role_tools = get_tool_names_for_role("MEDIA_BUYER")
    expected = {
        "product_create",
        "product_update",
        "product_update_price",
        "inventory_adjust",
        "category_list",
        "storefront_pixel_inspect",
        "storefront_pixel_configure",
    }
    assert expected <= set(role_tools)

    persisted_merged = merge_role_shipping_tools(["facebook_ad_account_info"], role="MEDIA_BUYER")
    assert expected <= set(persisted_merged)

    for write_tool in ("product_create", "product_update", "product_update_price", "inventory_adjust", "storefront_pixel_configure"):
        assert write_tool in WRITE_TOOL_NAMES
        tool_obj = get_tool(write_tool)
        assert tool_obj is not None
        assert tool_obj.approval_mode == "always_require"

    assert "product_update" in MERCHANT_OPS_ONLY_TOOLS
    assert "storefront_pixel_configure" in MERCHANT_OPS_ONLY_TOOLS


def test_multimodal_annotates_persisted_upload_url_with_vision_data_url():
    content = build_user_content(
        "ضيف البوت الجلد ده",
        [
            {
                "type": "image",
                "mime_type": "image/jpeg",
                "data_url": "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
                "persisted_url": "/uploads/products/product-agent-1.webp",
            }
        ],
    )
    assert isinstance(content, list)
    assert "[image_url: /uploads/products/product-agent-1.webp]" in content[0]["text"]
    assert content[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")


@pytest.mark.asyncio
async def test_storefront_pixel_inspect_and_configure(monkeypatch):
    import src.db.session as db_mod

    now = datetime(2026, 12, 28, 12, 0, tzinfo=timezone.utc)

    def handler(sql: str, params: dict[str, Any]):
        if "FROM public.companies" in sql:
            return _Result([{"slug": "swan", "customDomain": None}])
        if "FROM public.conversion_events" in sql:
            return _Result([
                {"eventType": "PageView", "cnt": 420, "last_at": now},
                {"eventType": "Purchase", "cnt": 18, "last_at": now},
            ])
        return _Result([])

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(handler))

    calls: list[tuple[str, Any]] = []

    class _FakeBackend:
        async def get_storefront_pixels(self, company_id: str):
            return {
                "success": True,
                "data": {
                    "pixels": [
                        {"id": "rec_1", "pixelId": "1989842325284174", "pixelName": "Swan Old", "isPrimary": True, "isActive": True}
                    ]
                },
            }

        async def get_storefront_pixel_diagnostics(self, company_id: str):
            return {
                "success": True,
                "data": {
                    "pixel": {"configured": True, "verified": False, "status": "configured", "pixelId": "1989842325284174"},
                    "capi": {"configured": True, "status": "configured"},
                    "events": {"pixelEvents": ["PageView", "Purchase"], "capiEvents": ["Purchase"]},
                },
            }

        async def get_facebook_ad_pixels(self, company_id: str, ad_account_id=None):
            return {"success": True, "data": [{"id": "1344610184175398", "name": "Swan-2 Pixel"}]}

        async def add_storefront_pixel(self, company_id: str, payload: dict[str, Any]):
            calls.append(("add", payload))
            return {"success": True, "data": {"id": "rec_new", **payload}}

        async def update_storefront_pixel(self, company_id: str, pixel_record_id: str, payload: dict[str, Any]):
            calls.append(("update_pixel", (pixel_record_id, payload)))
            return {"success": True, "data": {"id": pixel_record_id, **payload}}

        async def update_storefront_settings(self, company_id: str, payload: dict[str, Any]):
            calls.append(("update_settings", payload))
            return {"success": True}

        async def test_storefront_pixel(self, company_id: str, pixel_record_id=None):
            calls.append(("test", pixel_record_id))
            return {"success": True, "data": {"success": True, "message": "Verified"}}

    audit_events: list[dict[str, Any]] = []

    async def _fake_audit(**kwargs):
        audit_events.append(kwargs)

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _fake_audit)

    insp = await fb.storefront_pixel_inspect(fb.StorefrontPixelInspectInput(company_id="c_swan"))
    assert insp["success"] is True
    assert insp["storefront_url"] == "https://swan.maxp.online"
    assert insp["storefront_pixel_id"] == "1989842325284174"
    assert insp["matches_active_ad_account_pixel"] is False
    assert insp["pixel_verified"] is True
    assert len(insp["recent_conversion_events_7d"]) == 2

    bad = await fb.storefront_pixel_configure(
        fb.StorefrontPixelConfigureInput(company_id="c_swan", pixel_id="123")
    )
    assert bad["success"] is False

    cfg = await fb.storefront_pixel_configure(
        fb.StorefrontPixelConfigureInput(
            company_id="c_swan",
            pixel_id="1344610184175398",
            pixel_name="Swan-2 Pixel",
            enable_capi=True,
        )
    )
    assert cfg["success"] is True
    assert cfg["operation"] == "created"
    assert any(c[0] == "add" for c in calls)
    assert any(c[0] == "update_settings" and c[1]["facebookPixelId"] == "1344610184175398" for c in calls)
    assert any(c[0] == "test" and c[1] == "rec_new" for c in calls)
    assert len(audit_events) == 1 and audit_events[0]["action"] == "STOREFRONT_PIXEL_CONFIGURED"


@pytest.mark.asyncio
async def test_product_create_and_update_normalize_data_url_images_and_audit(monkeypatch):
    import src.db.session as db_mod

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(lambda s, p: _Result([])))

    uploaded: list[str] = []

    class _FakeBackend:
        async def upload_product_image(self, company_id: str, **kwargs):
            uploaded.append(kwargs.get("data_url") or "")
            return {"success": True, "url": f"/uploads/products/img-{len(uploaded)}.webp"}

    async def _fake_create(self, company_id: str, payload: dict[str, Any]):
        return {
            "success": True,
            "productId": "prod_boot_1",
            "name": payload["name"],
            "sku": payload.get("sku") or "BOOT-1",
            "price": payload["price"],
            "cost": payload.get("cost"),
            "stock": payload["stock"],
            "images": payload.get("images") or [],
            "variantsCount": len(payload.get("variants") or []),
        }

    async def _fake_update(self, product_id: str, company_id: str, updates: dict[str, Any]):
        return {
            "success": True,
            "productId": "prod_boot_1",
            "name": updates.get("name") or "بوت شتوي 2×1 خامة جلد",
            "price": updates.get("price") or 850.0,
            "cost": updates.get("cost"),
            "stock": updates.get("stock") or 200,
            "images": updates.get("add_images") or updates.get("images") or [],
            "variantsUpdated": [{"name": "أسود / 38", "stock": 100, "action": "created"}],
        }

    audits: list[str] = []

    async def _fake_audit(**kwargs):
        audits.append(kwargs["action"])

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeBackend())
    monkeypatch.setattr(ProductRepository, "create_product_with_variants", _fake_create)
    monkeypatch.setattr(ProductRepository, "update_product_with_variants", _fake_update)
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _fake_audit)

    created = await prod_def.product_create(
        prod_def.ProductCreateInput(
            company_id="c_swan",
            name="بوت شتوي 2×1 خامة جلد",
            price=850.0,
            cost=420.0,
            stock=200,
            images=["data:image/jpeg;base64,AAAA", "/uploads/products/existing.webp"],
            variants=[
                prod_def.ProductVariantInput(name="أسود / 38", stock=100),
                prod_def.ProductVariantInput(name="بيج / 39", stock=100),
            ],
        )
    )
    assert created["result"]["images"] == ["/uploads/products/img-1.webp", "/uploads/products/existing.webp"]
    assert "PRODUCT_CREATED" in audits

    updated = await prod_def.product_update(
        prod_def.ProductUpdateInput(
            company_id="c_swan",
            product_id="prod_boot_1",
            cost=430.0,
            add_images=["data:image/png;base64,BBBB"],
            variants=[prod_def.ProductVariantInput(name="أسود / 38", stock=100)],
        )
    )
    assert updated["result"]["images"] == ["/uploads/products/img-2.webp"]
    assert "PRODUCT_UPDATED" in audits


@pytest.mark.asyncio
async def test_inventory_adjust_min_stock_across_variants(monkeypatch):
    import src.db.session as db_mod

    executed_updates: list[tuple[str, dict[str, Any]]] = []

    def handler(sql: str, params: dict[str, Any]):
        if "FROM products" in sql:
            return _Result([{"id": "prod_1", "name": "بوت شتوي", "sku": "BOOT-1", "stock": 60}])
        if "FROM product_variants" in sql and "SELECT id" in sql:
            return _Result([
                {"id": "v1", "name": "أسود / 37", "sku": "BOOT-37", "stock": 20},
                {"id": "v2", "name": "أسود / 38", "sku": "BOOT-38", "stock": 120},
            ])
        if "UPDATE product_variants" in sql:
            executed_updates.append(("variant", params))
            return _Result([])
        if "COALESCE(SUM(stock)" in sql:
            return _Result([{"total_stock": 220}])
        if "UPDATE products" in sql:
            executed_updates.append(("product", params))
            return _Result([])
        return _Result([])

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(handler))
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", lambda **kw: _noop())

    res = await inv_def.inventory_adjust(
        inv_def.InventoryAdjustInput(
            company_id="c_swan",
            product_id="بوت شتوي",
            min_stock=100,
            reason="ضبط أقل كمية على 100 لكل مقاس",
        )
    )
    assert res["result"]["newStock"] == 220
    v_updates = {p["vid"]: p["stock"] for kind, p in executed_updates if kind == "variant"}
    assert v_updates == {"v1": 100, "v2": 120}
    prod_updates = [p["stock"] for kind, p in executed_updates if kind == "product"]
    assert prod_updates == [220]


async def _noop():
    return None
