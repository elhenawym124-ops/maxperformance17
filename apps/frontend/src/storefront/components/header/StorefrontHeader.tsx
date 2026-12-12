import React from "react";
import GracefulHeader from "../GracefulHeader";
import { useStorefrontHeaderController } from "./useStorefrontHeaderController";
import { MensGroomingHeader } from "./subheaders/MensGroomingHeader";
import { RedlineAutoHeader } from "./subheaders/RedlineAutoHeader";
import { KhemetLuxeHeader } from "./subheaders/KhemetLuxeHeader";
import { ButcherAtelierHeader } from "./subheaders/ButcherAtelierHeader";
import { FarmisonButcherHeader } from "./subheaders/FarmisonButcherHeader";
import { WoodMartOrganicHeader } from "./subheaders/WoodMartOrganicHeader";
import { WoodmartElectronicsHeader } from "./subheaders/WoodmartElectronicsHeader";
import { LegacyDefaultOldHeader } from "./subheaders/LegacyDefaultOldHeader";
import { PcHubHeader } from "./subheaders/PcHubHeader";
import { DigitalCommandHeader } from "./subheaders/DigitalCommandHeader";
import { VelaFashionHeader } from "./subheaders/VelaFashionHeader";
import { BabyShopHeader } from "./subheaders/BabyShopHeader";
import { AcademyStageHeader } from "./subheaders/AcademyStageHeader";
import { StandardStorefrontHeader } from "./subheaders/StandardStorefrontHeader";
import { SenseHavenHeader } from "./subheaders/SenseHavenHeader";
import { ImpactSoundHeader } from "./subheaders/ImpactSoundHeader";
import { MarketplaceHeader } from "./subheaders/MarketplaceHeader";
import { LayaliHeader } from "./subheaders/LayaliHeader";
import { WarehouseMegaHeader } from "./subheaders/WarehouseMegaHeader";
import { PharmacyHeader } from "./subheaders/PharmacyHeader";
import { GroceryHeader } from "./subheaders/GroceryHeader";
import { LinesHeader } from "./subheaders/LinesHeader";
import { LinesBeautyHeader } from "./subheaders/LinesBeautyHeader";
import { MotionHeader } from "./subheaders/MotionHeader";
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
import { AzimuthHeader } from "./AzimuthHeader";
import { RuffHeader } from "./RuffHeader";
import { OceanwpHeader } from "./OceanwpHeader";
import { FlorilHeader } from "./subheaders/FlorilHeader";
import { ExpanseHeader } from "./subheaders/ExpanseHeader";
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
export const StorefrontHeader: React.FC<StorefrontHeaderProps> = (props) => {
  const controller = useStorefrontHeaderController(props);
  const { isMinimal, isAcademyStageHeader, isGracefulTheme, isMensGroomingPro, isRedlineAutoHeader, isKhemetLuxe, isKhemetUnifiedHeaderPath, isButcherAtelierHeader, isFarmisonButcherHeader, isWoodMartOrganicHeader, isWoodmartElectronicsHeader, isLegacyDefaultOldHeader, isPcHub, isDigitalCommandHeader, isVelaFashionHeader, isMarketplaceBazaarHeader, isWarehouseMegaHeader, isPharmacyHeader, isGroceryHeader } = controller as any;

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
