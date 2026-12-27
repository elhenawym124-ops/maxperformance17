from __future__ import annotations

import json
from datetime import datetime
from typing import Any
from urllib.parse import unquote

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from src.tools.repositories.base import BaseRepository


def identity_key(value: Any) -> str:
    """Comparable form of a name or URL: no scheme, www, percent-encoding, trailing slash, or case."""
    key = unquote(str(value or "")).strip().casefold()
    return key.removeprefix("https://").removeprefix("http://").removeprefix("www.").rstrip("/")


def _billing(metadata: Any) -> str | None:
    """What a saved price covers. The backend keeps product metadata as a JSON string inside a JSON column."""
    for _ in range(2):
        if isinstance(metadata, str):
            try:
                metadata = json.loads(metadata)
            except ValueError:
                return None
    cycle = metadata.get("cycle") if isinstance(metadata, dict) else None
    return cycle if cycle in ("monthly", "yearly", "one_time") else None


def _product_row(row: Any) -> dict[str, Any]:
    product = dict(row._mapping)
    product["billing"] = _billing(product.pop("metadata"))
    return product


def _match_own_product(
    product: dict[str, Any], own_products: list[dict[str, Any]]
) -> tuple[dict[str, Any] | None, str | None]:
    """Find the merchant's equivalent product: exact SKU/barcode/name, then similar name."""
    for key in ("sku", "barcode", "name"):
        value = str(product.get(key) or "").strip().casefold()
        if value:
            for own in own_products:
                if str(own.get(key) or "").strip().casefold() == value:
                    return own, key

    # Similar = every word of the shorter name appears in the longer one. Two words
    # minimum, so a generic "شنطة" never matches every bag in the catalog.
    words = set(str(product.get("name") or "").casefold().split())
    best, best_overlap = None, 1
    for own in own_products:
        own_words = set(str(own.get("name") or "").casefold().split())
        overlap = len(words & own_words)
        if overlap > best_overlap and overlap == min(len(words), len(own_words)):
            best, best_overlap = own, overlap
    return best, "similar_name" if best else None


def _compare_product(
    product: dict[str, Any], own_products: list[dict[str, Any]], own_currency: str
) -> dict[str, Any]:
    own, matched_by = _match_own_product(product, own_products)
    price = float(product["price"]) if product.get("price") is not None else None
    own_price = float(own["price"]) if own and own.get("price") is not None else None
    currency = product.get("currency") or "EGP"
    diff = percent = None
    if price and own_price is not None and currency == own_currency:
        diff = round(own_price - price, 2)
        percent = round(diff / price * 100, 1)
    return {
        "productName": product["name"],
        "price": price,
        "currency": currency,
        "billing": product["billing"],
        "isAvailable": bool(product.get("isAvailable")),
        "yourProduct": own["name"] if own else None,
        "yourPrice": own_price,
        "matchedBy": matched_by,
        "yourPriceMinusCompetitor": diff,
        "yourPriceDiffPercent": percent,
    }


def _parse_json_dict(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str) and raw.strip():
        try:
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, dict) else {}
        except ValueError:
            return {}
    return {}


def _ad_row(ad: dict[str, Any]) -> dict[str, Any]:
    """One saved ad, preserving live Meta Ad Library verification metadata when synced."""
    first, last = ad["firstSeen"], ad["lastSeen"]
    meta = _parse_json_dict(ad.pop("metadata", None))
    first_str = str(first)[:10] if first else None
    last_str = str(last)[:10] if last else None
    row: dict[str, Any] = {
        **{key: value for key, value in ad.items() if value not in (None, "")},
        "firstSeen": first_str,
        "lastSeen": last_str,
        "seenOnce": not first or not last or first_str == last_str,
    }
    last_verified = meta.get("lastVerifiedAt")
    if last_verified:
        row["lastVerifiedAt"] = str(last_verified)
        if "isActive" in meta:
            row["isActive"] = bool(meta["isActive"])
        elif ad.get("status"):
            row["isActive"] = str(ad["status"]).lower() == "active"
        if meta.get("source"):
            row["verifiedSource"] = str(meta["source"])
        if meta.get("snapshotUrl"):
            row["snapshotUrl"] = str(meta["snapshotUrl"])
        if meta.get("startedAt"):
            row["startedAt"] = str(meta["startedAt"])
        if meta.get("stoppedAt"):
            row["stoppedAt"] = str(meta["stoppedAt"])
        try:
            start_ref = str(meta.get("startedAt") or first_str or "")[:10]
            end_ref = str(meta.get("stoppedAt") or last_verified)[:10]
            if start_ref and end_ref:
                days = (datetime.fromisoformat(end_ref) - datetime.fromisoformat(start_ref)).days
                if days >= 0:
                    row["runningDays"] = days
        except ValueError:
            pass
    return row


class CompetitorRepository(BaseRepository):
    """Data access for competitor search, products, ads, and reports."""

    async def search_competitors(
        self, company_id: str, query: str = "", limit: int = 10
    ) -> list[dict[str, Any]]:
        """Tracked competitors matching the query, or all of them when it is empty."""
        if not company_id:
            return []
        params: dict[str, Any] = {"cid": company_id, "lim": limit}
        matching = ""
        if query.strip():
            matching = "AND (c.name ILIKE :pattern OR c.url ILIKE :pattern OR c.description ILIKE :pattern)"
            params["pattern"] = f"%{query.strip()}%"
        sql = text(f"""
            SELECT c.id, c.name, c.slug, c.url, c.logo, c.description, c."isActive",
                   (SELECT COUNT(*) FROM competitor_products p WHERE p."competitorId" = c.id) AS "productCount",
                   (SELECT COUNT(*) FROM competitor_ads a WHERE a."competitorId" = c.id) AS "adCount"
            FROM competitors c
            WHERE c."companyId" = :cid {matching}
            ORDER BY c.name ASC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, params)
        return [
            {
                "id": r.id,
                "name": r.name,
                "slug": r.slug,
                "url": r.url,
                "logo": r.logo,
                "description": r.description,
                "isActive": r.isActive,
                "productCount": r.productCount,
                "adCount": r.adCount,
            }
            for r in rows
        ]

    async def get_competitor_products(
        self, competitor_id: str, limit: int = 20, company_id: str | None = None
    ) -> list[dict[str, Any]]:
        if not company_id:
            return []
        sql = text("""
            SELECT cp.id, cp.name, cp.price, cp.currency, cp.image, cp.url, cp.sku, cp."isAvailable", cp.category, cp.description, cp.metadata
            FROM competitor_products cp
            JOIN competitors c ON c.id = cp."competitorId"
            WHERE cp."competitorId" = :comp_id AND c."companyId" = :cid
            ORDER BY cp."lastSeen" DESC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, {"comp_id": competitor_id, "cid": company_id, "lim": limit})
        return [_product_row(r) for r in rows]

    async def get_all_products(self, company_id: str) -> list[dict[str, Any]]:
        """Every tracked competitor's products, so a full report needs one call instead of one per competitor."""
        rows = await self._session.execute(text("""
            SELECT c.id AS "competitorId", c.name AS "competitorName", p.name, p.price, p.currency,
                   p."isAvailable", p.category, p.description, p.metadata
            FROM competitor_products p
            JOIN competitors c ON c.id = p."competitorId"
            WHERE c."companyId" = :cid
            ORDER BY c.name, p.name
            LIMIT 500
        """), {"cid": company_id})
        products = [_product_row(r) for r in rows]
        for product in products:
            product["description"] = (product["description"] or "")[:80]
        return [{k: v for k, v in p.items() if v not in (None, "")} for p in products]

    async def get_price_comparison(self, company_id: str, competitor_id: str) -> dict[str, Any]:
        comp_row = await self._session.execute(text("""
            SELECT c.id, c.name, co.currency
            FROM competitors c
            JOIN companies co ON co.id = c."companyId"
            WHERE c.id = :cid AND c."companyId" = :coid
            LIMIT 1
        """), {"cid": competitor_id, "coid": company_id})
        comp = comp_row.first()
        if not comp:
            return {"found": False, "error": "Competitor not found"}

        products_row = await self._session.execute(text("""
            SELECT name, price, currency, sku, barcode, "isAvailable", metadata
            FROM competitor_products
            WHERE "competitorId" = :cid
            ORDER BY "lastSeen" DESC
            LIMIT 50
        """), {"cid": competitor_id})
        products = [_product_row(r) for r in products_row]

        own_rows = await self._session.execute(text("""
            SELECT name, price, sku, barcode
            FROM products
            WHERE "companyId" = :coid AND "isActive" = TRUE AND "deletedAt" IS NULL
            ORDER BY "updatedAt" DESC
            LIMIT 2000
        """), {"coid": company_id})
        own_products = [dict(r._mapping) for r in own_rows]

        compared = [_compare_product(p, own_products, comp.currency or "EGP") for p in products]
        matched = {p["yourProduct"] for p in compared}
        return {
            "found": True,
            "competitorName": comp.name,
            "yourCurrency": comp.currency or "EGP",
            "productCount": len(products),
            "yourProductCount": len(own_products),
            "matchedCount": sum(1 for p in compared if p["yourProduct"]),
            "products": compared,
            # Names rarely match across companies, so the caller must see these before calling anything a gap.
            "yourUnmatchedProducts": [
                {"name": p["name"], "price": p["price"]} for p in own_products if p["name"] not in matched
            ],
        }

    async def find_competitor(
        self,
        company_id: str,
        competitor_id: str | None = None,
        name: str | None = None,
        url: str | None = None,
    ) -> dict[str, Any] | None:
        """The company's competitor by id, or by the same URL or name when no id is given."""
        rows = await self._session.execute(
            text('SELECT id, name, url FROM competitors WHERE "companyId" = :coid'),
            {"coid": company_id},
        )
        competitors = [dict(r._mapping) for r in rows]
        if competitor_id:
            return next((c for c in competitors if c["id"] == competitor_id), None)
        for key, value in (("url", url), ("name", name)):
            wanted = identity_key(value)
            match = next((c for c in competitors if wanted and identity_key(c[key]) == wanted), None)
            if match:
                return match
        return None

    async def get_saved_items(
        self, company_id: str, competitor_id: str
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """All saved products and ads of one competitor, for duplicate detection."""
        params = {"cid": competitor_id, "coid": company_id}
        products = await self._session.execute(text("""
            SELECT p.id, p.name, p.price, p.currency, p.url, p.sku, p.metadata
            FROM competitor_products p
            JOIN competitors c ON c.id = p."competitorId"
            WHERE c.id = :cid AND c."companyId" = :coid
        """), params)
        ads = await self._session.execute(text("""
            SELECT a.headline, a.copy
            FROM competitor_ads a
            JOIN competitors c ON c.id = a."competitorId"
            WHERE c.id = :cid AND c."companyId" = :coid
        """), params)
        return [_product_row(r) for r in products], [dict(r._mapping) for r in ads]

    async def get_price_changes(
        self, company_id: str, since: datetime, competitor_id: str | None = None, limit: int = 50
    ) -> list[dict[str, Any]]:
        """Recorded price moves since a date, newest first (same currency only)."""
        params: dict[str, Any] = {"coid": company_id, "since": since, "lim": limit}
        only_one = ""
        if competitor_id:
            only_one = "AND c.id = :cid"
            params["cid"] = competitor_id
        rows = await self._session.execute(text(f"""
            SELECT * FROM (
                SELECT c.id AS "competitorId", c.name AS "competitorName", p.name AS "productName",
                       h.price AS "newPrice", h.currency, h."recordedAt",
                       LAG(h.price) OVER (PARTITION BY h."productId" ORDER BY h."recordedAt") AS "oldPrice",
                       LAG(h.currency) OVER (PARTITION BY h."productId" ORDER BY h."recordedAt") AS "oldCurrency"
                FROM competitor_price_history h
                JOIN competitor_products p ON p.id = h."productId"
                JOIN competitors c ON c.id = p."competitorId"
                WHERE c."companyId" = :coid {only_one}
            ) moves
            WHERE "recordedAt" >= :since AND "newPrice" <> "oldPrice" AND currency = "oldCurrency"
            ORDER BY "recordedAt" DESC
            LIMIT :lim
        """), params)
        changes = []
        for r in rows:
            old, new = float(r.oldPrice), float(r.newPrice)
            changes.append({
                "competitorId": r.competitorId,
                "competitorName": r.competitorName,
                "productName": r.productName,
                "oldPrice": old,
                "newPrice": new,
                "currency": r.currency,
                "changePercent": round((new - old) / old * 100, 1) if old else None,
                "recordedAt": str(r.recordedAt),
            })
        return changes

    async def get_competitor_ads(
        self, competitor_id: str, limit: int = 10, company_id: str | None = None
    ) -> list[dict[str, Any]]:
        if not company_id:
            return []
        sql = text("""
            SELECT a.id, a.platform, a."adId", a."creativeUrl", a.copy, a.headline, a.cta,
                   a."destinationUrl", a.status, a."firstSeen", a."lastSeen", a.metadata
            FROM competitor_ads a
            JOIN competitors c ON c.id = a."competitorId"
            WHERE a."competitorId" = :cid AND c."companyId" = :coid
            ORDER BY a."createdAt" DESC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, {"cid": competitor_id, "coid": company_id, "lim": limit})
        return [_ad_row(dict(r._mapping)) for r in rows]

    async def search_competitor_ads(
        self, company_id: str, query: str = "", limit: int = 10
    ) -> list[dict[str, Any]]:
        if not company_id:
            return []
        pattern = f"%{query}%" if query else "%"
        sql = text("""
            SELECT a.id, a.platform, a."adId", a."creativeUrl", a.copy, a.headline, a.cta, 
                   a."destinationUrl", a.status, a."firstSeen", a."lastSeen", a.metadata, c.name as "competitorName"
            FROM competitor_ads a
            JOIN competitors c ON c.id = a."competitorId"
            WHERE c."companyId" = :cid
              AND (a.copy ILIKE :pattern OR a.headline ILIKE :pattern OR c.name ILIKE :pattern)
            ORDER BY a."createdAt" DESC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, {"cid": company_id, "pattern": pattern, "lim": limit})
        return [_ad_row(dict(r._mapping)) for r in rows]

    async def get_competitors_for_monitoring(
        self, company_id: str, competitor_id: str | None = None, limit: int = 200
    ) -> list[dict[str, Any]]:
        """Return tracked competitors with URLs + metadata for page snapshot diffing."""
        if not company_id:
            return []
        params: dict[str, Any] = {"cid": company_id, "lim": limit}
        only_one = ""
        if competitor_id:
            only_one = "AND id = :comp_id"
            params["comp_id"] = competitor_id
        sql = text(f"""
            SELECT id, name, url, metadata
            FROM competitors
            WHERE "companyId" = :cid
              AND "isActive" = TRUE
              AND url IS NOT NULL
              AND TRIM(url) <> ''
              {only_one}
            ORDER BY name ASC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, params)
        out: list[dict[str, Any]] = []
        for r in rows:
            raw_meta = r.metadata
            if isinstance(raw_meta, str):
                try:
                    meta = json.loads(raw_meta)
                except ValueError:
                    meta = {}
            elif isinstance(raw_meta, dict):
                meta = dict(raw_meta)
            else:
                meta = {}
            out.append({"id": r.id, "name": r.name, "url": r.url, "metadata": meta})
        return out

    async def save_competitor_metadata(
        self, company_id: str, competitor_id: str, metadata: dict[str, Any]
    ) -> None:
        """Persist updated metadata JSONB on a tenant-scoped competitor row."""
        serialized = json.dumps(metadata, ensure_ascii=False)
        is_pg = isinstance(self._session, AsyncSession)
        sql_str = (
            'UPDATE competitors SET metadata = CAST(:meta AS jsonb) WHERE id = :comp_id AND "companyId" = :cid'
            if is_pg
            else 'UPDATE competitors SET metadata = :meta WHERE id = :comp_id AND "companyId" = :cid'
        )
        await self._session.execute(
            text(sql_str),
            {"meta": serialized, "comp_id": competitor_id, "cid": company_id},
        )
        commit = getattr(self._session, "commit", None)
        if callable(commit):
            res = commit()
            if hasattr(res, "__await__"):
                await res

    async def create_alert_notification(
        self,
        company_id: str,
        alert_type: str,
        title: str,
        message: str,
        data: dict[str, Any] | None = None,
    ) -> bool:
        """Persist an immediate merchant alert in public.notifications (best-effort)."""
        if not company_id or not title:
            return False
        import uuid as _uuid

        is_pg = isinstance(self._session, AsyncSession)
        payload_json = json.dumps(data or {}, ensure_ascii=False)
        notif_id = f"notif_comp_{_uuid.uuid4().hex[:16]}"
        try:
            sql_str = (
                'INSERT INTO public.notifications (id, title, message, type, data, "isRead", "createdAt", "companyId") '
                "VALUES (:id, :title, :message, :type, CAST(:data AS jsonb), FALSE, NOW(), :cid)"
                if is_pg
                else 'INSERT INTO notifications (id, title, message, type, data, "isRead", "createdAt", "companyId") '
                "VALUES (:id, :title, :message, :type, :data, 0, CURRENT_TIMESTAMP, :cid)"
            )
            await self._session.execute(
                text(sql_str),
                {
                    "id": notif_id,
                    "title": title[:240],
                    "message": message[:1000],
                    "type": alert_type[:80],
                    "data": payload_json,
                    "cid": company_id,
                },
            )
            commit = getattr(self._session, "commit", None)
            if callable(commit):
                res = commit()
                if hasattr(res, "__await__"):
                    await res
            return True
        except Exception:
            rollback = getattr(self._session, "rollback", None)
            if callable(rollback):
                try:
                    res = rollback()
                    if hasattr(res, "__await__"):
                        await res
                except Exception:
                    pass
            return False
