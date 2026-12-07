# Turbo AI Area Resolver & Governorate Map Guard (2026-11-25)

## Problem
Orders sent from storefront / WhatsApp auto-confirmation (`SYSTEM_WHATSAPP`) to Turbo Express with missing, English-only, or generic `city == governorate` values (e.g. `Giza`) arrived on Turbo as **"غير مكتملة" (`status_code: 18 / 99`)** without `expected_branch`, instead of **"قيد الانتظار"**.
Additionally, `governorateMapper.js` matched `compoundDistricts` via raw substring `.includes()` on street text, hijacking non-Cairo/Giza governorates (such as `الدقهلية`) into `أطراف القاهرة والجيزة`.

## Solution
1. **Single-Purpose AI Area Resolver (`apps/backend/services/turbo/turboAiAreaResolver.js`)**:
   - Checks Turbo's cached `governments` & `areas` map first (`0` AI calls on direct match).
   - When `area` is missing, generic, or unmatched, resolves an active AI key strictly from `public.ai_keys` (`resolveAiKey`), asks the AI to guess the closest area from Turbo's official area map, automatically determines/corrects the owning `governorate`, and programmatically verifies `(governorate, area)` exists in Turbo's map before persisting to the order.
   - Wired into `orderService.js` (auto-dispatch holds unresolved orders as `AREA_UNRESOLVED` instead of creating incomplete shipments on Turbo) and `controller/turbo/shipmentHandlers.js` (manual & bulk create).
2. **Standalone Enable/Disable Service Toggle**:
   - Independent ON/OFF switch exposed in both `/settings/turbo` (`TurboAiAreaCard.tsx` via `/api/v1/store-settings/turbo`) and `/shipping-companies` (`ShippingCompanyModal.tsx` via `/api/v1/shipping-companies`), persisted in `Company.settings.turboAiAreaResolverEnabled` and `ShippingCompany.settings.aiAreaResolverEnabled`.
3. **Governorate Mapper & Location Cache Fixes**:
   - Word-boundary matching and non-Cairo/Giza explicit governorate guard in `apps/backend/utils/turbo/governorateMapper.js`.
   - Shared `LocationService` cache passed into `ShipmentService` (`apps/backend/services/turboService.js` & `shipmentService.js`).

## Verification
- Backend syntax & relative require checks (`node scripts/check_syntax.js`, `node scripts/check_requires.js`).
- Targeted Jest tests (`turboAiAreaResolver.test.js`, `orderService.turboAutoCreate.test.js`, `turboController.createShipment.test.js`, `turboController.bulkCreateShipments.test.js`).
- Frontend Vitest (`TurboSettings.test.tsx`) & Vite production build.

## Follow-up (2026-12-07): governorate lock against same-named areas in far governorates

### Incident
Order `cmwxzht1r0a9rjuuste6ve3ui` (Swan) — address `مشروع 390 فدان عماره 544 شقه 6, 6th of October`.
The resolver correctly inferred `أطراف القاهرة والجيزة` from the address fields, but persisted
`governorate = بورسعيد` with `area = 6 اكتوبر` (`metadata.turboAreaResolution.source = ai_turbo_map`,
confidence `0.9`). Turbo created the shipment under **بور سعيد** (`expected_branch`), flagged
`العنوان خارج تغطية الفرع` and rerouted it to **قليوب** — extra delay and `shipping_cost = 91` collected
against `70` billed to the customer.

### Root cause
Turbo's map reuses the same area names across governorates: `6 اكتوبر` exists literally in
**بورسعيد (gov 21)**, `منطقة 6 اكتوبر` in المنيا, `شارع 6 اكتوبر` in الفيوم/القاهرة, `اكتوبر` in السويس,
while **أطراف القاهرة والجيزة (gov 28)** only has compound names (`6 أكتوبر الحي المتميز`, `حدائق أكتوبر`, …).
`matchAreaInList` therefore missed the real owner, and every remaining fallback below trusted a
governorate that contradicted the address:
1. Step 3 accepted the AI `governorate` whenever the guessed area existed in it.
2. Candidate governorates fed by `searchAreaByText` were added even when they were far governorates.
3. The last country-wide `searchAreaByText(guessedArea)` sweep returned the top hit (`بورسعيد`, score `1.0`)
   because `isAllowedGovForExplicit` only blocks when a governorate was written explicitly in the street text
   (the address was in English, so nothing was locked).

### Fix (`apps/backend/services/turbo/turboAiAreaResolver.js`)
- `staysInInferredGov(govObj, initialGov)` — same governorate, or same Greater-Cairo family, otherwise rejected.
- Applied to `addCandidateGov`, the step-3 `targetGov` selection, and the country-wide sweep.
- Result: the AI can still correct the *area*, but can never relocate a shipment out of the governorate
  inferred from the order's own address fields. When nothing else verifies, the resolution is left
  unresolved (`needs_details`) instead of writing a wrong governorate.

### Verification
- `apps/backend/tests/services/turbo/turboAiAreaResolver.test.js`: two new incident tests (country-wide sweep
  and AI-governorate contradiction) — both fail on the pre-fix code, both pass after.
- No change in the pre-existing failure set of `tests/services/turbo`, `tests/turbo_enhanced_address.test.js`,
  `tests/utils/__tests__/turbo-utils.test.js` (24 failed / 125 passed before → 24 failed / 127 passed after).


