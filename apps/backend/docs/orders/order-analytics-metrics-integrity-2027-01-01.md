# Order Analytics Metrics Integrity Fix (2027-01-01)

Fixed the inconsistencies found on `/orders/analytics` (last 30 days and previous month review):

- `/api/v1/reports/orders-detailed` now returns a unified six-bucket `funnel` (delivered, in transit, warehouse/preparing, needs follow-up, cancelled, returned) computed from the same order + shipment classification. Bucket order counts and piece counts now sum to `totalOrders` and `totalPieces`.
- Added `effectiveStatusDistribution` so lifecycle counts use the same effective/status source as `statusPiecesDistribution` (including custom statuses such as `WITH_THE_CAPTAIN`).
- Added `metrics.inTransitRevenue` (value of all orders currently with a carrier, all payment methods).
- Warehouse/preparing statuses now cover current enum values (`READY`, `READY_TO_SHIP`, `PREPARING`, `PROCESSING`, `QUALITY_CHECK`, `PACKAGED`, `PENDING_PREPARATION`, `ON_HOLD_PREP`, etc.) instead of legacy names, and the frontend no longer labels `pendingFulfillmentCount` as warehouse-ready.
- COD collected now uses `metrics.codDeliveredRevenue`; lost value uses `returnedRevenue + cancelledRevenue`; in-transit value uses `inTransitRevenue` with legacy fallbacks.
- Rolling day presets (`7`, `14`, `30`, etc.) now cover the last N complete days ending yesterday, so partial today no longer skews daily averages.
- Funnel labels/cards now use multi-status filters and accurate labels (`قيد التجهيز`, `تحتاج متابعة`).

## Verification

- Backend Jest: `apps/backend/tests/controller/reportsController.test.js` (7/7 passed).
- Frontend Jest: `analyticsCalculations.test.ts`, `OrdersAnalyticsData.test.ts` (12/12 passed).
- Frontend Vitest: `OrdersAnalytics.test.tsx`, `OrdersMetricsStrip.test.tsx` (8/8 passed).
- Local browser verification against the production-proxied fixture: bucket sum 10 orders / 16 pieces, COD 1,200 vs total realized 1,500, in-transit value 800, lost value 350, lifecycle includes `WITH_THE_CAPTAIN` with 2 pieces, zero console/network errors.

## Terminal Failure and Shipping-Lost Follow-up

- `SHORTAGE_FAILED` (عجز نهائي) and `LOST` (مفقود في الشحن) are now terminal loss statuses. They are excluded from in-transit, warehouse and pending buckets, included in the cancelled/lost bucket, and their order value is part of lost revenue.
- `STOCK_SHORTAGE` remains an open stock-shortage status (needs procurement/follow-up), not a final loss.
- `LOST` is also tracked separately as shipping loss: `metrics.shippingLostOrders`, `metrics.shippingLostRevenue`, and per-carrier `lostOrders` / `lostValue` (shown in the carrier row as «مفقود بالشحن»).
- `orderEffectiveStatus` now preserves terminal/prep-complete statuses (`OUT_FOR_DELIVERY`, `PARTIALLY_DELIVERED`, `SHORTAGE_FAILED`, `REJECTED`, `FAILED`) so stale preparation metadata cannot remap them to `PROCESSING`.
- The company dashboard stage map now places `SHORTAGE_FAILED` and `LOST` in `lost`, so dashboard sales exclude them consistently.
- UI labels reflect the wider loss bucket: «ملغي/فاقد» and «فاقد (ملغي/مرتجع/مفقود)».
