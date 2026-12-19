# Shipping Returns Sync & Shared Turbo Webhook Fix — 2026-12-19

## Root Causes Found
1. **Shared Turbo Webhook Token Drop (`routes/turboWebhook.js`)**:
   After the tenant-isolation patch (`743f8b690`), `turboWebhook.js` called `prisma.company.findFirst(...)` for the incoming token and restricted order lookup to that single `companyId`. Multiple tenants share the same Turbo account/token (e.g., Flora + Swan + H2m, Sola + z22, RedLine + RedLine Alexandria), causing 750+ valid Swan webhooks (including returns and deliveries) to be dropped starting Dec 16.
2. **Turbo `/search-order` Queue Starvation (`services/turbo/trackingService.js`, `services/turboTrackingScheduler.js`)**:
   `returned_to_company`, `returned_received`, `returned_destroyed`, and `returned_missing` were not excluded/deprioritized from the 60-item rotation queue, wasting >73% of Cloudflare-throttled polling quota on closed returns.
3. **Partial Return (`R-`) & Multi-Carrier Sync Gaps (`controller/returnController.js`, `services/partialReturnService.js`, `services/turboStatusSyncService.js`)**:
   - `ensureShippingReturnRequestsSynced` blindly excluded all `R-` partial return orders even when the original order had no `ReturnRequest` (167 missing in Swan after Oct 1).
   - It missed Turbo return subtypes (`returned_received`, `returned_to_customer`, `returned_missing`, `returned_destroyed`, status codes 11/12/16/17/20) and non-Turbo `Shipment.status` return values (`RETURNED`, `RETURNED_AT_COMPANY`, `RETURNED_RECEIVED`, `RETURNED_DAMAGED`, `RETURNED_LOST`).
   - It filtered only by `order.createdAt >= cutoffDate`, missing older orders that returned recently (`updatedAt >= cutoffDate`).
   - `partialReturnService.ensureReturnOrder` created `R-` orders without creating a `ReturnRequest`.
   - `turboStatusSyncService.syncTurboStatusToOrder` fell through after syncing a partial return `R-` order and overwrote the original `DELIVERED` order to `RETURNED`.
4. **Network & Unified Carrier Status Sync (`services/shipping/networkShipmentSyncService.js`, `services/shipping/carrierStatusSync.js`)**:
   - Missing extended return statuses (`RETURNED_RECEIVED`, `RETURNED_DAMAGED`, `RETURNED_LOST`, `RETURNED_TO_COMPANY`, `RETURNED_TO_CUSTOMER`).
   - `networkShipmentSyncService` did not call `orderService.autoCreateReturnRequest` when transitioning a store order to `RETURNED`.

## Fixes
- **`routes/turboWebhook.js`**: Uses `findMany` to authorize all companies sharing a valid token and restricts lookup strictly to `companyId: { in: authorizedIds }`, preserving tenant isolation while fixing shared Turbo accounts.
- **`services/turbo/trackingService.js` & `services/turboTrackingScheduler.js`**: Excludes closed returns (`returned_received`, `returned_destroyed`, `returned_missing`) and fetches active shipments before `returned_to_company`.
- **`services/turboStatusSyncService.js`**: Returns early after syncing an `R-` partial return order so the original `DELIVERED` order is preserved.
- **`services/partialReturnService.js`**: Calls `orderService.autoCreateReturnRequest` when creating an `R-` order if neither order has one.
- **`controller/returnController.js`**: Syncs all Turbo return subtypes, all non-Turbo `Shipment.status` return statuses, recent `updatedAt` returns, and `R-` orders whose original order has no `ReturnRequest`, populating `trackingNumber`, `shippingCompanyId`, and `receivedStatus`.
- **`services/shipping/networkShipmentSyncService.js` & `services/shipping/carrierStatusSync.js`**: Recognizes all canonical return statuses and triggers `autoCreateReturnRequest` on `RETURNED` transitions.

## Verification
- Regression tests: `apps/backend/tests/controller/shippingReturnsSync.test.js`
- Existing suite: `turboStatusSyncService.notification.test.js`, `turboWebhookExchangeDelivery.test.js`
