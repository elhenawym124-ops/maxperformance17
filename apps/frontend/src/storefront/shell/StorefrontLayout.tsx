import React from 'react';
import MemoStorefrontHeader from '../components/header/StorefrontHeader';
import StorefrontFooter from '../components/footer/StorefrontFooter';
import FreeShippingBar from '../components/FreeShippingBar';
import StorePromotionBar from '../components/StorePromotionBar';
import { DeferredCartDrawerHost } from '../components/DeferredCartDrawerHost';
import MobileBottomNav from '../components/MobileBottomNav';
import GracefulScrollTop from '../components/GracefulScrollTop';
import FloatingContactWidget from '../components/FloatingContactWidget';
import IntruderNftBackground from './StorefrontBackgroundEffects';
import StorefrontRoutes from './StorefrontRoutes';
import { useStorefrontLayoutController } from './useStorefrontLayoutController';
import type { StorefrontLayoutProps } from './shellTypes';

const StorefrontPreviewBanner = React.lazy(() =>
  import('../components/preview/StorefrontPreviewBanner').then((m) => ({
    default: m.StorefrontPreviewBanner,
  })),
);

const StorefrontProductPreviewBanner = React.lazy(() =>
  import('../components/preview/StorefrontPreviewBanner').then((m) => ({
    default: m.StorefrontProductPreviewBanner,
  })),
);

const KadenceThemeStyles = React.lazy(() => import('../sections/kadence/KadenceStyles'));

const MarketplacePreviewCartBootstrap = React.lazy(() =>
  import('../components/preview/StorefrontPreviewBanner').then((m) => ({
    default: m.MarketplacePreviewCartBootstrap,
  })),
);

const GlobalConversionHost = React.lazy(
  () => import('../components/GlobalConversionHost'),
);

const StickyAddToCartHost = React.lazy(
  () => import('../components/StickyAddToCartHost'),
);

export const StorefrontLayout: React.FC<StorefrontLayoutProps> = (props) => {
  const { previewThemeId } = props;
  const controller = useStorefrontLayoutController(props);

  const {
    theme,
    settings,
    location,
    search,
    canRenderConversionHosts,
    currentLocale,
    currentDirection,
    runtimeText,
    globalHeader,
    globalFooter,
    shopLayoutFallback,
    routePageKey,
    activePageKey,
    pageStyleVars,
    isProductImageLandingPage,
    isPostPurchaseOfferPage,
    isMinimal,
    isKhemetLuxe,
    isIntruderNft,
    isBiteRush,
    isMenShoes,
    isElessiPackTheme,
    isProductPreview,
    previewProductId,
    isFastlyTheme,
    isGracefulTheme,
    isAcademyStageTheme,
    legacyProductSlugAliasTarget,
    previewProduct,
    showMobileBottomNav,
    showPreviewThemeBanner,
    showFooter,
    activeStorefrontTemplates,
  } = controller;

  const isOceanwpLanding = theme?.header?.variant === 'oceanwp';
  const isFlorilLanding = theme?.header?.variant === 'floril';
  const isLinesThemePreview =
    previewThemeId === 'tpl-011-local-market-kids-fashion' ||
    previewThemeId === 'tpl-031-beauty-ritual-cod' ||
    theme?.header?.variant === 'lines-beauty';
  const isLayaliThemePreview =
    previewThemeId === 'tpl-075-layali-dining' ||
    theme?.header?.variant === 'layali-luxe';
  const isBabyShopTheme = theme?.id === 'tpl-010-multi-department-kids-fashion';
  const isAzimuthTheme = theme?.header?.variant === 'azimuth';
  const isMotionTheme = theme?.header?.variant === 'motion';
  const isStreamlineTheme = theme?.header?.variant === 'streamline';
  const isLuxuryFashionTheme = theme?.header?.variant === 'luxury-fashion';
  const isOceanwpStoreTheme = theme?.header?.variant === 'oceanwp-store';
  const isGarderobeTheme = theme?.header?.variant === 'garderobe';
  const isKadenceTheme = theme?.id === 'tpl-018-shoes-kadence-clean';
  const isLayanTheme =
    theme?.header?.variant === 'layan' || theme?.header?.variant === 'spark';
  const isLayanEmbedded =
    isLayanTheme &&
    (theme?.header?.variant === 'spark' ||
      ['home', 'shop', 'collections', 'pdp', 'cart'].includes(activePageKey || ''));
  const isRuffTheme = theme?.header?.variant === 'ruff';
  const isSenseHavenTheme = theme?.id === 'tpl-053-haven-housewares';
  const isWoodmartElectronicsTheme =
    theme?.id === 'tpl-042-depot-grid-mobiles';
  const isZidElegantTheme = theme?.id === 'tpl-049-oakline-furniture';
  const isExpanseTheme =
    theme?.id === 'tpl-029-beauty-expanse-editorial' ||
    theme?.header?.variant === 'expanse-furniture';
  const isBeyoursTheme = theme?.header?.variant === 'beyours';
  const isChantillyTheme = theme?.header?.variant === 'chantilly';
  const isChantillyCheckout =
    isChantillyTheme && (routePageKey === 'checkout' || activePageKey === 'checkout');

  if (legacyProductSlugAliasTarget) {
    return null;
  }

  return (
    <div
      className={`storefront-shell flex min-h-screen flex-col relative ${isAcademyStageTheme ? 'glazier-scope' : ''}`}
      dir={currentDirection}
      data-storefront-locale={currentLocale}
      data-storefront-theme={theme?.id}
      data-header-variant={theme?.header?.variant || undefined}
      data-footer-variant={theme?.footer?.variant || undefined}
    >
      {previewThemeId ? (
        <React.Suspense fallback={null}>
          <MarketplacePreviewCartBootstrap previewThemeId={previewThemeId} />
        </React.Suspense>
      ) : null}

      {isIntruderNft && <IntruderNftBackground />}

      {isKadenceTheme ? (
        <React.Suspense fallback={null}>
          <KadenceThemeStyles />
        </React.Suspense>
      ) : null}

      {showPreviewThemeBanner && previewThemeId && !isLayaliThemePreview && !isLayanTheme && !isBeyoursTheme ? (
        <React.Suspense fallback={null}>
          <StorefrontPreviewBanner previewThemeId={previewThemeId} />
        </React.Suspense>
      ) : null}

      {!isProductImageLandingPage && !isLayanTheme && !isChantillyCheckout ? (
        <MemoStorefrontHeader
          isMinimal={isMinimal}
          search={search}
          globalHeader={globalHeader}
        />
      ) : null}

      {isProductPreview && !isLinesThemePreview && !isLayaliThemePreview && !isRuffTheme && !isMotionTheme && !isStreamlineTheme && !isLuxuryFashionTheme && !isOceanwpStoreTheme && !isGarderobeTheme && !isKadenceTheme && !isBeyoursTheme && !isChantillyTheme && !isLayanTheme ? (
        <React.Suspense fallback={null}>
          <StorefrontProductPreviewBanner previewProductId={previewProductId} />
        </React.Suspense>
      ) : null}

      {isGracefulTheme ? <GracefulScrollTop /> : null}

      {!isOceanwpLanding && !isFlorilLanding && !isProductImageLandingPage && !isPostPurchaseOfferPage && !isAcademyStageTheme && !isLinesThemePreview && !isLayaliThemePreview && !isBabyShopTheme && !isAzimuthTheme && !isMotionTheme && !isStreamlineTheme && !isLuxuryFashionTheme && !isOceanwpStoreTheme && !isGarderobeTheme && !isKadenceTheme && !isBeyoursTheme && !isChantillyTheme && !isRuffTheme && !isSenseHavenTheme && !isWoodmartElectronicsTheme && !isZidElegantTheme && !isLayanTheme && !isExpanseTheme ? (
        <FreeShippingBar />
      ) : null}

      {!isOceanwpLanding && !isFlorilLanding && !isProductImageLandingPage && !isLinesThemePreview && !isLayaliThemePreview && !isBabyShopTheme && !isAzimuthTheme && !isMotionTheme && !isStreamlineTheme && !isLuxuryFashionTheme && !isOceanwpStoreTheme && !isGarderobeTheme && !isKadenceTheme && !isBeyoursTheme && !isChantillyTheme && !isRuffTheme && !isSenseHavenTheme && !isWoodmartElectronicsTheme && !isZidElegantTheme && !isLayanTheme && !isExpanseTheme ? <StorePromotionBar /> : null}

      {!isOceanwpLanding && !isFlorilLanding && !isProductImageLandingPage && !isFastlyTheme && !isGracefulTheme && !isLinesThemePreview && !isLayaliThemePreview && !isAzimuthTheme && !isMotionTheme && !isStreamlineTheme && !isLuxuryFashionTheme && !isOceanwpStoreTheme && !isGarderobeTheme && !isKadenceTheme && !isBeyoursTheme && !isChantillyTheme && !isRuffTheme && !isSenseHavenTheme && !isZidElegantTheme && !isLayanTheme && !isExpanseTheme && canRenderConversionHosts && !isLayanEmbedded ? (
        <React.Suspense fallback={null}>
          {!isElessiPackTheme && !isBabyShopTheme && !isWoodmartElectronicsTheme ? <GlobalConversionHost /> : null}
          <StickyAddToCartHost />
        </React.Suspense>
      ) : null}

      <main
        className={`flex-1 ${isBabyShopTheme ? 'baby-shop-main' : ''}`}
        style={{
          ...pageStyleVars,
          '--accent': 'var(--store-accent)',
          '--radius': 'var(--store-radius)',
          ...(pageStyleVars['--store-bg'] ? { backgroundColor: pageStyleVars['--store-bg'] } : {}),
          ...(previewThemeId ? { minHeight: '100vh' } : {}),
        } as React.CSSProperties}
      >
        <StorefrontRoutes
          theme={theme}
          settings={settings}
          runtimeText={runtimeText}
          currentLocale={currentLocale}
          routePageKey={routePageKey}
          location={location}
          previewProduct={previewProduct}
          shopLayoutFallback={shopLayoutFallback}
          isKhemetLuxe={isKhemetLuxe}
          activeStorefrontTemplates={activeStorefrontTemplates}
        />
      </main>

      {showFooter && !isLayanTheme && !isChantillyCheckout ? (
        <StorefrontFooter isMinimal={isMinimal} globalFooter={globalFooter} />
      ) : null}

      {!showMobileBottomNav &&
        !isProductImageLandingPage &&
        !isFastlyTheme &&
        !isGracefulTheme &&
        canRenderConversionHosts &&
        routePageKey === 'pdp' &&
        Boolean(theme?.id?.includes('marketplace-avenue')) && (
          <div className="h-[76px]" aria-hidden="true" />
        )}

      {!isProductImageLandingPage && theme.id !== 'intruder-nft' && !isLayanTheme && !isChantillyTheme && (
        <DeferredCartDrawerHost />
      )}

      {showMobileBottomNav && !isSenseHavenTheme && !isOceanwpLanding && !isZidElegantTheme && !isExpanseTheme && !isKadenceTheme && !isBeyoursTheme && !isChantillyTheme && theme.header?.variant !== 'lines' && theme.header?.variant !== 'lines-beauty' && theme.header?.variant !== 'layali-luxe' && theme.header?.variant !== 'azimuth' && theme.header?.variant !== 'motion' && theme.header?.variant !== 'streamline' && theme.header?.variant !== 'luxury-fashion' && theme.header?.variant !== 'oceanwp-store' && theme.header?.variant !== 'garderobe' && theme.header?.variant !== 'ruff' && !isLayanTheme && (
        <MobileBottomNav onSearchOpen={() => search.setIsOpen(true)} />
      )}

      {!isSenseHavenTheme && !isOceanwpLanding && !isProductImageLandingPage && !isBabyShopTheme && !isAzimuthTheme && !isMotionTheme && !isStreamlineTheme && !isLuxuryFashionTheme && !isOceanwpStoreTheme && !isGarderobeTheme && !isKadenceTheme && !isBeyoursTheme && !isChantillyTheme && !isRuffTheme && !isZidElegantTheme && !isExpanseTheme && !isLinesThemePreview && !isLayanTheme && (
        <FloatingContactWidget
          designTokens={{
            ...((theme as any)?.designTokens || {}),
            ...(((settings as any)?.designTokens as Record<string, unknown>) || {}),
            ...((settings?.storefront?.designTokens as Record<string, unknown>) || {}),
          }}
          locale={currentLocale === 'en' ? 'en' : 'ar'}
          hasMobileBottomNav={showMobileBottomNav}
          routePageKey={routePageKey}
          pathname={location.pathname}
        />
      )}

      {showMobileBottomNav && !isSenseHavenTheme && !isOceanwpLanding && !isMotionTheme && !isStreamlineTheme && !isLuxuryFashionTheme && !isOceanwpStoreTheme && !isGarderobeTheme && !isKadenceTheme && !isBeyoursTheme && !isChantillyTheme && !isZidElegantTheme && !isLayanTheme && !isExpanseTheme && (
        <div
          className={
            isBiteRush
              ? 'h-24 md:hidden'
              : isMenShoes
                ? 'h-24 md:hidden'
                : 'h-24 md:hidden'
          }
          aria-hidden="true"
        />
      )}
    </div>
  );
};

export default StorefrontLayout;
