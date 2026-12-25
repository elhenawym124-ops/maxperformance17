from __future__ import annotations

from typing import Any

from sqlalchemy import bindparam, text

from src.tools.repositories.base import BaseRepository
from src.tools.definitions._helpers import period_date_range, period_start_date


import json
import re
import unicodedata

# Arabic-Indic and extended Arabic-Indic digits to ASCII, so one phone number
# compares the same however the customer typed it.
AR_DIGIT_TABLE = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_EG_MOBILE = re.compile(r"^01[0125][0-9]{8}$")
_LABEL_EQUIV = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه"})


def _digits(value: Any) -> str:
    return "".join(
        ch for ch in str(value or "").translate(AR_DIGIT_TABLE) if ch.isascii() and ch.isdigit()
    )


def normalize_egyptian_mobile(value: Any) -> str | None:
    """Normalized Egyptian mobile (01xxxxxxxxx), or None when it is not one."""
    digits = _digits(value)
    if digits.startswith("20") and len(digits) == 12:
        digits = "0" + digits[2:]
    return digits if _EG_MOBILE.match(digits) else None


def _phone_key(value: Any) -> str:
    """Last 10 digits — one key for 010…, +20 10… and Arabic-Indic spellings."""
    return _digits(value)[-10:]


def _items_fingerprint(items: list[dict[str, Any]]) -> tuple:
    """Order-independent basket key: (product, variant, quantity) per line."""

    def label(value: Any) -> str:
        stripped = str(value or "").translate(_LABEL_EQUIV)
        clean = "".join(ch for ch in stripped if ch != "ـ" and not unicodedata.combining(ch))
        return " ".join(clean.casefold().split())

    return tuple(sorted(
        (label(i.get("product_name")), label(i.get("variant")), int(i.get("quantity") or 0))
        for i in items
    ))


CARRIER_LABELS: dict[str, str] = {
    "QP_EXPRESS": "كيو بي إكسبريس (QP Express)",
    "QPEXPRESS": "كيو بي إكسبريس (QP Express)",
    "TURBO": "تربو للشحن (Turbo)",
    "BOSTA": "بوستا (Bosta)",
    "BOSTA_DEMO": "بوستا (Bosta)",
    "MYLERZ": "مايلرز (Mylerz)",
    "MYLERZ_DEMO": "مايلرز (Mylerz)",
    "ARAMEX": "أرامكس (Aramex)",
    "ARAMEX_DEMO": "أرامكس (Aramex)",
    "MANUAL": "توصيل داخلي / مندوب خاص",
}


def _carrier_display_name(
    carrier_code: str | None,
    company_name: str | None = None,
    courier_name: str | None = None,
) -> str:
    if company_name and str(company_name).strip():
        clean_name = str(company_name).strip()
        if clean_name.upper() in CARRIER_LABELS:
            return CARRIER_LABELS[clean_name.upper()]
        return clean_name
    code = str(carrier_code or "").strip().upper()
    if code == "MANUAL" and courier_name:
        return f"مندوب توصيل ({courier_name})"
    if code in CARRIER_LABELS:
        return CARRIER_LABELS[code]
    return code or ""


def _parse_json_safe(raw: Any) -> dict[str, Any]:
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def _extract_shipping_info(
    order_row: dict[str, Any],
    shipments_rows: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Resolve canonical shipping company, tracking number, and shipment details from all sources."""
    meta = _parse_json_safe(order_row.get("metadata"))
    qp_meta = meta.get("qpExpress") if isinstance(meta.get("qpExpress"), dict) else {}
    qp_raw = qp_meta.get("raw") if isinstance(qp_meta.get("raw"), dict) else {}

    shipments_list: list[dict[str, Any]] = []
    seen_Input_keys: set[str] = set()

    for s in shipments_rows or []:
        c_type = str(s.get("carrierType") or s.get("providerKey") or "").strip().upper()
        c_name = _carrier_display_name(
            c_type,
            s.get("shippingCompanyName"),
            s.get("courierName"),
        )
        t_num = str(s.get("trackingNumber") or s.get("externalShipmentId") or "").strip()
        s_status = str(s.get("shipmentStatus") or s.get("status") or "").strip()
        s_date = str(s.get("shippedAt") or s.get("createdAt") or "").strip()
        key = f"{c_type}:{t_num}"
        seen_Input_keys.add(key)
        shipments_list.append({
            "shipmentId": str(s.get("id") or ""),
            "shippingCompany": c_name,
            "carrierCode": c_type,
            "trackingNumber": t_num,
            "status": s_status,
            "shippedAt": s_date,
            "courierName": str(s.get("courierName") or ""),
            "courierPhone": str(s.get("courierPhone") or ""),
            "cost": str(s.get("cost") or "") if s.get("cost") is not None else "",
        })

    # Check inline scalar subquery fields from get_recent_orders / get_orders_by_phone
    inline_carrier = str(order_row.get("shipmentCarrierType") or "").strip().upper()
    inline_company = str(order_row.get("shipmentCompanyName") or "").strip()
    inline_tracking = str(order_row.get("shipmentTrackingNumber") or "").strip()
    inline_status = str(order_row.get("shipmentStatus") or "").strip()
    inline_shipped_at = str(order_row.get("shipmentCreatedAt") or "").strip()
    if (inline_carrier or inline_company or inline_tracking) and f"{inline_carrier}:{inline_tracking}" not in seen_Input_keys:
        seen_Input_keys.add(f"{inline_carrier}:{inline_tracking}")
        shipments_list.append({
            "shipmentId": "",
            "shippingCompany": _carrier_display_name(inline_carrier, inline_company),
            "carrierCode": inline_carrier,
            "trackingNumber": inline_tracking,
            "status": inline_status,
            "shippedAt": inline_shipped_at,
            "courierName": "",
            "courierPhone": "",
            "cost": "",
        })

    # Check metadata (e.g. QP_EXPRESS / BOSTA stored in orders.metadata)
    meta_carrier = str(meta.get("shippingCarrier") or ("QP_EXPRESS" if qp_meta else "")).strip().upper()
    meta_tracking = str(
        meta.get("trackingNumber")
        or qp_meta.get("trackingNumber")
        or qp_meta.get("orderSerial")
        or qp_meta.get("serial")
        or ""
    ).strip()
    meta_shipped_at = str(qp_raw.get("order_date") or "").strip()
    if (meta_carrier or meta_tracking) and f"{meta_carrier}:{meta_tracking}" not in seen_Input_keys:
        seen_Input_keys.add(f"{meta_carrier}:{meta_tracking}")
        shipments_list.append({
            "shipmentId": str(qp_meta.get("serial") or ""),
            "shippingCompany": _carrier_display_name(meta_carrier),
            "carrierCode": meta_carrier,
            "trackingNumber": meta_tracking,
            "status": str(qp_meta.get("orderDeliveryStatus") or order_row.get("status") or ""),
            "shippedAt": meta_shipped_at,
            "courierName": "",
            "courierPhone": "",
            "cost": str(qp_meta.get("totalFees") or ""),
        })

    # Check Turbo columns on order
    turbo_tracking = str(order_row.get("turboTrackingNumber") or order_row.get("turboShipmentId") or "").strip()
    turbo_status = str(order_row.get("turboShipmentStatus") or "").strip()
    if turbo_tracking and f"TURBO:{turbo_tracking}" not in seen_Input_keys:
        seen_Input_keys.add(f"TURBO:{turbo_tracking}")
        shipments_list.append({
            "shipmentId": str(order_row.get("turboShipmentId") or ""),
            "shippingCompany": _carrier_display_name("TURBO"),
            "carrierCode": "TURBO",
            "trackingNumber": turbo_tracking,
            "status": turbo_status or str(order_row.get("status") or ""),
            "shippedAt": "",
            "courierName": str(order_row.get("turboCaptainName") or ""),
            "courierPhone": str(order_row.get("turboCaptainPhone") or ""),
            "cost": "",
        })

    primary = shipments_list[0] if shipments_list else {}
    shipping_company = primary.get("shippingCompany") or ""
    shipping_carrier = primary.get("carrierCode") or ""
    tracking_number = primary.get("trackingNumber") or ""
    shipment_status = primary.get("status") or turbo_status or ""
    shipped_at = primary.get("shippedAt") or meta_shipped_at or ""
    captain_name = str(order_row.get("turboCaptainName") or primary.get("courierName") or "").strip()
    captain_phone = str(order_row.get("turboCaptainPhone") or primary.get("courierPhone") or "").strip()
    branch_name = str(order_row.get("turboBranchName") or order_row.get("turboExpectedBranch") or "").strip()
    branch_phone = str(order_row.get("turboBranchPhone") or "").strip()
    delay_reason = str(order_row.get("turboDelayReason") or "").strip()
    return_reason = str(order_row.get("turboReturnReason") or "").strip()

    return {
        "shippingCompany": shipping_company,
        "shippingCarrier": shipping_carrier,
        "trackingNumber": tracking_number,
        "shipmentStatus": shipment_status,
        "shippedAt": shipped_at,
        "captainName": captain_name,
        "captainPhone": captain_phone,
        "branchName": branch_name,
        "branchPhone": branch_phone,
        "delayReason": delay_reason,
        "returnReason": return_reason,
        "shipments": shipments_list,
    }


class OrderRepository(BaseRepository):
    """Data access for orders, order items, and order statistics."""

    async def get_order(self, company_id: str, order_number: str) -> dict[str, Any] | None:
        clean_num = str(order_number or "").strip().lstrip("#").strip()
        if not clean_num:
            return None

        order_select_cols = """
            SELECT o.id, o."orderNumber", o.status, o."customStatusCode",
                   o."paymentStatus", o."paymentMethod",
                   o.total, o.subtotal, o.shipping, o.discount,
                   o."customerName", o."customerPhone", o."customerEmail",
                   o."createdAt", o."confirmedAt", o."updatedAt",
                   o."customerAddress", o."shippingAddress", o.city, o.governorate, o.notes,
                   o."customerId", o.metadata,
                   o."turboShipmentId", o."turboTrackingNumber", o."turboShipmentStatus",
                   o."turboCaptainName", o."turboCaptainPhone", o."turboBranchName",
                   o."turboBranchPhone", o."turboDelayReason", o."turboReturnReason",
                   o."turboExpectedBranch", o."turboLabelUrl",
                   o."isScheduled", o."scheduledDeliveryDate", o."scheduledNotes"
            FROM orders o
        """

        # 1. Direct match by orderNumber or turboTrackingNumber
        sql = text(f"""
            {order_select_cols}
            WHERE o."companyId" = :cid
              AND (o."orderNumber" = :onum OR o."turboTrackingNumber" = :onum OR o."turboShipmentId" = :onum)
            LIMIT 1
        """)
        result = await self._session.execute(sql, {"cid": company_id, "onum": clean_num})
        row = result.first()

        # 2. Match via shipments table trackingNumber / externalShipmentId
        if not row:
            ship_lookup_sql = text(f"""
                {order_select_cols}
                JOIN shipments s ON s."orderId" = o.id
                WHERE o."companyId" = :cid
                  AND (s."trackingNumber" = :onum OR s."externalShipmentId" = :onum)
                ORDER BY s."createdAt" DESC
                LIMIT 1
            """)
            res2 = await self._session.execute(ship_lookup_sql, {"cid": company_id, "onum": clean_num})
            row = res2.first()

        # 3. Match via metadata trackingNumber
        if not row:
            meta_lookup_sql = text(f"""
                {order_select_cols}
                WHERE o."companyId" = :cid
                  AND o.metadata IS NOT NULL
                  AND o.metadata LIKE :meta_pat
                ORDER BY o."createdAt" DESC
                LIMIT 1
            """)
            res3 = await self._session.execute(
                meta_lookup_sql,
                {"cid": company_id, "meta_pat": f'%"{clean_num}"%'},
            )
            row = res3.first()

        if row:
            order_dict = dict(row._mapping)
            shipments_sql = text("""
                SELECT s.id, s."carrierType", s.status AS "shipmentStatus",
                       s."trackingNumber", s."externalShipmentId", s."labelUrl",
                       s.cost, s."deliveryNotes", s.metadata AS "shipmentMetadata",
                       s."createdAt" AS "shippedAt", s."updatedAt" AS "shipmentUpdatedAt",
                       sc.name AS "shippingCompanyName", sc."providerKey", sc.slug AS "shippingCompanySlug",
                       c.name AS "courierName", c.phone AS "courierPhone"
                FROM shipments s
                LEFT JOIN shipping_companies sc ON sc.id = s."shippingCompanyId"
                LEFT JOIN couriers c ON c.id = s."courierId"
                WHERE s."orderId" = :oid AND s."companyId" = :cid
                ORDER BY s."createdAt" DESC
            """)
            s_rows = await self._session.execute(shipments_sql, {"oid": order_dict["id"], "cid": company_id})
            shipments_list = [dict(r._mapping) for r in s_rows]
            order_dict.update(_extract_shipping_info(order_dict, shipments_list))
            return order_dict

        # 4. Fallback to guest_orders
        guest_sql = text("""
            SELECT g.id, g."orderNumber", g.status, 'PENDING' AS "paymentStatus",
                   g."paymentMethod", g.total, g."shippingCost" AS shipping,
                   g."discountAmount" AS discount,
                   g."guestName" AS "customerName", g."guestPhone" AS "customerPhone",
                   g."guestEmail" AS "customerEmail", g.items AS "guestItems",
                   g."createdAt", g."confirmationNotifiedAt" AS "confirmedAt", g."updatedAt",
                   g."shippingAddress" AS "customerAddress", g."shippingAddress",
                   '' AS city, '' AS governorate, g.notes, g.metadata,
                   g."turboShipmentId", g."turboTrackingNumber", g."turboShipmentStatus",
                   g."turboCaptainName", g."turboCaptainPhone", g."turboBranchName",
                   g."turboBranchPhone", g."turboDelayReason", g."turboReturnReason",
                   g."turboExpectedBranch", g."turboLabelUrl"
            FROM guest_orders g
            WHERE g."companyId" = :cid
              AND (g."orderNumber" = :onum OR g."turboTrackingNumber" = :onum OR g."turboShipmentId" = :onum)
            LIMIT 1
        """)
        g_res = await self._session.execute(guest_sql, {"cid": company_id, "onum": clean_num})
        g_row = g_res.first()
        if g_row:
            g_dict = dict(g_row._mapping)
            g_dict.update(_extract_shipping_info(g_dict, []))
            return g_dict

        return None

    async def get_order_items(self, order_id: str) -> list[dict[str, Any]]:
        sql = text("""
            SELECT oi."productName" AS name, oi.quantity AS qty, oi.price,
                   oi."productColor", oi."productSize", oi."productSku"
            FROM order_items oi
            WHERE oi."orderId" = :oid
        """)
        rows = await self._session.execute(sql, {"oid": order_id})
        return [dict(r._mapping) for r in rows]

    async def get_orders_by_phone(
        self,
        company_id: str,
        phone: str,
        limit: int = 10,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        """Find orders for a customer by phone number.

        Matches customerPhone (regular orders) and guestPhone (storefront
        guest orders). Phone matching ignores +20/00/0 national-prefix
        differences so '01012345678' finds '+201012345678'.
        """
        clean_phone = str(phone).strip()
        if not clean_phone:
            return []

        digits = "".join(ch for ch in clean_phone if ch.isdigit())
        patterns = []
        if digits:
            patterns.append(f"%{digits}%")
        if digits.startswith("20"):
            patterns.append(f"%{digits[2:]}%")
        if digits.startswith("0"):
            patterns.append(f"%20{digits[1:]}%")
        if not patterns:
            patterns.append(f"%{clean_phone}%")

        status_where = ""
        guest_status_where = ""
        params: dict[str, Any] = {
            "cid": company_id,
            "lim": max(1, min(limit, 50)),
        }
        if status:
            status_where = 'AND o.status = :status'
            guest_status_where = 'AND g.status = :status'
            params["status"] = str(status).upper()

        # Compare digits only: stored phones are often formatted ("0106 042 9666"),
        # so a plain LIKE '%01060429666%' misses the order entirely.
        phone_digits = r"""regexp_replace(COALESCE(o."customerPhone", ''), '\D', '', 'g')"""
        phone_or = " OR ".join([f'{phone_digits} LIKE :p{i}' for i in range(len(patterns))])
        for i, p in enumerate(patterns):
            params[f"p{i}"] = p

        sql = text(f"""
            SELECT o.id, o."orderNumber", o.status, o."customStatusCode", o."paymentStatus", o.total,
                   o."customerName", o."customerPhone", o."createdAt",
                   o."turboTrackingNumber", o."turboShipmentStatus", o.metadata,
                   (SELECT sc.name FROM shipments s LEFT JOIN shipping_companies sc ON sc.id = s."shippingCompanyId" WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentCompanyName",
                   (SELECT s."carrierType" FROM shipments s WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentCarrierType",
                   (SELECT s."trackingNumber" FROM shipments s WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentTrackingNumber",
                   (SELECT s.status FROM shipments s WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentStatus",
                   (SELECT s."createdAt" FROM shipments s WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentCreatedAt"
            FROM orders o
            WHERE o."companyId" = :cid
              AND ({phone_or})
              {status_where}
            ORDER BY o."createdAt" DESC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, params)
        regular = []
        for r in rows:
            d = dict(r._mapping)
            d.update(_extract_shipping_info(d))
            regular.append(d)

        guest_phone_digits = r"""regexp_replace(COALESCE(g."guestPhone", ''), '\D', '', 'g')"""
        guest_phone_or = " OR ".join([f'{guest_phone_digits} LIKE :g{i}' for i in range(len(patterns))])
        guest_params: dict[str, Any] = {"cid": company_id, "lim": max(1, min(limit, 50))}
        if status:
            guest_params["status"] = str(status).upper()
        for i, p in enumerate(patterns):
            guest_params[f"g{i}"] = p

        guest_sql = text(f"""
            SELECT g.id, g."orderNumber", g.status, g.total,
                   g."guestName" AS "customerName", g."guestPhone" AS "customerPhone",
                   g."createdAt", g."turboTrackingNumber", g."turboShipmentStatus", g.metadata
            FROM guest_orders g
            WHERE g."companyId" = :cid
              AND ({guest_phone_or})
              {guest_status_where}
            ORDER BY g."createdAt" DESC
            LIMIT :lim
        """)
        guest_rows = await self._session.execute(guest_sql, guest_params)
        guest = []
        for r in guest_rows:
            d = dict(r._mapping)
            d.update(_extract_shipping_info(d))
            guest.append(d)

        merged = regular + guest
        merged.sort(key=lambda o: o.get("createdAt") or "", reverse=True)
        return merged[:limit]

    async def get_order_summary(self, company_id: str, period: str = "today") -> dict[str, Any]:
        start_date, end_date = period_date_range(period)
        where_clauses = ['"companyId" = :cid', '"createdAt" >= :start']
        params: dict[str, Any] = {"cid": company_id, "start": start_date}
        if end_date:
            where_clauses.append('"createdAt" < :end')
            params["end"] = end_date
        where_sql = " AND ".join(where_clauses)

        sql = text(f"""
            SELECT
              COUNT(*)::int AS total_orders,
              COALESCE(SUM(total) FILTER (WHERE status = 'DELIVERED' OR "paymentStatus" = 'COMPLETED'), 0) AS paid_revenue,
              COUNT(*) FILTER (WHERE status = 'DELIVERED' OR "paymentStatus" = 'COMPLETED')::int AS paid_count,
              COALESCE(AVG(total) FILTER (WHERE status = 'DELIVERED' OR "paymentStatus" = 'COMPLETED'), 0) AS avg_value
            FROM orders
            WHERE {where_sql}
        """)
        row = await self._session.execute(sql, params)
        first = row.first()
        agg = dict(first._mapping) if first else {}

        status_sql = text(f"""
            SELECT status, COUNT(*)::int AS cnt
            FROM orders
            WHERE {where_sql}
            GROUP BY status
        """)
        status_rows = await self._session.execute(status_sql, params)
        by_status = {r.status.lower() if r.status else "unknown": r.cnt for r in status_rows}

        # Query guest_carts for incomplete orders in the exact same period
        incomplete_count = 0
        incomplete_value = 0.0
        try:
            cart_where = ['"companyId" = :cid', 'COALESCE("checkoutUpdatedAt", "createdAt") >= :start']
            cart_params: dict[str, Any] = {"cid": company_id, "start": start_date}
            if end_date:
                cart_where.append('COALESCE("checkoutUpdatedAt", "createdAt") < :end')
                cart_params["end"] = end_date
            cart_where.append('"checkoutData" IS NOT NULL')

            cart_sql = text(f"""
                SELECT
                  COUNT(*)::int AS cnt,
                  COALESCE(SUM(total), 0)::float AS val
                FROM guest_carts
                WHERE {" AND ".join(cart_where)}
            """)
            c_row = await self._session.execute(cart_sql, cart_params)
            c_first = c_row.first()
            if c_first:
                c_mapping = dict(c_first._mapping) if hasattr(c_first, "_mapping") else {}
                incomplete_count = int(c_mapping.get("cnt", 0) or 0)
                incomplete_value = float(c_mapping.get("val", 0.0) or 0.0)
        except Exception:
            incomplete_count = 0
            incomplete_value = 0.0

        if incomplete_count > 0 or "incomplete" not in by_status:
            by_status["incomplete"] = incomplete_count
            by_status["lost"] = incomplete_count
            by_status["متروك"] = incomplete_count

        total_orders = agg.get("total_orders", 0)
        return {
            "period": period,
            "totalOrders": total_orders,
            "paidRevenue": str(agg.get("paid_revenue", 0)),
            "paidOrdersCount": agg.get("paid_count", 0),
            "avgOrderValue": str(agg.get("avg_value", 0)),
            "byStatus": by_status,
            "incompleteOrdersCount": incomplete_count,
            "incompleteOrdersValue": str(round(incomplete_value, 2)),
            "totalWithIncomplete": total_orders + incomplete_count,
        }

    async def get_recent_orders(
        self,
        company_id: str,
        limit: int = 25,
        status: str | None = None,
        period: str | None = None,
        date: str | None = None,
    ) -> list[dict[str, Any]]:
        from datetime import datetime, timedelta

        start_date: datetime | None = None
        end_date: datetime | None = None

        raw_date = (date or "").strip()
        raw_period = (period or "").strip().lower()

        if raw_date:
            if raw_date.lower() == "yesterday":
                start_date, end_date = period_date_range("yesterday")
            elif raw_date.lower() == "today":
                start_date, end_date = period_date_range("today")
            else:
                try:
                    dt = datetime.strptime(raw_date, "%Y-%m-%d")
                    start_date = dt.replace(hour=0, minute=0, second=0, microsecond=0)
                    end_date = start_date + timedelta(days=1)
                except Exception:
                    start_date, end_date = period_date_range(raw_date)
        elif raw_period:
            start_date, end_date = period_date_range(raw_period)

        params: dict[str, Any] = {"cid": company_id, "lim": max(1, min(limit, 100))}
        if start_date:
            params["start"] = start_date
        if end_date:
            params["end"] = end_date

        order_conditions = ['o."companyId" = :cid']
        guest_conditions = ['g."companyId" = :cid']

        is_confirmed_query = False
        is_incomplete_query = False
        if status:
            st = status.strip().upper()
            if st == "CONFIRMED":
                is_confirmed_query = True
                order_conditions.append('(o.status = \'CONFIRMED\' OR o."confirmedAt" IS NOT NULL)')
                guest_conditions.append('(UPPER(g.status) = \'CONFIRMED\' OR g."confirmationNotifiedAt" IS NOT NULL)')
            elif st in ("INCOMPLETE", "LOST", "ABANDONED", "متروك", "غير مكتمل", "سلات_غير_مكتملة"):
                is_incomplete_query = True
                order_conditions.append('1=0')
                guest_conditions.append('1=0')
            else:
                params["status"] = st
                order_conditions.append('o.status = :status')
                guest_conditions.append('UPPER(g.status) = :status')

        if start_date:
            if is_confirmed_query:
                if end_date:
                    order_conditions.append(
                        '((o."confirmedAt" >= :start AND o."confirmedAt" < :end) '
                        'OR (o."createdAt" >= :start AND o."createdAt" < :end))'
                    )
                    guest_conditions.append(
                        '((g."confirmationNotifiedAt" >= :start AND g."confirmationNotifiedAt" < :end) '
                        'OR (g."createdAt" >= :start AND g."createdAt" < :end))'
                    )
                else:
                    order_conditions.append('(o."confirmedAt" >= :start OR o."createdAt" >= :start)')
                    guest_conditions.append('(g."confirmationNotifiedAt" >= :start OR g."createdAt" >= :start)')
            else:
                if end_date:
                    order_conditions.append('(o."createdAt" >= :start AND o."createdAt" < :end)')
                    guest_conditions.append('(g."createdAt" >= :start AND g."createdAt" < :end)')
                else:
                    order_conditions.append('o."createdAt" >= :start')
                    guest_conditions.append('g."createdAt" >= :start')

        where_orders = " AND ".join(order_conditions)
        order_sql = text(f"""
            SELECT o.id, o."orderNumber", o."customerName", o."customerPhone",
                   o.status, o."customStatusCode", o."paymentStatus", o.total, o."createdAt" AS date,
                   o."confirmedAt", o.city, o.governorate,
                   o."turboTrackingNumber", o."turboShipmentStatus", o.metadata,
                   (SELECT sc.name FROM shipments s LEFT JOIN shipping_companies sc ON sc.id = s."shippingCompanyId" WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentCompanyName",
                   (SELECT s."carrierType" FROM shipments s WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentCarrierType",
                   (SELECT s."trackingNumber" FROM shipments s WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentTrackingNumber",
                   (SELECT s.status FROM shipments s WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentStatus",
                   (SELECT s."createdAt" FROM shipments s WHERE s."orderId" = o.id ORDER BY s."createdAt" DESC LIMIT 1) AS "shipmentCreatedAt"
            FROM orders o
            WHERE {where_orders}
            ORDER BY COALESCE(o."confirmedAt", o."createdAt") DESC
            LIMIT :lim
        """)
        rows = await self._session.execute(order_sql, params)
        regular = []
        for r in rows:
            row_dict = dict(r._mapping)
            ship_info = _extract_shipping_info(row_dict)
            regular.append({
                "orderNumber": r.orderNumber,
                "customerName": r.customerName or "",
                "phone": r.customerPhone or "",
                "status": r.status or "",
                "customStatusCode": getattr(r, "customStatusCode", "") or "",
                "paymentStatus": r.paymentStatus or "",
                "total": str(r.total or 0),
                "date": str(r.date or ""),
                "confirmedAt": str(r.confirmedAt or "") if getattr(r, "confirmedAt", None) else "",
                "city": r.city or "",
                "governorate": r.governorate or "",
                "shippingCompany": ship_info["shippingCompany"],
                "shippingCarrier": ship_info["shippingCarrier"],
                "trackingNumber": ship_info["trackingNumber"],
                "shipmentStatus": ship_info["shipmentStatus"],
            })

        where_guest = " AND ".join(guest_conditions)
        guest_sql = text(f"""
            SELECT g.id, g."orderNumber", g."guestName" AS "customerName", g."guestPhone" AS "customerPhone",
                   g.status, 'PENDING' AS "paymentStatus", g.total, g."createdAt" AS date,
                   g."confirmationNotifiedAt" AS "confirmedAt", '' AS city, '' AS governorate,
                   g."turboTrackingNumber", g."turboShipmentStatus", g.metadata
            FROM guest_orders g
            WHERE {where_guest}
            ORDER BY COALESCE(g."confirmationNotifiedAt", g."createdAt") DESC
            LIMIT :lim
        """)
        try:
            g_rows = await self._session.execute(guest_sql, params)
            guest = []
            for r in g_rows:
                row_dict = dict(r._mapping)
                ship_info = _extract_shipping_info(row_dict)
                guest.append({
                    "orderNumber": r.orderNumber,
                    "customerName": r.customerName or "",
                    "phone": r.customerPhone or "",
                    "status": r.status or "",
                    "customStatusCode": "",
                    "paymentStatus": r.paymentStatus or "",
                    "total": str(r.total or 0),
                    "date": str(r.date or ""),
                    "confirmedAt": str(r.confirmedAt or "") if getattr(r, "confirmedAt", None) else "",
                    "city": "",
                    "governorate": "",
                    "shippingCompany": ship_info["shippingCompany"],
                    "shippingCarrier": ship_info["shippingCarrier"],
                    "trackingNumber": ship_info["trackingNumber"],
                    "shipmentStatus": ship_info["shipmentStatus"],
                })
        except Exception:
            guest = []

        incomplete_carts = []
        if is_incomplete_query:
            cart_conditions = ['gc."companyId" = :cid', 'gc."checkoutData" IS NOT NULL']
            cart_params: dict[str, Any] = {"cid": company_id, "lim": max(1, min(limit, 100))}
            if start_date:
                cart_params["start"] = start_date
                if end_date:
                    cart_params["end"] = end_date
                    cart_conditions.append('COALESCE(gc."checkoutUpdatedAt", gc."createdAt") >= :start AND COALESCE(gc."checkoutUpdatedAt", gc."createdAt") < :end')
                else:
                    cart_conditions.append('COALESCE(gc."checkoutUpdatedAt", gc."createdAt") >= :start')

            cart_sql = text(f"""
                SELECT gc.id, gc."cartId", gc.total, gc."checkoutData",
                       COALESCE(gc."checkoutUpdatedAt", gc."createdAt") AS date
                FROM guest_carts gc
                WHERE {" AND ".join(cart_conditions)}
                ORDER BY COALESCE(gc."checkoutUpdatedAt", gc."createdAt") DESC
                LIMIT :lim
            """)
            try:
                c_rows = await self._session.execute(cart_sql, cart_params)
                for r in c_rows:
                    import json
                    parsed_checkout = {}
                    if getattr(r, "checkoutData", None):
                        try:
                            parsed_checkout = json.loads(r.checkoutData) if isinstance(r.checkoutData, str) else (r.checkoutData or {})
                        except Exception:
                            parsed_checkout = {}

                    c_name = parsed_checkout.get("fullName") or parsed_checkout.get("name") or "عميل سلة غير مكتملة"
                    c_phone = parsed_checkout.get("phone") or ""
                    c_city = parsed_checkout.get("city") or ""
                    c_gov = parsed_checkout.get("governorate") or parsed_checkout.get("state") or ""

                    incomplete_carts.append({
                        "orderNumber": f"CART-{str(getattr(r, 'cartId', None) or r.id)[-6:]}",
                        "customerName": c_name,
                        "phone": c_phone,
                        "status": "INCOMPLETE",
                        "customStatusCode": "",
                        "paymentStatus": "UNPAID",
                        "total": str(r.total or 0),
                        "date": str(r.date or ""),
                        "confirmedAt": "",
                        "city": c_city,
                        "governorate": c_gov,
                        "shippingCompany": "",
                        "shippingCarrier": "",
                        "trackingNumber": "",
                        "shipmentStatus": "CART_ABANDONED",
                    })
            except Exception:
                incomplete_carts = []

        merged = regular + guest + incomplete_carts
        merged.sort(key=lambda o: o.get("confirmedAt") or o.get("date") or "", reverse=True)

        total_matching = len(merged)
        if is_incomplete_query:
            try:
                cnt_row = await self._session.execute(text(f"SELECT COUNT(*)::int AS cnt FROM guest_carts gc WHERE {' AND '.join(cart_conditions)}"), cart_params)
                first_c = cnt_row.first()
                if first_c and first_c.cnt is not None:
                    total_matching = int(first_c.cnt)
            except Exception:
                total_matching = len(merged)
        else:
            try:
                cnt_row = await self._session.execute(text(f"SELECT COUNT(*)::int AS cnt FROM orders o WHERE {where_orders}"), params)
                first_c = cnt_row.first()
                if first_c and first_c.cnt is not None:
                    total_matching = int(first_c.cnt)
            except Exception:
                pass

        self.last_total_matching = total_matching
        return merged[:limit]

    async def get_recent_orders_with_count(
        self,
        company_id: str,
        limit: int = 25,
        status: str | None = None,
        period: str | None = None,
        date: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        orders = await self.get_recent_orders(
            company_id=company_id,
            limit=limit,
            status=status,
            period=period,
            date=date,
        )
        return orders, getattr(self, "last_total_matching", len(orders))

    async def cancel_order(
        self,
        company_id: str,
        order_number: str,
        customer_phone: str | None = None,
    ) -> dict[str, Any]:
        """Cancel a pre-shipment, unpaid order within the owner's guardrails.

        Authority model (owner decision 2026-12-03):
        - ownership: the caller must pass the phone from the conversation
        - status: only before the carrier takes the parcel
        - payment: nothing collected (COD pending); paid orders need finance
        - value: capped (AGENT_CANCEL_MAX_TOTAL_EGP, default 1500)
        - rate: capped per day (AGENT_CANCEL_DAILY_LIMIT, default 5)
        Every block returns a machine-readable reason so the agent escalates
        instead of guessing, and every success writes an activity log row.
        """
        import json
        import os

        row = await self._session.execute(text("""
            SELECT id, status, total, "paymentStatus", "customerPhone", "trackingNumber", "turboTrackingNumber"
            FROM orders
            WHERE "companyId" = :cid AND "orderNumber" = :onum
            LIMIT 1
        """), {"cid": company_id, "onum": order_number})
        order = row.first()
        if not order:
            return {"success": False, "error": f"Order {order_number} not found"}

        # Load per-company currency & cancellation policy overrides (falls back cleanly to server defaults)
        company_currency = "EGP"
        company_cancel_max: float | None = None
        company_daily_limit: int | None = None
        try:
            comp_row = await self._session.execute(text("""
                SELECT currency, settings FROM companies WHERE id = :cid LIMIT 1
            """), {"cid": company_id})
            comp = comp_row.first()
            if comp is not None:
                if getattr(comp, "currency", None):
                    company_currency = str(comp.currency).strip().upper() or "EGP"
                raw_settings = getattr(comp, "settings", None)
                parsed_settings = (
                    raw_settings if isinstance(raw_settings, dict)
                    else (json.loads(raw_settings) if isinstance(raw_settings, str) and raw_settings.strip() else {})
                )
                if isinstance(parsed_settings, dict):
                    for section_key in ("support_agent", "shipping_agent_threads"):
                        sec = parsed_settings.get(section_key)
                        if not isinstance(sec, dict):
                            continue
                        if company_cancel_max is None and sec.get("cancelMaxTotal") is not None:
                            try:
                                company_cancel_max = float(sec["cancelMaxTotal"])
                            except (TypeError, ValueError):
                                pass
                        if company_daily_limit is None and sec.get("cancelDailyLimit") is not None:
                            try:
                                company_daily_limit = int(sec["cancelDailyLimit"])
                            except (TypeError, ValueError):
                                pass
        except Exception:
            pass

        currency_labels = {
            "EGP": "ج",
            "SAR": "ر.س",
            "AED": "د.إ",
            "KWD": "د.ك",
            "QAR": "ر.ق",
            "BHD": "د.ب",
            "OMR": "ر.ع",
            "JOD": "د.أ",
            "USD": "$",
            "EUR": "€",
        }
        currency_label = currency_labels.get(company_currency, company_currency)

        status = str(order.status or "").upper()

        # 1) Ownership — never cancel someone else's order.
        if customer_phone:
            supplied = "".join(ch for ch in str(customer_phone) if ch.isdigit())
            stored = "".join(ch for ch in str(order.customerPhone or "") if ch.isdigit())
            if supplied and stored and not (supplied[-10:] == stored[-10:]):
                return {
                    "success": False,
                    "blockedReason": "PHONE_MISMATCH",
                    "orderNumber": order_number,
                    "error": "رقم الموبايل مش مطابق لصاحب الأوردر — الإلغاء مرفوض.",
                }

        # 2) Status
        if status in {"CANCELLED", "CANCELED"}:
            return {
                "success": False,
                "alreadyCancelled": True,
                "orderNumber": order_number,
                "error": "الأوردر ملغي بالفعل.",
            }
        if status in {"DELIVERED", "RETURNED", "REFUNDED", "EXCHANGED", "LOST"}:
            return {
                "success": False,
                "blockedReason": "FINAL_STATE",
                "orderNumber": order_number,
                "status": status,
                "error": "الأوردر وصل لمرحلة نهائية (تسليم/مرتجع) — الإلغاء مش متاح؛ لازم يتابع مع فريق العمليات وشركة الشحن.",
            }

        # 3) Payment — collected money is a finance decision, not a support one.
        payment_status = str(order.paymentStatus or "").upper()
        if payment_status in {"PAID", "PARTIALLY_PAID", "REFUNDED", "PARTIALLY_REFUNDED"}:
            return {
                "success": False,
                "blockedReason": "PAYMENT_COLLECTED",
                "orderNumber": order_number,
                "paymentStatus": payment_status,
                "error": "الأوردر مدفوع/محصّل — الإلغاء بيحتاج استرداد مالي من الفريق المالي.",
            }

        # 4) Value cap (per-company setting → server env → 1500 default; 0 = disabled)
        if company_cancel_max is not None:
            max_total = company_cancel_max
        else:
            try:
                max_total = float(os.environ.get("AGENT_CANCEL_MAX_TOTAL_EGP", "1500"))
            except ValueError:
                max_total = 1500.0
        order_total = float(order.total or 0)
        if company_cancel_max is not None and company_cancel_max <= 0:
            return {
                "success": False,
                "blockedReason": "VALUE_LIMIT",
                "orderNumber": order_number,
                "total": order_total,
                "limit": 0.0,
                "currency": company_currency,
                "error": "الإلغاء التلقائي للأوردرات معطّل في إعدادات المتجر — بيحتاج موافقة التاجر.",
            }
        if max_total > 0 and order_total > max_total:
            return {
                "success": False,
                "blockedReason": "VALUE_LIMIT",
                "orderNumber": order_number,
                "total": order_total,
                "limit": max_total,
                "currency": company_currency,
                "error": f"قيمة الأوردر ({order_total:.0f} {currency_label}) أكبر من حد الإلغاء التلقائي ({max_total:.0f} {currency_label}) — بيحتاج موافقة التاجر.",
            }

        # 5) Daily cap for agent-initiated cancellations (per-company setting → server env → 5 default; 0 = disabled)
        if company_daily_limit is not None:
            daily_limit = company_daily_limit
        else:
            try:
                daily_limit = int(os.environ.get("AGENT_CANCEL_DAILY_LIMIT", "5"))
            except ValueError:
                daily_limit = 5
        if company_daily_limit is not None and company_daily_limit <= 0:
            return {
                "success": False,
                "blockedReason": "DAILY_LIMIT",
                "orderNumber": order_number,
                "limit": 0,
                "error": "الإلغاء التلقائي للأوردرات معطّل في إعدادات المتجر — لازم مراجعة بشرية.",
            }
        if daily_limit > 0:
            count_row = await self._session.execute(text("""
                SELECT COUNT(*)::int AS n FROM activity_logs
                WHERE "companyId" = :cid
                  AND action = 'ORDER_CANCELLED_BY_AGENT'
                  AND "createdAt" >= date_trunc('day', NOW())
            """), {"cid": company_id})
            today_count = int(count_row.scalar_one_or_none() or 0)
            if today_count >= daily_limit:
                return {
                    "success": False,
                    "blockedReason": "DAILY_LIMIT",
                    "orderNumber": order_number,
                    "limit": daily_limit,
                    "error": f"تم الوصول للحد اليومي ({daily_limit}) لإلغاء الأوردرات من الوكيل — لازم مراجعة بشرية.",
                }

        # 6) Not handed to any carrier (Turbo, Bosta, Mega, QP, Hashtag, LG, etc.)
        shipment_row = await self._session.execute(text("""
            SELECT "trackingNumber", status FROM shipments
            WHERE "orderId" = :oid
            ORDER BY "createdAt" DESC LIMIT 1
        """), {"oid": order.id})
        shipment = shipment_row.first()
        tracking = (
            getattr(order, "trackingNumber", None)
            or getattr(order, "turboTrackingNumber", None)
            or (shipment.trackingNumber if shipment else "")
            or ""
        ).strip()
        carrier_status = str((shipment.status if shipment else "") or "").lower()
        if tracking or carrier_status in {
            "turbo_sent", "picked_up", "in_transit", "out_for_delivery", "shipped", "with_courier",
        }:
            return {
                "success": False,
                "blockedReason": "ALREADY_SHIPPED",
                "orderNumber": order_number,
                "status": status,
                "trackingNumber": tracking,
                "error": (
                    f"الأوردر اتسلّم لشركة الشحن (بوليصة {tracking or 'غير متاحة'}) — الإلغاء من المنصة مش متاح. "
                    "المطلوب تصعيد لفريق العمليات للتنسيق مع الشركة."
                ),
            }

        await self._session.execute(text("""
            UPDATE orders SET status = 'CANCELLED', "updatedAt" = NOW()
            WHERE id = :oid
        """), {"oid": order.id})

        # 7) Audit trail (best-effort, never blocks the cancellation)
        try:
            await self._session.execute(text("""
                INSERT INTO activity_logs (id, "companyId", category, action, description,
                                           "targetType", "targetId", "targetName", metadata,
                                           severity, "isSuccess", "createdAt", "updatedAt")
                VALUES (gen_random_uuid()::text, :cid, 'ORDERS', 'ORDER_CANCELLED_BY_AGENT',
                        :desc, 'ORDER', :oid, :onum, :meta, 'HIGH', true, NOW(), NOW())
            """), {
                "cid": company_id,
                "desc": f"AI agent cancelled order {order_number} (total {order_total:.2f} {company_currency})",
                "oid": order.id,
                "onum": order_number,
                "meta": f'{{"orderNumber":"{order_number}","total":{order_total:.2f},"currency":"{company_currency}","channel":"agent"}}',
            })
        except Exception:
            pass

        await self._session.commit()
        return {
            "success": True,
            "orderNumber": order_number,
            "newStatus": "CANCELLED",
            "total": order_total,
        }

    async def create_order(self, company_id: str, order_data: dict[str, Any]) -> dict[str, Any]:
        import uuid
        order_id = str(uuid.uuid4())

        # Transaction-scoped advisory lock prevents duplicate order numbers during parallel agent creation
        await self._session.execute(
            text("SELECT pg_advisory_xact_lock(hashtext('order_seq:' || :cid))"),
            {"cid": company_id}
        )

        # Use regex filter to skip non-integer orderNumbers like "ORD-000862-984"
        num_row = await self._session.execute(text("""
            SELECT COALESCE(MAX(CASE WHEN "orderNumber" ~ '^[0-9]+$' THEN CAST("orderNumber" AS integer) ELSE 0 END), 0) + 1 AS next_num
            FROM orders WHERE "companyId" = :cid
        """), {"cid": company_id})
        _first = num_row.first()
        next_num = _first.next_num if _first else 1

        total = order_data.get("total") or 0
        product_name = order_data.get("productName") or ""
        qty = order_data.get("quantity", 1)
        customer_phone = order_data.get("customerPhone") or ""
        customer_name = order_data.get("customerName") or ""
        address = (order_data.get("address") or "").strip()
        city = (order_data.get("city") or "").strip()
        governorate = (order_data.get("governorate") or "").strip()
        shipping_amount = order_data.get("shippingAmount") or 0.0

        # Construct granular full shipping address
        address_parts = [p for p in [address, city, governorate] if p]
        full_shipping_address = " - ".join(address_parts) if address_parts else None

        # Find or create customer so we can satisfy the NOT NULL customerId FK
        customer_id = None
        if customer_phone:
            cust_row = await self._session.execute(text("""
                SELECT id FROM customers
                WHERE "companyId" = :cid AND phone = :phone
                LIMIT 1
            """), {"cid": company_id, "phone": customer_phone})
            cust = cust_row.first()
            if cust:
                customer_id = cust.id
            else:
                customer_id = str(uuid.uuid4())
                name_parts = (customer_name or "").strip().split(" ", 1)
                first_name = name_parts[0] if name_parts[0] else "عميل"
                last_name = name_parts[1] if len(name_parts) > 1 else ""
                try:
                    await self._session.execute(text("""
                        INSERT INTO customers (id, "firstName", "lastName", phone, status, "companyId", "createdAt", "updatedAt")
                        VALUES (:id, :fname, :lname, :phone, 'ACTIVE', :cid, NOW(), NOW())
                    """), {
                        "id": customer_id,
                        "fname": first_name,
                        "lname": last_name,
                        "phone": customer_phone,
                        "cid": company_id,
                    })
                except Exception:
                    cust_retry = await self._session.execute(text("""
                        SELECT id FROM customers
                        WHERE "companyId" = :cid AND phone = :phone
                        LIMIT 1
                    """), {"cid": company_id, "phone": customer_phone})
                    matched = cust_retry.first()
                    if matched:
                        customer_id = matched.id

        await self._session.execute(text("""
            INSERT INTO orders (id, "orderNumber", "customerId", "customerName", "customerPhone",
                               "shippingAddress", "customerAddress", city, governorate, shipping,
                               total, subtotal, status, "paymentStatus",
                               notes, "companyId", "createdAt", "updatedAt")
            VALUES (:id, :onum, :cust_id, :cname, :cphone,
                    :saddr, :caddr, :city, :gov, :shipping,
                    :total, :subtotal, 'PENDING', 'PENDING',
                    :notes, :cid, NOW(), NOW())
        """), {
            "id": order_id,
            "onum": str(next_num),
            "cust_id": customer_id,
            "cname": customer_name,
            "cphone": customer_phone,
            "saddr": full_shipping_address,
            "caddr": full_shipping_address,
            "city": city or None,
            "gov": governorate or None,
            "shipping": shipping_amount,
            "total": total,
            "subtotal": total,
            "notes": order_data.get("notes") or "",
            "cid": company_id,
        })

        product_id = order_data.get("productId") or None
        variant_id = order_data.get("variantId") or None
        product_color = order_data.get("productColor") or None
        product_size = str(order_data.get("productSize")) if order_data.get("productSize") is not None else None
        product_sku = order_data.get("productSku") or order_data.get("sku") or None

        if not product_id and product_name:
            prod_row = await self._session.execute(text("""
                SELECT id, sku FROM products
                WHERE "companyId" = :cid AND (name ILIKE :pname OR sku ILIKE :pname)
                AND "deletedAt" IS NULL
                LIMIT 1
            """), {"cid": company_id, "pname": product_name.strip()})
            prod = prod_row.first()
            if prod:
                product_id = prod.id
                if not product_sku:
                    product_sku = prod.sku

        # Fallback extract color or size from product_name if missing
        if (not product_color or not product_size) and product_name:
            import re
            if not product_size:
                size_match = re.search(r'(\d{2,3}(?:\.\d+)?|\b(?:xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl)\b)', product_name, re.IGNORECASE)
                if size_match:
                    product_size = size_match.group(1)
            if not product_color:
                colors_ar = ['أسود', 'أبيض', 'أحمر', 'أزرق', 'أخضر', 'أصفر', 'بني', 'رمادي', 'وردي', 'بنفسجي', 'بيج', 'كحلي', 'سماوي', 'برتقالي', 'فضي', 'ذهبي', 'نيلي']
                for c in colors_ar:
                    if c in product_name:
                        product_color = c
                        break

        item_id = str(uuid.uuid4())
        await self._session.execute(text("""
            INSERT INTO order_items (id, "orderId", "productId", "variantId", "productName", "productColor", "productSize", "productSku", quantity, price, total)
            VALUES (:id, :oid, :pid, :vid, :pname, :pcolor, :psize, :sku, :qty, :price, :total)
        """), {
            "id": item_id,
            "oid": order_id,
            "pid": product_id,
            "vid": variant_id,
            "pname": product_name,
            "pcolor": product_color,
            "psize": product_size,
            "sku": product_sku,
            "qty": qty,
            "price": order_data.get("productPrice") or 0,
            "total": total,
        })
        await self._session.commit()

        return {
            "orderNumber": str(next_num),
            "status": "PENDING",
            "customerName": order_data.get("customerName", ""),
            "productName": product_name,
            "productColor": product_color,
            "productSize": product_size,
            "shippingAddress": full_shipping_address,
            "shippingAmount": shipping_amount,
            "total": total,
        }

    # ── Chat orders: order_create_pending ─────────────────────────────────

    async def create_pending_order(
        self,
        company_id: str,
        *,
        customer_name: str,
        customer_phone: str,
        governorate: str,
        address: str,
        city: str | None = None,
        items: list[dict[str, Any]] | None = None,
        notes: str | None = None,
        conversation_id: str | None = None,
        agent_id: str | None = None,
        agent_name: str | None = None,
    ) -> dict[str, Any]:
        """Register a chat order as PENDING and audit it under the agent's name.

        Authority model (merchant request 2026-12-14, Ahmed Gad):
        - the caller validates the payload; a partial order is never written
        - status is always PENDING — confirming stays with the merchant
        - duplicate = same phone + same items, still active, inside the window
        """
        import json
        import uuid

        items = items or []

        window = await self._agent_duplicate_window(company_id, customer_phone)
        if window:
            duplicate = await self._find_active_duplicate(company_id, customer_phone, items, window)
            if duplicate:
                return {
                    "success": True,
                    "duplicate": True,
                    "created": False,
                    "orderNumber": duplicate.orderNumber,
                    "orderStatus": duplicate.status,
                    "windowMinutes": window,
                    "message": (
                        f"الطلب ده (نفس الموبايل ونفس الأصناف) متسجل بالفعل برقم {duplicate.orderNumber} "
                        f"خلال آخر {window} دقيقة وحالته {duplicate.status} — ممنوع تسجيله مرة تانية."
                    ),
                }

        # Find or create the customer so the NOT NULL customerId FK is satisfied.
        # Match on the last 10 digits so 010…, +20 10… and Arabic-Indic spellings
        # of one number resolve to a single customer.
        phone_key = _phone_key(customer_phone)
        cust_row = await self._session.execute(text("""
            SELECT id FROM customers
            WHERE "companyId" = :cid
              AND RIGHT(regexp_replace(translate(phone, '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[^0-9]', '', 'g'), 10) = :pkey
            ORDER BY "createdAt" ASC
            LIMIT 1
        """), {"cid": company_id, "pkey": phone_key})
        cust = cust_row.first()
        if cust:
            customer_id = cust.id
        else:
            customer_id = str(uuid.uuid4())
            name_parts = customer_name.strip().split(" ", 1)
            try:
                async with self._session.begin_nested():
                    await self._session.execute(text("""
                        INSERT INTO customers (id, "firstName", "lastName", phone, status, "companyId", "createdAt", "updatedAt")
                        VALUES (:id, :fname, :lname, :phone, 'ACTIVE', :cid, NOW(), NOW())
                    """), {
                        "id": customer_id,
                        "fname": name_parts[0],
                        "lname": name_parts[1] if len(name_parts) > 1 else "",
                        "phone": customer_phone,
                        "cid": company_id,
                    })
            except Exception:
                # A concurrent insert won the race — reuse its row.
                cust_retry = await self._session.execute(text("""
                    SELECT id FROM customers
                    WHERE "companyId" = :cid
                      AND RIGHT(regexp_replace(translate(phone, '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[^0-9]', '', 'g'), 10) = :pkey
                    LIMIT 1
                """), {"cid": company_id, "pkey": phone_key})
                matched = cust_retry.first()
                if not matched:
                    raise
                customer_id = matched.id

        # Transaction-scoped advisory lock prevents duplicate order numbers during parallel creation
        await self._session.execute(
            text("SELECT pg_advisory_xact_lock(hashtext('order_seq:' || :cid))"),
            {"cid": company_id}
        )
        num_row = await self._session.execute(text("""
            SELECT COALESCE(MAX(CASE WHEN "orderNumber" ~ '^[0-9]+$' THEN CAST("orderNumber" AS integer) ELSE 0 END), 0) + 1 AS next_num
            FROM orders WHERE "companyId" = :cid
        """), {"cid": company_id})
        next_num = num_row.first().next_num

        # Link the order to its conversation only when that conversation exists
        # in this tenant (sandbox threads are synthetic and have no row).
        conversation_fk = None
        if conversation_id:
            conv_row = await self._session.execute(text("""
                SELECT id FROM conversations WHERE id = :cvid AND "companyId" = :cid LIMIT 1
            """), {"cvid": conversation_id, "cid": company_id})
            conv = conv_row.first()
            conversation_fk = conv.id if conv else None

        # The agent's profile name is authoritative for the audit trail.
        if agent_id:
            agent_row = await self._session.execute(text("""
                SELECT name FROM ai.agents WHERE id = :aid AND company_id = :cid LIMIT 1
            """), {"aid": agent_id, "cid": company_id})
            rec = agent_row.first()
            if rec and rec.name:
                agent_name = rec.name
        # A runtime agent without a profile row still gets a readable audit line.
        agent_name = (agent_name or "").strip() or "وكيل ذكي"

        resolved_items: list[dict[str, Any]] = []
        for item in items:
            prod_row = await self._session.execute(text("""
                SELECT id, sku, price FROM products
                WHERE "companyId" = :cid AND "deletedAt" IS NULL
                  AND (name ILIKE :pname OR sku ILIKE :pname OR id = :pname)
                LIMIT 1
            """), {"cid": company_id, "pname": item["product_name"].strip()})
            prod = prod_row.first()
            # The price quoted in the chat wins: quantity offers and variant
            # prices are not the catalog base price. Unpriced items fall back to
            # the catalog so the merchant never inherits a made-up total.
            quoted = float(item.get("unit_price") or 0)
            if quoted > 0:
                unit_price, price_source = quoted, "agent"
            elif prod and prod.price is not None:
                unit_price, price_source = float(prod.price), "catalog"
            else:
                unit_price, price_source = 0.0, "none"
            resolved_items.append({
                "productId": prod.id if prod else None,
                "productSku": prod.sku if prod else None,
                "productName": item["product_name"],
                "variant": item["variant"],
                "quantity": int(item["quantity"]),
                "unitPrice": round(unit_price, 2),
                "priceSource": price_source,
            })

        subtotal = round(sum(i["unitPrice"] * i["quantity"] for i in resolved_items), 2)
        shipping_address = json.dumps({
            "governorate": governorate,
            "city": city or governorate,
            "address": address,
            "phone": customer_phone,
            "country": "مصر",
        }, ensure_ascii=False)
        metadata = json.dumps({
            "source": "agent_conversation",
            "conversationId": conversation_id,
            "createdByAgent": {"id": agent_id, "name": agent_name},
            "items": [{"productName": i["productName"], "variant": i["variant"], "quantity": i["quantity"]} for i in resolved_items],
        }, ensure_ascii=False)

        order_id = str(uuid.uuid4())
        await self._session.execute(text("""
            INSERT INTO orders (id, "orderNumber", "customerId", "conversationId", "customerName", "customerPhone",
                               "shippingAddress", "customerAddress", city, governorate, shipping,
                               total, subtotal, status, "paymentStatus",
                               notes, "sourceType", "extractionMethod", "createdByName", metadata,
                               "companyId", "createdAt", "updatedAt")
            VALUES (:id, :onum, :cust_id, :conv_id, :cname, :cphone,
                    :saddr, :caddr, :city, :gov, 0,
                    :total, :total, 'PENDING', 'PENDING',
                    :notes, 'ai_conversation', 'ai_tool', :created_by_name, :meta,
                    :cid, NOW(), NOW())
        """), {
            "id": order_id,
            "onum": str(next_num),
            "cust_id": customer_id,
            "conv_id": conversation_fk,
            "cname": customer_name,
            "cphone": customer_phone,
            "saddr": shipping_address,
            "caddr": address,
            "city": city or None,
            "gov": governorate,
            "total": subtotal,
            "notes": notes or "",
            "created_by_name": agent_name,
            "meta": metadata,
            "cid": company_id,
        })
        for item in resolved_items:
            await self._session.execute(text("""
                INSERT INTO order_items (id, "orderId", "productId", "productName", "productColor", "productSku",
                                         quantity, price, total, "extractionSource")
                VALUES (:id, :oid, :pid, :pname, :variant, :sku, :qty, :price, :line_total, 'agent')
            """), {
                "id": str(uuid.uuid4()),
                "oid": order_id,
                "pid": item["productId"],
                "pname": item["productName"],
                "variant": item["variant"],
                "sku": item["productSku"],
                "qty": item["quantity"],
                "price": item["unitPrice"],
                "line_total": round(item["unitPrice"] * item["quantity"], 2),
            })

        items_summary = "، ".join(f"{i['quantity']} × {i['productName']} ({i['variant']})" for i in resolved_items)
        # Audit trail: a savepoint keeps a logging failure from losing the order.
        try:
            async with self._session.begin_nested():
                await self._session.execute(text("""
                    INSERT INTO activity_logs (id, "companyId", category, action, description,
                                               "targetType", "targetId", "targetName", metadata,
                                               severity, "isSuccess", "createdAt", "updatedAt")
                    VALUES (gen_random_uuid()::text, :cid, 'ORDERS', 'ORDER_CREATED_BY_AGENT',
                            :desc, 'ORDER', :oid, :onum, :meta, 'INFO', true, NOW(), NOW())
                """), {
                    "cid": company_id,
                    "desc": (
                        f"الوكيل «{agent_name}» سجّل الأوردر {next_num} من المحادثة {conversation_id} — "
                        f"العميل: {customer_name} ({customer_phone}) — {items_summary} — الحالة: قيد الانتظار"
                    ),
                    "oid": order_id,
                    "onum": str(next_num),
                    "meta": json.dumps({
                        "orderNumber": str(next_num),
                        "status": "PENDING",
                        "conversationId": conversation_id,
                        "agentId": agent_id,
                        "agentName": agent_name,
                        "customerPhone": customer_phone,
                        "items": [{"productName": i["productName"], "variant": i["variant"], "quantity": i["quantity"]} for i in resolved_items],
                        "source": "agent_conversation",
                    }, ensure_ascii=False),
                })
        except Exception:
            pass

        await self._session.commit()
        return {
            "success": True,
            "duplicate": False,
            "created": True,
            "orderNumber": str(next_num),
            "orderStatus": "PENDING",
            "customerName": customer_name,
            "customerPhone": customer_phone,
            "governorate": governorate,
            "city": city or "",
            "address": address,
            "items": resolved_items,
            "total": subtotal,
            "conversationId": conversation_id or "",
            "conversationLinked": conversation_fk is not None,
            "agentName": agent_name or "",
        }

    async def _agent_duplicate_window(self, company_id: str, phone: str) -> int | None:
        """Look-back window in minutes, or None when the merchant exempted this phone.

        The base window always applies — it is what stops an agent from
        double-submitting the same request. A merchant duplicateOrderSettings
        window overrides it, and its excludedPhones (wholesale / VIP) switch the
        check off for that customer.
        """
        import json
        import os

        try:
            base = int(os.environ.get("AGENT_ORDER_DUPLICATE_WINDOW_MINUTES", "60"))
        except ValueError:
            base = 60
        if base <= 0:
            return None

        settings: dict[str, Any] = {}
        try:
            row = await self._session.execute(
                text("SELECT settings FROM companies WHERE id = :cid"), {"cid": company_id}
            )
            rec = row.first()
            settings = json.loads(rec.settings) if rec and rec.settings else {}
        except Exception:
            settings = {}
        if not isinstance(settings, dict):
            settings = {}

        conf = settings.get("duplicateOrderSettings") or {}
        if not isinstance(conf, dict) or conf.get("enabled") is False:
            return base
        pkey = _phone_key(phone)
        if any(_phone_key(exempt) == pkey for exempt in (conf.get("excludedPhones") or [])):
            return None
        try:
            window = float(conf.get("windowMinutes") or 0)
        except (TypeError, ValueError):
            window = 0
        return int(window) if window > 0 else base

    async def _find_active_duplicate(
        self, company_id: str, phone: str, items: list[dict[str, Any]], window_minutes: int,
    ) -> Any:
        """Newest still-active order from this phone carrying exactly the same items."""
        row = await self._session.execute(text("""
            SELECT o.id, o."orderNumber", o.status, o."createdAt"
            FROM orders o
            WHERE o."companyId" = :cid
              AND o.status IN ('PENDING', 'CONFIRMED', 'PREPARING', 'PACKAGED', 'READY',
                               'READY_TO_SHIP', 'SHIPPED', 'OUT_FOR_DELIVERY', 'ON_HOLD')
              AND o."createdAt" >= NOW() - (:mins * INTERVAL '1 minute')
              AND RIGHT(regexp_replace(translate(o."customerPhone", '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[^0-9]', '', 'g'), 10) = :pkey
            ORDER BY o."createdAt" DESC
            LIMIT 10
        """), {"cid": company_id, "mins": window_minutes, "pkey": _phone_key(phone)})
        candidates = list(row.all())
        if not candidates:
            return None

        items_row = await self._session.execute(
            text("""
                SELECT "orderId", "productName", "productColor", quantity
                FROM order_items WHERE "orderId" IN :oids
            """).bindparams(bindparam("oids", expanding=True)),
            {"oids": [c.id for c in candidates]},
        )
        items_by_order: dict[str, list[dict[str, Any]]] = {}
        for r in items_row.all():
            items_by_order.setdefault(r.orderId, []).append(
                {"product_name": r.productName, "variant": r.productColor, "quantity": r.quantity}
            )

        wanted = _items_fingerprint(items)
        for candidate in candidates:
            if items_by_order.get(candidate.id) and _items_fingerprint(items_by_order[candidate.id]) == wanted:
                return candidate
        return None

    async def get_pending_count(self, company_id: str) -> int:
        row = await self._session.execute(text("""
            SELECT COUNT(*)::int AS cnt
            FROM orders
            WHERE "companyId" = :cid AND status = 'PENDING'
        """), {"cid": company_id})
        first = row.first()
        return first.cnt if first else 0
