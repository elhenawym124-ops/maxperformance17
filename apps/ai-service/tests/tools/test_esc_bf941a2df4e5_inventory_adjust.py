from __future__ import annotations

from typing import Any

import pytest

from src.tools.definitions import inventory as inv_def


class _Row:
    def __init__(self, data: dict[str, Any]):
        self._mapping = data
        for k, v in data.items():
            setattr(self, k, v)


class _Result:
    def __init__(self, rows: list[dict[str, Any]]):
        self._rows = [_Row(r) for r in rows]

    def first(self):
        return self._rows[0] if self._rows else None

    def __iter__(self):
        return iter(self._rows)


class _Session:
    def __init__(self, handler):
        self._handler = handler
        self.committed = False

    async def execute(self, sql, params=None):
        return self._handler(str(sql), params or {})

    async def commit(self):
        self.committed = True

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


class _SessionFactory:
    def __init__(self, handler):
        self._handler = handler

    def __call__(self):
        return _Session(self._handler)


async def _noop(**_kwargs):
    return None


def _base_variants() -> list[dict[str, Any]]:
    return [
        {"id": "v1", "name": "أسود طويل - 39", "sku": "BOOT-BLK-39", "stock": 10},
        {"id": "v2", "name": "أسود طويل - 40", "sku": "BOOT-BLK-40", "stock": 15},
        {"id": "v3", "name": "بني - 39", "sku": "BOOT-BRN-39", "stock": 20},
        {"id": "v4", "name": "بني - 40", "sku": "BOOT-BRN-40", "stock": 25},
    ]


@pytest.mark.asyncio
async def test_inventory_adjust_not_found_returns_valid_variants_and_format(monkeypatch):
    import src.db.session as db_mod

    updates: list[dict[str, Any]] = []

    def handler(sql: str, params: dict[str, Any]):
        if "FROM products" in sql:
            return _Result([{"id": "prod_1", "name": "بوت شتوي 2×1", "sku": "BOOT-2X1", "stock": 70}])
        if "FROM product_variants" in sql and "SELECT id" in sql:
            return _Result(_base_variants())
        if "UPDATE product_variants" in sql:
            updates.append(params)
            return _Result([])
        return _Result([])

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(handler))
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _noop)

    res = await inv_def.inventory_adjust(
        inv_def.InventoryAdjustInput(
            company_id="c_swan",
            product_id="بوت شتوي 2×1",
            set_stock=100,
            variant_name_or_sku="أزرق - 42",
        )
    )

    assert res["success"] is False
    assert res["code"] == "VARIANT_NOT_FOUND"
    assert len(res["valid_variants"]) == 4
    assert res["valid_variants"][0]["name"] == "أسود طويل - 39"
    assert "اللون - المقاس" in res["variant_name_format"]
    assert "أسود طويل - 39" in res["error"]
    assert updates == []


@pytest.mark.asyncio
async def test_inventory_adjust_normalizes_slash_vs_hyphen_separator(monkeypatch):
    import src.db.session as db_mod

    updates: list[dict[str, Any]] = []

    def handler(sql: str, params: dict[str, Any]):
        if "FROM products" in sql:
            return _Result([{"id": "prod_1", "name": "بوت شتوي 2×1", "sku": "BOOT-2X1", "stock": 70}])
        if "FROM product_variants" in sql and "SELECT id" in sql:
            return _Result(_base_variants())
        if "UPDATE product_variants" in sql:
            updates.append(params)
            return _Result([])
        if "COALESCE(SUM(stock)" in sql:
            return _Result([{"total_stock": 160}])
        return _Result([])

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(handler))
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _noop)

    res = await inv_def.inventory_adjust(
        inv_def.InventoryAdjustInput(
            company_id="c_swan",
            product_id="بوت شتوي 2×1",
            set_stock=100,
            variant_name_or_sku="أسود طويل / 39",
        )
    )

    assert res["result"]["success"] is True
    assert len(updates) == 1
    assert updates[0] == {"stock": 100, "vid": "v1", "pid": "prod_1"}


@pytest.mark.asyncio
async def test_inventory_adjust_refuses_ambiguous_size_only_without_opt_in(monkeypatch):
    import src.db.session as db_mod

    updates: list[dict[str, Any]] = []

    def handler(sql: str, params: dict[str, Any]):
        if "FROM products" in sql:
            return _Result([{"id": "prod_1", "name": "بوت شتوي 2×1", "sku": "BOOT-2X1", "stock": 70}])
        if "FROM product_variants" in sql and "SELECT id" in sql:
            return _Result(_base_variants())
        if "UPDATE product_variants" in sql:
            updates.append(params)
            return _Result([])
        return _Result([])

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(handler))
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _noop)

    res = await inv_def.inventory_adjust(
        inv_def.InventoryAdjustInput(
            company_id="c_swan",
            product_id="بوت شتوي 2×1",
            set_stock=100,
            variant_name_or_sku="39",
        )
    )

    assert res["success"] is False
    assert res["code"] == "AMBIGUOUS_VARIANT"
    assert res["matched_count"] == 2
    assert {m["name"] for m in res["matched_variants"]} == {"أسود طويل - 39", "بني - 39"}
    assert len(res["valid_variants"]) == 4
    assert updates == []


@pytest.mark.asyncio
async def test_inventory_adjust_allows_size_only_with_apply_to_all_variants(monkeypatch):
    import src.db.session as db_mod

    updates: list[dict[str, Any]] = []

    def handler(sql: str, params: dict[str, Any]):
        if "FROM products" in sql:
            return _Result([{"id": "prod_1", "name": "بوت شتوي 2×1", "sku": "BOOT-2X1", "stock": 70}])
        if "FROM product_variants" in sql and "SELECT id" in sql:
            return _Result(_base_variants())
        if "UPDATE product_variants" in sql:
            updates.append(params)
            return _Result([])
        if "COALESCE(SUM(stock)" in sql:
            return _Result([{"total_stock": 240}])
        return _Result([])

    monkeypatch.setattr(db_mod, "async_session", _SessionFactory(handler))
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", _noop)

    res = await inv_def.inventory_adjust(
        inv_def.InventoryAdjustInput(
            company_id="c_swan",
            product_id="بوت شتوي 2×1",
            set_stock=100,
            variant_name_or_sku="39",
            apply_to_all_variants=True,
        )
    )

    assert res["result"]["success"] is True
    assert {u["vid"] for u in updates} == {"v1", "v3"}
