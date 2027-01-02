from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.definitions._helpers import _executed_result
from src.tools.vector_product_search import vector_product_search
from src.tools.facts import ToolFacts


class InventoryCheckInput(BaseModel):
    product_name_or_sku: str = Field(description="Product name or SKU to check inventory for")
    product_size: str | None = Field(default=None, description="Optional requested size")
    product_color: str | None = Field(default=None, description="Optional requested color")
    conversation_id: str | None = Field(default=None, description="Optional conversation ID for previous-product context")
    references_previous_product: bool | None = Field(default=None, description="True when the turn refers to the previous shown product")
    use_vector: bool = Field(default=True, description="Enable semantic/vector search fallback")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class InventoryAdjustInput(BaseModel):
    product_id: str = Field(description="Product CUID, SKU, or product name to adjust")
    quantity_delta: int | None = Field(default=None, description="Relative quantity change (positive to add, negative to remove)")
    set_stock: int | None = Field(default=None, description="Exact stock quantity to set (instead of delta)")
    min_stock: int | None = Field(default=None, description="Ensure stock is at least this minimum quantity (e.g. 100 for every size)")
    variant_name_or_sku: str | None = Field(
        default=None,
        description=(
            "Optional specific variant full name or SKU (typically 'اللون - المقاس', e.g. 'أسود طويل - 39'). "
            "Passing a partial token like a size alone ('39') that matches multiple variants is refused unless "
            "apply_to_all_variants=True; errors return valid_variants and variant_name_format."
        ),
    )
    apply_to_all_variants: bool = Field(
        default=False,
        description=(
            "Apply adjustment to all active variants of the product (or all variants matching a partial "
            "variant_name_or_sku filter like size '39') and sync total stock."
        ),
    )
    reason: str | None = Field(default=None, description="Reason for adjustment")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def inventory_check(input_data: InventoryCheckInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"found": False, "code": "MISSING_COMPANY", "error": "Missing company_id"}

    product_name = input_data.product_name_or_sku
    if not product_name:
        return {"found": False, "code": "MISSING_PRODUCT_NAME", "error": "No product name or SKU provided"}

    from src.tools.repositories.inventory_repository import InventoryRepository

    import src.db.session as _db_mod
    sf = _db_mod.async_session
    async with sf() as sess:
        repo = InventoryRepository(sess)
        product = await repo.find_product_by_name_or_sku(company_id, product_name)

        similar_suggestions: list[dict] = []
        if not product:
            try:
                vec_results = await vector_product_search(
                    query=product_name,
                    company_id=company_id,
                    limit=3,
                    min_score=0.45,
                )
                if vec_results:
                    top = vec_results[0]
                    top_sku = top.get("sku")
                    if top_sku:
                        product = await repo.find_product_by_sku(top_sku, company_id)
                    similar_suggestions = [
                        {"name": r["name"], "price": r["price"], "status": r["status"], "score": r["score"]}
                        for r in vec_results
                    ]
            except Exception:
                pass

        if not product:
            resp: dict = {"found": False, "code": "PRODUCT_NOT_FOUND", "queriedName": product_name}
            if similar_suggestions:
                resp["similar"] = similar_suggestions
                resp["message"] = f"'{product_name}' غير موجود، لكن وجدنا منتجات مشابهة"
            else:
                resp["error"] = f"No product matching '{product_name}'"
            return resp

        variants = await repo.fetch_variants(product["id"])

    from src.tools.product_tools import (_VARIANT_COLOR_ALIASES,
                                         _VARIANT_SIZE_ALIASES, _aggregate_variants,
                                         _availability_status, _parse_images)

    product["productVariants"] = variants
    size_variants = _aggregate_variants(variants, _VARIANT_SIZE_ALIASES)
    color_variants = _aggregate_variants(variants, _VARIANT_COLOR_ALIASES)
    images = _parse_images(product)

    result: dict[str, Any] = {
        "found": True,
        "productId": product["id"],
        "productName": product["name"],
        "sku": product["sku"],
        "price": {"amount": float(product.get("price", 0)), "currency": "EGP"},
        "stock": product.get("stock", 0),
        "trackInventory": product.get("trackInventory", True),
        "images": images,
        "status": _availability_status(product),
        "availableSizes": size_variants,
        "availableColors": color_variants,
        "_source_name": f"inventory_check (public.products: {product.get('sku') or product['id']})",
    }

    compare_price = product.get("comparePrice")
    if compare_price is not None:
        result["comparePrice"] = {"amount": float(compare_price), "currency": "EGP"}

    req_size = input_data.product_size
    req_color = input_data.product_color
    if req_size or req_color:
        constraint_details: dict[str, Any] = {"matched": [], "missing": []}
        all_available = True

        if req_size:
            matched = [v for v in variants if req_size.lower() in v.get("name", "").lower()]
            if matched:
                for v in matched:
                    constraint_details["matched"].append({
                        "type": "SIZE", "value": v["name"],
                        "status": "IN_STOCK" if v.get("stock", 0) > 0 or not v.get("trackInventory", True) else "OUT_OF_STOCK",
                        "stock": v.get("stock", 0),
                    })
            else:
                constraint_details["missing"].append({"type": "SIZE", "requestedValue": req_size, "status": "NOT_FOUND"})
                all_available = False

        if req_color:
            matched = [v for v in variants if req_color.lower() in v.get("name", "").lower()]
            if matched:
                for v in matched:
                    constraint_details["matched"].append({
                        "type": "COLOR", "value": v["name"],
                        "status": "IN_STOCK" if v.get("stock", 0) > 0 or not v.get("trackInventory", True) else "OUT_OF_STOCK",
                        "stock": v.get("stock", 0),
                    })
            else:
                constraint_details["missing"].append({"type": "COLOR", "requestedValue": req_color, "status": "NOT_FOUND"})
                all_available = False

        result["requestedSize"] = req_size
        result["requestedColor"] = req_color
        result["constraintAvailable"] = all_available if not any(m.get("status") == "OUT_OF_STOCK" for m in constraint_details["matched"]) else False
        result["constraintDetails"] = constraint_details

    return result


async def inventory_adjust(input_data: InventoryAdjustInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    product_id = input_data.product_id

    if not company_id or not product_id:
        return {"success": False, "error": "Missing company_id or product_id"}

    from src.tools.repositories.inventory_repository import InventoryRepository

    import src.db.session as _db_mod
    if _db_mod.async_session is None:
        await _db_mod.init_db()
    sf = _db_mod.async_session
    async with sf() as sess:
        repo = InventoryRepository(sess)
        if (
            input_data.set_stock is None
            and input_data.min_stock is None
            and not input_data.variant_name_or_sku
            and not input_data.apply_to_all_variants
            and input_data.quantity_delta is not None
            and hasattr(repo, "update_stock")
        ):
            # Preserve legacy mock compatibility when tests stub only `update_stock`
            res = await repo.adjust_stock(
                product_id,
                company_id,
                quantity_delta=input_data.quantity_delta,
            ) if hasattr(repo, "adjust_stock") else None
            if res is None:
                await repo.update_stock(product_id, company_id, input_data.quantity_delta)
                res = {"success": True, "productId": product_id, "quantityDelta": input_data.quantity_delta}
        else:
            res = await repo.adjust_stock(
                product_id,
                company_id,
                quantity_delta=input_data.quantity_delta,
                set_stock=input_data.set_stock,
                min_stock=input_data.min_stock,
                variant_name_or_sku=input_data.variant_name_or_sku,
                apply_to_all_variants=input_data.apply_to_all_variants,
            )

    if isinstance(res, dict) and not res.get("success", True):
        return res

    if company_id:
        try:
            from src.tools.repositories.audit_repository import log_agent_audit_event
            await log_agent_audit_event(
                company_id=company_id,
                action="INVENTORY_ADJUSTED",
                description=f"تم تعديل مخزون المنتج «{res.get('productName') or product_id}» (المخزون الجديد: {res.get('newStock', '')})",
                category="INVENTORY",
                severity="MEDIUM",
                metadata={
                    "tool": "inventory_adjust",
                    "productId": res.get("productId") or product_id,
                    "quantityDelta": input_data.quantity_delta,
                    "setStock": input_data.set_stock,
                    "minStock": input_data.min_stock,
                    "variant": input_data.variant_name_or_sku,
                    "updatedVariantsCount": len(res.get("updatedVariants") or []),
                    "reason": input_data.reason,
                },
            )
        except Exception:
            pass

    return _executed_result("INVENTORY_ADJUSTED", {
        **(res if isinstance(res, dict) else {}),
        "productId": (res.get("productId") if isinstance(res, dict) else None) or product_id,
        "quantityDelta": input_data.quantity_delta,
        "reason": input_data.reason,
    })


def _format_inventory_check(result: dict) -> str:
    if not result.get("found"):
        return f"المنتج '{result.get('queriedName', '')}' غير متوفر حالياً."
    return ""


inventory_check_tool = FunctionTool(
    name="inventory_check",
    description="Check product inventory and validate requested size or color against active variants.",
    func=inventory_check,
    input_model=InventoryCheckInput,
    format_result=_format_inventory_check,
    facts=ToolFacts("فحص المخزون", "read", basic=True),
)

inventory_adjust_tool = FunctionTool(
    name="inventory_adjust",
    description=(
        "Propose adjusting product or variant inventory quantity. REQUIRES MERCHANT APPROVAL. "
        "Use full variant name (usually 'اللون - المقاس', e.g. 'أسود طويل - 39') or exact SKU; "
        "ambiguous partial filters (e.g. size alone) require apply_to_all_variants=True."
    ),
    func=inventory_adjust,
    input_model=InventoryAdjustInput,
    facts=ToolFacts("تعديل المخزون", "approval"),
)

__all_tools__ = [
    inventory_check_tool,
    inventory_adjust_tool,
]
