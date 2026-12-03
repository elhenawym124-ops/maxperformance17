-- =============================================================
-- Orders search indexes (the real fix for /orders?search= latency)
--
-- Why: GET /api/v1/orders-new/simple builds `contains + mode:'insensitive'`
-- predicates (Prisma -> col ILIKE '%term%'). Plain btree indexes cannot serve
-- a leading-wildcard LIKE, so every keystroke seq-scans `orders` and
-- `guest_orders` several times (list + count + twin reconciliation).
--
-- NOTE: scripts/add_global_search_indexes.sql indexes "Order" (capital O).
-- The real table is "orders" — those three statements never applied.
--
-- ⚠️ DRIFT WARNING — read before running:
--   `prisma db push` (scripts/deploy-remote.sh:863, deploy-staging.yml:124)
--   DROPS every index that is not declared in prisma/schema. Verified locally:
--   a manually created GIN/btree index is gone after the next push; only the
--   lower(...) expression indexes survive (Prisma cannot represent them).
--   => The 12 trigram indexes below must ALSO be declared in the Prisma schema
--      (@@index([col(ops: raw("gin_trgm_ops"))], type: Gin)) or they vanish on
--      the next schema-changing deploy and search silently regresses to 1.3s.
--      The two lower("orderNumber") indexes are safe: they are re-created by
--      the deploy step below.
--
--   Also: customers.phone already has idx_customers_phone_trgm (created on
--   every deploy in scripts/deploy-remote.sh:933) — do not duplicate it.
--
-- Run once on production (safe to re-run, online, no table lock):
--   psql "$POSTGRES_URL" -f scripts/add_orders_search_indexes.sql
-- =============================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- A failed CONCURRENTLY build leaves an INVALID index that IF NOT EXISTS will
-- never repair — drop it first (same guard as deploy-remote.sh).
DO $$
DECLARE idx text;
BEGIN
  FOREACH idx IN ARRAY ARRAY[
    'idx_orders_trgm_order_number','idx_orders_trgm_customer_name',
    'idx_orders_trgm_customer_phone','idx_orders_trgm_customer_email',
    'idx_orders_trgm_turbo_tracking','idx_orders_trgm_turbo_shipment',
    'idx_guest_orders_trgm_order_number','idx_guest_orders_trgm_guest_name',
    'idx_guest_orders_trgm_guest_phone','idx_guest_orders_trgm_guest_email',
    'idx_guest_orders_trgm_turbo_tracking','idx_guest_orders_trgm_turbo_shipment',
    'idx_orders_company_lower_order_number','idx_guest_orders_company_lower_order_number'
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
       WHERE c.relname = idx AND NOT i.indisvalid
    ) THEN
      -- DROP INDEX CONCURRENTLY is illegal inside a transaction/DO block;
      -- a plain drop is metadata-only and only touches an already-broken index.
      EXECUTE format('DROP INDEX IF EXISTS %I', idx);
      RAISE NOTICE 'dropped invalid index %', idx;
    END IF;
  END LOOP;
END $$;

-- ── orders: the 6 columns the search OR actually touches ──────────────
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_order_number
  ON orders USING gin ("orderNumber" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_customer_name
  ON orders USING gin ("customerName" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_customer_phone
  ON orders USING gin ("customerPhone" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_customer_email
  ON orders USING gin ("customerEmail" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_turbo_tracking
  ON orders USING gin ("turboTrackingNumber" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_turbo_shipment
  ON orders USING gin ("turboShipmentId" gin_trgm_ops);

-- ── guest_orders: same shape ──────────────────────────────────────────
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_order_number
  ON guest_orders USING gin ("orderNumber" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_guest_name
  ON guest_orders USING gin ("guestName" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_guest_phone
  ON guest_orders USING gin ("guestPhone" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_guest_email
  ON guest_orders USING gin ("guestEmail" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_turbo_tracking
  ON guest_orders USING gin ("turboTrackingNumber" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_turbo_shipment
  ON guest_orders USING gin ("turboShipmentId" gin_trgm_ops);

-- ── guest twin reconciliation: LOWER("orderNumber") = ANY($1) ─────────
-- Currently a full company scan on every page that returns guest orders.
-- Not expressible in Prisma → survives db push, keep it here + in deploy.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_company_lower_order_number
  ON orders ("companyId", lower("orderNumber"));
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_company_lower_order_number
  ON guest_orders ("companyId", lower("orderNumber"));

ANALYZE orders;
ANALYZE guest_orders;

-- =============================================================
-- Verify (should show Bitmap Index Scan on the trgm indexes):
--   EXPLAIN (ANALYZE, BUFFERS)
--   SELECT id FROM orders
--    WHERE "companyId" = '<companyId>'
--      AND ("orderNumber" ILIKE '%0100123%' OR "customerPhone" ILIKE '%0100123%');
--
-- Caveat: pg_trgm needs >= 3 characters to use the index. For 1-2 char
-- queries keep the seq scan but skip the count query (see P1 in the report).
-- =============================================================
