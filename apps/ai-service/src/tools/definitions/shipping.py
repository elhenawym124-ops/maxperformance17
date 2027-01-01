from __future__ import annotations

import re
from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field, model_validator

from src.tools.definitions._helpers import _executed_result
from src.tools.shipping_appointments import (
    appointment_from_messages,
    appointment_info,
    is_delay_courier_ticket,
)
from src.tools.facts import ToolFacts


def _carrier_label(value: Any) -> str:
    """Carrier payloads send status/priority as {value,label} objects or plain
    strings. Coerce to a readable label instead of a Python dict repr leaking
    into the agent context ("{'value': 'open', 'label': 'جديدة'}")."""
    if isinstance(value, dict):
        for key in ("label", "name", "title", "value", "id"):
            raw = value.get(key)
            if raw not in (None, ""):
                return str(raw)
        return ""
    if value is None:
        return ""
    return str(value)


_CATEGORY_KEYS = ("types", "categories", "data", "items", "results", "inquiries", "tickets")


def _carrier_categories(result: Any) -> list[Any]:
    """Find the real category list inside the carrier's nested response."""
    if isinstance(result, list):
        return result
    if not isinstance(result, dict):
        return []

    for key in _CATEGORY_KEYS:
        candidate = result.get(key)
        if isinstance(candidate, list):
            return candidate
        if isinstance(candidate, dict):
            found = _carrier_categories(candidate)
            if found:
                return found

    for value in result.values():
        if isinstance(value, list) and value and isinstance(value[0], dict):
            return value
        if isinstance(value, dict):
            found = _carrier_categories(value)
            if found:
                return found
    return []


class ShippingZoneSetInput(BaseModel):
    governorates: list[str] | str = Field(
        description="Governorate name or list of governorates to set shipping price for (e.g. 'الإسكندرية' or ['القاهرة', 'الجيزة'])"
    )
    price: float = Field(
        description="Shipping cost/price (e.g. 50.0)"
    )
    delivery_time: str = Field(
        default="2-3 أيام",
        description="Expected delivery duration (e.g. '2-3 أيام' or '1-2 days')"
    )
    name: str | None = Field(
        default=None,
        description="Optional name for this shipping zone (e.g. 'شحن الإسكندرية')"
    )
    free_shipping_threshold: float | None = Field(
        default=None,
        description="Optional minimum order amount to qualify for free shipping (e.g. 500.0)"
    )
    is_active: bool = Field(
        default=True,
        description="Whether this shipping rate is active"
    )
    company_id: str | None = Field(
        default=None,
        description="Tenant ID (auto-injected)"
    )


class ShippingRatesInput(BaseModel):
    governorate: str | None = Field(
        default=None,
        description="Governorate to check shipping rates for. Omit or pass 'all' to list all shipping zones configured for the store.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingUpdateInput(BaseModel):
    order_id: str = Field(description="Order ID or number to update shipping for")
    address: str | None = Field(default=None, description="New delivery address")
    shipping_class: str | None = Field(default=None, description="New shipping class")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingCompanyGovernoratesInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingCompanyAreasInput(BaseModel):
    government_id: str = Field(description="Governorate/government ID from the shipping company map")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class SearchAreaByTextInput(BaseModel):
    query: str = Field(description="Free-text address or area name to search for, e.g. 'مدينة نصر' or 'القاهرة المعادي'")
    limit: int = Field(default=10, description="Max results to return (1-25)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingTicketCategoriesInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingTicketListInput(BaseModel):
    status: str = Field(default="all", description="Filter by status: 'all', 'open', 'closed'")
    search: str | None = Field(default=None, description="Optional shipment code, order number, or ticket search keyword")
    page: int = Field(default=1, description="Page number (default 1)")
    per_page: int = Field(default=15, description="Items per page (1-50, default 15)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShipmentConversationListInput(BaseModel):
    read_status: str = Field(default="all", description="Filter conversations by read status: 'all', 'unread', or 'read'")
    code: str | None = Field(default=None, description="Optional shipment tracking code or AWB to search for (e.g. '39370588')")
    page: int = Field(default=1, description="Page number (default 1)")
    per_page: int = Field(default=15, description="Items per page (1-50, default 15)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShipmentConversationGetInput(BaseModel):
    code: str = Field(description="Shipment tracking code or AWB to fetch direct shipment chat messages for (e.g. '39370588')")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="before")
    @classmethod
    def _alias(cls, data):  # noqa: N805
        if isinstance(data, dict) and "code" not in data:
            for alias in ("tracking_code", "trackingCode", "shipment_code", "shipmentCode", "awb"):
                if data.get(alias):
                    data = {**data, "code": str(data[alias])}
                    break
        return data


class ShipmentConversationSendInput(BaseModel):
    code: str = Field(description="Shipment tracking code or AWB to send a direct courier/branch message to")
    message: str = Field(description="Message text to send to the Turbo courier or delivery branch")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingTicketGetInput(BaseModel):
    ticket_id: str | int = Field(description="ID of the shipping ticket to retrieve details and messages for")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingTicketCreateInput(BaseModel):
    content: str = Field(description="Issue description or instructions for the shipping company (e.g. 'العميل يطلب تأجيل الاستلام للغد الساعة 4 عصراً ورقم الهاتف البديل 01012345678')")
    code: str | None = Field(default=None, description="Related shipment tracking number, order number, or AWB")
    category_id: int | str | None = Field(default=None, description="Category or inquiry type ID (from shipping_ticket_categories)")
    priority: str = Field(default="medium", description="Ticket priority: 'low', 'medium', or 'high'")
    related_to: str = Field(default="shipments", description="Related entity: 'shipments', 'branches', 'client_requests', 'others'")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingTicketReplyInput(BaseModel):
    ticket_id: str | int = Field(description="Ticket ID to send the reply to")
    message: str = Field(description="Reply message text sent to the carrier support or delivery captain")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShipmentTrackInput(BaseModel):
    tracking_code: str = Field(description="Shipment tracking number, order number, or AWB to track")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="before")
    @classmethod
    def _alias(cls, data):  # noqa: N805
        if isinstance(data, dict) and "tracking_code" not in data:
            for alias in ("order_number", "order_id", "orderNumber", "tracking_number", "trackingNumber", "awb", "code"):
                if alias in data and data[alias]:
                    data["tracking_code"] = str(data[alias])
                    break
        return data


class CourierStatusInput(BaseModel):
    tracking_code: str = Field(
        description="Shipment tracking number, order number, or AWB to check courier/delivery captain status for"
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="before")
    @classmethod
    def _alias(cls, data):  # noqa: N805
        if isinstance(data, dict) and "tracking_code" not in data:
            for alias in ("order_number", "order_id", "orderNumber", "tracking_number", "trackingNumber", "awb", "code", "phone"):
                if alias in data and data[alias]:
                    data["tracking_code"] = str(data[alias])
                    break
        return data


class DelayedOrdersCheckInput(BaseModel):
    days_threshold: int = Field(
        default=2,
        description="Minimum days an order has remained in the current status (default: 2)",
    )
    status: str | None = Field(
        default=None,
        description="Optional status to filter delayed orders by (e.g. 'SHIPPED', 'OUT_FOR_DELIVERY', 'PENDING')",
    )
    limit: int = Field(
        default=50,
        description="Maximum number of delayed orders to inspect (1-100, default: 50)",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="before")
    @classmethod
    def _alias(cls, data):  # noqa: N805
        if isinstance(data, dict):
            if "days" in data and "days_threshold" not in data:
                data["days_threshold"] = data["days"]
            if "min_days" in data and "days_threshold" not in data:
                data["days_threshold"] = data["min_days"]
        return data


class ShippingCompaniesListInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingCompanyConnectInput(BaseModel):
    carrier: str = Field(
        description="Shipping company name or key to connect (e.g. 'bosta' or 'بوستا', 'turbo' or 'تربو', 'qp_express' or 'كيو بي', or custom courier name)",
    )
    api_key: str | None = Field(
        default=None,
        description="API Key for Bosta or Turbo integration",
    )
    username: str | None = Field(
        default=None,
        description="Username for QP Express integration",
    )
    password: str | None = Field(
        default=None,
        description="Password for QP Express integration",
    )
    main_client_code: str | int | None = Field(
        default=None,
        description="Main client code for Turbo (optional)",
    )
    sender_number: str | None = Field(
        default=None,
        description="Sender phone number for Turbo (optional)",
    )
    auto_create_shipments: bool = Field(
        default=False,
        description="Whether to automatically create shipments upon order confirmation (for Turbo)",
    )
    phone: str | None = Field(
        default=None,
        description="Carrier hotline or contact phone number",
    )
    website: str | None = Field(
        default=None,
        description="Carrier website URL",
    )
    notes: str | None = Field(
        default=None,
        description="Default shipping instructions or notes",
    )
    is_active: bool = Field(
        default=True,
        description="Whether to activate this shipping company immediately in the store",
    )
    name: str | None = Field(
        default=None,
        description="Custom display name for the shipping carrier (optional)",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ShippingCompanyToggleInput(BaseModel):
    carrier_slug_or_id: str = Field(
        description="Slug or identifier of the shipping company (e.g. 'bosta', 'turbo', 'qp-express')",
    )
    is_active: bool = Field(
        description="True to activate the carrier, False to deactivate",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")



_ALL_ZONES_TOKENS = {"all", "الكل", "جميع المحافظات", "كل المحافظات", "*"}


async def shipping_rates(input_data: ShippingRatesInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    governorate = (input_data.governorate or "").strip()
    if not company_id:
        return {"found": False, "error": "Missing company_id"}

    from src.tools.repositories.shipping_repository import ShippingRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    sf = _db_mod.async_session
    if not governorate or governorate.lower() in _ALL_ZONES_TOKENS:
        async with sf() as sess:
            zones = await ShippingRepository(sess).list_zones(company_id, include_inactive=True)
        return {
            "found": len(zones) > 0,
            "mode": "all_zones",
            "zones": zones,
            "count": len(zones),
            "activeCount": sum(1 for z in zones if z.get("isActive")),
            "_source_name": "shipping_zones (all)",
        }

    async with sf() as sess:
        zone = await ShippingRepository(sess).find_zone_for_governorate(company_id, governorate)

    if not zone:
        return {"found": False, "code": "SHIPPING_RATE_NOT_FOUND", "governorate": governorate}

    free_thresh = zone.get("freeShippingThreshold")
    return {
        "found": True,
        "governorate": governorate,
        "price": str(zone["price"]),
        "deliveryTime": zone["deliveryTime"],
        "freeShippingThreshold": float(free_thresh) if free_thresh is not None else None,
        "isFlat": True,
        "_source_name": f"shipping_zones ({zone.get('name') or governorate})",
    }


async def shipping_update(input_data: ShippingUpdateInput) -> dict[str, Any]:
    """Update an order's delivery address through the backend.

    Runs after merchant approval: reuses the orders-v2 details route (same
    one as order_update_details) so validation, status history, and side
    effects run server-side. `shipping_class` is recorded in order notes
    (the backend route has no shipping-class field).
    """
    company_id = input_data.company_id or ""
    if not company_id or not input_data.order_id:
        return {"success": False, "error": "Missing company_id or order_id"}

    data: dict[str, Any] = {}
    if input_data.address:
        data["shippingAddress"] = input_data.address
    if input_data.shipping_class:
        data["notes"] = f"shipping class → {input_data.shipping_class}"
    if not data:
        return {"success": False, "error": "Nothing to update (provide address and/or shipping_class)"}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.update_order_details(
            company_id, input_data.order_id, data
        )
        return {
            "success": True,
            "orderId": input_data.order_id,
            "updatedFields": list(data.keys()),
            "backend": result,
        }
    except Exception as exc:
        return {"success": False, "error": str(exc), "orderId": input_data.order_id}


async def shipping_company_governorates(input_data: ShippingCompanyGovernoratesInput) -> dict[str, Any]:
    """Fetch the shipping company's governorate map (canonical list)."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"found": False, "error": "Missing company_id", "governorates": []}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.get_shipping_company_governorates(company_id)
        governorates = result.get("governments") or result.get("governorates") or result.get("data") or []
        return {
            "found": True,
            "governorates": [
                {"id": str(g.get("id", "")), "name": str(g.get("name", ""))}
                for g in governorates
            ],
            "isFallback": bool(result.get("isFallback")),
        }
    except Exception as exc:
        return {"found": False, "error": str(exc), "governorates": []}


async def shipping_company_areas(input_data: ShippingCompanyAreasInput) -> dict[str, Any]:
    """Fetch the shipping company's areas for a specific governorate."""
    company_id = input_data.company_id or ""
    government_id = input_data.government_id
    if not company_id or not government_id:
        return {"found": False, "error": "Missing company_id or government_id", "areas": []}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.get_shipping_company_areas(company_id, government_id)
        areas = result.get("areas") or result.get("data") or []
        return {
            "found": True,
            "governmentId": government_id,
            "areas": [
                {"id": str(a.get("id", "")), "name": str(a.get("name", ""))}
                for a in areas
            ],
        }
    except Exception as exc:
        return {"found": False, "error": str(exc), "areas": []}


async def search_area_by_text(input_data: SearchAreaByTextInput) -> dict[str, Any]:
    """Search the shipping company's area map by free text.

    Returns ranked matches each carrying governorate + area + confidence.
    The agent MUST use these results (never invented names) when resolving
    a customer address against the shipping company's canonical map.
    """
    company_id = input_data.company_id or ""
    query = (input_data.query or "").strip()
    if not company_id or not query:
        return {"found": False, "error": "Missing company_id or query", "matches": []}

    limit = max(1, min(int(input_data.limit or 10), 25))

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.search_area_by_text(company_id, query, limit=limit)
        matches = result.get("matches") or []
        return {
            "found": len(matches) > 0,
            "query": query,
            "matches": matches,
            "count": len(matches),
        }
    except Exception as exc:
        return {"found": False, "error": str(exc), "matches": []}


async def shipping_zone_set(input_data: ShippingZoneSetInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    raw_govs = input_data.governorates
    if isinstance(raw_govs, str):
        govs = [g.strip() for g in raw_govs.split(",") if g.strip()]
    elif isinstance(raw_govs, list):
        govs = [str(g).strip() for g in raw_govs if str(g).strip()]
    else:
        govs = []

    if not govs:
        return {"success": False, "error": "يرجى تحديد محافظة واحدة على الأقل"}

    if input_data.price < 0:
        return {"success": False, "error": "سعر الشحن لا يمكن أن يكون سالباً"}

    from src.tools.repositories.shipping_repository import ShippingRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = ShippingRepository(sess)
        result = await repo.upsert_zone(
            company_id=company_id,
            governorates=govs,
            price=input_data.price,
            delivery_time=input_data.delivery_time,
            name=input_data.name,
            free_shipping_threshold=input_data.free_shipping_threshold,
            is_active=input_data.is_active,
        )

    return _executed_result("SHIPPING_ZONE_SET", result)


def _format_shipping_zone_set(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    if not res.get("id") and not res.get("success", True):
        return f"تعذر تحديث سعر الشحن: {res.get('error', 'خطأ غير معروف')}"
    govs_str = ", ".join(res.get("governorates", []))
    price = res.get("price")
    time = res.get("deliveryTime")
    action_str = "تم تحديث" if res.get("isUpdated") else "تمت إضافة"
    msg = f"{action_str} سعر الشحن لمحافظة ({govs_str}) بنجاح: {price} ج.م (مدة التوصيل: {time})."
    if res.get("freeShippingThreshold"):
        msg += f" [شحن مجاني للطلبات فوق {res.get('freeShippingThreshold')} ج.م]."
    return msg


async def shipping_companies_list(input_data: ShippingCompaniesListInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"companies": [], "count": 0, "error": "Missing company_id"}

    from src.tools.repositories.shipping_repository import ShippingRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = ShippingRepository(sess)
        companies = await repo.list_shipping_companies(company_id)

    active_count = sum(1 for c in companies if c.get("isActive"))
    return {
        "companies": companies,
        "count": len(companies),
        "active_count": active_count,
        "summary": f"يوجد {len(companies)} شركات شحن مسجلة بالمتجر (منها {active_count} مفعلة)."
    }


async def shipping_company_connect(input_data: ShippingCompanyConnectInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    from src.tools.repositories.shipping_repository import ShippingRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = ShippingRepository(sess)
        res = await repo.connect_shipping_company(
            company_id=company_id,
            carrier=input_data.carrier,
            api_key=input_data.api_key,
            username=input_data.username,
            password=input_data.password,
            main_client_code=input_data.main_client_code,
            sender_number=input_data.sender_number,
            auto_create_shipments=input_data.auto_create_shipments,
            phone=input_data.phone,
            website=input_data.website,
            notes=input_data.notes,
            is_active=input_data.is_active,
            name=input_data.name,
        )

    from src.tools.carrier_scope import invalidate_company_carriers
    invalidate_company_carriers(company_id)

    return _executed_result("SHIPPING_COMPANY_CONNECTED", res)


def _format_shipping_company_connect(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    carrier = res.get("carrier", "شركة الشحن")
    return f"تم ربط وتفعيل شركة الشحن «{carrier}» بنجاح في المنظومة."


async def shipping_company_toggle(input_data: ShippingCompanyToggleInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    from src.tools.repositories.shipping_repository import ShippingRepository
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = ShippingRepository(sess)
        res = await repo.toggle_shipping_company(
            company_id=company_id,
            carrier_slug_or_id=input_data.carrier_slug_or_id,
            is_active=input_data.is_active,
        )

    from src.tools.carrier_scope import invalidate_company_carriers
    invalidate_company_carriers(company_id)

    return _executed_result("SHIPPING_COMPANY_TOGGLED", res)


def _format_shipping_company_toggle(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    name = res.get("name", "شركة الشحن")
    state = "تفعيل" if res.get("isActive") else "إلغاء تفعيل"
    return f"تم {state} شركة الشحن «{name}» بنجاح في المنظومة."


async def shipping_ticket_categories(input_data: ShippingTicketCategoriesInput) -> dict[str, Any]:
    """Fetch available ticket categories/inquiry types from the shipping carrier."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id", "categories": []}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.get_shipping_ticket_categories(company_id)
        categories = _carrier_categories(result)
        formatted = []
        for cat in categories:
            if isinstance(cat, dict):
                formatted.append({
                    "id": str(
                        cat.get("id")
                        or cat.get("inquiry_type_id")
                        or cat.get("type_id")
                        or cat.get("value")
                        or ""
                    ),
                    "name": str(cat.get("name") or cat.get("title") or cat.get("label") or ""),
                })
            else:
                formatted.append({"id": str(cat), "name": str(cat)})
        return {
            "success": True,
            "count": len(formatted),
            "categories": formatted,
        }
    except Exception as exc:
        return {"success": False, "error": str(exc), "categories": []}


async def shipping_ticket_list(input_data: ShippingTicketListInput) -> dict[str, Any]:
    """List support tickets opened with the shipping carrier."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id", "tickets": []}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.get_shipping_tickets(
            company_id=company_id,
            page=input_data.page,
            per_page=input_data.per_page,
            status=input_data.status,
            search=input_data.search,
        )
        data = result.get("data", result)
        tickets = data.get("tickets") or result.get("tickets") or []
        summary = []
        for t in tickets:
            if isinstance(t, dict):
                summary.append({
                    "ticketId": str(t.get("id") or t.get("ticket_id") or ""),
                    "code": str(t.get("code") or t.get("related_value") or ""),
                    "status": _carrier_label(t.get("status") or t.get("ticket_status") or "open"),
                    "priority": _carrier_label(t.get("priority", "medium")),
                    "content": str(t.get("content") or t.get("description") or "")[:120],
                    "createdAt": str(t.get("created_at") or t.get("createdAt") or ""),
                })
        summary.sort(
            key=lambda item: int(item["ticketId"]) if str(item.get("ticketId", "")).isdigit() else -1,
            reverse=True,
        )
        return {
            "success": True,
            "count": len(summary),
            "tickets": summary,
        }
    except Exception as exc:
        return {"success": False, "error": str(exc), "tickets": []}


_SHIPMENT_CATEGORY_HINTS = ("تسليم", "تأخير", "تاخير", "مرتجع", "تبديل", "عنوان", "توصيل")


def _pick_shipment_category(result: Any) -> Any:
    """Pick a shipment-scoped inquiry category so Turbo links the ticket to the AWB.

    The carrier returns a nested envelope (types → children …) and the backend
    wraps it again in {success, data}; walk every list/dict and collect the nodes
    that declare related_to. Tickets created without one of these keep
    related_value=null and never appear linked to the order.
    """
    nodes: list[dict[str, Any]] = []

    def _collect(obj: Any) -> None:
        if isinstance(obj, list):
            for item in obj:
                _collect(item)
            return
        if isinstance(obj, dict):
            if obj.get("id") is not None and obj.get("related_to"):
                nodes.append(obj)
            for value in obj.values():
                if isinstance(value, (list, dict)):
                    _collect(value)

    _collect(result)

    shipment_nodes = [
        n for n in nodes
        if str(n.get("related_to") or "").strip().lower() == "shipments"
    ]
    if not shipment_nodes:
        return None
    leaves = [n for n in shipment_nodes if not n.get("children")]
    pool = leaves or shipment_nodes
    for node in pool:
        name = str(node.get("name") or "")
        if any(hint in name for hint in _SHIPMENT_CATEGORY_HINTS):
            return node.get("id")
    return pool[0].get("id")


def _ticket_shipment_code(code: Any, ticket_id: Any) -> str:
    """Turbo echoes the ticket number as `code` when the ticket has no shipment."""
    text = str(code or "").strip()
    return "" if text == str(ticket_id).strip() else text


def _claims_ticket_number_is_shipment(message: str, ticket_id: Any) -> bool:
    number = re.escape(str(ticket_id).strip().lstrip("#"))
    named = rf"(?:كود|شحن[ةه]|بوليص[ةه]|الطرد)(?:(?!تذكر)[^\d\n]){{0,25}}(?<!\d){number}(?!\d)"
    leading = rf"^\s*#?{number}\s*[—–:-]"  # house style opens a reply with the shipment code
    return bool(re.search(f"{named}|{leading}", message))


async def shipping_ticket_get(input_data: ShippingTicketGetInput) -> dict[str, Any]:
    """Retrieve details and messages of a specific shipping ticket."""
    company_id = input_data.company_id or ""
    ticket_id = input_data.ticket_id
    if not company_id or not ticket_id:
        return {"success": False, "error": "Missing company_id or ticket_id"}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.get_shipping_ticket(company_id, str(ticket_id))
        ticket = result.get("ticket") or result.get("data", {}).get("ticket") or result.get("data") or {}
        messages = []
        raw_msgs = ticket.get("messages") or ticket.get("replies") or []
        for m in raw_msgs:
            if isinstance(m, dict):
                messages.append({
                    "sender": "الدعم / شركة الشحن" if m.get("is_client_message") == 0 else "المتجر / العميل",
                    "content": m.get("content") or m.get("message") or "",
                    "time": str(m.get("created_at") or m.get("createdAt") or ""),
                })
        return {
            "success": True,
            "ticketId": str(ticket_id),
            "code": _ticket_shipment_code(ticket.get("code"), ticket_id),
            "status": _carrier_label(ticket.get("status") or ticket.get("ticket_status") or ""),
            "content": str(ticket.get("content") or ""),
            "messages": messages,
            "matchedOrder": ticket.get("matchedOrderSummary") or ticket.get("matchedOrder"),
        }
    except Exception as exc:
        return {"success": False, "error": str(exc)}


def _other_carrier(order: dict[str, Any] | None) -> str:
    """Name of the carrier holding the order when it is an integrated one other than Turbo."""
    shipments = (order or {}).get("shipments") or []
    carriers = {str(s.get("carrierCode") or "MANUAL").upper(): str(s.get("shippingCompany") or "") for s in shipments}
    if not carriers or "TURBO" in carriers or "MANUAL" in carriers:
        return ""
    code, name = next(iter(carriers.items()))
    return name or code


async def _load_order_for_appointment_guard(company_id: str, code: str) -> dict[str, Any] | None:
    """Best-effort order lookup for the scheduled-delivery appointment guard."""
    import src.db.session as _db_mod
    from src.tools.repositories.order_repository import OrderRepository

    session_factory = getattr(_db_mod, "async_session", None)
    if session_factory is None:
        return None
    try:
        async with session_factory() as sess:
            return await OrderRepository(sess).get_order(company_id, code)
    except Exception:
        return None


async def _load_conversation_appointment(client: Any, company_id: str, order: dict[str, Any] | None, fallback_code: str) -> dict[str, Any]:
    """Best-effort postponement appointment lookup from the Turbo shipment conversation."""
    src = order if isinstance(order, dict) else {}
    conv_code = str(src.get("turboTrackingNumber") or src.get("turboShipmentId") or fallback_code or "").strip()
    if not conv_code:
        return appointment_info(None)
    try:
        res = await client.get_shipment_conversation_messages(company_id, conv_code)
    except Exception:
        return appointment_info(None)
    if not isinstance(res, dict) or res.get("success") is False:
        return appointment_info(None)
    messages = res.get("messages")
    if not isinstance(messages, list) and isinstance(res.get("data"), dict):
        messages = res["data"].get("messages")
    return appointment_from_messages(messages if isinstance(messages, list) else [])


async def shipping_ticket_create(input_data: ShippingTicketCreateInput) -> dict[str, Any]:
    """Create a new support ticket with the shipping company for a shipment/issue."""
    company_id = input_data.company_id or ""
    if not company_id or not input_data.content:
        return _executed_result("SHIPPING_TICKET_CREATE", {"success": False, "error": "Missing company_id or content"})
    if input_data.related_to == "shipments" and not (input_data.code or "").strip():
        return _executed_result("SHIPPING_TICKET_CREATE", {
            "success": False,
            "errorCode": "MISSING_SHIPMENT_CODE",
            "error": (
                "الشركة مش بتقدر تتابع شكوى شحنة من غير كودها. هاتي كود الشحنة أو رقم الأوردر من "
                "order_lookup وابعتيه في code. لو الموضوع مش عن شحنة معينة استخدمي related_to=others."
            ),
        })

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        order = await _load_order_for_appointment_guard(company_id, input_data.code) if input_data.code else None
        other_carrier = _other_carrier(order)
        if other_carrier:
            return _executed_result("SHIPPING_TICKET_CREATE", {
                "success": False,
                "errorCode": "WRONG_CARRIER",
                "error": (
                    f"الشحنة دي مع {other_carrier}، والتذاكر هنا بتروح لتربو بس فمش هتتحل عندهم. "
                    "متقوليش إنك فتحتي تذكرة. بلّغي المتجر بـ escalate_to_human برقم الأوردر والمشكلة."
                ),
            })

        explicit_category = input_data.category_id is not None
        category_id = input_data.category_id
        if not category_id:
            # Without a shipment-scoped category Turbo stores related_value=null,
            # so the ticket is not linked to the order like the dashboard ones.
            try:
                cats = await client.get_shipping_ticket_categories(company_id)
                category_id = _pick_shipment_category(cats)
            except Exception:
                category_id = None

        if input_data.code and is_delay_courier_ticket(
            category_id=category_id,
            explicit_category=explicit_category,
            content=input_data.content,
        ):
            appointment = appointment_info(order)
            if not appointment["appointmentNotDue"]:
                conv_appointment = await _load_conversation_appointment(client, company_id, order, input_data.code)
                if conv_appointment["appointmentNotDue"]:
                    appointment = conv_appointment
            if appointment["appointmentNotDue"]:
                label = appointment["scheduledDeliveryLabel"] or appointment["scheduledDeliveryDate"]
                return _executed_result("SHIPPING_TICKET_CREATE", {
                    "success": False,
                    "errorCode": "APPOINTMENT_NOT_DUE",
                    "error": (
                        f"موعد التوصيل المتفق عليه مع العميل لسه مجاش ({label}). "
                        "ممنوع فتح تذكرة تأخير للمندوب أو الشحنة قبل الموعد — "
                        "طمّن العميل إن الميعاد لسه جاي واستنى لحد ما يعدي."
                    ),
                    "appointment": {
                        "scheduledDeliveryDate": appointment["scheduledDeliveryDate"],
                        "scheduledDeliveryLabel": label,
                        "scheduledNotes": appointment["scheduledNotes"],
                    },
                })

        result = await client.create_shipping_ticket(
            company_id=company_id,
            content=input_data.content,
            category_id=category_id,
            code=input_data.code,
            priority=input_data.priority,
            related_to="shipments" if input_data.code else input_data.related_to,
        )
        ticket_id = result.get("ticketId") or result.get("id") or result.get("data", {}).get("id") or result.get("data", {}).get("ticketId")
        return _executed_result("SHIPPING_TICKET_CREATE", {
            "success": True,
            "ticketId": str(ticket_id or ""),
            "code": input_data.code or "",
            "priority": input_data.priority,
            "message": result.get("message") or "تم إنشاء تذكرة الدعم بنجاح لدى شركة الشحن",
        })
    except Exception as exc:
        return _executed_result("SHIPPING_TICKET_CREATE", {"success": False, "error": str(exc)})


async def shipping_ticket_reply(input_data: ShippingTicketReplyInput) -> dict[str, Any]:
    """Send a reply to an open shipping ticket."""
    company_id = input_data.company_id or ""
    ticket_id = input_data.ticket_id
    message = (input_data.message or "").strip()
    if not company_id or not ticket_id or not message:
        return _executed_result("SHIPPING_TICKET_REPLY", {"success": False, "error": "Missing company_id, ticket_id, or message"})
    if _claims_ticket_number_is_shipment(message, ticket_id):
        return _executed_result("SHIPPING_TICKET_REPLY", {
            "success": False,
            "errorCode": "TICKET_NUMBER_IS_NOT_SHIPMENT",
            "error": (
                f"{ticket_id} رقم التذكرة مش كود الشحنة. ابعتي كود الشحنة الصحيح لو موجود في رسايل "
                "التذكرة أو طلب العميل، وإلا قولي إن المتجر هيبعته من غير ما تكتبي أي كود."
            ),
        })

    from src.pipeline.agent_scope import sign_agent_message
    from src.tools.backend_client import get_backend_client

    signed_message = sign_agent_message(message)
    client = get_backend_client()
    try:
        result = await client.reply_shipping_ticket(
            company_id=company_id,
            ticket_id=ticket_id,
            message=signed_message,
        )
        return _executed_result("SHIPPING_TICKET_REPLY", {
            "success": True,
            "ticketId": str(ticket_id),
            "message": result.get("message") or "تم إرسال الرد بنجاح لشركة الشحن",
        })
    except Exception as exc:
        return _executed_result("SHIPPING_TICKET_REPLY", {"success": False, "error": str(exc)})


async def shipment_conversation_list(input_data: ShipmentConversationListInput) -> dict[str, Any]:
    """List direct shipment conversations (محادثات الشحنات) with Turbo couriers/branches."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id", "conversations": []}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.get_shipment_conversations(
            company_id=company_id,
            page=input_data.page,
            per_page=input_data.per_page,
            read_status=input_data.read_status,
            code=input_data.code,
        )
        data = result.get("data", result)
        raw_list = data.get("conversations") or result.get("conversations") or []
        summary = []
        for conv in raw_list:
            if isinstance(conv, dict):
                summary.append({
                    "code": str(conv.get("code") or conv.get("id") or ""),
                    "status": str(conv.get("status_label") or conv.get("status") or ""),
                    "area": str(conv.get("area_name") or ""),
                    "collectedAmount": conv.get("collected_amount"),
                    "lastMessage": str(conv.get("last_message_text") or "")[:180],
                    "lastMessageAt": str(conv.get("last_message_at") or ""),
                    "unreadCount": int(conv.get("un_read_messages_count") or 0),
                    "matchedOrder": conv.get("matchedOrderSummary"),
                })
        return {
            "success": True,
            "count": len(summary),
            "conversations": summary,
            "pagination": data.get("pagination") or result.get("pagination"),
            "unconfigured": bool(result.get("unconfigured")),
        }
    except Exception as exc:
        return {"success": False, "error": str(exc), "conversations": []}


async def shipment_conversation_get(input_data: ShipmentConversationGetInput) -> dict[str, Any]:
    """Fetch full message history and linked order details for a specific shipment conversation."""
    company_id = input_data.company_id or ""
    code = (input_data.code or "").strip().lstrip("#").strip()
    if not company_id or not code:
        return {"success": False, "error": "Missing company_id or code", "messages": []}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        result = await client.get_shipment_conversation_messages(company_id=company_id, code=code)
        if result.get("success") is False:
            return {"success": False, "code": code, "error": result.get("message") or result.get("error") or "Failed to load shipment conversation", "messages": []}
        raw_msgs = result.get("messages") or []
        messages = []
        for m in raw_msgs:
            if isinstance(m, dict):
                is_mine = bool(m.get("your_message") or m.get("is_client_message"))
                messages.append({
                    "sender": m.get("sender_name") or ("المتجر" if is_mine else "تربو / المندوب"),
                    "isStore": is_mine,
                    "message": str(m.get("message") or m.get("content") or ""),
                    "time": str(m.get("created_at") or m.get("grouped_message_date") or ""),
                    "attachment": m.get("attachment") or m.get("media_url") or m.get("image"),
                })
        appointment = appointment_from_messages(raw_msgs if isinstance(raw_msgs, list) else [])
        return {
            "success": True,
            "code": code,
            "count": len(messages),
            "canSend": bool(result.get("can_send", True)),
            "messages": messages,
            "matchedOrder": result.get("matchedOrder"),
            "postponedAppointmentDate": appointment["scheduledDeliveryDate"],
            "postponedAppointmentLabel": appointment["scheduledDeliveryLabel"],
            "appointmentNotDue": appointment["appointmentNotDue"],
        }
    except Exception as exc:
        return {"success": False, "code": code, "error": str(exc), "messages": []}


async def shipment_conversation_send(input_data: ShipmentConversationSendInput) -> dict[str, Any]:
    """Send a direct message on a shipment conversation to the Turbo courier or branch."""
    company_id = input_data.company_id or ""
    code = (input_data.code or "").strip().lstrip("#").strip()
    message = (input_data.message or "").strip()
    if not company_id or not code or not message:
        return _executed_result("SHIPMENT_CONVERSATION_SEND", {
            "success": False,
            "error": "Missing company_id, code, or message",
        })

    from src.pipeline.agent_scope import sign_agent_message
    from src.tools.backend_client import get_backend_client

    signed_message = sign_agent_message(message)
    client = get_backend_client()
    try:
        result = await client.send_shipment_conversation_message(
            company_id=company_id, code=code, message=signed_message
        )
        return _executed_result("SHIPMENT_CONVERSATION_SEND", {
            "success": True,
            "code": code,
            "message": result.get("message") or "تم إرسال الرسالة على الشحنة بنجاح",
        })
    except Exception as exc:
        return _executed_result("SHIPMENT_CONVERSATION_SEND", {"success": False, "error": str(exc)})


_BOSTA_STATE_TO_INTERNAL: dict[str, str] = {
    "pickup requested": "PENDING",
    "waiting for route": "PENDING",
    "route assigned": "PROCESSING",
    "waiting for pickup": "PROCESSING",
    "picking up": "PROCESSING",
    "picked up": "PICKED_UP",
    "received at warehouse": "PROCESSING",
    "in transit between hubs": "IN_TRANSIT",
    "delivering": "OUT_FOR_DELIVERY",
    "arrived at customer": "OUT_FOR_DELIVERY",
    "out for delivery": "OUT_FOR_DELIVERY",
    "delivered": "DELIVERED",
    "delivery confirmed": "DELIVERED",
    "canceled": "CANCELLED",
    "cancelled": "CANCELLED",
    "terminated": "CANCELLED",
    "exception": "DELAYED",
    "returned to business": "RETURNED",
    "returned": "RETURNED",
    "lost": "LOST",
    "damaged": "DAMAGED",
}


def _normalize_bosta_tracking(raw: dict[str, Any] | None) -> dict[str, Any] | None:
    """Normalize a Bosta live tracking API payload into canonical carrier_tracking fields."""
    if not isinstance(raw, dict):
        return None
    data = raw.get("data") if isinstance(raw.get("data"), dict) else raw
    if isinstance(data, dict) and isinstance(data.get("data"), dict) and "CurrentStatus" not in data and "state" not in data:
        data = data["data"]
    if not isinstance(data, dict):
        return None

    current_status = data.get("CurrentStatus") if isinstance(data.get("CurrentStatus"), dict) else {}
    raw_state = (
        current_status.get("state")
        or (data.get("state").get("value") if isinstance(data.get("state"), dict) else data.get("state"))
        or data.get("status")
        or ""
    )
    if isinstance(raw_state, dict):
        raw_state = raw_state.get("value") or raw_state.get("state") or ""
    raw_state_str = str(raw_state or "").strip()
    if not raw_state_str:
        return None

    internal_status = _BOSTA_STATE_TO_INTERNAL.get(raw_state_str.lower(), raw_state_str.upper())
    courier = data.get("courier") if isinstance(data.get("courier"), dict) else {}
    transit_events = data.get("TransitEvents") if isinstance(data.get("TransitEvents"), list) else []
    history = [
        {
            "status": ev.get("state") or ev.get("status") or "",
            "timestamp": ev.get("timestamp") or ev.get("time") or "",
            "hub": ev.get("hub") or "",
            "reason": ev.get("reason") or ev.get("exceptionReason") or "",
        }
        for ev in transit_events
        if isinstance(ev, dict)
    ]

    latest_reason = (
        current_status.get("exceptionReason")
        or data.get("exceptionReason")
        or (history[-1].get("reason") if history else "")
        or ""
    )
    return {
        "provider": "BOSTA",
        "shippingCompany": "بوستا (Bosta)",
        "status": internal_status,
        "rawStatus": raw_state_str,
        "internalStatus": internal_status,
        "captainName": str(courier.get("name") or data.get("captainName") or "").strip(),
        "captainPhone": str(courier.get("phone") or data.get("captainPhone") or "").strip(),
        "branchName": str(current_status.get("hub") or (history[-1].get("hub") if history else "") or "").strip(),
        "delayReason": str(latest_reason).strip() if internal_status in ("DELAYED", "POSTPONED", "FAILED_ATTEMPT") else "",
        "returnReason": str(latest_reason).strip() if internal_status == "RETURNED" else "",
        "lastUpdate": str(current_status.get("timestamp") or data.get("updatedAt") or "").strip(),
        "deliveryAttempts": data.get("deliveryAttempts") or [],
        "orderStatusHistory": history,
        "raw": data,
    }


def _normalize_qp_express_tracking(raw: dict[str, Any] | None) -> dict[str, Any] | None:
    """Normalize a QP Express live tracking API payload into canonical carrier_tracking fields."""
    if not isinstance(raw, dict):
        return None
    data = raw.get("data") if isinstance(raw.get("data"), dict) else raw
    if not isinstance(data, dict) or data.get("found") is False:
        return None

    status_code = str(data.get("status") or data.get("statusCode") or "").strip()
    status_label = str(data.get("statusLabel") or "").strip()
    if not status_code and not status_label:
        return None

    note = str(data.get("statusNote") or "").strip()
    upper = status_code.upper()
    canonical_status = upper or status_label
    return {
        "provider": "QP_EXPRESS",
        "shippingCompany": "كيو بي إكسبريس (QP Express)",
        "status": canonical_status,
        "rawStatus": status_label or status_code,
        "internalStatus": canonical_status,
        "captainName": str(data.get("driverName") or data.get("captainName") or "").strip(),
        "captainPhone": str(data.get("driverPhone") or data.get("captainPhone") or "").strip(),
        "branchName": str(data.get("city") or "").strip(),
        "delayReason": note if upper in ("DELAYED", "POSTPONED", "FAILED_ATTEMPT") else "",
        "returnReason": note if upper in ("RETURNED", "RETURNED_TO_COMPANY") else "",
        "lastUpdate": str(data.get("updatedDate") or data.get("collectStatusDate") or "").strip(),
        "deliveryAttempts": [],
        "orderStatusHistory": [],
        "raw": data,
    }


async def shipment_track(input_data: ShipmentTrackInput) -> dict[str, Any]:
    """Track a shipment by order number, tracking code, or AWB in real time."""
    company_id = input_data.company_id or ""
    code = (input_data.tracking_code or "").strip().lstrip("#").strip()
    if not company_id or not code:
        return {"found": False, "error": "Missing company_id or tracking_code"}

    from src.tools.backend_client import get_backend_client
    from src.tools.repositories.order_repository import OrderRepository
    import src.db.session as _db_mod

    order_info: dict[str, Any] | None = None
    if _db_mod.async_session is not None:
        try:
            async with _db_mod.async_session() as sess:
                repo = OrderRepository(sess)
                order_info = await repo.get_order(company_id, code)
        except Exception:
            pass

    shipping_carrier = str((order_info and order_info.get("shippingCarrier")) or "").upper()
    shipping_company = str((order_info and order_info.get("shippingCompany")) or "")
    resolved_tracking = str((order_info and order_info.get("trackingNumber")) or "").strip()
    turbo_tracking = str((order_info and order_info.get("turboTrackingNumber")) or "").strip()

    client = get_backend_client()
    carrier_tracking: dict[str, Any] | None = None
    # Dispatch live carrier API based on the order's actual shipping carrier.
    # For Bosta / QP Express, only call live tracking when a real tracking number exists
    # (never send an unshipped MaxP orderNumber to external carrier tracking endpoints).
    if shipping_carrier == "BOSTA" and resolved_tracking:
        try:
            bosta_res = await client.track_bosta_shipment(company_id, resolved_tracking)
            carrier_tracking = _normalize_bosta_tracking(bosta_res)
        except Exception:
            pass
    elif shipping_carrier in ("QP_EXPRESS", "QPEXPRESS") and resolved_tracking:
        try:
            qp_res = await client.track_qp_express_shipment(company_id, resolved_tracking)
            carrier_tracking = _normalize_qp_express_tracking(qp_res)
        except Exception:
            pass
    elif not order_info or shipping_carrier == "TURBO" or turbo_tracking:
        try:
            track_res = await client.track_shipment_by_code(company_id, turbo_tracking or code)
            if track_res.get("success") or track_res.get("data"):
                carrier_tracking = track_res.get("data") or track_res
        except Exception:
            pass

    if not order_info and not carrier_tracking:
        return {
            "found": False,
            "trackingCode": code,
            "message": f"لم يتم العثور على شحنة أو طلب بالرقم ({code})",
        }

    status = (
        (carrier_tracking and (carrier_tracking.get("status") or carrier_tracking.get("internalStatus")))
        or (order_info and (order_info.get("shipmentStatus") or order_info.get("status")))
        or "PROCESSING"
    )
    order_status = (order_info and order_info.get("status")) or status

    captain_name = (
        (carrier_tracking and carrier_tracking.get("captainName"))
        or (order_info and order_info.get("captainName"))
        or ""
    )
    captain_phone = (
        (carrier_tracking and carrier_tracking.get("captainPhone"))
        or (order_info and order_info.get("captainPhone"))
        or ""
    )
    branch_name = (
        (carrier_tracking and carrier_tracking.get("branchName"))
        or (order_info and order_info.get("branchName"))
        or ""
    )
    shipped_at = str((order_info and order_info.get("shippedAt")) or "")

    carrier_display = (
        shipping_company
        or (carrier_tracking and carrier_tracking.get("shippingCompany"))
        or ("تربو للشحن (Turbo)" if (carrier_tracking and not shipping_carrier) else "غير محدد بعد")
    )
    resolved_carrier_code = (
        shipping_carrier
        or (carrier_tracking and carrier_tracking.get("provider"))
        or ("TURBO" if carrier_tracking else "")
    )
    final_tracking = resolved_tracking or turbo_tracking or code
    appointment = appointment_info(order_info)

    return {
        "found": True,
        "isScheduled": appointment["isScheduled"],
        "scheduledDeliveryDate": appointment["scheduledDeliveryDate"],
        "scheduledDeliveryLabel": appointment["scheduledDeliveryLabel"],
        "scheduledNotes": appointment["scheduledNotes"],
        "appointmentNotDue": appointment["appointmentNotDue"],
        "trackingCode": final_tracking,
        "trackingNumber": final_tracking,
        "orderNumber": (order_info and order_info.get("orderNumber")) or code,
        "orderStatus": order_status,
        "status": status,
        "customerName": (order_info and order_info.get("customerName")) or "",
        "customerPhone": (order_info and order_info.get("customerPhone")) or "",
        "governorate": (order_info and order_info.get("governorate")) or "",
        "city": (order_info and order_info.get("city")) or "",
        "address": (order_info and (order_info.get("customerAddress") or order_info.get("shippingAddress"))) or "",
        "carrier": carrier_display,
        "shippingCompany": carrier_display,
        "shippingCarrier": resolved_carrier_code,
        "shippedAt": shipped_at,
        "captainName": captain_name,
        "captainPhone": captain_phone,
        "branchName": branch_name,
        "delayReason": (carrier_tracking and (carrier_tracking.get("delayReason") or carrier_tracking.get("turboDelayReason"))) or (order_info and (order_info.get("delayReason") or order_info.get("turboDelayReason"))) or "",
        "returnReason": (carrier_tracking and (carrier_tracking.get("returnReason") or carrier_tracking.get("turboReturnReason"))) or (order_info and (order_info.get("returnReason") or order_info.get("turboReturnReason"))) or "",
        "receivedAmount": (carrier_tracking and carrier_tracking.get("receivedAmount")),
        "deliveryAttempts": (carrier_tracking and carrier_tracking.get("deliveryAttempts")) or [],
        "orderStatusHistory": (carrier_tracking and carrier_tracking.get("orderStatusHistory")) or [],
        "shipments": (order_info and order_info.get("shipments")) or [],
        "liveCarrierData": carrier_tracking,
    }


def _format_shipping_ticket_create(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    if not res.get("success", True):
        return f"تعذر إنشاء تذكرة الشحن: {res.get('error', 'خطأ غير متوقع')}"
    ticket_id = res.get("ticketId") or "غير محدد"
    code = f" للشحنة/الطلب ({res.get('code')})" if res.get("code") else ""
    return f"تم فتح تذكرة دعم جديدة لدى شركة الشحن بنجاح (رقم التذكرة: {ticket_id}){code}."


def _format_shipping_ticket_reply(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    if not res.get("success", True):
        return f"تعذر إرسال الرد على التذكرة: {res.get('error', 'خطأ غير متوقع')}"
    return f"تم إرسال الرد على تذكرة الشحن رقم {res.get('ticketId')} بنجاح."


def _format_shipment_track(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    if not res.get("found"):
        return res.get("message") or f"لم يتم العثور على بيانات تتبع للشحنة {res.get('trackingCode')}."
    order_num = res.get("orderNumber") or ""
    carrier = res.get("shippingCompany") or res.get("carrier") or "غير محدد"
    tracking_num = res.get("trackingNumber") or res.get("trackingCode") or ""
    status = res.get("status", "قيد المعالجة")
    order_status = res.get("orderStatus") or ""
    shipped_at = res.get("shippedAt") or ""
    captain = f" | المندوب: {res.get('captainName')} ({res.get('captainPhone')})" if res.get("captainName") else ""
    branch = f" | الفرع: {res.get('branchName')}" if res.get("branchName") else ""
    date_part = f" | تاريخ الشحن: {shipped_at}" if shipped_at else ""
    order_part = f"الطلب #{order_num} — " if order_num else ""
    status_part = f"{order_status} ({status})" if order_status and order_status != status else status
    appointment_part = ""
    if res.get("scheduledDeliveryDate"):
        appt_label = res.get("scheduledDeliveryLabel") or res.get("scheduledDeliveryDate")
        appointment_part = f" | موعد التوصيل المتفق عليه: {appt_label}"
        if res.get("scheduledNotes"):
            appointment_part += f" ({res.get('scheduledNotes')})"
    return (
        f"{order_part}شركة الشحن: {carrier} | رقم البوليصة/التتبع: {tracking_num} | "
        f"الحالة: {status_part}{date_part}{captain}{branch}{appointment_part}."
    )


shipping_rates_tool = FunctionTool(
    name="shipping_rates",
    description="Get shipping rates and delivery info for a governorate, or omit governorate (or pass 'all') to list all configured shipping zones and governorate tiers in the store. Use this immediately when asked about delivery cost, shipping fees, or store shipping zones.",
    func=shipping_rates,
    input_model=ShippingRatesInput,
    facts=ToolFacts("أسعار الشحن", "read", basic=True),
)

shipping_zone_set_tool = FunctionTool(
    name="shipping_zone_set",
    description="Create or update shipping price and delivery duration for one or more governorates (e.g. setting Alexandria shipping to 60 EGP). Automatically creates the zone or updates the existing rate if already present.",
    func=shipping_zone_set,
    input_model=ShippingZoneSetInput,
    format_result=_format_shipping_zone_set,
    facts=ToolFacts("ضبط سعر الشحن", "direct", only=("staff",)),
)

shipping_update_tool = FunctionTool(
    name="shipping_update",
    description="Propose updating shipping address or class for an order. REQUIRES MERCHANT APPROVAL.",
    func=shipping_update,
    input_model=ShippingUpdateInput,
    facts=ToolFacts("تعديل بيانات الشحن", "approval"),
)

shipping_company_governorates_tool = FunctionTool(
    name="shipping_company_governorates",
    description="Get the SHIPPING COMPANY's canonical governorate map. Use this BEFORE confirming or editing an order address — the customer's address may use names not supported by the shipping company, so you must map it to this list. Then fetch areas with shipping_company_areas.",
    func=shipping_company_governorates,
    input_model=ShippingCompanyGovernoratesInput,
    facts=ToolFacts("محافظات شركة الشحن", "read", carrier="carrier_area_map"),
)

shipping_company_areas_tool = FunctionTool(
    name="shipping_company_areas",
    description="Get the SHIPPING COMPANY's areas for a governorate (pass the government id from shipping_company_governorates). Use to verify/correct the customer's area name before updating an order address.",
    func=shipping_company_areas,
    input_model=ShippingCompanyAreasInput,
    facts=ToolFacts("مناطق شركة الشحن", "read", carrier="carrier_area_map"),
)

search_area_by_text_tool = FunctionTool(
    name="search_area_by_text",
    description="Search the SHIPPING COMPANY's entire area map by free text (e.g. 'مدينة نصر' or 'المعادي'). Returns ranked matches with governorate + area + confidence. Use this when a customer's address has an area name but you are not sure which governorate it belongs to, or to resolve a free-text address into the shipping company's canonical governorate/area.",
    func=search_area_by_text,
    input_model=SearchAreaByTextInput,
    facts=ToolFacts("البحث عن منطقة شحن", "read", carrier="carrier_area_map"),
)

shipping_ticket_categories_tool = FunctionTool(
    name="shipping_ticket_categories",
    description="Get the list of supported ticket categories and inquiry types from the shipping company (e.g. delivery delay, address update, re-delivery request, cash on delivery inquiry).",
    func=shipping_ticket_categories,
    input_model=ShippingTicketCategoriesInput,
    facts=ToolFacts("أنواع تذاكر الشحن", "read", carrier="carrier_tickets"),
)

shipping_ticket_list_tool = FunctionTool(
    name="shipping_ticket_list",
    description="List active and past support tickets opened with the shipping company. Use to check open tickets, complaints, or inquiries regarding shipments.",
    func=shipping_ticket_list,
    input_model=ShippingTicketListInput,
    facts=ToolFacts("تذاكر الشحن", "read", carrier="carrier_tickets"),
)

shipping_ticket_get_tool = FunctionTool(
    name="shipping_ticket_get",
    description="Get full details, conversation messages, and status history of a specific shipping ticket by its ID.",
    func=shipping_ticket_get,
    input_model=ShippingTicketGetInput,
    facts=ToolFacts("قراءة تذكرة شحن", "read", carrier="carrier_tickets"),
)

shipping_ticket_create_tool = FunctionTool(
    name="shipping_ticket_create",
    description="Open a new support ticket with the shipping company (e.g. requesting re-delivery, reporting delivery delay, updating phone/address instructions for the delivery captain). Do NOT open a courier-late/delivery-delay ticket before the customer's scheduled delivery appointment has passed — check scheduledDeliveryDate/appointmentNotDue from order_lookup or shipment_track first; the tool rejects early delay tickets with APPOINTMENT_NOT_DUE.",
    func=shipping_ticket_create,
    input_model=ShippingTicketCreateInput,
    format_result=_format_shipping_ticket_create,
    # Routine carrier work: no money, reversible.
    facts=ToolFacts("فتح تذكرة شحن", "direct", carrier="carrier_tickets"),
)

shipping_ticket_reply_tool = FunctionTool(
    name="shipping_ticket_reply",
    description="Reply to an existing shipping ticket with new information or clarification (e.g. providing alternate phone number or confirmed delivery appointment).",
    func=shipping_ticket_reply,
    input_model=ShippingTicketReplyInput,
    format_result=_format_shipping_ticket_reply,
    facts=ToolFacts("رد على تذكرة شحن", "direct", carrier="carrier_tickets"),
)

shipment_track_tool = FunctionTool(
    name="shipment_track",
    description="Track a shipment in real-time by order number, tracking number, or AWB. Returns shipping carrier, delivery status, courier/captain contact details, and progress.",
    func=shipment_track,
    input_model=ShipmentTrackInput,
    format_result=_format_shipment_track,
    facts=ToolFacts("تتبع الشحنة", "read"),
)

shipping_companies_list_tool = FunctionTool(
    name="shipping_companies_list",
    description="List all shipping companies registered for the store (Bosta, Turbo, QP Express, manual couriers) with their activation status and credential status. ALWAYS use this tool first when the merchant asks about shipping carriers, linking shipping companies, or shipping integrations.",
    func=shipping_companies_list,
    input_model=ShippingCompaniesListInput,
    facts=ToolFacts("شركات الشحن", "read", unlockable=True),
)

shipping_company_connect_tool = FunctionTool(
    name="shipping_company_connect",
    description="Connect and configure a shipping company directly into the store (e.g. Bosta with API Key, Turbo with API Key, QP Express with username/password, or custom courier). REQUIRES MERCHANT APPROVAL.",
    func=shipping_company_connect,
    input_model=ShippingCompanyConnectInput,
    format_result=_format_shipping_company_connect,
    facts=ToolFacts("ربط شركة شحن", "approval", only=("staff",)),
)

shipping_company_toggle_tool = FunctionTool(
    name="shipping_company_toggle",
    description="Toggle activation (enable/disable) for an existing shipping company in the store. REQUIRES MERCHANT APPROVAL.",
    func=shipping_company_toggle,
    input_model=ShippingCompanyToggleInput,
    format_result=_format_shipping_company_toggle,
    facts=ToolFacts("تفعيل أو إيقاف شركة شحن", "approval", only=("staff",)),
)

async def delayed_orders_check(input_data: DelayedOrdersCheckInput) -> dict[str, Any]:
    """Fetch delayed orders requiring follow-up from backend automation API."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        res = await client.get_delayed_orders(
            company_id=company_id,
            days=input_data.days_threshold,
            status=input_data.status,
            limit=input_data.limit,
        )
        return res
    except Exception as exc:
        return {"success": False, "error": str(exc)}


def _format_delayed_orders_check(result: dict[str, Any]) -> str:
    if not result.get("success", False):
        return f"فشل فحص الطلبات المتأخرة: {result.get('error', 'خطأ غير معروف')}"
    items = result.get("items", [])
    if not items:
        return "لا توجد طلبات متأخرة حالياً مطابقة لمعايير البحث."
    lines = [f"تم العثور على {len(items)} طلب متأخر:"]
    for it in items:
        captain = f" | المندوب: {it['turboCaptainName']} ({it.get('turboCaptainPhone', '')})" if it.get("turboCaptainName") else ""
        reason = f" | سبب التأخير: {it['turboDelayReason']}" if it.get("turboDelayReason") else ""
        lines.append(f"• طلب #{it.get('orderNumber')} (حالة: {it.get('status')}) — متأخر منذ {it.get('daysInStatus')} يوم{captain}{reason}")
    return "\n".join(lines)


async def courier_status(input_data: CourierStatusInput) -> dict[str, Any]:
    """Check the delivery courier/captain status, name, phone, branch, and notes for an order or shipment."""
    track_res = await shipment_track(
        ShipmentTrackInput(
            tracking_code=input_data.tracking_code,
            company_id=input_data.company_id,
        )
    )
    if not track_res.get("found"):
        return track_res

    live_data = track_res.get("liveCarrierData") or {}
    captain_name = track_res.get("captainName") or live_data.get("captainName") or ""
    captain_phone = track_res.get("captainPhone") or live_data.get("captainPhone") or ""
    branch_name = track_res.get("branchName") or live_data.get("branchName") or ""
    delay_reason = track_res.get("delayReason") or live_data.get("delayReason") or live_data.get("turboDelayReason") or ""
    return_reason = track_res.get("returnReason") or live_data.get("returnReason") or ""
    received_amount = track_res.get("receivedAmount") if track_res.get("receivedAmount") is not None else live_data.get("receivedAmount")
    delivery_attempts = track_res.get("deliveryAttempts") or live_data.get("deliveryAttempts") or []
    status_history = track_res.get("orderStatusHistory") or live_data.get("orderStatusHistory") or []

    return {
        "found": True,
        "hasCaptain": bool(captain_name),
        "orderNumber": track_res.get("orderNumber"),
        "trackingCode": track_res.get("trackingCode"),
        "carrier": track_res.get("carrier") or track_res.get("shippingCompany"),
        "status": track_res.get("status"),
        "captainName": captain_name or None,
        "captainPhone": captain_phone or None,
        "branchName": branch_name or None,
        "delayReason": delay_reason or None,
        "returnReason": return_reason or None,
        "receivedAmount": received_amount,
        "deliveryAttempts": delivery_attempts,
        "orderStatusHistory": status_history,
        "customerName": track_res.get("customerName"),
        "governorate": track_res.get("governorate"),
        "city": track_res.get("city"),
    }


def _format_courier_status(result: dict[str, Any]) -> str:
    res = result.get("result", result)
    if not res.get("found"):
        return res.get("message") or res.get("error") or f"لم يتم العثور على بيانات المندوب للطلب/الشحنة {res.get('trackingCode') or ''}."
    order_num = res.get("orderNumber") or ""
    carrier = res.get("carrier") or "شركة الشحن"
    captain_name = res.get("captainName")
    captain_phone = res.get("captainPhone")
    branch = res.get("branchName")
    status = res.get("status") or "قيد التوصيل"
    delay_reason = res.get("delayReason")
    return_reason = res.get("returnReason")
    received_amount = res.get("receivedAmount")

    lines = [f"بيانات وحالة المندوب للطلب #{order_num}:"]
    lines.append(f"• شركة الشحن: {carrier}")
    if captain_name:
        lines.append(f"• اسم المندوب: {captain_name}")
        if captain_phone:
            lines.append(f"• هاتف المندوب: {captain_phone}")
    else:
        lines.append("• المندوب: لم يُحدد مندوب بالاسم حتى الآن (الشحنة في مسار النقل أو فرع التوزيع).")
    if branch:
        lines.append(f"• فرع التوصيل: {branch}")
    lines.append(f"• حالة الشحنة: {status}")
    if received_amount is not None:
        lines.append(f"• المبلغ المحصل عند شركة الشحن (receivedAmount): {received_amount}")
    if return_reason:
        lines.append(f"• سبب المرتجع: {return_reason}")
    if delay_reason:
        lines.append(f"• ملاحظات / سبب التأخير: {delay_reason}")
    return "\n".join(lines)


courier_status_tool = FunctionTool(
    name="courier_status",
    description="Check the delivery courier/captain status, name, contact number, branch, and current delivery state for an order or tracking number directly from the database and logistics carrier.",
    func=courier_status,
    input_model=CourierStatusInput,
    format_result=_format_courier_status,
    facts=ToolFacts("حالة المندوب", "read"),
)


delayed_orders_check_tool = FunctionTool(
    name="delayed_orders_check",
    description="Fetch and inspect delayed orders and shipments waiting for follow-up with shipping carriers. Use to find orders stuck with couriers or exceeding delivery duration.",
    func=delayed_orders_check,
    input_model=DelayedOrdersCheckInput,
    format_result=_format_delayed_orders_check,
    facts=ToolFacts("الطلبات المتأخرة", "direct"),
)

shipment_conversation_list_tool = FunctionTool(
    name="shipment_conversation_list",
    description="List direct shipment conversations (محادثات الشحنات) from Turbo, including courier postponement/return updates and unread shipment messages. Use this when asked about shipment chats (محادثات الشحنات) or courier updates on shipments.",
    func=shipment_conversation_list,
    input_model=ShipmentConversationListInput,
    facts=ToolFacts("محادثات الشحنات", "read", unlockable=True, carrier="carrier_shipment_chat"),
)

shipment_conversation_get_tool = FunctionTool(
    name="shipment_conversation_get",
    description="Get the full message history, attachments, and linked order details for a specific Turbo shipment conversation by its shipment/tracking code.",
    func=shipment_conversation_get,
    input_model=ShipmentConversationGetInput,
    facts=ToolFacts("قراءة محادثة شحنة", "read", unlockable=True, carrier="carrier_shipment_chat"),
)

shipment_conversation_send_tool = FunctionTool(
    name="shipment_conversation_send",
    description="Send a direct message to the Turbo courier or delivery branch inside a shipment conversation by shipment code.",
    func=shipment_conversation_send,
    input_model=ShipmentConversationSendInput,
    facts=ToolFacts("رسالة لشركة الشحن", "direct", carrier="carrier_shipment_chat"),
)

__all_tools__ = [
    shipping_rates_tool,
    shipping_zone_set_tool,
    shipping_update_tool,
    shipping_companies_list_tool,
    shipping_company_connect_tool,
    shipping_company_toggle_tool,
    shipping_company_governorates_tool,
    shipping_company_areas_tool,
    search_area_by_text_tool,
    shipment_track_tool,
    courier_status_tool,
    shipping_ticket_categories_tool,
    shipping_ticket_list_tool,
    shipping_ticket_get_tool,
    shipping_ticket_create_tool,
    shipping_ticket_reply_tool,
    shipment_conversation_list_tool,
    shipment_conversation_get_tool,
    shipment_conversation_send_tool,
    delayed_orders_check_tool,
]

