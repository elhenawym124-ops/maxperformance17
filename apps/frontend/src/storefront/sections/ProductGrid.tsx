import React from 'react';
import type { ProductGridProps } from './product-grid/gridTypes';
import { MarketplaceTabsGrid } from './product-grid/MarketplaceTabsGrid';
import { MarketplaceRailGrid } from './product-grid/MarketplaceRailGrid';
import { BabyShopGrid } from './product-grid/BabyShopGrid';
import {
  useProductGridController,
  ProductGridLoadingSection,
  ProductGridErrorSection,
  ButcherAtelierProductGrid,
  FarmisonProductGrid,
  WoodMartOrganicGrid,
  WoodMartOrganicTabsCarousel,
  ProductGridHeader,
  ProductGridCards,
  ProductGridPagination,
  ProductGridEmptyState,
  resolveProductGridSectionBackground,
} from './product-grid';

export type { ProductGridProps };

export const ProductGrid: React.FC<ProductGridProps> = (props) => {
  const controller = useProductGridController(props);

  if (controller.isLoading) {
    return (
      <ProductGridLoadingSection
        {...controller}
        isKhemetLuxeSalePage={controller.isKhemetLuxe && controller.isSalePage}
        loadingSkeletonCount={Math.min(controller.productLimit, 8)}
      />
    );
  }

  if (controller.error) {
    return <ProductGridErrorSection error={controller.error} />;
  }

  if (controller.variant === 'baby-shop-grid') {
    return <BabyShopGrid controller={controller} />;
  }

  if (controller.isButcherAtelierGrid) {
    return <ButcherAtelierProductGrid controller={controller} />;
  }

  if (controller.isFarmisonGrid) {
    return <FarmisonProductGrid controller={controller} />;
  }

  if (controller.variant === 'woodmart-organic-grid') {
    return <WoodMartOrganicGrid controller={controller} />;
  }

  if (controller.variant === 'woodmart-organic-tabs') {
    return <WoodMartOrganicTabsCarousel controller={controller} />;
  }

  if (controller.variant === 'marketplace-tabs') {
    return <MarketplaceTabsGrid controller={controller} />;
  }

  if (controller.variant === 'marketplace-rail') {
    return <MarketplaceRailGrid controller={controller} />;
  }

  const backgroundClass = resolveProductGridSectionBackground({
    isBiteRush: controller.isBiteRush,
    isAnyElessiBagGrid: controller.isAnyElessiBagGrid,
    isButcherCutGrid: controller.isButcherCutGrid,
    isAnyElessiOrganicGrid: controller.isAnyElessiOrganicGrid,
    isElessiPlantFavorites: controller.isElessiPlantFavorites,
    isElessiPlantNurseryGrid: controller.isElessiPlantNurseryGrid,
    isElessiGrid: controller.isElessiGrid,
    variant: controller.variant,
    isVelaQuickViewFashionGrid: controller.isVelaQuickViewFashionGrid,
    isDistrictMarket: controller.isDistrictMarket,
    isNovaMobile: controller.isNovaMobile,
  });

  const paddingClass = controller.isMarketplaceAvenue && controller.isShopPage ? 'pt-0 pb-12' : 'pt-1 pb-24 md:py-12';
  const isImpactSoundGrid = controller.theme?.id === 'tpl-009-modular-catalog-kids-fashion';

  return (
    <section
      className={`${isImpactSoundGrid ? 'impact-product-grid' : ''} w-full ${paddingClass} ${backgroundClass} ${controller.stableCatalogMinHeightClassName}`}
    >
      <div className={controller.containerClassName}>
        <ProductGridHeader controller={controller} />

        {controller.filteredProducts.length > 0 ? (
          <>
            <ProductGridCards controller={controller} />
            <ProductGridPagination controller={controller} />
          </>
        ) : (
          <ProductGridEmptyState controller={controller} />
        )}
      </div>
    </section>
  );
};

export default ProductGrid;
