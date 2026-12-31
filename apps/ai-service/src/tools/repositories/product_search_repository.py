from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from src.tools.repositories.base import BaseRepository
from src.tools.definitions._helpers import period_start_date


class ProductSearchRepository(BaseRepository):
    """Data access for product search, listing, and analytics."""

    async def search_products(
        self,
        company_id: str,
        query: str,
        limit: int = 5,
    ) -> list[dict[str, Any]]:
        """Search active products by name, SKU, or tags."""
        clean_query = (query or "").strip()
        params: dict[str, Any] = {"company_id": company_id, "limit": min(limit, 50)}
        order_rank = ""

        if clean_query:
            params["full_pattern"] = f"%{clean_query}%"

            # Split into meaningful words (3+ chars) to catch partial matches and typos
            words = [w for w in clean_query.split() if len(w) >= 3]

            if len(words) > 1:
                word_parts: list[str] = []
                word_score_parts: list[str] = []
                for i, word in enumerate(words[:6]):
                    key = f"word_{i}"
                    params[key] = f"%{word}%"
                    word_match = f"(p.name ILIKE :{key} OR p.sku ILIKE :{key} OR COALESCE(p.tags,'') ILIKE :{key})"
                    word_parts.append(word_match)
                    word_score_parts.append(f"(CASE WHEN {word_match} THEN 1 ELSE 0 END)")
                word_clause = " OR ".join(word_parts)
                words_score = " + ".join(word_score_parts)
                where = f"""
                    (p.name ILIKE :full_pattern
                     OR p.sku ILIKE :full_pattern
                     OR COALESCE(p.tags, '') ILIKE :full_pattern
                     OR {word_clause})
                """
                # Exact phrase matches rank first, then products matching the most query words
                order_rank = f"CASE WHEN p.name ILIKE :full_pattern THEN 0 ELSE 1 END, ({words_score}) DESC,"
            else:
                where = """
                    (p.name ILIKE :full_pattern
                     OR p.sku ILIKE :full_pattern
                     OR COALESCE(p.tags, '') ILIKE :full_pattern)
                """
        else:
            where = "TRUE"

        sql = text(f"""
            SELECT p.id, p.name, p.sku, p.price,
                   COALESCE(
                       p."comparePrice",
                       (SELECT pv."comparePrice"
                        FROM product_variants pv
                        WHERE pv."productId" = p.id AND pv."comparePrice" IS NOT NULL AND pv."comparePrice" > 0 AND pv."isActive" = TRUE
                        ORDER BY pv."comparePrice" DESC
                        LIMIT 1)
                   ) AS "comparePrice",
                   p.stock, p."trackInventory", p."isActive",
                   p."isFeatured", p.images, p."mainImage",
                   p."categoryId", c.name AS "categoryName",
                   p.tags, p.description, p.metadata
            FROM products p
            LEFT JOIN categories c ON c.id = p."categoryId"
            WHERE p."companyId" = :company_id
              AND p."deletedAt" IS NULL
              AND {where}
            ORDER BY
              {order_rank}
              CASE WHEN p."isFeatured" = TRUE THEN 0 ELSE 1 END,
              p.name ASC
            LIMIT :limit
        """)

        rows = await self._session.execute(sql, params)
        return [dict(r._mapping) for r in rows]

    async def get_low_stock_products(
        self, company_id: str, threshold: int = 5, limit: int = 20
    ) -> list[dict[str, Any]]:
        """List low-stock or out-of-stock products, checking both parent stock and variants."""
        sql = text("""
            SELECT 
                p.id, p.name, p.sku, p.stock, p.price,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', pv.id,
                            'name', pv.name,
                            'sku', pv.sku,
                            'stock', pv.stock
                        )
                    ) FILTER (WHERE pv.id IS NOT NULL AND pv.stock <= :threshold),
                    '[]'::json
                ) AS low_variants,
                MIN(pv.stock) AS min_variant_stock,
                COUNT(pv.id) FILTER (WHERE pv.stock <= :threshold) AS low_variant_count
            FROM products p
            LEFT JOIN product_variants pv 
                ON pv."productId" = p.id 
               AND pv."isActive" = TRUE 
               AND pv."trackInventory" = TRUE
            WHERE p."companyId" = :company_id
              AND p."deletedAt" IS NULL
              AND p."isActive" = TRUE
              AND p."trackInventory" = TRUE
            GROUP BY p.id, p.name, p.sku, p.stock, p.price
            HAVING p.stock <= :threshold OR COUNT(pv.id) FILTER (WHERE pv.stock <= :threshold) > 0
            ORDER BY LEAST(p.stock, COALESCE(MIN(pv.stock), p.stock)) ASC
            LIMIT :limit
        """)
        rows = await self._session.execute(sql, {
            "company_id": company_id,
            "threshold": threshold,
            "limit": limit,
        })
        return [dict(r._mapping) for r in rows]

    async def get_top_selling_products(
        self, company_id: str, start_date: datetime, limit: int = 5
    ) -> list[dict[str, Any]]:
        """List top-selling products for a time period."""
        sql = text("""
            SELECT p.id, p.name AS "productName", p.sku,
                   COALESCE(SUM(oi.quantity), 0)::int AS "quantitySold",
                   COALESCE(SUM(oi.total), 0) AS revenue
            FROM products p
            JOIN order_items oi ON oi."productId" = p.id
            JOIN orders o ON o.id = oi."orderId"
            WHERE p."companyId" = :company_id
              AND p."deletedAt" IS NULL
              AND o."createdAt" >= :start_date
              AND o.status != 'CANCELLED'
            GROUP BY p.id, p.name, p.sku
            ORDER BY "quantitySold" DESC
            LIMIT :limit
        """)
        rows = await self._session.execute(sql, {
            "company_id": company_id,
            "start_date": start_date,
            "limit": limit,
        })
        return [dict(r._mapping) for r in rows]

    async def get_categories(
        self, company_id: str, limit: int = 50
    ) -> list[dict[str, Any]]:
        """Get all categories with product counts."""
        sql = text("""
            SELECT c.id, c.name, COUNT(p.id)::int AS product_count
            FROM categories c
            LEFT JOIN products p ON p."categoryId" = c.id
                AND p."companyId" = :company_id
                AND p."deletedAt" IS NULL
                AND p."isActive" = TRUE
            WHERE c."companyId" = :company_id
            GROUP BY c.id, c.name
            ORDER BY c.name
            LIMIT :limit
        """)
        rows = await self._session.execute(sql, {
            "company_id": company_id,
            "limit": limit,
        })
        return [dict(r._mapping) for r in rows]

    async def get_product_variants(
        self, product_ids: list[str]
    ) -> dict[str, list[dict[str, Any]]]:
        """Fetch variants for a list of product IDs."""
        if not product_ids:
            return {}
        sql = text("""
            SELECT "productId", name, type, sku, price, "comparePrice", cost, stock, "trackInventory"
            FROM product_variants
            WHERE "productId" = ANY(:pids)
              AND "isActive" = TRUE
            ORDER BY "sortOrder" ASC
        """)
        rows = await self._session.execute(sql, {"pids": product_ids})
        raw = [dict(r._mapping) for r in rows]

        result: dict[str, list[dict[str, Any]]] = {}
        for r in raw:
            pid = r["productId"]
            if pid not in result:
                result[pid] = []
            result[pid].append(r)
        return result

    async def search_products_with_categories(
        self,
        company_id: str,
        query: str,
        limit: int = 5,
    ) -> tuple[list[dict[str, Any]], dict[str, list[dict[str, Any]]]]:
        """Search products and return both products and their categories."""
        products = await self.search_products(company_id, query, limit)
        product_ids = [p["id"] for p in products]
        variants = await self.get_product_variants(product_ids) if product_ids else {}
        return products, variants

    async def find_available_alternatives(
        self,
        company_id: str,
        *,
        product_name: str | None = None,
        size: str | None = None,
        color: str | None = None,
        category: str | None = None,
        min_price: float | None = None,
        max_price: float | None = None,
        limit: int = 4,
    ) -> dict[str, Any]:
        """Find in-stock alternative products matching a requested size/color/category/price."""
        if not company_id:
            return {"found": False, "products": [], "count": 0}

        _ar_digits = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")

        def _norm(v: str | None) -> str:
            return str(v or "").translate(_ar_digits).strip().lower()

        norm_size = _norm(size)
        norm_color = _norm(color)
        norm_cat = _norm(category)
        exclude_id: str | None = None
        target_cat_id: str | None = None
        target_price: float | None = None

        if product_name and product_name.strip():
            ref_matches = await self.search_products(company_id, product_name.strip(), limit=1)
            if ref_matches:
                ref = ref_matches[0]
                exclude_id = str(ref.get("id") or "") or None
                target_cat_id = str(ref.get("categoryId") or "") or None
                try:
                    target_price = float(ref.get("price")) if ref.get("price") is not None else None
                except (TypeError, ValueError):
                    target_price = None

        params: dict[str, Any] = {"company_id": company_id}
        filters = [
            'p."companyId" = :company_id',
            'p."deletedAt" IS NULL',
            'p."isActive" = TRUE',
        ]
        if exclude_id:
            filters.append("p.id != :exclude_id")
            params["exclude_id"] = exclude_id
        if min_price is not None:
            filters.append("p.price >= :min_price")
            params["min_price"] = float(min_price)
        if max_price is not None:
            filters.append("p.price <= :max_price")
            params["max_price"] = float(max_price)
        if norm_cat:
            filters.append('LOWER(COALESCE(c.name, \'\')) LIKE :cat_pattern')
            params["cat_pattern"] = f"%{norm_cat}%"

        order_parts: list[str] = []
        if target_cat_id:
            params["target_cat_id"] = target_cat_id
            order_parts.append('CASE WHEN p."categoryId" = :target_cat_id THEN 0 ELSE 1 END')
        if target_price is not None:
            params["target_price"] = target_price
            order_parts.append("ABS(COALESCE(p.price, 0) - :target_price) ASC")
        order_parts.append('CASE WHEN p."isFeatured" = TRUE THEN 0 ELSE 1 END')
        order_parts.append("p.stock DESC")

        sql = text(f"""
            SELECT p.id, p.name, p.sku, p.price, p."comparePrice",
                   p.stock, p."trackInventory", p.images, p."mainImage",
                   p."categoryId", c.name AS "categoryName"
            FROM products p
            LEFT JOIN categories c ON c.id = p."categoryId"
            WHERE {' AND '.join(filters)}
            ORDER BY {', '.join(order_parts)}
            LIMIT 60
        """)
        rows = (await self._session.execute(sql, params)).all()
        candidates = [dict(r._mapping) for r in rows]
        if not candidates:
            return {"found": False, "products": [], "count": 0}

        variants_map = await self.get_product_variants([c["id"] for c in candidates])

        def _variant_in_stock(v: dict[str, Any]) -> bool:
            if v.get("trackInventory") is False:
                return True
            return int(v.get("stock") or 0) > 0

        def _variant_matches(v: dict[str, Any]) -> bool:
            if not _variant_in_stock(v):
                return False
            hay = _norm(f"{v.get('name') or ''} {v.get('sku') or ''} {v.get('type') or ''}")
            if norm_size and norm_size not in hay:
                return False
            if norm_color and norm_color not in hay:
                return False
            return True

        matched_products: list[dict[str, Any]] = []
        cap = max(1, min(int(limit or 4), 10))
        for p in candidates:
            p_variants = variants_map.get(p["id"], [])
            if p_variants:
                matching = [v for v in p_variants if _variant_matches(v)]
                if not matching:
                    continue
                avail_summary = [
                    {
                        "name": v.get("name"),
                        "stock": int(v.get("stock") or 0),
                        "price": float(v["price"]) if v.get("price") is not None else float(p.get("price") or 0),
                    }
                    for v in matching[:6]
                ]
            else:
                if norm_size or norm_color:
                    continue
                if p.get("trackInventory") is not False and int(p.get("stock") or 0) <= 0:
                    continue
                avail_summary = []

            images_list: list[str] = []
            if p.get("mainImage"):
                images_list.append(str(p["mainImage"]))
            raw_imgs = p.get("images")
            if isinstance(raw_imgs, str) and raw_imgs.strip():
                try:
                    parsed = json.loads(raw_imgs)
                    if isinstance(parsed, list):
                        images_list.extend(str(u) for u in parsed if u)
                except Exception:
                    images_list.append(raw_imgs)
            elif isinstance(raw_imgs, list):
                images_list.extend(str(u) for u in raw_imgs if u)

            matched_products.append(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "price": float(p.get("price") or 0),
                    "comparePrice": float(p["comparePrice"]) if p.get("comparePrice") is not None else None,
                    "category": p.get("categoryName") or "",
                    "matchingVariants": avail_summary,
                    "images": images_list[:3],
                    "mainImage": images_list[0] if images_list else None,
                }
            )
            if len(matched_products) >= cap:
                break

        return {
            "found": bool(matched_products),
            "products": matched_products,
            "count": len(matched_products),
            "requestedSize": size,
            "requestedColor": color,
            "excludedProduct": product_name,
        }
