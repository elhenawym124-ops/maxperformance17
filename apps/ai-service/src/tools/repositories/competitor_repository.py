from __future__ import annotations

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
        "isAvailable": bool(product.get("isAvailable")),
        "yourProduct": own["name"] if own else None,
        "yourPrice": own_price,
        "matchedBy": matched_by,
        "yourPriceMinusCompetitor": diff,
        "yourPriceDiffPercent": percent,
    }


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
            SELECT cp.id, cp.name, cp.price, cp.currency, cp.image, cp.url, cp.sku, cp."isAvailable", cp.category, cp.description
            FROM competitor_products cp
            JOIN competitors c ON c.id = cp."competitorId"
            WHERE cp."competitorId" = :comp_id AND c."companyId" = :cid
            ORDER BY cp."lastSeen" DESC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, {"comp_id": competitor_id, "cid": company_id, "lim": limit})
        return [dict(r._mapping) for r in rows]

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
            SELECT name, price, currency, sku, barcode, "isAvailable"
            FROM competitor_products
            WHERE "competitorId" = :cid
            ORDER BY "lastSeen" DESC
            LIMIT 50
        """), {"cid": competitor_id})
        products = [dict(r._mapping) for r in products_row]

        own_rows = await self._session.execute(text("""
            SELECT name, price, sku, barcode
            FROM products
            WHERE "companyId" = :coid AND "isActive" = TRUE AND "deletedAt" IS NULL
            ORDER BY "updatedAt" DESC
            LIMIT 2000
        """), {"coid": company_id})
        own_products = [dict(r._mapping) for r in own_rows]

        compared = [_compare_product(p, own_products, comp.currency or "EGP") for p in products]
        return {
            "found": True,
            "competitorName": comp.name,
            "yourCurrency": comp.currency or "EGP",
            "productCount": len(products),
            "yourProductCount": len(own_products),
            "matchedCount": sum(1 for p in compared if p["yourProduct"]),
            "products": compared,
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
            SELECT p.id, p.name, p.price, p.currency, p.url, p.sku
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
        return [dict(r._mapping) for r in products], [dict(r._mapping) for r in ads]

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
        res = []
        now = datetime.utcnow()
        for r in rows:
            m = dict(r._mapping)
            first_seen = m.get("firstSeen")
            days_active = 1
            if first_seen and hasattr(first_seen, "replace"):
                try:
                    delta = now - first_seen.replace(tzinfo=None)
                    days_active = max(1, delta.days)
                except Exception:
                    days_active = 1

            longevity_tier = "TESTING_NEW"
            is_winner = False
            badge = "إعلان تجريبي حديث (< 10 أيام)"
            if days_active >= 25:
                longevity_tier = "PROVEN_WINNER"
                is_winner = True
                badge = f"🔥 إعلان رابح ومثبت ({days_active} يوماً تشغيل متواصل)"
            elif days_active >= 10:
                longevity_tier = "PROMISING_SCALE"
                badge = f"⚡ إعلان واعد قيد التوسيع ({days_active} يوماً)"

            res.append({
                "id": m.get("id"),
                "adId": m.get("adId"),
                "platform": m.get("platform") or "facebook",
                "headline": m.get("headline") or "",
                "copy": m.get("copy") or "",
                "cta": m.get("cta") or "SHOP_NOW",
                "creativeUrl": m.get("creativeUrl") or "",
                "destinationUrl": m.get("destinationUrl") or "",
                "status": m.get("status") or "ACTIVE",
                "daysActive": days_active,
                "longevityTier": longevity_tier,
                "isWinner": is_winner,
                "badge": badge,
                "firstSeen": str(m.get("firstSeen")) if m.get("firstSeen") else None,
                "lastSeen": str(m.get("lastSeen")) if m.get("lastSeen") else None,
            })
        res.sort(key=lambda x: x["daysActive"], reverse=True)
        return res

    async def search_competitor_ads(
        self, company_id: str, query: str = "", limit: int = 10
    ) -> list[dict[str, Any]]:
        if not company_id:
            return []
        pattern = f"%{query}%" if query else "%"
        sql = text("""
            SELECT a.id, a.platform, a."adId", a."creativeUrl", a.copy, a.headline, a.cta, 
                   a."destinationUrl", a.status, a."firstSeen", a."lastSeen", c.name as "competitorName"
            FROM competitor_ads a
            JOIN competitors c ON c.id = a."competitorId"
            WHERE c."companyId" = :cid
              AND (a.copy ILIKE :pattern OR a.headline ILIKE :pattern OR c.name ILIKE :pattern)
            ORDER BY a."createdAt" DESC
            LIMIT :lim
        """)
        rows = await self._session.execute(sql, {"cid": company_id, "pattern": pattern, "lim": limit})
        res = []
        now = datetime.utcnow()
        for r in rows:
            m = dict(r._mapping)
            first_seen = m.get("firstSeen")
            days_active = 1
            if first_seen and hasattr(first_seen, "replace"):
                try:
                    delta = now - first_seen.replace(tzinfo=None)
                    days_active = max(1, delta.days)
                except Exception:
                    days_active = 1

            longevity_tier = "TESTING_NEW"
            is_winner = False
            badge = "إعلان تجريبي حديث (< 10 أيام)"
            if days_active >= 25:
                longevity_tier = "PROVEN_WINNER"
                is_winner = True
                badge = f"🔥 إعلان رابح ومثبت ({days_active} يوماً تشغيل متواصل)"
            elif days_active >= 10:
                longevity_tier = "PROMISING_SCALE"
                badge = f"⚡ إعلان واعد قيد التوسيع ({days_active} يوماً)"

            res.append({
                "id": m.get("id"),
                "competitorName": m.get("competitorName") or "منافس",
                "platform": m.get("platform") or "facebook",
                "headline": m.get("headline") or "",
                "copy": m.get("copy") or "",
                "cta": m.get("cta") or "SHOP_NOW",
                "creativeUrl": m.get("creativeUrl") or "",
                "destinationUrl": m.get("destinationUrl") or "",
                "status": m.get("status") or "ACTIVE",
                "daysActive": days_active,
                "longevityTier": longevity_tier,
                "isWinner": is_winner,
                "badge": badge,
                "firstSeen": str(m.get("firstSeen")) if m.get("firstSeen") else None,
                "lastSeen": str(m.get("lastSeen")) if m.get("lastSeen") else None,
            })
        res.sort(key=lambda x: x["daysActive"], reverse=True)
        return res

    async def generate_report(
        self, competitor_id: str, report_type: str = "weekly", company_id: str | None = None
    ) -> dict[str, Any]:
        if not company_id:
            return {"success": False, "error": "company_id is required"}
        comp_row = await self._session.execute(text("""
            SELECT id, name, url, description FROM competitors WHERE id = :cid AND "companyId" = :coid LIMIT 1
        """), {"cid": competitor_id, "coid": company_id})
        comp = comp_row.first()
        if not comp:
            return {"success": False, "error": "Competitor not found"}

        products_row = await self._session.execute(text("""
            SELECT COUNT(*) AS cnt,
                   CASE WHEN COUNT(DISTINCT currency) = 1 THEN AVG(price) END AS avg_price,
                   MIN(currency) AS currency,
                   COUNT(*) FILTER (WHERE "isAvailable" = TRUE) AS available
            FROM competitor_products
            WHERE "competitorId" = :cid
        """), {"cid": competitor_id})
        _pr_first = products_row.first()
        stats = dict(_pr_first._mapping) if _pr_first else {}

        ads_row = await self._session.execute(text("""
            SELECT COUNT(*) AS cnt FROM competitor_ads WHERE "competitorId" = :cid
        """), {"cid": competitor_id})
        _ad_first = ads_row.first()
        ad_count = _ad_first.cnt if _ad_first else 0

        return {
            "success": True,
            "reportType": report_type,
            "competitorName": comp.name,
            "competitorUrl": comp.url,
            "stats": {
                "totalProducts": stats.get("cnt", 0),
                "availableProducts": stats.get("available", 0),
                # None when there are no prices, or they mix currencies.
                "averagePrice": round(float(stats["avg_price"]), 2) if stats.get("avg_price") is not None else None,
                "currency": stats.get("currency"),
                "totalAds": ad_count,
            },
            "generatedAt": str(datetime.utcnow()),
        }
