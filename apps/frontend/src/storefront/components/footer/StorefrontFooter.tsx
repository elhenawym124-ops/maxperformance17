import React from 'react';
import GracefulFooter from '../GracefulFooter';
import AutomotiveFooter from './AutomotiveFooter';
import type { StorefrontFooterProps } from './storefrontFooter/footerTypes';
import { useStorefrontFooterController } from './storefrontFooter/useStorefrontFooterController';
import { MensGroomingFooter } from './storefrontFooter/MensGroomingFooter';
import { ButcherAtelierFooter } from './storefrontFooter/ButcherAtelierFooter';
import { FarmisonButcherFooter } from './storefrontFooter/FarmisonButcherFooter';
import { WoodMartOrganicFooter } from './storefrontFooter/WoodMartOrganicFooter';
import { WoodmartElectronicsFooter } from './storefrontFooter/WoodmartElectronicsFooter';
import { LegacyDefaultFooter } from './storefrontFooter/LegacyDefaultFooter';
import { AtelierNovaCommerceFooter } from './storefrontFooter/AtelierNovaCommerceFooter';
import { VelaFashionFooter } from './storefrontFooter/VelaFashionFooter';
import { BabyShopFooter } from './storefrontFooter/BabyShopFooter';
import { PcHubFooter } from './storefrontFooter/PcHubFooter';
import { AcademyStageFooter } from './storefrontFooter/AcademyStageFooter';
import { StandardStorefrontFooter } from './storefrontFooter/StandardStorefrontFooter';
import { LinesFooter } from './storefrontFooter/LinesFooter';
import { LinesBeautyFooter } from './storefrontFooter/LinesBeautyFooter';
import { AzimuthFooter } from './storefrontFooter/AzimuthFooter';
import { MotionFooter } from './storefrontFooter/MotionFooter';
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
import { RuffFooter } from './storefrontFooter/RuffFooter';
import { OceanwpFooter } from './OceanwpFooter';
import { FlorilFooter } from './storefrontFooter/FlorilFooter';
import { LayaliFooter } from './storefrontFooter/LayaliFooter';
import { SenseHavenFooter } from './storefrontFooter/SenseHavenFooter';
import { ExpanseFooter } from './storefrontFooter/ExpanseFooter';
const ZidElegantFooter = React.lazy(
  () => import('../../sections/zid-elegant/ZidElegantFooter'),
);

const StorefrontFooter: React.FC<StorefrontFooterProps> = (props) => {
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

  if (isAcademyStageFooter && !isMinimal) {
    return <AcademyStageFooter controller={controller} />;
  }

  return <StandardStorefrontFooter controller={controller} />;
};

export default StorefrontFooter;
