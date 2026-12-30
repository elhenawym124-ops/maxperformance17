import React from "react";
const GracefulHeader = React.lazy(() => import("../GracefulHeader"));
import { useStorefrontHeaderController } from "./useStorefrontHeaderController";
const MensGroomingHeader = React.lazy(() =>
  import("./subheaders/MensGroomingHeader").then((module) => ({ default: module.MensGroomingHeader })),
);
const RedlineAutoHeader = React.lazy(() =>
  import("./subheaders/RedlineAutoHeader").then((module) => ({ default: module.RedlineAutoHeader })),
);
const KhemetLuxeHeader = React.lazy(() =>
  import("./subheaders/KhemetLuxeHeader").then((module) => ({ default: module.KhemetLuxeHeader })),
);
const ButcherAtelierHeader = React.lazy(() =>
  import("./subheaders/ButcherAtelierHeader").then((module) => ({ default: module.ButcherAtelierHeader })),
);
const FarmisonButcherHeader = React.lazy(() =>
  import("./subheaders/FarmisonButcherHeader").then((module) => ({ default: module.FarmisonButcherHeader })),
);
const WoodMartOrganicHeader = React.lazy(() =>
  import("./subheaders/WoodMartOrganicHeader").then((module) => ({ default: module.WoodMartOrganicHeader })),
);
const WoodmartElectronicsHeader = React.lazy(() =>
  import("./subheaders/WoodmartElectronicsHeader").then((module) => ({ default: module.WoodmartElectronicsHeader })),
);
const LegacyDefaultOldHeader = React.lazy(() =>
  import("./subheaders/LegacyDefaultOldHeader").then((module) => ({ default: module.LegacyDefaultOldHeader })),
);
const PcHubHeader = React.lazy(() =>
  import("./subheaders/PcHubHeader").then((module) => ({ default: module.PcHubHeader })),
);
const DigitalCommandHeader = React.lazy(() =>
  import("./subheaders/DigitalCommandHeader").then((module) => ({ default: module.DigitalCommandHeader })),
);
const VelaFashionHeader = React.lazy(() =>
  import("./subheaders/VelaFashionHeader").then((module) => ({ default: module.VelaFashionHeader })),
);
const BabyShopHeader = React.lazy(() =>
  import("./subheaders/BabyShopHeader").then((module) => ({ default: module.BabyShopHeader })),
);
const SketchHeader = React.lazy(() =>
  import("./subheaders/SketchHeader").then((module) => ({ default: module.SketchHeader })),
);
const AcademyStageHeader = React.lazy(() =>
  import("./subheaders/AcademyStageHeader").then((module) => ({ default: module.AcademyStageHeader })),
);
const StandardStorefrontHeader = React.lazy(() =>
  import("./subheaders/StandardStorefrontHeader").then((module) => ({ default: module.StandardStorefrontHeader })),
);
const SenseHavenHeader = React.lazy(() =>
  import("./subheaders/SenseHavenHeader").then((module) => ({ default: module.SenseHavenHeader })),
);
const ImpactSoundHeader = React.lazy(() =>
  import("./subheaders/ImpactSoundHeader").then((module) => ({ default: module.ImpactSoundHeader })),
);
const MarketplaceHeader = React.lazy(() =>
  import("./subheaders/MarketplaceHeader").then((module) => ({ default: module.MarketplaceHeader })),
);
const LayaliHeader = React.lazy(() =>
  import("./subheaders/LayaliHeader").then((module) => ({ default: module.LayaliHeader })),
);
const WarehouseMegaHeader = React.lazy(() =>
  import("./subheaders/WarehouseMegaHeader").then((module) => ({ default: module.WarehouseMegaHeader })),
);
const PharmacyHeader = React.lazy(() =>
  import("./subheaders/PharmacyHeader").then((module) => ({ default: module.PharmacyHeader })),
);
const GroceryHeader = React.lazy(() =>
  import("./subheaders/GroceryHeader").then((module) => ({ default: module.GroceryHeader })),
);
const LinesHeader = React.lazy(() =>
  import("./subheaders/LinesHeader").then((module) => ({ default: module.LinesHeader })),
);
const LinesBeautyHeader = React.lazy(() =>
  import("./subheaders/LinesBeautyHeader").then((module) => ({ default: module.LinesBeautyHeader })),
);
const MotionHeader = React.lazy(() =>
  import("./subheaders/MotionHeader").then((module) => ({ default: module.MotionHeader })),
);
const StreamlineHeader = React.lazy(() =>
  import("./subheaders/StreamlineHeader").then((module) => ({ default: module.StreamlineHeader })),
);
const LuxuryFashionHeader = React.lazy(() =>
  import("../../sections/luxury-fashion/LuxuryFashionHeader").then((module) => ({
    default: module.LuxuryFashionHeader,
  })),
);
const OceanwpStoreHeader = React.lazy(() =>
  import("../../sections/oceanwp-store/OceanwpStoreHeader").then((module) => ({
    default: module.OceanwpStoreHeader,
  })),
);
const GarderobeHeader = React.lazy(() =>
  import("../../sections/garderobe/GarderobeHeader").then((module) => ({
    default: module.GarderobeHeader,
  })),
);
const KadenceHeader = React.lazy(() =>
  import("../../sections/kadence/KadenceHeader").then((module) => ({
    default: module.KadenceHeader,
  })),
);
const BeyoursHeader = React.lazy(() =>
  import("../../sections/beyours/BeyoursHeader").then((module) => ({
    default: module.BeyoursHeader,
  })),
);
const ChantillyHeader = React.lazy(() =>
  import("../../sections/chantilly/ChantillyHeader").then((module) => ({
    default: module.ChantillyHeader,
  })),
);
const AzimuthHeader = React.lazy(() =>
  import("./AzimuthHeader").then((module) => ({ default: module.AzimuthHeader })),
);
const RuffHeader = React.lazy(() =>
  import("./RuffHeader").then((module) => ({ default: module.RuffHeader })),
);
const OceanwpHeader = React.lazy(() =>
  import("./OceanwpHeader").then((module) => ({ default: module.OceanwpHeader })),
);
const FlorilHeader = React.lazy(() =>
  import("./subheaders/FlorilHeader").then((module) => ({ default: module.FlorilHeader })),
);
const ExpanseHeader = React.lazy(() =>
  import("./subheaders/ExpanseHeader").then((module) => ({ default: module.ExpanseHeader })),
);
const ZidElegantHeader = React.lazy(
  () => import("../../sections/zid-elegant/ZidElegantHeader"),
);
import {
  StorefrontHomeLink,
  resolveStorefrontDocumentLanguage,
  parsePositiveNumber,
  ARABIC_SCRIPT_PATTERN,
  isRuntimePharmacyThemeId,
} from "./storefrontHeaderHelpers";
import type { StorefrontHeaderProps } from "./storefrontHeaderTypes";

/**
 * StorefrontHeader coordinator component.
 * Dispatches to specialized domain header layouts based on active storefront theme configuration.
 */
const StorefrontHeaderContent: React.FC<StorefrontHeaderProps> = (props) => {
  const controller = useStorefrontHeaderController(props);
  const { isMinimal, isAcademyStageHeader, isAcademySketchHeader, isGracefulTheme, isMensGroomingPro, isRedlineAutoHeader, isKhemetLuxe, isKhemetUnifiedHeaderPath, isButcherAtelierHeader, isFarmisonButcherHeader, isWoodMartOrganicHeader, isWoodmartElectronicsHeader, isLegacyDefaultOldHeader, isPcHub, isDigitalCommandHeader, isVelaFashionHeader, isMarketplaceBazaarHeader, isWarehouseMegaHeader, isPharmacyHeader, isGroceryHeader } = controller as any;

  if (controller.theme?.header?.variant === "zid-elegant" && !isMinimal) {
    return (
      <React.Suspense fallback={<div className="min-h-[89px] lg:min-h-[174px]" />}>
        <ZidElegantHeader search={props.search} />
      </React.Suspense>
    );
  }

  if (controller.theme?.header?.variant === "expanse-furniture") {
    return <ExpanseHeader controller={controller} />;
  }

  if (controller.theme?.header?.variant === "oceanwp") {
    return <OceanwpHeader controller={controller} />;
  }

  if (
    controller.theme?.id === "tpl-075-layali-dining" ||
    controller.theme?.header?.variant === "layali-luxe"
  ) {
    return <LayaliHeader controller={controller} />;
  }

  if (controller.theme?.header?.variant === "floril") {
    return <FlorilHeader controller={controller} />;
  }

  if (controller.theme?.header?.variant === "sense") {
    return <SenseHavenHeader controller={controller} />;
  }

  // Lines / Glozin editorial kids-fashion header
  if (controller.theme?.header?.variant === "lines") {
    return <LinesHeader controller={controller} />;
  }

  // Lines / Coconut Cosmetics beauty header
  if (controller.theme?.header?.variant === "lines-beauty") {
    return <LinesBeautyHeader controller={controller} />;
  }

  // Azimuth / Workout editorial activewear header
  if (controller.theme?.header?.variant === "azimuth") {
    return <AzimuthHeader controller={controller} />;
  }

  // Motion / Shopify Motion activewear header
  if (controller.theme?.header?.variant === "motion") {
    return <MotionHeader controller={controller} />;
  }

  // Streamline / Archetype activewear header
  if (controller.theme?.header?.variant === "streamline") {
    return (
      <React.Suspense fallback={null}>
        <StreamlineHeader controller={controller} />
      </React.Suspense>
    );
  }

  // Garderobe / Blocksy editorial fashion header
  if (controller.theme?.header?.variant === "garderobe") {
    return (
      <React.Suspense fallback={null}>
        <GarderobeHeader controller={controller} />
      </React.Suspense>
    );
  }

  // Be Yours beauty editorial header
  if (controller.theme?.header?.variant === "beyours") {
    return (
      <React.Suspense fallback={null}>
        <BeyoursHeader controller={controller} />
      </React.Suspense>
    );
  }

  // Chantilly / Symmetry swimwear editorial header
  if (controller.theme?.header?.variant === "chantilly") {
    return (
      <React.Suspense fallback={<div className="min-h-[101px]" />}>
        <ChantillyHeader controller={controller} />
      </React.Suspense>
    );
  }

  // Kadence Leather Shop editorial header
  if (controller.theme?.header?.variant === "kadence") {
    return (
      <React.Suspense fallback={null}>
        <KadenceHeader controller={controller} />
      </React.Suspense>
    );
  }

  // Luxury Fashion / EasyOrders editorial header
  if (controller.theme?.header?.variant === "luxury-fashion") {
    return (
      <React.Suspense fallback={null}>
        <LuxuryFashionHeader controller={controller} />
      </React.Suspense>
    );
  }

  // OceanWP Store: social top bar + classic centred fashion header
  if (controller.theme?.header?.variant === "oceanwp-store") {
    return (
      <React.Suspense fallback={<div className="min-h-[138px]" />}>
        <OceanwpStoreHeader controller={controller} />
      </React.Suspense>
    );
  }

  // Rafiq / Crush-Ruff pets header
  if (controller.theme?.header?.variant === "ruff") {
    return <RuffHeader controller={controller} />;
  }

  // 0. WoodMart Electronics 3-band header (utility bar + search header + category nav)
  if (isWoodmartElectronicsHeader && !isMinimal) {
    return <WoodmartElectronicsHeader controller={controller} />;
  }

  // 0. WoodMart Organic transparent-overlay-to-dark-sticky header
  if (isWoodMartOrganicHeader && !isMinimal) {
    return <WoodMartOrganicHeader controller={controller} />;
  }

  // 0. Pharmacy clinical high-trust header (medical search + Rx consultation)
  if (isPharmacyHeader && !isMinimal) {
    return <PharmacyHeader controller={controller} />;
  }

  // 0. Supermarket / Grocery fresh header
  if (isGroceryHeader && !isMinimal) {
    return <GroceryHeader controller={controller} />;
  }

  if (isAcademySketchHeader && !isMinimal) {
    return <SketchHeader controller={controller} />;
  }

  if (isAcademyStageHeader && !isMinimal) {
    return <AcademyStageHeader controller={controller} />;
  }

  // 0. Warehouse Mega-Search Header (Shopify Warehouse for wholesale / abayas)
  if (isWarehouseMegaHeader && !isMinimal) {
    return <WarehouseMegaHeader controller={controller} />;
  }

  // 0. Department-store marketplace header (navy utility + search + red category bar)
  if (isMarketplaceBazaarHeader && !isMinimal) {
    return <MarketplaceHeader controller={controller} />;
  }

  // 1. Soft Graceful theme header
  if (isGracefulTheme && !isMinimal) {
    return <GracefulHeader search={props.search} />;
  }

  // 2. Mens Grooming Pro dark navy header
  if (isMensGroomingPro && !isMinimal) {
    return <MensGroomingHeader controller={controller} />;
  }

  // 3. Redline Auto telemetry rail header
  if (isRedlineAutoHeader && !isMinimal) {
    return <RedlineAutoHeader controller={controller} />;
  }

  // 4. Khemet Luxe minimal (checkout) or unified luxury fashion header
  if ((isKhemetLuxe && isMinimal) || isKhemetUnifiedHeaderPath) {
    return <KhemetLuxeHeader controller={controller} />;
  }

  // 5. Butcher Atelier & Farmison Butcher headers
  if (isFarmisonButcherHeader && !isMinimal) {
    return <FarmisonButcherHeader controller={controller} />;
  }
  if (isButcherAtelierHeader && !isMinimal) {
    return <ButcherAtelierHeader controller={controller} />;
  }

  // 6. Legacy default / Fastly header
  if (isLegacyDefaultOldHeader && !isMinimal) {
    return <LegacyDefaultOldHeader controller={controller} />;
  }

  // 7. PC Hub high-density electronics header
  if (isPcHub && !isMinimal) {
    return <PcHubHeader controller={controller} />;
  }

  // 8. Digital Command tech desk header
  if (isDigitalCommandHeader && !isMinimal) {
    return <DigitalCommandHeader controller={controller} />;
  }

  // 9. Vela Fashion editorial header
  if (isVelaFashionHeader && !isMinimal) {
    return <VelaFashionHeader controller={controller} />;
  }

  if (controller.isImpactSoundHeader && !isMinimal) {
    return <ImpactSoundHeader controller={controller} />;
  }

  // 9b. Baby Shop playful header
  if (controller.theme?.header?.variant === "baby-shop" && !isMinimal) {
    return <BabyShopHeader controller={controller} />;
  }

  // 10. Standard storefront multi-theme responsive header
  return <StandardStorefrontHeader controller={controller} />;
};

export const StorefrontHeader: React.FC<StorefrontHeaderProps> = (props) => (
  <React.Suspense fallback={<div className="min-h-[72px] lg:min-h-[80px]" aria-hidden="true" />}>
    <StorefrontHeaderContent {...props} />
  </React.Suspense>
);

// For the public store's layout only. It has no placeholder of its own: the
// store's page-level Suspense keeps the skeleton up until this theme's header
// chunk has arrived, so nothing moves when the header appears. Anything rendered
// outside that boundary (the studio preview) must use the default export.
export const StorefrontHeaderInShell = React.memo(StorefrontHeaderContent);

const MemoStorefrontHeader = React.memo(StorefrontHeader);
export default MemoStorefrontHeader;

export {
  StorefrontHomeLink,
  resolveStorefrontDocumentLanguage,
  parsePositiveNumber,
  ARABIC_SCRIPT_PATTERN,
  isRuntimePharmacyThemeId,
};
export type { StorefrontHeaderProps } from "./storefrontHeaderTypes";
