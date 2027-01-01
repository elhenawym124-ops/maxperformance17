from __future__ import annotations

import asyncio
import re
from typing import Any, Literal

from agent_framework import FunctionTool
from pydantic import BaseModel, Field, model_validator

from src.tools.definitions._helpers import _executed_result
from src.tools.facts import ToolFacts


class ReturnRequestsListInput(BaseModel):
    is_reviewed: bool | None = Field(
        default=None,
        description="Filter by review status: False for 'بانتظار المراجعة' (awaiting review), True for 'تمت المراجعة'",
    )
    status: str | None = Field(
        default=None,
        description="Optional return status filter: PENDING, APPROVED, REJECTED, COMPLETED",
    )
    order_status: str | None = Field(
        default=None,
        description="Optional order status filter (e.g. RETURNED, DELAYED-WITH-CAPTAIN, returned_received)",
    )
    whatsapp_status: str | None = Field(
        default=None,
        description="Optional WhatsApp notification filter: SENT, NOT_SENT, FAILED, PENDING",
    )
    search: str | None = Field(
        default=None,
        description="Search by orderNumber, trackingNumber, customer name, or phone",
    )
    date_from: str | None = Field(default=None, description="Start date YYYY-MM-DD")
    date_to: str | None = Field(default=None, description="End date YYYY-MM-DD")
    page: int = Field(default=1, ge=1)
    limit: int = Field(default=20, ge=1, le=100)
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ReturnRequestGetInput(BaseModel):
    return_id_or_order: str = Field(
        description="ReturnRequest ID or Order Number (e.g. 'ORD-417662-747') or tracking number",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="before")
    @classmethod
    def _aliases(cls, data: Any) -> Any:
        if isinstance(data, dict) and "return_id_or_order" not in data:
            for k in ("return_id", "id", "order_number", "orderNumber"):
                if data.get(k):
                    data["return_id_or_order"] = str(data[k])
                    break
        return data


class ReturnOptionsListInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class ReturnRequestUpdateInput(BaseModel):
    return_id_or_order: str = Field(
        description="ReturnRequest ID or Order Number (e.g. 'ORD-417662-747') to update on /returns",
    )
    is_reviewed: bool | None = Field(
        default=None,
        description="Set True to mark the return request as reviewed ('تمت المراجعة')",
    )
    responsible_party: Literal["CUSTOMER", "STORE", "SHIPPING", "OTHER"] | None = Field(
        default=None,
        description="Responsible party: CUSTOMER (العميل), STORE (المخزن), SHIPPING (الشحن), OTHER (المودريتور)",
    )
    reason_id: str | None = Field(
        default=None,
        description="ReturnReason ID or exact reason name from return_options_list.reasons (required when is_reviewed=True)",
    )
    return_type_id: str | None = Field(
        default=None,
        description="Who paid the shipping, NOT who is at fault: RECIPIENT_PAYS (علي العميل) when the customer paid the courier, SENDER_PAYS (علي الراسل) when the courier collected nothing. Use suggestedReturnType.id from return_courier_audit, else an id or name from return_options_list.returnTypes. EXCHANGE/استبدال is system-managed and not selectable here",
    )
    shipping_company_id: str | None = Field(
        default=None,
        description="ShippingCompany ID, slug, or name (e.g. 'Turbo') from return_options_list.shippingCompanies",
    )
    shipping_return_cost: float | None = Field(
        default=None,
        description="Return shipping cost ('تكلفة الشحن الراجع'). Leave empty: it is filled from the return type's own cost",
    )
    settlement_amount: float | None = Field(
        default=None,
        description="Net settlement amount ('صافي التسوية')",
    )
    refund_amount: float | None = Field(
        default=None,
        description="Approved refund amount",
    )
    customer_notes: str | None = Field(
        default=None,
        description="Customer notes ('ملاحظات العميل')",
    )
    admin_notes: str | None = Field(
        default=None,
        description="Internal review notes ('ملاحظات إدارية')",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="before")
    @classmethod
    def _aliases(cls, data: Any) -> Any:
        if isinstance(data, dict) and "return_id_or_order" not in data:
            for k in ("return_id", "id", "order_number", "orderNumber"):
                if data.get(k):
                    data["return_id_or_order"] = str(data[k])
                    break
        return data


class ReturnContactRecordInput(BaseModel):
    return_id_or_order: str = Field(
        description="ReturnRequest ID or Order Number (e.g. 'ORD-417662-747')",
    )
    method: Literal["PHONE", "WHATSAPP"] = Field(
        default="WHATSAPP",
        description="Contact method: PHONE (مكالمة هاتفية) or WHATSAPP (واتساب)",
    )
    result: str = Field(
        description="Contact outcome, e.g. 'تم الرد', 'لم يرد', 'مشغول', 'رقم خاطئ', 'طلب معاودة الاتصال'",
    )
    notes: str | None = Field(
        default=None,
        description="Optional contact summary notes",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="before")
    @classmethod
    def _aliases(cls, data: Any) -> Any:
        if isinstance(data, dict) and "return_id_or_order" not in data:
            for k in ("return_id", "id", "order_number", "orderNumber"):
                if data.get(k):
                    data["return_id_or_order"] = str(data[k])
                    break
        return data


class ReturnCourierAuditInput(BaseModel):
    return_id_or_order: str = Field(
        description="ReturnRequest ID, Order Number (e.g. 'ORD-417662-747'), or Turbo tracking code",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")

    @model_validator(mode="before")
    @classmethod
    def _aliases(cls, data: Any) -> Any:
        if isinstance(data, dict) and "return_id_or_order" not in data:
            for k in ("return_id", "id", "order_number", "orderNumber", "tracking_code"):
                if data.get(k):
                    data["return_id_or_order"] = str(data[k])
                    break
        return data


_RETURN_TYPE_CODE_LABELS = {"SENDER_PAYS": "علي الراسل", "RECIPIENT_PAYS": "علي العميل"}


def _norm_ar(value: Any) -> str:
    text = str(value or "").strip().lower().replace("ى", "ي")
    text = re.sub("[أإآ]", "ا", text)
    return re.sub(r"\s+", " ", text)


def _is_exchange_return_type(t: dict[str, Any]) -> bool:
    """EXCHANGE/استبدال is an automatic exchange-entity marker, not a financial decision."""
    if str(t.get("code") or "").strip().upper() == "EXCHANGE":
        return True
    return _norm_ar(t.get("name")) == _norm_ar("استبدال")


async def _fetch_return_types(client: Any, company_id: str) -> list[dict[str, Any]]:
    res = await client.request_capability(
        "GET",
        "/api/v1/returns/return-types",
        params={"companyId": company_id, "activeOnly": "true"},
    )
    rows = res.get("data") if isinstance(res, dict) else res
    return [
        {
            "id": t.get("id"),
            "name": t.get("name"),
            "code": t.get("code"),
            "codeLabel": _RETURN_TYPE_CODE_LABELS.get(str(t.get("code") or "")),
            "costModel": t.get("costModel"),
            "fixedAmount": float(t["fixedAmount"]) if t.get("fixedAmount") is not None else None,
            "shippingCompanyId": t.get("shippingCompanyId"),
            "shippingCompany": (t.get("shippingCompany") or {}).get("name"),
        }
        for t in (rows if isinstance(rows, list) else [])
        if isinstance(t, dict) and t.get("id") and not _is_exchange_return_type(t)
    ]


def _match_return_type_obj(
    types: list[dict[str, Any]], value: str, shipping_company_id: str | None
) -> dict[str, Any] | None:
    """Map an ID, name, code, or label (e.g. 'علي الراسل') to a valid ReturnType record."""
    raw = str(value or "").strip()
    exact_id = next((t for t in types if t.get("id") == raw), None)
    if exact_id:
        if (
            shipping_company_id
            and exact_id.get("shippingCompanyId") not in (None, shipping_company_id)
            and exact_id.get("code") in _RETURN_TYPE_CODE_LABELS
        ):
            # Same decision, but with this carrier's own type and cost.
            return next(
                (t for t in types if t.get("code") == exact_id["code"] and t.get("shippingCompanyId") == shipping_company_id),
                exact_id,
            )
        return exact_id
    wanted = _norm_ar(raw)
    code = next((c for c, label in _RETURN_TYPE_CODE_LABELS.items() if wanted in (_norm_ar(label), c.lower())), None)
    candidates = [
        t for t in types
        if _norm_ar(t.get("name")) == wanted or (code and t.get("code") == code)
    ]
    if not candidates:
        return None
    preferred = next((t for t in candidates if shipping_company_id and t.get("shippingCompanyId") == shipping_company_id), None)
    generic = next((t for t in candidates if not t.get("shippingCompanyId")), None)
    return preferred or generic or candidates[0]


def _match_return_type(types: list[dict[str, Any]], value: str, shipping_company_id: str | None) -> str | None:
    """Map an ID, name, code, or label (e.g. 'علي الراسل') to a valid ReturnType ID."""
    matched = _match_return_type_obj(types, value, shipping_company_id)
    return matched["id"] if matched else None


async def _fetch_return_reasons(client: Any, company_id: str) -> list[dict[str, Any]]:
    res = await client.request_capability(
        "GET",
        "/api/v1/returns/reasons",
        params={"companyId": company_id},
    )
    rows = res.get("data") if isinstance(res, dict) else res
    compact: list[dict[str, Any]] = []
    for r in (rows if isinstance(rows, list) else []):
        if not isinstance(r, dict) or not r.get("id"):
            continue
        cat = r.get("returnReasonCategory") or r.get("category") or {}
        compact.append({
            "id": r.get("id"),
            "reason": r.get("reason") or r.get("name") or "",
            "category": cat.get("name") if isinstance(cat, dict) else None,
            "defaultRole": cat.get("defaultRole") if isinstance(cat, dict) else None,
        })
    return compact


def _match_return_reason(
    reasons: list[dict[str, Any]], value: str, responsible_party: str | None = None
) -> str | None:
    """Map an ID or Arabic reason text (including 'reason - category' format) to a ReturnReason ID."""
    raw = str(value or "").strip()
    if not raw:
        return None
    if any(r["id"] == raw for r in reasons):
        return raw

    wanted = _norm_ar(raw)
    wanted_base = _norm_ar(raw.split(" - ")[0]) if " - " in raw else wanted

    exact = [
        r for r in reasons
        if _norm_ar(r.get("reason")) in (wanted, wanted_base)
    ]
    if exact:
        if responsible_party:
            role_match = next(
                (r for r in exact if str(r.get("defaultRole") or "").upper() == responsible_party.upper()),
                None,
            )
            if role_match:
                return role_match["id"]
        return exact[0]["id"]

    partial = [
        r for r in reasons
        if wanted_base and (wanted_base in _norm_ar(r.get("reason")) or _norm_ar(r.get("reason")) in wanted_base)
    ]
    if partial:
        if responsible_party:
            role_match = next(
                (r for r in partial if str(r.get("defaultRole") or "").upper() == responsible_party.upper()),
                None,
            )
            if role_match:
                return role_match["id"]
        if len(partial) == 1:
            return partial[0]["id"]
    return None


async def _fetch_shipping_companies(client: Any, company_id: str) -> list[dict[str, Any]]:
    res = await client.request_capability(
        "GET",
        "/api/v1/returns/return-shipping-companies",
        params={"companyId": company_id, "activeOnly": "true"},
    )
    rows = res.get("data") if isinstance(res, dict) else res
    return [
        {
            "id": c.get("id"),
            "name": c.get("name"),
            "slug": c.get("slug"),
            "providerKey": c.get("providerKey"),
        }
        for c in (rows if isinstance(rows, list) else [])
        if isinstance(c, dict) and c.get("id")
    ]


def _match_shipping_company(companies: list[dict[str, Any]], value: str) -> str | None:
    raw = str(value or "").strip()
    if not raw:
        return None
    if any(c["id"] == raw for c in companies):
        return raw
    wanted = _norm_ar(raw)
    matched = next(
        (
            c for c in companies
            if _norm_ar(c.get("name")) == wanted
            or _norm_ar(c.get("slug")) == wanted
            or wanted in _norm_ar(c.get("name"))
        ),
        None,
    )
    return matched["id"] if matched else None


def _return_carrier_id(req_obj: dict[str, Any], companies: list[dict[str, Any]]) -> str | None:
    """The return's carrier, else its order's: returns opened by a status change are saved without one."""
    order = req_obj.get("order") or {}
    stored = req_obj.get("shippingCompanyId") or order.get("shippingCompanyId")
    if stored:
        return stored
    key = "TURBO" if order.get("turboTrackingNumber") else str(order.get("providerKey") or "").strip().upper()
    if key:
        return next(
            (c["id"] for c in companies if key in (str(c.get("providerKey") or "").upper(), str(c.get("slug") or "").upper())),
            None,
        )
    return companies[0]["id"] if len(companies) == 1 else None


def _payer_code(received_amount: Any) -> str | None:
    """Return type code from what the courier collected. None when the carrier did not report it."""
    if received_amount is None:
        return None
    return "RECIPIENT_PAYS" if float(received_amount) > 0 else "SENDER_PAYS"


def _suggest_shipping_return_cost(type_obj: dict[str, Any] | None, req_obj: dict[str, Any]) -> float | None:
    if not isinstance(type_obj, dict):
        return None
    cost_model = str(type_obj.get("costModel") or "").upper()
    if cost_model == "FIXED" and type_obj.get("fixedAmount") is not None:
        return float(type_obj["fixedAmount"])
    if cost_model == "NONE":
        return 0.0
    if cost_model == "FULL":
        order_obj = req_obj.get("order") or {}
        raw_ship = order_obj.get("shippingCost")
        if raw_ship is None:
            raw_ship = order_obj.get("shipping")
        if raw_ship is not None:
            try:
                return float(raw_ship)
            except (TypeError, ValueError):
                return None
    return None


async def _resolve_return_request(
    client: Any, company_id: str, identifier: str, *, for_write: bool = False
) -> dict[str, Any] | None:
    clean = str(identifier or "").strip().lstrip("#").strip()
    if not clean:
        return None
    # If it looks like a cuid/id (not ORD- or numeric), try direct GET first
    if not clean.upper().startswith("ORD-") and not clean.isdigit():
        try:
            direct = await client.request_capability(
                "GET",
                f"/api/v1/returns/requests/{clean}",
                params={"companyId": company_id},
            )
            if isinstance(direct, dict) and direct.get("id"):
                return direct
        except Exception:
            pass

    listed = await client.request_capability(
        "GET",
        "/api/v1/returns/requests",
        params={"companyId": company_id, "search": clean, "limit": 10},
    )
    rows = (listed or {}).get("data") if isinstance(listed, dict) else None
    if isinstance(rows, list) and rows:
        exact = next(
            (
                r for r in rows
                if str(r.get("id")) == clean
                or str((r.get("order") or {}).get("orderNumber") or "").upper() == clean.upper()
                or str((r.get("order") or {}).get("turboTrackingNumber") or "") == clean
                or str(r.get("trackingNumber") or "") == clean
            ),
            None if for_write and len(rows) > 1 else rows[0],
        )
        if exact is None:
            return None
        rid = exact.get("id")
        if rid:
            try:
                full = await client.request_capability(
                    "GET",
                    f"/api/v1/returns/requests/{rid}",
                    params={"companyId": company_id},
                )
                if isinstance(full, dict) and full.get("id"):
                    return full
            except Exception:
                return exact
        return exact
    return None


async def return_requests_list(input_data: ReturnRequestsListInput) -> dict[str, Any]:
    """List return requests shown on /returns with filters (awaiting review, reviewed, status, search, date range)."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id", "requests": []}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    params: dict[str, Any] = {
        "companyId": company_id,
        "page": input_data.page,
        "limit": input_data.limit,
    }
    if input_data.is_reviewed is not None:
        params["isReviewed"] = "true" if input_data.is_reviewed else "false"
    if input_data.status:
        params["status"] = input_data.status
    if input_data.order_status:
        params["orderStatus"] = input_data.order_status
    if input_data.whatsapp_status:
        params["whatsappStatus"] = input_data.whatsapp_status
    if input_data.search:
        params["search"] = input_data.search
    if input_data.date_from:
        params["dateFrom"] = input_data.date_from
    if input_data.date_to:
        params["dateTo"] = input_data.date_to

    try:
        res = await client.request_capability("GET", "/api/v1/returns/requests", params=params)
        items = res.get("data") if isinstance(res, dict) else []
        if not isinstance(items, list):
            items = []
        return {
            "success": True,
            "total": res.get("total", len(items)) if isinstance(res, dict) else len(items),
            "page": res.get("page", input_data.page) if isinstance(res, dict) else input_data.page,
            "totalPages": res.get("totalPages", 1) if isinstance(res, dict) else 1,
            "requests": items,
        }
    except Exception as exc:
        return {"success": False, "error": str(exc), "requests": []}


async def return_request_get(input_data: ReturnRequestGetInput) -> dict[str, Any]:
    """Get full details, contact attempts, activity log, and WhatsApp notification summary for a return request."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        req_obj = await _resolve_return_request(client, company_id, input_data.return_id_or_order)
        if not req_obj:
            return {
                "success": False,
                "found": False,
                "error": "RETURN_NOT_FOUND",
                "message": f"لم يتم العثور على طلب مرتجع مطابق لـ '{input_data.return_id_or_order}'.",
            }
        rid = req_obj["id"]
        contacts, activity = await asyncio.gather(
            client.request_capability("GET", f"/api/v1/returns/requests/{rid}/contacts", params={"companyId": company_id}),
            client.request_capability("GET", f"/api/v1/returns/requests/{rid}/activity", params={"companyId": company_id}),
            return_exceptions=True,
        )
        return {
            "success": True,
            "found": True,
            "returnRequest": req_obj,
            "contacts": contacts if isinstance(contacts, list) else [],
            "activity": activity if isinstance(activity, list) else [],
        }
    except Exception as exc:
        return {"success": False, "error": str(exc)}


async def return_options_list(input_data: ReturnOptionsListInput) -> dict[str, Any]:
    """Fetch valid return reasons, shipping companies, financial return types (علي الراسل / علي العميل, excluding system EXCHANGE), and responsibleParty options."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        reasons_res, companies_res, types_res = await asyncio.gather(
            _fetch_return_reasons(client, company_id),
            _fetch_shipping_companies(client, company_id),
            _fetch_return_types(client, company_id),
            return_exceptions=True,
        )
        reasons = reasons_res if isinstance(reasons_res, list) else []
        shipping_companies = companies_res if isinstance(companies_res, list) else []
        return {
            "success": True,
            "responsibleParties": [
                {"value": "CUSTOMER", "label": "العميل"},
                {"value": "SHIPPING", "label": "الشحن"},
                {"value": "STORE", "label": "المخزن"},
                {"value": "OTHER", "label": "المودريتور"},
            ],
            "reasons": reasons,
            "shippingCompanies": shipping_companies,
            "returnTypes": types_res if isinstance(types_res, list) else [],
        }
    except Exception as exc:
        return {"success": False, "error": str(exc)}


async def return_request_update(input_data: ReturnRequestUpdateInput) -> dict[str, Any]:
    """Update a return request on /returns (responsible party, reason, return type, shipping company, costs, notes, and review state)."""
    company_id = input_data.company_id or ""
    if not company_id:
        return _executed_result("RETURN_REQUEST_UPDATE", {"success": False, "error": "Missing company_id"})

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        req_obj = await _resolve_return_request(client, company_id, input_data.return_id_or_order, for_write=True)
        if not req_obj:
            return _executed_result("RETURN_REQUEST_UPDATE", {
                "success": False,
                "error": "RETURN_NOT_FOUND",
                "message": f"لم يتم العثور على طلب مرتجع مطابق لـ '{input_data.return_id_or_order}'.",
            })

        rid = req_obj["id"]
        payload: dict[str, Any] = {"companyId": company_id}
        if input_data.is_reviewed is not None:
            payload["isReviewed"] = input_data.is_reviewed
        effective_party = input_data.responsible_party or req_obj.get("responsibleParty")
        if input_data.responsible_party is not None:
            payload["responsibleParty"] = input_data.responsible_party

        effective_shipping_company_id = req_obj.get("shippingCompanyId")
        if input_data.shipping_company_id:
            try:
                companies = await _fetch_shipping_companies(client, company_id)
            except Exception:
                companies = None
            resolved_sc = (
                input_data.shipping_company_id
                if companies is None
                else _match_shipping_company(companies, input_data.shipping_company_id)
            )
            if not resolved_sc:
                return _executed_result("RETURN_REQUEST_UPDATE", {
                    "success": False,
                    "error": "SHIPPING_COMPANY_NOT_FOUND",
                    "message": f"شركة الشحن '{input_data.shipping_company_id}' غير موجودة. اختاري id من shippingCompanies.",
                    "shippingCompanies": companies,
                })
            payload["shippingCompanyId"] = resolved_sc
            effective_shipping_company_id = resolved_sc
        elif input_data.shipping_company_id is not None:
            payload["shippingCompanyId"] = input_data.shipping_company_id
        elif not effective_shipping_company_id and (input_data.return_type_id or input_data.is_reviewed):
            try:
                companies = await _fetch_shipping_companies(client, company_id)
            except Exception:
                companies = []
            effective_shipping_company_id = _return_carrier_id(req_obj, companies)
            if effective_shipping_company_id:
                payload["shippingCompanyId"] = effective_shipping_company_id

        if input_data.reason_id:
            try:
                reasons = await _fetch_return_reasons(client, company_id)
            except Exception:
                reasons = None
            resolved_reason = (
                input_data.reason_id
                if reasons is None
                else _match_return_reason(reasons, input_data.reason_id, effective_party)
            )
            if not resolved_reason:
                return _executed_result("RETURN_REQUEST_UPDATE", {
                    "success": False,
                    "error": "RETURN_REASON_NOT_FOUND",
                    "message": f"سبب الإرجاع '{input_data.reason_id}' غير موجود. اختاري id أو اسم صحيح من reasons.",
                    "reasons": reasons,
                })
            payload["reasonId"] = resolved_reason
        elif input_data.reason_id is not None:
            payload["reasonId"] = input_data.reason_id

        if bool(input_data.is_reviewed) and not payload.get("reasonId") and not req_obj.get("reasonId"):
            try:
                reasons = await _fetch_return_reasons(client, company_id)
            except Exception:
                reasons = []
            return _executed_result("RETURN_REQUEST_UPDATE", {
                "success": False,
                "error": "RETURN_REASON_REQUIRED",
                "message": "يجب تحديد reason_id (سبب الإرجاع) من القائمة قبل اعتماد المراجعة is_reviewed=true.",
                "reasons": reasons,
            })

        matched_type_obj: dict[str, Any] | None = None
        if input_data.return_type_id:
            # An invalid returnTypeId fails the whole PUT (FK) and nothing is saved.
            try:
                types = await _fetch_return_types(client, company_id)
            except Exception:
                types = None  # types endpoint down: send the value as-is
            if types is None:
                resolved = input_data.return_type_id
            else:
                matched_type_obj = _match_return_type_obj(
                    types,
                    input_data.return_type_id,
                    effective_shipping_company_id,
                )
                resolved = matched_type_obj["id"] if matched_type_obj else None
            if not resolved:
                return _executed_result("RETURN_REQUEST_UPDATE", {
                    "success": False,
                    "error": "RETURN_TYPE_NOT_FOUND",
                    "message": f"نوع المرتجع '{input_data.return_type_id}' غير موجود. اختاري id من returnTypes.",
                    "returnTypes": types,
                })
            payload["returnTypeId"] = resolved
        elif input_data.is_reviewed and (input_data.return_type_id is not None or not req_obj.get("returnTypeId")):
            try:
                types = await _fetch_return_types(client, company_id)
            except Exception:
                types = []
            if types:
                return _executed_result("RETURN_REQUEST_UPDATE", {
                    "success": False,
                    "error": "RETURN_TYPE_REQUIRED",
                    "message": "حددي return_type_id قبل is_reviewed=true: العميل دفع الشحن للمندوب = علي العميل، المندوب محصّلش حاجة = علي الراسل.",
                    "returnTypes": types,
                })
        elif input_data.return_type_id is not None:
            payload["returnTypeId"] = input_data.return_type_id

        if input_data.shipping_return_cost is not None:
            payload["shippingReturnCost"] = input_data.shipping_return_cost
        elif matched_type_obj and (
            req_obj.get("shippingReturnCost") is None or matched_type_obj["id"] != req_obj.get("returnTypeId")
        ):
            suggested_cost = _suggest_shipping_return_cost(matched_type_obj, req_obj)
            if suggested_cost is not None:
                payload["shippingReturnCost"] = suggested_cost
        if input_data.settlement_amount is not None:
            payload["settlementAmount"] = input_data.settlement_amount
        if input_data.refund_amount is not None:
            payload["refundAmount"] = input_data.refund_amount
        if input_data.customer_notes is not None:
            payload["customerNotes"] = input_data.customer_notes
        if input_data.admin_notes is not None:
            from src.pipeline.agent_scope import current_agent_short_name

            notes_text = str(input_data.admin_notes)
            agent_tag = current_agent_short_name()
            if (
                notes_text.strip()
                and agent_tag
                and f"[{agent_tag}]" not in notes_text
                and f"بواسطة: {agent_tag}" not in notes_text
            ):
                notes_text = f"{notes_text.rstrip()} [بواسطة: {agent_tag}]"
            payload["adminNotes"] = notes_text

        updated = await client.request_capability(
            "PUT",
            f"/api/v1/returns/requests/{rid}",
            json_body=payload,
        )
        return _executed_result("RETURN_REQUEST_UPDATE", {
            "success": True,
            "returnId": rid,
            "orderNumber": (req_obj.get("order") or {}).get("orderNumber") or input_data.return_id_or_order,
            "updated": updated,
            "message": "تم تحديث قرار مراجعة المرتجع بنجاح على صفحة /returns.",
        })
    except Exception as exc:
        return _executed_result("RETURN_REQUEST_UPDATE", {"success": False, "error": str(exc)})


async def return_contact_record(input_data: ReturnContactRecordInput) -> dict[str, Any]:
    """Record a customer contact attempt (PHONE or WHATSAPP) inside a return request's Contact History tab."""
    company_id = input_data.company_id or ""
    if not company_id:
        return _executed_result("RETURN_CONTACT_RECORD", {"success": False, "error": "Missing company_id"})

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        req_obj = await _resolve_return_request(client, company_id, input_data.return_id_or_order, for_write=True)
        if not req_obj:
            return _executed_result("RETURN_CONTACT_RECORD", {
                "success": False,
                "error": "RETURN_NOT_FOUND",
                "message": f"لم يتم العثور على طلب مرتجع مطابق لـ '{input_data.return_id_or_order}'.",
            })

        rid = req_obj["id"]
        created = await client.request_capability(
            "POST",
            f"/api/v1/returns/requests/{rid}/contact",
            json_body={
                "companyId": company_id,
                "method": input_data.method,
                "result": input_data.result,
                "notes": input_data.notes or "",
            },
        )
        return _executed_result("RETURN_CONTACT_RECORD", {
            "success": True,
            "returnId": rid,
            "attempt": created,
            "message": "تم تسجيل محاولة التواصل في سجل المرتجع.",
        })
    except Exception as exc:
        return _executed_result("RETURN_CONTACT_RECORD", {"success": False, "error": str(exc)})


_PAID_BY_CUSTOMER_RE = re.compile(
    r"(?<!م)(?<!ما )(?:دفعت|دفعنا|حاسبت|سددت|اتدفع)(?!ش)"
    r"|خد(?:وا)?\s+(?:مني\s+)?(?:ال)?(?:مصاريف|شحن|فلوس)|\bpaid\b",
    re.IGNORECASE,
)
_NO_VISIT_OR_CALL_RE = re.compile(
    r"(محدش\s+كلم|محدش\s+اتصل|المندوب\s+مجاش|مراحش|لم\s+يتواصل|محدش\s+جه|لا\s+أحد\s+تواصل|مرنش|ما\s+وصل)",
    re.IGNORECASE,
)
_COURIER_CLAIMS_UNREACHABLE_RE = re.compile(
    r"(لا\s+يرد|مش\s+بيرد|مغلق|رفض\s+الاستلام|رفض\s+يدفع|تعذر)",
    re.IGNORECASE,
)


async def return_courier_audit(input_data: ReturnCourierAuditInput) -> dict[str, Any]:
    """Cross-check a return/order across ReturnRequest, Turbo live tracking (receivedAmount, captain, attempts),
    carrier shipment conversations, and customer WhatsApp/Messenger chat history to detect courier discrepancies."""
    company_id = input_data.company_id or ""
    target = (input_data.return_id_or_order or "").strip().lstrip("#").strip()
    if not company_id or not target:
        return {"success": False, "error": "Missing company_id or return_id_or_order"}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    return_req = await _resolve_return_request(client, company_id, target)

    order_obj = (return_req or {}).get("order") or {}
    customer_obj = (return_req or {}).get("customer") or {}
    order_number = order_obj.get("orderNumber") or (target if target.upper().startswith("ORD-") else None)
    turbo_tracking = order_obj.get("turboTrackingNumber") or None
    tracking_code = (
        order_obj.get("trackingNumber")
        or turbo_tracking
        or (return_req or {}).get("trackingNumber")
        or (target if target.isdigit() else None)
    )
    carrier_key = str(
        order_obj.get("providerKey")
        or order_obj.get("shippingCarrier")
        or ((return_req or {}).get("shippingCompany") or {}).get("providerKey")
        or ((return_req or {}).get("shippingCompany") or {}).get("slug")
        or ""
    ).strip().upper()
    uses_turbo_api = bool(turbo_tracking) or carrier_key in ("", "TURBO")
    phone = customer_obj.get("phone") or None
    # A partial return (R-ORD-…) is its own shipment; the customer paid on the original one.
    is_partial = str(order_number or "").upper().startswith("R-")

    track_coro = (
        client.track_shipment_by_code(company_id, order_number[2:] if is_partial else tracking_code or order_number or target)
        if uses_turbo_api
        else asyncio.sleep(0, result=None)
    )
    chat_coro = client.get_customer_chat_history(
        company_id=company_id,
        phone=phone,
        order_number=order_number or target,
        channel="ALL",
        limit=40,
    )
    conv_coro = (
        client.get_shipment_conversation_messages(company_id, tracking_code)
        if uses_turbo_api and tracking_code
        else asyncio.sleep(0, result=None)
    )

    track_res, chat_res, conv_res = await asyncio.gather(
        track_coro, chat_coro, conv_coro, return_exceptions=True
    )

    track_data = (track_res.get("data") or track_res) if isinstance(track_res, dict) and track_res.get("success") else {}
    chat_data = chat_res if isinstance(chat_res, dict) and chat_res.get("success") else {}
    conv_data = conv_res if isinstance(conv_res, dict) and conv_res.get("success") else {}

    received_amount = track_data.get("receivedAmount")
    courier_reason = " | ".join(
        str(x) for x in (
            track_data.get("returnReason"),
            track_data.get("delayReason"),
            (return_req or {}).get("customerNotes"),
            (return_req or {}).get("adminNotes"),
        ) if x
    )

    customer_msgs = [
        str(m.get("content") or "")
        for m in (chat_data.get("timeline") or [])
        if m.get("isFromCustomer")
    ]
    customer_text = "\n".join(customer_msgs)

    type_code = _payer_code(received_amount)
    suggested_type: dict[str, Any] | None = None
    if type_code:
        basis = (
            f"المندوب حصّل {received_amount} من العميل"
            if type_code == "RECIPIENT_PAYS"
            else "المندوب محصّلش حاجة من العميل"
        )
        suggested_type = {"code": type_code, "label": _RETURN_TYPE_CODE_LABELS[type_code], "basis": basis}
        if return_req:
            types, companies = await asyncio.gather(
                _fetch_return_types(client, company_id),
                _fetch_shipping_companies(client, company_id),
                return_exceptions=True,
            )
            matched = _match_return_type_obj(
                types if isinstance(types, list) else [],
                type_code,
                _return_carrier_id(return_req, companies if isinstance(companies, list) else []),
            )
            if matched:
                suggested_type.update({"id": matched["id"], "name": matched["name"]})

    claims_paid = bool(_PAID_BY_CUSTOMER_RE.search(customer_text))
    flags: list[dict[str, str]] = []
    if type_code == "RECIPIENT_PAYS":
        order_total = float(order_obj.get("total") or 0)
        paid_in_full = order_total > 0 and float(received_amount) >= order_total
        flags.append({
            "code": "TURBO_RECEIVED_AMOUNT_POSITIVE",
            "severity": "HIGH" if paid_in_full else "INFO",
            "detail": (
                f"المندوب حصّل قيمة الطلب كاملة ({received_amount}) والشحنة مسجلة مرتجع."
                if paid_in_full
                else f"العميل دفع {received_amount} للمندوب (مصاريف الشحن أو جزء من الطلب)."
            ),
        })
    if type_code == "SENDER_PAYS" and claims_paid:
        flags.append({
            "code": "CUSTOMER_CLAIMS_PAID_VS_ZERO_COLLECTED",
            "severity": "HIGH",
            "detail": "العميل بيقول إنه دفع والمندوب مسجل تحصيل صفر. نزاع مالي للمالك: is_reviewed=false.",
        })
    if claims_paid and "رفض" in courier_reason:
        flags.append({
            "code": "CUSTOMER_CLAIMS_PAID_VS_COURIER_REFUSAL",
            "severity": "HIGH",
            "detail": "رسائل العميل تشير إلى أنه دفع/سدد بينما سبب المرتجع/المندوب يذكر الرفض.",
        })
    if _NO_VISIT_OR_CALL_RE.search(customer_text) and _COURIER_CLAIMS_UNREACHABLE_RE.search(courier_reason):
        flags.append({
            "code": "NO_VISIT_OR_CONTACT_DISCREPANCY",
            "severity": "HIGH",
            "detail": "العميل يذكر أن المندوب لم يتصل أو لم يذهب إليه بينما حالة الشحنة/المندوب مسجلة كتعذر وصول أو رفض.",
        })
    if not uses_turbo_api:
        flags.append({
            "code": "NON_TURBO_CARRIER_LIMITED_AUDIT",
            "severity": "INFO",
            "detail": f"الشحنة تابعة لشركة {carrier_key} (لا تدعم محادثات/تتبع تيربو الحي)، لذا اعتمدت المراجعة على بيانات الطلب والمرتجع وشات العميل.",
        })
    if not customer_msgs and (chat_data.get("counts") or {}).get("notifications", 0) == 0:
        flags.append({
            "code": "NO_CUSTOMER_CHAT_EVIDENCE",
            "severity": "INFO",
            "detail": "لا توجد رسائل مسجلة من العميل على واتساب/ماسنجر لهذا الطلب للتحقق منها؛ يُنصح بالتواصل مع العميل وتسجيل النتيجة.",
        })

    return {
        "success": True,
        "returnRequest": {
            "id": (return_req or {}).get("id"),
            "isReviewed": (return_req or {}).get("isReviewed"),
            "responsibleParty": (return_req or {}).get("responsibleParty"),
            "returnType": ((return_req or {}).get("returnType") or {}).get("name"),
            "customerNotes": (return_req or {}).get("customerNotes"),
            "adminNotes": (return_req or {}).get("adminNotes"),
            "whatsappSummary": (return_req or {}).get("whatsappSummary"),
        } if return_req else None,
        "order": chat_data.get("order") or order_obj or None,
        "tracking": {
            "carrier": carrier_key or ("TURBO" if uses_turbo_api else None),
            "trackingCode": track_data.get("code") or tracking_code,
            "status": track_data.get("status") or track_data.get("internalStatus") or order_obj.get("status"),
            "captainName": track_data.get("captainName"),
            "captainPhone": track_data.get("captainPhone"),
            "branchName": track_data.get("branchName"),
            "receivedAmount": received_amount,
            "returnReason": track_data.get("returnReason"),
            "delayReason": track_data.get("delayReason"),
            "deliveryAttempts": track_data.get("deliveryAttempts") or [],
            "orderStatusHistory": track_data.get("orderStatusHistory") or [],
        },
        "suggestedReturnType": suggested_type,
        "carrierConversationMessages": (conv_data.get("messages") or [])[-10:],
        "customerChat": {
            "counts": chat_data.get("counts") or {},
            "recentTimeline": (chat_data.get("timeline") or [])[-15:],
            "notificationLogs": (chat_data.get("notificationLogs") or [])[:5],
        },
        "flags": flags,
    }


def _format_return_requests_list(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return f"تعذر جلب طلبات المرتجعات: {result.get('error', 'خطأ غير معروف')}"
    items = result.get("requests") or []
    if not items:
        return "لا توجد طلبات مرتجعات مطابقة لمعايير البحث."
    lines = [f"تم العثور على {result.get('total', len(items))} طلب مرتجع (عرض {len(items)}):"]
    for item in items:
        order = item.get("order") or {}
        cust = item.get("customer") or {}
        cust_name = f"{cust.get('firstName') or ''} {cust.get('lastName') or ''}".strip() or "عميل"
        wa_status = (item.get("whatsappSummary") or {}).get("status") or "NOT_SENT"
        reviewed = "تمت المراجعة" if item.get("isReviewed") else "بانتظار المراجعة"
        rtype = (item.get("returnType") or {}).get("name") or "-"
        lines.append(
            f"• [{item.get('id')}] طلب #{order.get('orderNumber') or item.get('orderId')} | "
            f"{cust_name} ({cust.get('phone') or '-'}) | {reviewed} | "
            f"نوع: {rtype} | واتساب: {wa_status}"
        )
    return "\n".join(lines)


def _format_return_courier_audit(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return f"تعذر إجراء فحص المرتجع: {result.get('error')}"
    tr = result.get("tracking") or {}
    chat_counts = (result.get("customerChat") or {}).get("counts") or {}
    flags = result.get("flags") or []
    rtype = result.get("suggestedReturnType") or {}
    rtype_line = (
        f"{rtype.get('name') or rtype.get('label')} — {rtype.get('basis')}"
        + (f" (return_type_id = {rtype['id']})" if rtype.get("id") else "")
        if rtype
        else "شركة الشحن مسجلتش التحصيل: لو العميل دفع الشحن في الشات = علي العميل، غير كده = علي الراسل"
    )
    lines = [
        f"نتيجة الفحص الشامل للمرتجع/الشحنة ({tr.get('trackingCode') or 'غير محدد'}):",
        f"• الكابتن: {tr.get('captainName') or 'غير محدد'} ({tr.get('captainPhone') or '-'}) | الحالة: {tr.get('status') or '-'}",
        f"• المبلغ المحصل المسجل في تيربو (receivedAmount): {tr.get('receivedAmount') if tr.get('receivedAmount') is not None else 'غير متوفر'}",
        f"• نوع المرتجع: {rtype_line}",
        f"• سبب المرتجع/التأخير: {tr.get('returnReason') or tr.get('delayReason') or '-'}",
        f"• محادثات العميل: واتساب ({chat_counts.get('whatsapp', 0)}) | ماسنجر ({chat_counts.get('messenger', 0)}) | إشعارات واتساب ({chat_counts.get('notifications', 0)})",
    ]
    if flags:
        lines.append("الملاحظات والتعارضات المكتشفة:")
        for fl in flags:
            lines.append(f"- [{fl.get('severity')}] {fl.get('detail')}")
    return "\n".join(lines)


return_requests_list_tool = FunctionTool(
    name="return_requests_list",
    description="List return requests from /returns with filters (is_reviewed, status, order_status, whatsapp_status, search, date_from, date_to). Internal merchant/admin review tool only.",
    func=return_requests_list,
    input_model=ReturnRequestsListInput,
    format_result=_format_return_requests_list,
    facts=ToolFacts("طلبات المرتجعات", "read", only=("staff",), unlockable=True),
)

return_request_get_tool = FunctionTool(
    name="return_request_get",
    description="Get full details, contact attempts, activity log, and WhatsApp notification summary of one return request by ID or order number. Internal merchant/admin review tool only.",
    func=return_request_get,
    input_model=ReturnRequestGetInput,
    facts=ToolFacts("تفاصيل طلب مرتجع", "read", only=("staff",), unlockable=True),
)

return_options_list_tool = FunctionTool(
    name="return_options_list",
    description="List valid return reasons, shipping companies, financial return types (علي الراسل / علي العميل), and responsibleParty values for updating a return on /returns.",
    func=return_options_list,
    input_model=ReturnOptionsListInput,
    facts=ToolFacts("خيارات المرتجعات", "read", only=("staff",), unlockable=True),
)

return_request_update_tool = FunctionTool(
    name="return_request_update",
    description="Update a return request review decision on /returns (is_reviewed, responsible_party, reason_id, return_type_id, shipping_company_id, shipping_return_cost, settlement_amount, refund_amount, customer_notes, admin_notes). Internal merchant/admin tool only.",
    func=return_request_update,
    input_model=ReturnRequestUpdateInput,
    facts=ToolFacts("تحديث طلب مرتجع", "direct", only=("staff",)),
)

return_contact_record_tool = FunctionTool(
    name="return_contact_record",
    description="Record a customer contact attempt (PHONE or WHATSAPP) inside a return request on /returns. Internal merchant/admin tool only.",
    func=return_contact_record,
    input_model=ReturnContactRecordInput,
    facts=ToolFacts("تسجيل تواصل مرتجع", "direct", only=("staff",)),
)

return_courier_audit_tool = FunctionTool(
    name="return_courier_audit",
    description="Cross-check a return request or order across ReturnRequest, live Turbo tracking (receivedAmount, captain, attempts), carrier conversations, and customer WhatsApp/Messenger chat history to detect courier discrepancies. Returns suggestedReturnType: the return type to save.",
    func=return_courier_audit,
    input_model=ReturnCourierAuditInput,
    format_result=_format_return_courier_audit,
    facts=ToolFacts("مطابقة المرتجع مع الشحن", "read", only=("staff",), unlockable=True),
)

class ReturnExchangeRequestCreateInput(BaseModel):
    order_number: str = Field(
        description="Order number (e.g. 'ORD-417662-747') for the exchange or return request",
    )
    customer_phone: str = Field(
        description="Customer's phone number to verify order ownership before opening the request",
    )
    request_type: Literal["EXCHANGE", "RETURN"] = Field(
        default="EXCHANGE",
        description="'EXCHANGE' for size/color/model exchange, or 'RETURN' for product return",
    )
    reason: str = Field(
        description="Clear reason stated by the customer (e.g. 'المقاس ضيق ومحتاج تبديل لـ 41', 'عيب مصنعية')",
    )
    requested_size_or_variant: str | None = Field(
        default=None,
        description="For EXCHANGE: the requested new size/color/model if specified by the customer",
    )
    customer_notes: str | None = Field(
        default=None,
        description="Optional additional details or defect description from the customer",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


def _phone_tail10(phone: Any) -> str:
    digits = re.sub(r"\D+", "", str(phone or "").translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")))
    return digits[-10:] if len(digits) >= 10 else digits


async def return_exchange_request_create(input_data: ReturnExchangeRequestCreateInput) -> dict[str, Any]:
    """Customer-safe self-service exchange/return intake.

    Verifies that ``order_number`` belongs to ``company_id`` and matches
    ``customer_phone`` before submitting a PENDING ReturnRequest on /returns.
    Never issues refunds or financial settlements.
    """
    company_id = input_data.company_id or ""
    order_num = str(input_data.order_number or "").strip()
    phone_tail = _phone_tail10(input_data.customer_phone)
    if not company_id or not order_num or len(phone_tail) < 9:
        return {
            "success": False,
            "code": "MISSING_REQUIRED_FIELDS",
            "error": "محتاجين رقم الأوردر ورقم الموبايل المسجّل على الطلب عشان نسجل طلب الاستبدال/المرتجع.",
        }

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        order = await client.get_order_by_number(company_id, order_num)
    except Exception as exc:
        return {"success": False, "code": "ORDER_LOOKUP_FAILED", "error": f"تعذر التحقق من الأوردر حالياً: {exc}"}

    if not isinstance(order, dict) or not (order.get("id") or order.get("orderNumber")):
        return {
            "success": False,
            "code": "ORDER_NOT_FOUND",
            "error": f"الأوردر رقم {order_num} غير موجود في المتجر.",
        }

    order_phones = {
        _phone_tail10(p)
        for p in (
            order.get("customerPhone"),
            order.get("guestPhone"),
            (order.get("customer") or {}).get("phone") if isinstance(order.get("customer"), dict) else None,
        )
        if p
    }
    order_phones.discard("")
    if order_phones and phone_tail not in order_phones:
        return {
            "success": False,
            "code": "PHONE_VERIFICATION_FAILED",
            "error": "رقم الموبايل المدخل لا يطابق الرقم المسجل على هذا الأوردر — يرجى التأكد من الرقم المسجّل على الطلب.",
        }

    matched_reason_id: str | None = None
    try:
        reasons = await _fetch_return_reasons(client, company_id)
        wanted = _norm_ar(input_data.reason)
        for r in reasons:
            r_norm = _norm_ar(r.get("reason"))
            if r_norm and (r_norm == wanted or r_norm in wanted or wanted in r_norm):
                matched_reason_id = r["id"]
                break
        if not matched_reason_id and reasons:
            # Prefer size/exchange keyword match when available
            kw = "مقاس" if input_data.request_type == "EXCHANGE" else "عيب"
            for r in reasons:
                if kw in _norm_ar(r.get("reason")):
                    matched_reason_id = r["id"]
                    break
    except Exception:
        matched_reason_id = None

    type_label = "طلب استبدال" if input_data.request_type == "EXCHANGE" else "طلب مرتجع"
    notes_parts = [f"[{type_label}] السبب: {input_data.reason.strip()}"]
    if input_data.requested_size_or_variant:
        notes_parts.append(f"المطلوب: {input_data.requested_size_or_variant.strip()}")
    if input_data.customer_notes:
        notes_parts.append(f"ملاحظات العميل: {input_data.customer_notes.strip()}")
    composed_notes = " | ".join(notes_parts)

    payload: dict[str, Any] = {
        "orderNumber": order.get("orderNumber") or order_num,
        "customerNotes": composed_notes,
    }
    if matched_reason_id:
        payload["reasonId"] = matched_reason_id

    try:
        res = await client.request_capability(
            "POST",
            "/api/v1/returns/requests",
            params={"companyId": company_id},
            json=payload,
        )
        req_obj = (res.get("request") or res.get("data") or res) if isinstance(res, dict) else {}
        return {
            "success": True,
            "requestId": req_obj.get("id") if isinstance(req_obj, dict) else None,
            "orderNumber": order.get("orderNumber") or order_num,
            "requestType": input_data.request_type,
            "status": (req_obj.get("status") if isinstance(req_obj, dict) else None) or "PENDING",
            "notes": composed_notes,
        }
    except Exception as exc:
        err_text = str(exc)
        if "409" in err_text or "مسبق" in err_text:
            return {
                "success": False,
                "code": "ALREADY_EXISTS",
                "error": f"يوجد طلب استبدال أو مرتجع مسجل بالفعل للأوردر {order_num} والفريق يتابعه.",
            }
        return {"success": False, "code": "RETURN_CREATE_FAILED", "error": f"تعذر تسجيل الطلب حالياً: {err_text[:180]}"}


def _format_return_exchange_request_create(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return result.get("error") or "تعذر تسجيل طلب الاستبدال/المرتجع."
    kind = "استبدال" if result.get("requestType") == "EXCHANGE" else "مرتجع"
    return (
        f"تم تسجيل طلب {kind} للأوردر {result.get('orderNumber')} بنجاح "
        f"(الحالة: قيد المراجعة من الفريق)."
    )


return_exchange_request_create_tool = FunctionTool(
    name="return_exchange_request_create",
    description=(
        "Create a PENDING self-service exchange (size/color/model) or return request for a customer's "
        "verified order on /returns after checking phone ownership. Never processes monetary refunds — "
        "explicit money-refund demands still escalate to a human."
    ),
    func=return_exchange_request_create,
    input_model=ReturnExchangeRequestCreateInput,
    format_result=_format_return_exchange_request_create,
    # Only files a request for review, after checking the customer's phone. Never a refund.
    facts=ToolFacts("طلب استبدال أو استرجاع", "direct"),
)

__all_tools__ = [
    return_requests_list_tool,
    return_request_get_tool,
    return_options_list_tool,
    return_request_update_tool,
    return_contact_record_tool,
    return_courier_audit_tool,
    return_exchange_request_create_tool,
]
