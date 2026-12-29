import React from 'react';
import type { ProductInfoProps } from './product-info/productInfoTypes';
import { useProductInfoController } from './product-info/useProductInfoController';
import { ProductInfoLoadingSkeleton } from './product-info/components/ProductInfoLoadingSkeleton';
import { ProductInfoErrorState } from './product-info/components/ProductInfoErrorState';

// Subcomponent buyboxes (loaded on demand so stores only download their own variant)
import {
  loadSoftGracefulBuybox,
  loadAtelierBuybox,
  loadBoutiqueLedgerBuybox,
  loadGearLoadoutBuybox,
  loadButcherAtelierBuybox,
  loadFarmisonBuybox,
  loadWoodMartOrganicBuybox,
  loadZenOrganicBuybox,
  loadPlayfulStoryBuybox,
  loadIntruderNftBuybox,
  loadElessiBagBuybox,
  loadElessiPlantBuybox,
  loadElessiOrganicBuybox,
  loadElessiBikeBuybox,
  loadElessiSpecialtyBuybox,
  loadElessiDigitalBuybox,
  loadElessiMainBuybox,
  loadMarketplaceBuybox,
  loadStandardBuybox,
  loadImpactPdpBuybox,
  loadShofyBuybox,
} from './product-info/buyboxLoaders';
import { useRecordRecentlyViewed } from '../hooks/useRecentlyViewedProducts';

const SoftGracefulBuybox = React.lazy(() =>
  loadSoftGracefulBuybox().then((m) => ({ default: m.SoftGracefulBuybox })),
);
const AtelierBuybox = React.lazy(() =>
  loadAtelierBuybox().then((m) => ({ default: m.AtelierBuybox })),
);
const BoutiqueLedgerBuybox = React.lazy(() =>
  loadBoutiqueLedgerBuybox().then((m) => ({ default: m.BoutiqueLedgerBuybox })),
);
const GearLoadoutBuybox = React.lazy(() =>
  loadGearLoadoutBuybox().then((m) => ({ default: m.GearLoadoutBuybox })),
);
const ButcherAtelierBuybox = React.lazy(() =>
  loadButcherAtelierBuybox().then((m) => ({ default: m.ButcherAtelierBuybox })),
);
const FarmisonBuybox = React.lazy(() =>
  loadFarmisonBuybox().then((m) => ({ default: m.FarmisonBuybox })),
);
const WoodMartOrganicBuybox = React.lazy(() =>
  loadWoodMartOrganicBuybox().then((m) => ({ default: m.WoodMartOrganicBuybox })),
);
const ZenOrganicBuybox = React.lazy(() =>
  loadZenOrganicBuybox().then((m) => ({ default: m.ZenOrganicBuybox })),
);
const PlayfulStoryBuybox = React.lazy(() =>
  loadPlayfulStoryBuybox().then((m) => ({ default: m.PlayfulStoryBuybox })),
);
const IntruderNftBuybox = React.lazy(() =>
  loadIntruderNftBuybox().then((m) => ({ default: m.IntruderNftBuybox })),
);
const ElessiBagBuybox = React.lazy(() =>
  loadElessiBagBuybox().then((m) => ({ default: m.ElessiBagBuybox })),
);
const ElessiPlantBuybox = React.lazy(() =>
  loadElessiPlantBuybox().then((m) => ({ default: m.ElessiPlantBuybox })),
);
const ElessiOrganicBuybox = React.lazy(() =>
  loadElessiOrganicBuybox().then((m) => ({ default: m.ElessiOrganicBuybox })),
);
const ElessiBikeBuybox = React.lazy(() =>
  loadElessiBikeBuybox().then((m) => ({ default: m.ElessiBikeBuybox })),
);
const ElessiSpecialtyBuybox = React.lazy(() =>
  loadElessiSpecialtyBuybox().then((m) => ({ default: m.ElessiSpecialtyBuybox })),
);
const ElessiDigitalBuybox = React.lazy(() =>
  loadElessiDigitalBuybox().then((m) => ({ default: m.ElessiDigitalBuybox })),
);
const ElessiMainBuybox = React.lazy(() =>
  loadElessiMainBuybox().then((m) => ({ default: m.ElessiMainBuybox })),
);
const MarketplaceBuybox = React.lazy(() =>
  loadMarketplaceBuybox().then((m) => ({ default: m.MarketplaceBuybox })),
);
const StandardBuybox = React.lazy(() =>
  loadStandardBuybox().then((m) => ({ default: m.StandardBuybox })),
);
const ImpactPdpBuybox = React.lazy(() =>
  loadImpactPdpBuybox().then((m) => ({ default: m.ImpactPdpBuybox })),
);
const ShofyBuybox = React.lazy(() =>
  loadShofyBuybox().then((m) => ({ default: m.ShofyBuybox })),
);

// Re-export conversion and navigation helpers for backwards compatibility and unit test suites
export {
  isProductInfoConversionModuleEnabled,
  shouldProductInfoAddToCartOpenCart,
  shouldProductInfoAddToCartOpenEmbeddedCheckout,
  shouldProductInfoMobileStickyOpenVariantSheet,
} from './product-info/productInfoHelpers';

export const ProductInfo: React.FC<ProductInfoProps> = (props) => {
  const ctrl = useProductInfoController(props);
  useRecordRecentlyViewed(ctrl.product);

  if (ctrl.isLoading) {
    return <ProductInfoLoadingSkeleton />;
  }

  if (ctrl.error || !ctrl.product) {
    return (
      <ProductInfoErrorState
        refetch={ctrl.refetch}
        homePath={ctrl.homePath}
        shopPath={ctrl.shopPath}
        prefersArabicCopy={ctrl.prefersArabicCopy}
      />
    );
  }

  // Route to the appropriate modular buybox according to theme and variant
  const renderBuybox = () => {
    if (ctrl.theme?.id === 'tpl-009-modular-catalog-kids-fashion') {
      return <ImpactPdpBuybox ctrl={ctrl} />;
    }

    if (ctrl.isGracefulInfo) {
      return <SoftGracefulBuybox ctrl={ctrl} />;
    }

    if (ctrl.variant === 'shofy-buybox') {
      return <ShofyBuybox ctrl={ctrl} />;
    }

    if (ctrl.variant === 'atelier-buybox') {
      return <AtelierBuybox ctrl={ctrl} />;
    }

    if (ctrl.variant === 'boutique-ledger') {
      return <BoutiqueLedgerBuybox ctrl={ctrl} />;
    }

    if (ctrl.variant === 'gear-loadout') {
      return <GearLoadoutBuybox ctrl={ctrl} />;
    }

    if (ctrl.variant === 'woodmart-organic-buybox') {
      return <WoodMartOrganicBuybox ctrl={ctrl} />;
    }

    if (ctrl.isFarmisonBuybox) {
      return <FarmisonBuybox ctrl={ctrl} />;
    }

    if (ctrl.isButcherAtelier) {
      return <ButcherAtelierBuybox ctrl={ctrl} />;
    }

    if (ctrl.isZenOrganic) {
      return <ZenOrganicBuybox ctrl={ctrl} />;
    }

    if (ctrl.variant === 'playful-story') {
      return <PlayfulStoryBuybox ctrl={ctrl} />;
    }

    if (ctrl.isIntruderNft) {
      return <IntruderNftBuybox ctrl={ctrl} />;
    }

    if (ctrl.isElessiBagBuybox) {
      return <ElessiBagBuybox ctrl={ctrl} />;
    }

    if (ctrl.isElessiPlantBuybox) {
      return <ElessiPlantBuybox ctrl={ctrl} />;
    }

    if (ctrl.isElessiOrganicBuybox) {
      return <ElessiOrganicBuybox ctrl={ctrl} />;
    }

    if (ctrl.isElessiBikeBuybox) {
      return <ElessiBikeBuybox ctrl={ctrl} />;
    }

    if (
      ctrl.isElessiGiftBuybox ||
      ctrl.isElessiPetBuybox ||
      ctrl.isElessiWatchBuybox ||
      ctrl.isElessiGarageBuybox
    ) {
      return <ElessiSpecialtyBuybox ctrl={ctrl} />;
    }

    if (ctrl.isElessiDigitalBuybox) {
      return <ElessiDigitalBuybox ctrl={ctrl} />;
    }

    if (ctrl.isAnyElessiBuybox) {
      return <ElessiMainBuybox ctrl={ctrl} />;
    }

    if (
      ctrl.variant === 'marketplace-bazaar' ||
      ctrl.isMarketplaceBazaar ||
      ctrl.theme?.id?.includes('marketplace-avenue')
    ) {
      return <MarketplaceBuybox ctrl={ctrl} />;
    }

    return <StandardBuybox ctrl={ctrl} />;
  };

  return (
    <React.Suspense fallback={<ProductInfoLoadingSkeleton />}>
      {renderBuybox()}
    </React.Suspense>
  );
};

ProductInfo.displayName = 'ProductInfo';

export default ProductInfo;
