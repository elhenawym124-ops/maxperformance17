from __future__ import annotations

import asyncio
import re
from typing import Any, Literal

from agent_framework import FunctionTool
from pydantic import BaseModel, Field, model_validator

from src.tools.definitions._helpers import _executed_result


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
        description="ReturnReason ID (fetch valid IDs using return_options_list)",
    )
    return_type_id: str | None = Field(
        default=None,
        description="ReturnType id from return_options_list.returnTypes (code SENDER_PAYS = علي الراسل, RECIPIENT_PAYS = علي العميل); a type name is also accepted",
    )
    shipping_company_id: str | None = Field(
        default=None,
        description="ShippingCompany ID (fetch from return_options_list)",
    )
    shipping_return_cost: float | None = Field(
        default=None,
        description="Return shipping cost ('تكلفة الشحن الراجع')",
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
            "shippingCompanyId": t.get("shippingCompanyId"),
            "shippingCompany": (t.get("shippingCompany") or {}).get("name"),
        }
        for t in (rows if isinstance(rows, list) else [])
        if isinstance(t, dict) and t.get("id")
    ]


def _match_return_type(types: list[dict[str, Any]], value: str, shipping_company_id: str | None) -> str | None:
    """Map an ID, name, code, or label (e.g. 'علي الراسل') to a valid ReturnType ID."""
    raw = str(value or "").strip()
    if any(t["id"] == raw for t in types):
        return raw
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
    return (preferred or generic or candidates[0])["id"]


async def _resolve_return_request(client: Any, company_id: str, identifier: str) -> dict[str, Any] | None:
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
            rows[0],
        )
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
    """Fetch valid return reasons, shipping companies, return types (علي الراسل / علي العميل), and responsibleParty options."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "Missing company_id"}

    from src.tools.backend_client import get_backend_client

    client = get_backend_client()
    try:
        reasons_res, companies_res, types_res = await asyncio.gather(
            client.request_capability("GET", "/api/v1/returns/reasons", params={"companyId": company_id}),
            client.request_capability(
                "GET",
                "/api/v1/returns/return-shipping-companies",
                params={"companyId": company_id, "activeOnly": "true"},
            ),
            _fetch_return_types(client, company_id),
            return_exceptions=True,
        )
        reasons = reasons_res if isinstance(reasons_res, list) else []
        shipping_companies = (
            companies_res.get("data", [])
            if isinstance(companies_res, dict)
            else (companies_res if isinstance(companies_res, list) else [])
        )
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
        req_obj = await _resolve_return_request(client, company_id, input_data.return_id_or_order)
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
        if input_data.responsible_party is not None:
            payload["responsibleParty"] = input_data.responsible_party
        if input_data.reason_id is not None:
            payload["reasonId"] = input_data.reason_id
        if input_data.return_type_id:
            # An invalid returnTypeId fails the whole PUT (FK) and nothing is saved.
            try:
                types = await _fetch_return_types(client, company_id)
            except Exception:
                types = None  # types endpoint down: send the value as-is
            resolved = input_data.return_type_id if types is None else _match_return_type(
                types,
                input_data.return_type_id,
                input_data.shipping_company_id or req_obj.get("shippingCompanyId"),
            )
            if not resolved:
                return _executed_result("RETURN_REQUEST_UPDATE", {
                    "success": False,
                    "error": "RETURN_TYPE_NOT_FOUND",
                    "message": f"نوع المرتجع '{input_data.return_type_id}' غير موجود. اختاري id من returnTypes.",
                    "returnTypes": types,
                })
            payload["returnTypeId"] = resolved
        elif input_data.return_type_id is not None:
            payload["returnTypeId"] = input_data.return_type_id
        if input_data.shipping_company_id is not None:
            payload["shippingCompanyId"] = input_data.shipping_company_id
        if input_data.shipping_return_cost is not None:
            payload["shippingReturnCost"] = input_data.shipping_return_cost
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
        req_obj = await _resolve_return_request(client, company_id, input_data.return_id_or_order)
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
    r"(دفعت|دفعنا|اخد|أخد|خد\s+مصاريف|اخد\s+الشحن|حاسب|اتدفع|سددت|سدد|paid|collected)",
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
    tracking_code = order_obj.get("turboTrackingNumber") or (return_req or {}).get("trackingNumber") or (target if target.isdigit() else None)
    phone = customer_obj.get("phone") or None

    track_coro = (
        client.track_shipment_by_code(company_id, tracking_code or order_number or target)
        if (tracking_code or order_number or target)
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
        if tracking_code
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

    flags: list[dict[str, str]] = []
    if received_amount is not None and float(received_amount) > 0:
        flags.append({
            "code": "TURBO_RECEIVED_AMOUNT_POSITIVE",
            "severity": "HIGH",
            "detail": f"تيربو مسجل مبلغ محصل (receivedAmount = {received_amount}) رغم وجود مرتجع/عدم تسليم كامل.",
        })
    if _PAID_BY_CUSTOMER_RE.search(customer_text) and "رفض" in courier_reason:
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
            "trackingCode": track_data.get("code") or tracking_code,
            "status": track_data.get("status") or track_data.get("internalStatus"),
            "captainName": track_data.get("captainName"),
            "captainPhone": track_data.get("captainPhone"),
            "branchName": track_data.get("branchName"),
            "receivedAmount": received_amount,
            "returnReason": track_data.get("returnReason"),
            "delayReason": track_data.get("delayReason"),
            "deliveryAttempts": track_data.get("deliveryAttempts") or [],
            "orderStatusHistory": track_data.get("orderStatusHistory") or [],
        },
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
    lines = [
        f"نتيجة الفحص الشامل للمرتجع/الشحنة ({tr.get('trackingCode') or 'غير محدد'}):",
        f"• الكابتن: {tr.get('captainName') or 'غير محدد'} ({tr.get('captainPhone') or '-'}) | الحالة: {tr.get('status') or '-'}",
        f"• المبلغ المحصل المسجل في تيربو (receivedAmount): {tr.get('receivedAmount') if tr.get('receivedAmount') is not None else 'غير متوفر'}",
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
)

return_request_get_tool = FunctionTool(
    name="return_request_get",
    description="Get full details, contact attempts, activity log, and WhatsApp notification summary of one return request by ID or order number. Internal merchant/admin review tool only.",
    func=return_request_get,
    input_model=ReturnRequestGetInput,
)

return_options_list_tool = FunctionTool(
    name="return_options_list",
    description="List valid return reasons, shipping companies, return types (علي الراسل / علي العميل), and responsibleParty values for updating a return on /returns.",
    func=return_options_list,
    input_model=ReturnOptionsListInput,
)

return_request_update_tool = FunctionTool(
    name="return_request_update",
    description="Update a return request review decision on /returns (is_reviewed, responsible_party, reason_id, return_type_id, shipping_company_id, shipping_return_cost, settlement_amount, refund_amount, customer_notes, admin_notes). Internal merchant/admin tool only.",
    func=return_request_update,
    input_model=ReturnRequestUpdateInput,
)

return_contact_record_tool = FunctionTool(
    name="return_contact_record",
    description="Record a customer contact attempt (PHONE or WHATSAPP) inside a return request on /returns. Internal merchant/admin tool only.",
    func=return_contact_record,
    input_model=ReturnContactRecordInput,
)

return_courier_audit_tool = FunctionTool(
    name="return_courier_audit",
    description="Cross-check a return request or order across ReturnRequest, live Turbo tracking (receivedAmount, captain, attempts), carrier conversations, and customer WhatsApp/Messenger chat history to detect courier discrepancies.",
    func=return_courier_audit,
    input_model=ReturnCourierAuditInput,
    format_result=_format_return_courier_audit,
)

__all_tools__ = [
    return_requests_list_tool,
    return_request_get_tool,
    return_options_list_tool,
    return_request_update_tool,
    return_contact_record_tool,
    return_courier_audit_tool,
]
