import React from 'react';
const GracefulFooter = React.lazy(() => import('../GracefulFooter'));
const AutomotiveFooter = React.lazy(() => import('./AutomotiveFooter'));
import type { StorefrontFooterProps } from './storefrontFooter/footerTypes';
import { useStorefrontFooterController } from './storefrontFooter/useStorefrontFooterController';
const MensGroomingFooter = React.lazy(() =>
  import('./storefrontFooter/MensGroomingFooter').then((module) => ({ default: module.MensGroomingFooter })),
);
const ButcherAtelierFooter = React.lazy(() =>
  import('./storefrontFooter/ButcherAtelierFooter').then((module) => ({ default: module.ButcherAtelierFooter })),
);
const FarmisonButcherFooter = React.lazy(() =>
  import('./storefrontFooter/FarmisonButcherFooter').then((module) => ({ default: module.FarmisonButcherFooter })),
);
const WoodMartOrganicFooter = React.lazy(() =>
  import('./storefrontFooter/WoodMartOrganicFooter').then((module) => ({ default: module.WoodMartOrganicFooter })),
);
const WoodmartElectronicsFooter = React.lazy(() =>
  import('./storefrontFooter/WoodmartElectronicsFooter').then((module) => ({ default: module.WoodmartElectronicsFooter })),
);
const LegacyDefaultFooter = React.lazy(() =>
  import('./storefrontFooter/LegacyDefaultFooter').then((module) => ({ default: module.LegacyDefaultFooter })),
);
const AtelierNovaCommerceFooter = React.lazy(() =>
  import('./storefrontFooter/AtelierNovaCommerceFooter').then((module) => ({ default: module.AtelierNovaCommerceFooter })),
);
const VelaFashionFooter = React.lazy(() =>
  import('./storefrontFooter/VelaFashionFooter').then((module) => ({ default: module.VelaFashionFooter })),
);
const BabyShopFooter = React.lazy(() =>
  import('./storefrontFooter/BabyShopFooter').then((module) => ({ default: module.BabyShopFooter })),
);
const PcHubFooter = React.lazy(() =>
  import('./storefrontFooter/PcHubFooter').then((module) => ({ default: module.PcHubFooter })),
);
const SketchFooter = React.lazy(() =>
  import('./storefrontFooter/SketchFooter').then((module) => ({ default: module.SketchFooter })),
);
const AcademyStageFooter = React.lazy(() =>
  import('./storefrontFooter/AcademyStageFooter').then((module) => ({ default: module.AcademyStageFooter })),
);
const StandardStorefrontFooter = React.lazy(() =>
  import('./storefrontFooter/StandardStorefrontFooter').then((module) => ({ default: module.StandardStorefrontFooter })),
);
const LinesFooter = React.lazy(() =>
  import('./storefrontFooter/LinesFooter').then((module) => ({ default: module.LinesFooter })),
);
const LinesBeautyFooter = React.lazy(() =>
  import('./storefrontFooter/LinesBeautyFooter').then((module) => ({ default: module.LinesBeautyFooter })),
);
const AzimuthFooter = React.lazy(() =>
  import('./storefrontFooter/AzimuthFooter').then((module) => ({ default: module.AzimuthFooter })),
);
const MotionFooter = React.lazy(() =>
  import('./storefrontFooter/MotionFooter').then((module) => ({ default: module.MotionFooter })),
);
const StreamlineFooter = React.lazy(() =>
  import('./storefrontFooter/StreamlineFooter').then((module) => ({ default: module.StreamlineFooter })),
);
const LuxuryFashionFooter = React.lazy(() =>
  import('../../sections/luxury-fashion/LuxuryFashionFooter').then((module) => ({
    default: module.LuxuryFashionFooter,
  })),
);
const OceanwpStoreFooter = React.lazy(() =>
  import('../../sections/oceanwp-store/OceanwpStoreFooter').then((module) => ({
    default: module.OceanwpStoreFooter,
  })),
);
const GarderobeFooter = React.lazy(() => import('../../sections/garderobe/GarderobeFooter'));
const BeyoursFooter = React.lazy(() =>
  import('../../sections/beyours/BeyoursFooter').then((module) => ({
    default: module.BeyoursFooter,
  })),
);
const ChantillyFooter = React.lazy(() => import('../../sections/chantilly/ChantillyFooter'));
const KadenceFooter = React.lazy(() =>
  import('../../sections/kadence/KadenceFooter').then((module) => ({
    default: module.KadenceFooter,
  })),
);
const RuffFooter = React.lazy(() =>
  import('./storefrontFooter/RuffFooter').then((module) => ({ default: module.RuffFooter })),
);
const OceanwpFooter = React.lazy(() =>
  import('./OceanwpFooter').then((module) => ({ default: module.OceanwpFooter })),
);
const FlorilFooter = React.lazy(() =>
  import('./storefrontFooter/FlorilFooter').then((module) => ({ default: module.FlorilFooter })),
);
const LayaliFooter = React.lazy(() =>
  import('./storefrontFooter/LayaliFooter').then((module) => ({ default: module.LayaliFooter })),
);
const SenseHavenFooter = React.lazy(() =>
  import('./storefrontFooter/SenseHavenFooter').then((module) => ({ default: module.SenseHavenFooter })),
);
const ExpanseFooter = React.lazy(() =>
  import('./storefrontFooter/ExpanseFooter').then((module) => ({ default: module.ExpanseFooter })),
);
const ZidElegantFooter = React.lazy(
  () => import('../../sections/zid-elegant/ZidElegantFooter'),
);

const StorefrontFooterContent: React.FC<StorefrontFooterProps> = (props) => {
  const controller = useStorefrontFooterController(props);
  const {
    theme,
    isMinimal,
    isAutomotiveChassis,
    isMensGroomingPro,
    isButcherAtelierFooter,
    isFarmisonButcherFooter,
    isWoodMartOrganicFooter,
    isWoodmartElectronicsFooter,
    isLegacyDefaultOldFooter,
    isFashionRetailFooter,
    isAtelierNovaCommercePath,
    isVelaFashionFooter,
    isPcHub,
    isAcademyStageFooter,
    isAcademySketchFooter,
    displayStoreName,
    footerDescriptionText,
    footerCopyrightText,
    footerContactRows,
    socialIcons,
    footerLinksData,
    legalLinks,
    shouldForceDocumentNavigation,
  } = controller;

  // Soft Graceful — dedicated Texture-style dark footer
  if (theme.id === 'soft-graceful') {
    return <GracefulFooter />;
  }

  if (theme.footer?.variant === 'zid-elegant') {
    return (
      <React.Suspense fallback={null}>
        <ZidElegantFooter />
      </React.Suspense>
    );
  }

  if (theme.footer?.variant === 'oceanwp') {
    return <OceanwpFooter controller={controller} />;
  }

  if (
    theme.id === 'tpl-075-layali-dining' ||
    theme.footer?.variant === 'layali-luxe'
  ) {
    return <LayaliFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'lines') {
    return <LinesFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'lines-beauty') {
    return <LinesBeautyFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'floril') {
    return <FlorilFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'sense') {
    return <SenseHavenFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'expanse-furniture') {
    return <ExpanseFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'azimuth') {
    return <AzimuthFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'motion') {
    return <MotionFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'streamline') {
    return (
      <React.Suspense fallback={null}>
        <StreamlineFooter controller={controller} />
      </React.Suspense>
    );
  }

  if (theme.footer?.variant === 'garderobe') {
    return (
      <React.Suspense fallback={null}>
        <GarderobeFooter controller={controller} />
      </React.Suspense>
    );
  }

  if (theme.footer?.variant === 'beyours') {
    return (
      <React.Suspense fallback={null}>
        <BeyoursFooter controller={controller} />
      </React.Suspense>
    );
  }

  if (theme.footer?.variant === 'chantilly') {
    return (
      <React.Suspense fallback={null}>
        <ChantillyFooter controller={controller} />
      </React.Suspense>
    );
  }

  if (theme.footer?.variant === 'kadence') {
    return (
      <React.Suspense fallback={null}>
        <KadenceFooter controller={controller} />
      </React.Suspense>
    );
  }

  if (theme.footer?.variant === 'luxury-fashion') {
    return (
      <React.Suspense fallback={null}>
        <LuxuryFashionFooter controller={controller} />
      </React.Suspense>
    );
  }

  if (theme.footer?.variant === 'oceanwp-store') {
    return (
      <React.Suspense fallback={null}>
        <OceanwpStoreFooter controller={controller} />
      </React.Suspense>
    );
  }

  if (theme.footer?.variant === 'ruff') {
    return <RuffFooter />;
  }

  if (isAutomotiveChassis && !isMinimal) {
    return (
      <AutomotiveFooter
        displayStoreName={displayStoreName}
        descriptionText={footerDescriptionText}
        copyrightText={footerCopyrightText}
        contactRows={footerContactRows}
        socialIcons={socialIcons}
        linksData={footerLinksData}
        legalLinks={legalLinks}
        shouldForceDocumentNavigation={shouldForceDocumentNavigation}
        direction={theme.direction}
      />
    );
  }

  if (isMensGroomingPro && !isMinimal) {
    return <MensGroomingFooter controller={controller} />;
  }

  if (isFarmisonButcherFooter) {
    return <FarmisonButcherFooter controller={controller} />;
  }

  if (isWoodmartElectronicsFooter) {
    return <WoodmartElectronicsFooter controller={controller} />;
  }

  if (isWoodMartOrganicFooter) {
    return <WoodMartOrganicFooter controller={controller} />;
  }

  if (isButcherAtelierFooter) {
    return <ButcherAtelierFooter controller={controller} />;
  }

  if (isLegacyDefaultOldFooter && !isMinimal) {
    return <LegacyDefaultFooter controller={controller} />;
  }

  if (isFashionRetailFooter && isAtelierNovaCommercePath) {
    return <AtelierNovaCommerceFooter controller={controller} />;
  }

  if (isVelaFashionFooter) {
    return <VelaFashionFooter controller={controller} />;
  }

  if (theme.footer?.variant === 'baby-shop' && !isMinimal) {
    return <BabyShopFooter controller={controller} />;
  }

  if (isPcHub && !isMinimal) {
    return <PcHubFooter controller={controller} />;
  }

  if (isAcademySketchFooter && !isMinimal) {
    return <SketchFooter controller={controller} />;
  }

  if (isAcademyStageFooter && !isMinimal) {
    return <AcademyStageFooter controller={controller} />;
  }

  return <StandardStorefrontFooter controller={controller} />;
};

const StorefrontFooter: React.FC<StorefrontFooterProps> = (props) => (
  <React.Suspense fallback={null}>
    <StorefrontFooterContent {...props} />
  </React.Suspense>
);

export default StorefrontFooter;
