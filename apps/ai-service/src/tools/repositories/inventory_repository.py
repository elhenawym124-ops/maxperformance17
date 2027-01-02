from __future__ import annotations

import re
from typing import Any

from sqlalchemy import text

from src.tools.repositories.base import BaseRepository

_VARIANT_SEP_RE = re.compile(r"[\s/\-–—|,]+")


def _normalize_variant_token(value: str) -> str:
    return _VARIANT_SEP_RE.sub(" ", str(value or "").strip().lower()).strip()


def _infer_variant_format(variants: list[dict[str, Any]]) -> str:
    names = [str(v.get("name") or "").strip() for v in variants if str(v.get("name") or "").strip()]
    if not names:
        return "اسم المتغير أو الـ SKU"
    sample = names[0]
    if " - " in sample:
        return f"اللون - المقاس (مثال: {sample})"
    if " / " in sample:
        return f"اللون / المقاس (مثال: {sample})"
    return f"اسم المتغير المطابق للكتالوج (مثال: {sample})"


class InventoryRepository(BaseRepository):
    async def find_product_by_name_or_sku(self, company_id: str, product_name: str) -> dict[str, Any] | None:
        pattern = f"%{product_name}%"
        row = await self._session.execute(text("""
            SELECT id, name, sku, price, "comparePrice", stock, "trackInventory",
                   "mainImage", images, "isFeatured"
            FROM products
            WHERE "companyId" = :company_id
              AND "deletedAt" IS NULL
              AND "isActive" = TRUE
              AND (name ILIKE :pattern OR sku ILIKE :pattern OR id = :exact)
            ORDER BY
              CASE WHEN id = :exact THEN 0 WHEN sku ILIKE :exact THEN 1 WHEN name ILIKE :exact THEN 2 ELSE 3 END,
              "updatedAt" DESC
            LIMIT 1
        """), {"company_id": company_id, "pattern": pattern, "exact": product_name})
        product_row = row.first()
        return dict(product_row._mapping) if product_row else None

    async def find_product_by_sku(self, sku: str, company_id: str) -> dict[str, Any] | None:
        row = await self._session.execute(text("""
            SELECT id, name, sku, price, "comparePrice", stock, "trackInventory",
                   "mainImage", images, "isFeatured"
            FROM products
            WHERE sku = :sku AND "companyId" = :company_id
              AND "deletedAt" IS NULL AND "isActive" = TRUE
            LIMIT 1
        """), {"sku": sku, "company_id": company_id})
        product_row = row.first()
        return dict(product_row._mapping) if product_row else None

    async def fetch_variants(self, product_id: str) -> list[dict[str, Any]]:
        rows = await self._session.execute(text("""
            SELECT name, type, sku, stock, "trackInventory", "isActive"
            FROM product_variants
            WHERE "productId" = :pid AND "isActive" = TRUE
            ORDER BY "sortOrder" ASC
        """), {"pid": product_id})
        return [dict(r._mapping) for r in rows]

    async def update_stock(self, product_id: str, company_id: str, delta: int) -> None:
        await self._session.execute(text("""
            UPDATE products
            SET stock = GREATEST(0, stock + :delta), "updatedAt" = NOW()
            WHERE id = :pid AND "companyId" = :cid
        """), {"delta": delta, "pid": product_id, "cid": company_id})
        await self._session.commit()

    async def adjust_stock(
        self,
        product_id: str,
        company_id: str,
        *,
        quantity_delta: int | None = None,
        set_stock: int | None = None,
        min_stock: int | None = None,
        variant_name_or_sku: str | None = None,
        apply_to_all_variants: bool = False,
    ) -> dict[str, Any]:
        # Resolve product by CUID, SKU, or name
        prod_row = await self._session.execute(text("""
            SELECT id, name, sku, stock
            FROM products
            WHERE "companyId" = :cid
              AND "deletedAt" IS NULL
              AND (id = :ident OR LOWER(COALESCE(sku, '')) = LOWER(:ident) OR LOWER(name) = LOWER(:ident))
            LIMIT 1
        """), {"cid": company_id, "ident": str(product_id).strip()})
        prod = prod_row.first()
        if not prod:
            prod_like = await self._session.execute(text("""
                SELECT id, name, sku, stock
                FROM products
                WHERE "companyId" = :cid
                  AND "deletedAt" IS NULL
                  AND (name ILIKE :pattern OR COALESCE(sku, '') ILIKE :pattern)
                ORDER BY "isActive" DESC, "updatedAt" DESC
                LIMIT 1
            """), {"cid": company_id, "pattern": f"%{str(product_id).strip()}%"})
            prod = prod_like.first()
        if not prod:
            return {"success": False, "error": f"لم يتم العثور على المنتج '{product_id}'"}

        pid = prod.id
        variants_res = await self._session.execute(text("""
            SELECT id, name, sku, stock
            FROM product_variants
            WHERE "productId" = :pid AND "isActive" = TRUE
            ORDER BY "sortOrder" ASC
        """), {"pid": pid})
        variants = [dict(r._mapping) for r in variants_res]

        updated_variants: list[dict[str, Any]] = []
        target_variant = str(variant_name_or_sku or "").strip().lower()
        touch_variants = bool(variants) and (
            bool(target_variant) or apply_to_all_variants or min_stock is not None
        )

        if touch_variants:
            if target_variant:
                norm_target = _normalize_variant_token(target_variant)
                exact_matches = [
                    v for v in variants
                    if (
                        target_variant == str(v.get("name") or "").strip().lower()
                        or target_variant == str(v.get("sku") or "").strip().lower()
                        or (
                            norm_target
                            and (
                                norm_target == _normalize_variant_token(str(v.get("name") or ""))
                                or norm_target == _normalize_variant_token(str(v.get("sku") or ""))
                            )
                        )
                    )
                ]
                if exact_matches:
                    matched_variants = exact_matches
                else:
                    matched_variants = [
                        v for v in variants
                        if (
                            target_variant in str(v.get("name") or "").lower()
                            or target_variant in str(v.get("sku") or "").lower()
                        )
                    ]

                valid_variants_payload = [
                    {
                        "name": str(v.get("name") or ""),
                        "sku": v.get("sku"),
                        "stock": int(v.get("stock") or 0),
                    }
                    for v in variants
                ]
                fmt_hint = _infer_variant_format(variants)

                if not matched_variants:
                    preview_names = "، ".join(v["name"] for v in valid_variants_payload[:20] if v["name"])
                    return {
                        "success": False,
                        "code": "VARIANT_NOT_FOUND",
                        "error": (
                            f"لم يتم العثور على متغير مطابق لـ '{variant_name_or_sku}' في المنتج '{prod.name}'. "
                            f"الصيغة المعتمدة: {fmt_hint}. المتغيرات المتاحة: {preview_names}"
                        ),
                        "valid_variants": valid_variants_payload,
                        "variant_name_format": fmt_hint,
                    }

                if len(matched_variants) > 1 and not apply_to_all_variants:
                    matched_payload = [
                        {
                            "id": v["id"],
                            "name": str(v.get("name") or ""),
                            "sku": v.get("sku"),
                            "stock": int(v.get("stock") or 0),
                        }
                        for v in matched_variants
                    ]
                    sample_name = matched_payload[0]["name"]
                    return {
                        "success": False,
                        "code": "AMBIGUOUS_VARIANT",
                        "error": (
                            f"القيمة '{variant_name_or_sku}' تطابق {len(matched_payload)} متغيرات في المنتج '{prod.name}'. "
                            f"حدد اسم المتغير بالكامل (مثل: '{sample_name}') لتعديل متغير واحد، "
                            f"أو مرّر apply_to_all_variants=true إذا كنت تقصد تعديل جميع المتغيرات المطابقة."
                        ),
                        "matched_count": len(matched_payload),
                        "matched_variants": matched_payload,
                        "valid_variants": valid_variants_payload,
                        "variant_name_format": fmt_hint,
                    }
            else:
                matched_variants = list(variants)

            for v in matched_variants:
                v_name = str(v.get("name") or "")
                v_sku = str(v.get("sku") or "")
                old_s = int(v.get("stock") or 0)
                if min_stock is not None:
                    new_s = max(old_s, max(0, int(min_stock)))
                elif set_stock is not None:
                    new_s = max(0, int(set_stock))
                elif quantity_delta is not None:
                    new_s = max(0, old_s + int(quantity_delta))
                else:
                    continue
                await self._session.execute(text("""
                    UPDATE product_variants
                    SET stock = :stock, "updatedAt" = NOW()
                    WHERE id = :vid AND "productId" = :pid
                """), {"stock": new_s, "vid": v["id"], "pid": pid})
                updated_variants.append({
                    "id": v["id"],
                    "name": v_name,
                    "sku": v_sku,
                    "oldStock": old_s,
                    "newStock": new_s,
                })

            sum_row = await self._session.execute(text("""
                SELECT COALESCE(SUM(stock), 0)::int AS total_stock
                FROM product_variants
                WHERE "productId" = :pid AND "isActive" = TRUE
            """), {"pid": pid})
            s_first = sum_row.first()
            new_total = int(s_first.total_stock) if s_first else int(prod.stock or 0)
            await self._session.execute(text("""
                UPDATE products
                SET stock = :stock, "updatedAt" = NOW()
                WHERE id = :pid AND "companyId" = :cid
            """), {"stock": new_total, "pid": pid, "cid": company_id})
            await self._session.commit()
            return {
                "success": True,
                "productId": pid,
                "productName": prod.name,
                "newStock": new_total,
                "updatedVariants": updated_variants,
            }

        old_stock = int(prod.stock or 0)
        if min_stock is not None:
            new_stock = max(old_stock, max(0, int(min_stock)))
        elif set_stock is not None:
            new_stock = max(0, int(set_stock))
        elif quantity_delta is not None:
            new_stock = max(0, old_stock + int(quantity_delta))
        else:
            return {"success": False, "error": "يرجى تحديد quantity_delta أو set_stock أو min_stock"}

        await self._session.execute(text("""
            UPDATE products
            SET stock = :stock, "updatedAt" = NOW()
            WHERE id = :pid AND "companyId" = :cid
        """), {"stock": new_stock, "pid": pid, "cid": company_id})
        await self._session.commit()
        return {
            "success": True,
            "productId": pid,
            "productName": prod.name,
            "oldStock": old_stock,
            "newStock": new_stock,
            "updatedVariants": [],
        }
