import React from 'react';
const QuickViewModal = React.lazy(() => import('./QuickViewModal'));
import { useProductCardController } from './product-card/useProductCardController';
import type {
  ProductCardController,
  ProductCardProps,
  ProductCardVariant,
} from './product-card/productCardTypes';

// Subcomponent Variants
import { RedlineProductCard } from './product-card/variants/RedlineProductCard';
import { CompactProductCard } from './product-card/variants/CompactProductCard';
import { LuxuryProductCard } from './product-card/variants/LuxuryProductCard';
import { EditorialProductCard } from './product-card/variants/EditorialProductCard';
import { ButcherProductCard } from './product-card/variants/ButcherProductCard';
import { FarmisonProductCard } from './product-card/variants/FarmisonProductCard';
import { WoodMartOrganicProductCard } from './product-card/variants/WoodMartOrganicProductCard';
import { RetailProductCard } from './product-card/variants/RetailProductCard';
import { SenseProductCard } from './product-card/variants/SenseProductCard';
import { FastlyProductCard } from './product-card/variants/FastlyProductCard';
import { FashionProductCard } from './product-card/variants/FashionProductCard';
import { SpecialtyFrameProductCard } from './product-card/variants/SpecialtyFrameProductCard';
import { MinimalProductCard } from './product-card/variants/MinimalProductCard';
import { StandardProductCard } from './product-card/variants/StandardProductCard';
import { MarketplaceRowCard } from './product-card/variants/MarketplaceRowCard';
import { MarketplaceTileCard } from './product-card/variants/MarketplaceTileCard';
import { WarehouseProductCard } from './product-card/variants/WarehouseProductCard';
import { PharmacyProductCard } from './product-card/variants/PharmacyProductCard';
import { GroceryProductCard } from './product-card/variants/GroceryProductCard';

export type { ProductCardProps, ProductCardVariant, ProductCardController };

const renderVariant = (ctrl: ProductCardController): React.ReactNode => {
  if (ctrl.isRedLine) {
    return <RedlineProductCard ctrl={ctrl} />;
  }

  switch (ctrl.variant) {
    case 'compact':
      return <CompactProductCard ctrl={ctrl} />;
    case 'luxury':
      return <LuxuryProductCard ctrl={ctrl} />;
    case 'editorial':
    case 'editorial-bare':
      return <EditorialProductCard ctrl={ctrl} />;
    case 'butcher-black-label':
      return <ButcherProductCard ctrl={ctrl} />;
    case 'farmison-minimal':
      return <FarmisonProductCard ctrl={ctrl} />;
    case 'woodmart-organic':
      return <WoodMartOrganicProductCard ctrl={ctrl} />;
    case 'retail-air':
    case 'retail-direct':
      return <RetailProductCard ctrl={ctrl} />;
    case 'sense':
    case 'sense-feature':
      return <SenseProductCard ctrl={ctrl} />;
    case 'fastly-offer':
      return <FastlyProductCard ctrl={ctrl} />;
    case 'glass':
    case 'list':
    case 'playful':
    case 'pastel-fashion':
    case 'boutique-air':
      return <FashionProductCard ctrl={ctrl} />;
    case 'plant-bare':
    case 'harvest-crate':
    case 'carry-frame':
    case 'pedal-frame':
    case 'signal-rack':
      return <SpecialtyFrameProductCard ctrl={ctrl} />;
    case 'minimal':
      return <MinimalProductCard ctrl={ctrl} />;
    case 'marketplace-row':
      return <MarketplaceRowCard ctrl={ctrl} />;
    case 'marketplace-tile':
      return <MarketplaceTileCard ctrl={ctrl} />;
    case 'pharmacy-clinical':
      return <PharmacyProductCard ctrl={ctrl} />;
    case 'grocery-stepper':
      return <GroceryProductCard ctrl={ctrl} />;
    case 'warehouse-wholesale':
      return <WarehouseProductCard ctrl={ctrl} />;
    case 'overlay':
    case 'standard':
    default:
      return <StandardProductCard ctrl={ctrl} />;
  }
};

const ProductCard: React.FC<ProductCardProps> = React.memo((props) => {
  const ctrl = useProductCardController(props);

  return (
    <>
      {renderVariant(ctrl)}
      {ctrl.isQuickViewOpen ? (
        <React.Suspense fallback={null}>
          <QuickViewModal
            product={ctrl.product}
            isOpen={ctrl.isQuickViewOpen}
            onClose={() => ctrl.setIsQuickViewOpen(false)}
            currency={ctrl.currency}
            addToCartLabel={ctrl.storefrontSettings?.['addToCartLabel']}
            viewFullDetailsLabel={ctrl.storefrontSettings?.['viewFullDetailsLabel']}
          />
        </React.Suspense>
      ) : null}
    </>
  );
});

ProductCard.displayName = 'ProductCard';

export default ProductCard;
