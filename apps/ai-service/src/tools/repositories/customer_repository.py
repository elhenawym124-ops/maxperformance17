from __future__ import annotations

from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from src.tools.repositories.base import BaseRepository
from src.tools.definitions._helpers import period_start_date


class CustomerRepository(BaseRepository):
    """Data access for customer lookup and top buyers."""

    async def find_customer(self, company_id: str, query: str) -> dict[str, Any] | None:
        if not company_id or not query:
            return None
        clean_query = query.strip()
        pattern = f"%{clean_query}%"

        sql = text("""
            SELECT id, "firstName", "lastName", phone, email, status,
                   "totalOrdersCount" AS "totalOrders", "customerRating", "createdAt" AS "joinDate",
                   "successScore", "deliveryRate", "totalDelivered"
            FROM customers
            WHERE "companyId" = :cid
              AND (phone ILIKE :pattern OR email ILIKE :pattern
                   OR "firstName" ILIKE :pattern OR "lastName" ILIKE :pattern
                   OR "firstName" || ' ' || "lastName" ILIKE :pattern)
            ORDER BY
              CASE
                WHEN phone = :exact THEN 0
                WHEN email = :exact THEN 1
                WHEN "firstName" || ' ' || "lastName" = :exact THEN 2
                ELSE 3
              END,
              "updatedAt" DESC
            LIMIT 1
        """)
        row = await self._session.execute(sql, {"cid": company_id, "pattern": pattern, "exact": clean_query})
        result = row.first()
        return dict(result._mapping) if result else None

    async def get_top_buyers(
        self, company_id: str, limit: int = 5, period: str = "month"
    ) -> list[dict[str, Any]]:
        start = period_start_date(period)

        sql = text("""
            SELECT
              c.id, c."firstName", c."lastName", c.phone,
              COUNT(DISTINCT o.id)::int AS orders_count,
              COALESCE(SUM(o.total), 0) AS total_spent
            FROM customers c
            JOIN orders o ON o."customerId" = c.id
            WHERE c."companyId" = :cid
              AND o."createdAt" >= :start
              AND o.status != 'CANCELLED'
            GROUP BY c.id, c."firstName", c."lastName", c.phone
            ORDER BY total_spent DESC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, {"cid": company_id, "start": start, "lim": limit})
        return [
            {
                "rank": i + 1,
                "customerName": f"{(r.firstName or '')} {(r.lastName or '')}".strip(),
                "ordersCount": r.orders_count,
                "totalSpent": str(r.total_spent),
            }
            for i, r in enumerate(rows)
        ]

    async def get_wallet_and_loyalty(
        self,
        company_id: str,
        *,
        customer_id: str | None = None,
        query: str | None = None,
    ) -> dict[str, Any]:
        """Read a customer's wallet balance, cashback history, loyalty tier/points,
        and active automatic discount vouchers — strictly scoped to company_id."""
        if not company_id:
            return {"found": False, "code": "MISSING_COMPANY"}

        customer: dict[str, Any] | None = None
        if customer_id and str(customer_id).strip() not in ("", "anonymous"):
            sql_by_id = text("""
                SELECT id, "firstName", "lastName", phone, email, status,
                       "totalOrdersCount" AS "totalOrders"
                FROM customers
                WHERE id = :cid_cust AND "companyId" = :cid
                LIMIT 1
            """)
            row = (await self._session.execute(sql_by_id, {"cid_cust": str(customer_id).strip(), "cid": company_id})).first()
            if row:
                customer = dict(row._mapping)

        if not customer and query:
            customer = await self.find_customer(company_id, query)

        if not customer:
            return {"found": False, "code": "CUSTOMER_NOT_FOUND"}

        cust_id = str(customer["id"])
        full_name = f"{customer.get('firstName') or ''} {customer.get('lastName') or ''}".strip()

        wallet_data: dict[str, Any] = {
            "balance": 0.0,
            "totalEarned": 0.0,
            "totalSpent": 0.0,
            "currency": "EGP",
            "isActive": False,
            "recentTransactions": [],
        }
        try:
            w_row = (
                await self._session.execute(
                    text("""
                        SELECT id, balance, "totalEarned", "totalSpent", currency, "isActive"
                        FROM customer_wallets
                        WHERE "customerId" = :cust_id AND "companyId" = :cid
                        LIMIT 1
                    """),
                    {"cust_id": cust_id, "cid": company_id},
                )
            ).first()
            if w_row:
                w = dict(w_row._mapping)
                wallet_data.update(
                    {
                        "balance": float(w.get("balance") or 0),
                        "totalEarned": float(w.get("totalEarned") or 0),
                        "totalSpent": float(w.get("totalSpent") or 0),
                        "currency": w.get("currency") or "EGP",
                        "isActive": bool(w.get("isActive", True)),
                    }
                )
                tx_rows = (
                    await self._session.execute(
                        text("""
                            SELECT type, amount, description, status, "createdAt"
                            FROM wallet_transactions
                            WHERE "walletId" = :wid
                            ORDER BY "createdAt" DESC
                            LIMIT 5
                        """),
                        {"wid": w["id"]},
                    )
                ).all()
                wallet_data["recentTransactions"] = [
                    {
                        "type": str(t.type),
                        "amount": float(t.amount or 0),
                        "description": t.description or "",
                        "status": t.status or "RELEASED",
                        "createdAt": str(t.createdAt or ""),
                    }
                    for t in tx_rows
                ]
        except Exception:
            try:
                await self._session.rollback()
            except Exception:
                pass

        loyalty_data: dict[str, Any] = {
            "currentPoints": 0.0,
            "pendingPoints": 0.0,
            "pendingCashback": 0.0,
            "tier": None,
            "checkInStreak": 0,
        }
        try:
            l_row = (
                await self._session.execute(
                    text("""
                        SELECT r."currentPoints", r."pendingPoints", r."pendingCashback",
                               r."checkInStreak", t.name AS "tierName", t."nameAr" AS "tierNameAr"
                        FROM customer_loyalty_records r
                        LEFT JOIN customer_loyalty_tiers t ON t.id = r."tierId"
                        WHERE r."customerId" = :cust_id AND r."companyId" = :cid
                          AND r.status = 'ACTIVE'
                        ORDER BY r."updatedAt" DESC
                        LIMIT 1
                    """),
                    {"cust_id": cust_id, "cid": company_id},
                )
            ).first()
            if l_row:
                lr = dict(l_row._mapping)
                loyalty_data = {
                    "currentPoints": float(lr.get("currentPoints") or 0),
                    "pendingPoints": float(lr.get("pendingPoints") or 0),
                    "pendingCashback": float(lr.get("pendingCashback") or 0),
                    "tier": lr.get("tierNameAr") or lr.get("tierName"),
                    "checkInStreak": int(lr.get("checkInStreak") or 0),
                }
        except Exception:
            try:
                await self._session.rollback()
            except Exception:
                pass

        active_vouchers: list[dict[str, Any]] = []
        try:
            v_rows = (
                await self._session.execute(
                    text("""
                        SELECT "orderNumber", percent, amount, status, "expiresAt"
                        FROM customer_loyalty_vouchers
                        WHERE "customerId" = :cust_id
                          AND "companyId" = :cid
                          AND status = 'ACTIVE'
                          AND "expiresAt" > NOW()
                        ORDER BY "expiresAt" ASC
                        LIMIT 5
                    """),
                    {"cust_id": cust_id, "cid": company_id},
                )
            ).all()
            active_vouchers = [
                {
                    "orderNumber": v.orderNumber or "",
                    "percent": float(v.percent or 0),
                    "amount": float(v.amount or 0),
                    "expiresAt": str(v.expiresAt or ""),
                }
                for v in v_rows
            ]
        except Exception:
            try:
                await self._session.rollback()
            except Exception:
                pass

        return {
            "found": True,
            "customer": {
                "id": cust_id,
                "name": full_name,
                "phone": customer.get("phone"),
                "ordersCount": int(customer.get("totalOrders") or 0),
            },
            "wallet": wallet_data,
            "loyalty": loyalty_data,
            "activeVouchers": active_vouchers,
        }
