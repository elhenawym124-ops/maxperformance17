import React from 'react';
import { StorefrontThemeProvider } from './engine/ThemeProvider';
import { StudioVariablesStyle } from './studio/StudioVariablesStyle';
import { StorefrontHead } from './engine/StorefrontHead';
import ProductImageLandingPageFallback from './components/StorefrontSkeleton';
import StorefrontSkeleton from './components/StorefrontSkeleton';

const ProductImageLandingPage = React.lazy(
  () => import('./pages/ProductImageLandingPage'),
);
const StorePageLanding = React.lazy(() => import('./pages/StorePageLanding'));
const FunnelCodSalesPage = React.lazy(
  () => import('./pages/FunnelCodSalesPage'),
);
import { shouldStorefrontForceDocumentNavigation } from './utils/navigationGuards';
import {
  resolveStorefrontPageLayout,
  StorefrontSectionFrame,
} from './layout/StorefrontSectionFrame';
import {
  type StorefrontShellProps,
  useStorefrontShellController,
  StorefrontLayout,
  StorefrontErrorState,
} from './shell';

import './styles/conversion-animations.css';
import './styles/storefront-layout.css';
import './styles/impact-sound.css';
import './styles/sense-haven.css';
import './styles/woodmart-electronics.css';

export const shouldStorefrontHeaderForceDocumentNavigation =
  shouldStorefrontForceDocumentNavigation;
export { shouldStorefrontForceDocumentNavigation };
export { resolveStorefrontPageLayout, StorefrontSectionFrame };

export const StorefrontShell: React.FC<StorefrontShellProps> = (props) => {
  const {
    activePageKey,
    isStandaloneProductLanding,
    isStandaloneFunnel,
    isStandaloneStorePage,
    settings,
    isLoading,
    error,
    previewThemeId,
    initialTheme,
    storefrontVariables,
  } = useStorefrontShellController(props);

  if (isStandaloneProductLanding) {
    return (
      <React.Suspense fallback={<ProductImageLandingPageFallback />}>
        <ProductImageLandingPage />
      </React.Suspense>
    );
  }

  if (isStandaloneFunnel) {
    return (
      <React.Suspense fallback={<StorefrontSkeleton />}>
        <FunnelCodSalesPage />
      </React.Suspense>
    );
  }

  if (isLoading) {
    return <StorefrontSkeleton />;
  }

  if (error || !settings) {
    return <StorefrontErrorState />;
  }

  if (isStandaloneStorePage) {
    return (
      <React.Suspense fallback={<StorefrontSkeleton />}>
        <StorePageLanding settings={settings as unknown as React.ComponentProps<typeof StorePageLanding>['settings']} />
      </React.Suspense>
    );
  }

  // Merchant opt-in: render the published landing page at the store root.
  const homeLandingSlug = (() => {
    const tokens = (settings as unknown as { designTokens?: Record<string, unknown> } | null)?.designTokens;
    const value = tokens?.['homeLandingSlug'];
    return typeof value === 'string' ? value.trim() : '';
  })();
  const isStoreRootPath = window.location.pathname === '/' || window.location.pathname === '';

  if (isStoreRootPath && homeLandingSlug) {
    return (
      <React.Suspense fallback={<StorefrontSkeleton />}>
        <StorePageLanding
          slugOverride={homeLandingSlug}
          settings={settings as unknown as React.ComponentProps<typeof StorePageLanding>['settings']}
        />
      </React.Suspense>
    );
  }

  return (
    <StorefrontThemeProvider
      initialTheme={initialTheme}
      blockUntilResolved
      activePageKey={activePageKey}
    >
      <StudioVariablesStyle variables={storefrontVariables} />
      <StorefrontHead settings={settings} activePageKey={activePageKey} />
      <StorefrontLayout
        previewThemeId={previewThemeId}
        activePageKey={activePageKey}
      />
    </StorefrontThemeProvider>
  );
};

export default StorefrontShell;
