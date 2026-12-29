import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

describe("storefront runtime imports", () => {
  it("keeps marketplace preview data out of the production storefront startup path", () => {
    const guardedFiles = [
      "src/storefront/StorefrontShell.tsx",
      "src/storefront/components/CartDrawer.tsx",
      "src/storefront/components/CartUpsellHost.tsx",
      "src/storefront/components/GlobalConversionHost.tsx",
      "src/storefront/hooks/useCategories.ts",
      "src/storefront/hooks/useProduct.ts",
      "src/storefront/hooks/useProductReviews.ts",
      "src/storefront/hooks/useProducts.ts",
      "src/storefront/hooks/useStorefrontFacebookTracking.ts",
      "src/storefront/hooks/useStorefrontSettings.ts",
      "src/storefront/hooks/useStorefrontVisitTracking.ts",
      "src/storefront/preview/previewContext.ts",
      "src/storefront/sections/BoughtTogetherSection.tsx",
      "src/storefront/sections/FeaturedCollections.tsx",
      "src/storefront/sections/PdpQuickOrderForm.tsx",
      "src/storefront/sections/ProductInfo.tsx",
      "src/storefront/sections/RelatedProducts.tsx",
      "src/storefront/services/storefrontAnalytics.ts",
      "src/storefront/services/storefrontProducts.ts",
      "src/storefront/utils/marketplaceApps.ts",
      "src/utils/storefrontApi.ts",
    ];

    guardedFiles.forEach((filePath) => {
      expect(readSource(filePath), filePath).not.toMatch(
        /from\s+["'][^"']*marketplaceSampleData["']/,
      );
    });
  });

  it("loads each theme's header, footer and product dialogs only when they are rendered", () => {
    const header = readSource("src/storefront/components/header/StorefrontHeader.tsx");
    const footer = readSource("src/storefront/components/footer/StorefrontFooter.tsx");

    // A static import here puts that header or footer in every store's startup.
    expect(header).not.toMatch(/^import [^;]*from ["']\.\/subheaders\//m);
    expect(header).not.toMatch(/^import \w+Header from /m);
    expect(footer).not.toMatch(/^import \{ \w+Footer \} from /m);
    expect(footer).not.toMatch(/^import \w+Footer from /m);

    for (const [file, dialog] of [
      ["src/storefront/sections/ProductGallery.tsx", "GalleryZoomDialog"],
      ["src/storefront/sections/ReviewsSection.tsx", "WriteReviewDialog"],
      ["src/storefront/components/ProductCard.tsx", "QuickViewModal"],
    ] as const) {
      expect(readSource(file), file).not.toMatch(new RegExp(`^import [^;]*${dialog}[^;]* from `, "m"));
    }
  });

  it("ships the theme ids at startup, not the whole theme manifest", () => {
    const manifest = JSON.parse(readSource("src/storefront/themes/themes-manifest.json"));
    const knownIds = JSON.parse(readSource("src/storefront/preview/knownThemeIds.json"));

    expect(knownIds).toEqual(manifest.map((item: { id: string }) => item.id));
    expect(readSource("src/storefront/preview/previewContext.ts")).not.toContain("themes-manifest");
  });

  it("keeps the admin dictionary and Base UI out of the chunks every store loads", () => {
    const viteConfig = readSource("vite.config.ts");
    const pattern = (name: string) =>
      viteConfig.match(new RegExp(`const ${name} =\\s*(/.+/);`))?.[1] || "";

    expect(pattern("APP_SHARED_CORE_MODULE_PATTERN")).not.toContain("components");
    expect(pattern("APP_SHELL_WIDGETS_MODULE_PATTERN")).toContain("LanguageSwitcher");
    expect(pattern("APP_UI_CORE_MODULE_PATTERN")).not.toContain("components\\/ui");
    expect(viteConfig).toContain('l.as="style";l.crossOrigin=""');
  });

  it("keeps admin-only and Base UI modules out of public product startup", () => {
    expect(readSource("src/utils/storefrontApi.ts")).not.toMatch(
      /from\s+["']\.\.\/services\/apiClient["']/,
    );
    expect(readSource("src/storefront/hooks/useProduct.ts")).not.toMatch(
      /from\s+["']\.\.\/\.\.\/(?:config|utils\/tokenManager)["']/,
    );
    expect(
      readSource("src/storefront/sections/ProductGallery.tsx"),
    ).not.toContain("../../components/ui/dialog");
    expect(
      readSource("src/storefront/hooks/useStorefrontVisitTracking.ts"),
    ).not.toMatch(/from\s+["']\.\.\/\.\.\/services\/analyticsService["']/);
    expect(
      readSource("src/storefront/hooks/useStorefrontFacebookTracking.ts"),
    ).not.toMatch(/from\s+["']\.\.\/\.\.\/services\/analyticsService["']/);
    expect(
      readSource("src/storefront/services/storefrontAnalytics.ts"),
    ).not.toMatch(/from\s+["']\.\.\/\.\.\/services\/(?:analyticsService|apiClient)["']/);
    expect(
      readSource("src/storefront/services/storefrontAnalytics.ts"),
    ).not.toMatch(/from\s+["']\.\.\/\.\.\/utils\/tokenManager["']/);
    expect(
      readSource("src/storefront/hooks/useStorefrontSettings.ts"),
    ).toContain("buildPreviewStorefrontSettingsFallback = import.meta.env.PROD");
  });

  it("keeps storefront font loading and deferred chunks out of the first waterfall", () => {
    const indexHtml = readSource("index.html");
    const mainSource = readSource("src/main.tsx");
    const themeProviderSource = readSource("src/storefront/engine/ThemeProvider.tsx");
    const themeDefaultsSource = readSource("src/storefront/engine/themeDefaults.ts");
    const runtimeThemeResolverSource = readSource(
      "src/storefront/engine/runtimeThemeResolver.ts",
    );
    const themeResolverCoreSource = readSource(
      "src/storefront/engine/themeResolverCore.ts",
    );
    const marketplaceAppsSource = readSource(
      "src/storefront/utils/marketplaceApps.ts",
    );
    const themesIndexSource = readSource("src/storefront/themes/index.ts");
    const bootstrapSource = readSource("src/storefront/StorefrontBootstrap.tsx");
    const storefrontShellSource = readSource("src/storefront/StorefrontShell.tsx");
    const conversionHostsSource = readSource(
      "src/storefront/hooks/useDeferredStorefrontConversionHosts.ts",
    );
    const viteConfigSource = readSource("vite.config.ts");

    expect(indexHtml).not.toContain("Inter:wght@400;500;600;700");
    expect(indexHtml).not.toContain("Cinzel:wght@400;700");
    expect(mainSource).toContain("ADMIN_CRITICAL_GOOGLE_FONTS_ID");
    expect(themeProviderSource).toContain("STOREFRONT_THEME_FONT_WEIGHTS = '400;600;700;900'");
    expect(themeProviderSource).toContain("STOREFRONT_THEME_FONT_DISPLAY = 'swap'");
    expect(themeProviderSource).not.toContain("'inter', 'ibm plex sans arabic'");
    expect(themeDefaultsSource).toContain("DEFAULT_STOREFRONT_THEME_ID");
    expect(runtimeThemeResolverSource).toContain("./themeDefaults");
    expect(runtimeThemeResolverSource).not.toContain("../themes/themeIds");
    expect(themeProviderSource).toContain("resolveRuntimeStorefrontTheme");
    expect(themeProviderSource).not.toMatch(/from\s+["']\.\/themeResolver["']/);
    expect(runtimeThemeResolverSource).toContain("khemet-luxe-eg.json?url");
    expect(runtimeThemeResolverSource).toContain("modern-minimal.json?url");
    expect(runtimeThemeResolverSource).not.toMatch(/from\s+["']\.\.\/themes["']/);
    expect(runtimeThemeResolverSource).not.toContain('import("../themes")');
    expect(themeResolverCoreSource).not.toMatch(/from\s+["']\.\.\/themes["']/);
    expect(themesIndexSource).not.toContain("../utils/pharmacyThemes");
    expect(storefrontShellSource).toContain("blockUntilResolved");
    expect(storefrontShellSource).not.toContain("./utils/pharmacyThemes");
    expect(marketplaceAppsSource).not.toContain("./pharmacyThemes");
    expect(bootstrapSource).not.toContain('import StorefrontShell from "./StorefrontShell"');
    expect(bootstrapSource).toContain('React.lazy(() => import("./StorefrontShell"))');
    expect(bootstrapSource).toContain("StorefrontSkeleton");
    expect(bootstrapSource).toContain("useDeferredStorefrontToaster");
    expect(bootstrapSource).toContain("STOREFRONT_TOASTER_IDLE_DELAY_MS = 8000");
    expect(bootstrapSource).toContain("STOREFRONT_TOASTER_INTENT_EVENTS");
    expect(bootstrapSource).toContain('"pointerdown"');
    expect(bootstrapSource).toContain('"touchstart"');
    expect(bootstrapSource).toContain('"wheel"');
    expect(bootstrapSource).not.toContain('addEventListener("scroll"');
    expect(conversionHostsSource).toContain(
      "STOREFRONT_CONVERSION_HOST_IDLE_DELAY_MS = 8000",
    );
    expect(conversionHostsSource).toContain(
      "STOREFRONT_CONVERSION_HOST_INTENT_EVENTS",
    );
    expect(conversionHostsSource).toContain('"pointerdown"');
    expect(conversionHostsSource).toContain('"touchstart"');
    expect(conversionHostsSource).toContain('"scroll"');
    expect(viteConfigSource).toContain("modulePreload");
    expect(viteConfigSource).toContain("STOREFRONT_DEFERRED_PRELOAD_CHUNKS");
    expect(viteConfigSource).toContain("filterStorefrontDeferredPreloads");
    expect(viteConfigSource).toContain("deps.some((dep)");
    expect(viteConfigSource).toContain("STOREFRONT_THEME_PRESET_MODULE_PATTERN");
    expect(viteConfigSource).toContain("STOREFRONT_THEME_DEFAULTS_MODULE_PATTERN");
    expect(viteConfigSource).toContain("STOREFRONT_RUNTIME_THEME_MODULE_PATTERN");
    expect(viteConfigSource).toContain("storefront-theme-runtime");
    expect(viteConfigSource).toContain("storefront-theme-presets");
    expect(viteConfigSource).toContain("vendor-ui-framework");
    expect(viteConfigSource).toContain("vendor-class-utils");
    expect(viteConfigSource).toMatch(
      /packageName === 'clsx' \|\|\s+packageName === 'tailwind-merge'[\s\S]*return 'vendor-class-utils'/,
    );
    expect(viteConfigSource).not.toContain(
      "clsx is a direct MUI runtime dependency",
    );
    expect(viteConfigSource).toContain("vendor-base-ui");
    expect(viteConfigSource).toContain("vendor-toast");
    expect(viteConfigSource).toContain("vendor-datepicker");
    expect(viteConfigSource).toContain("vendor-date-utils");
    expect(viteConfigSource).toContain("CartDrawer-");
    expect(viteConfigSource).not.toContain("/@mui/x-date-pickers/");
  });

  it("keeps cart and legacy collection modules deferred from the storefront shell", () => {
    const storefrontShellSource = readSource("src/storefront/StorefrontShell.tsx");
    const storefrontLayoutSource = readSource("src/storefront/shell/StorefrontLayout.tsx");
    const componentRegistrySource = readSource("src/storefront/engine/ComponentRegistry.ts");
    const cartDrawerHostSource = readSource(
      "src/storefront/components/DeferredCartDrawerHost.tsx",
    );

    expect(storefrontShellSource).not.toMatch(
      /import\s+CartDrawer\s+from\s+["']\.\/components\/CartDrawer["']/,
    );
    expect(cartDrawerHostSource).toContain(
      'React.lazy(() => import("./CartDrawer"))',
    );
    expect(storefrontLayoutSource).toContain("DeferredCartDrawerHost");
    expect(cartDrawerHostSource).toContain(
      "STOREFRONT_CART_DRAWER_IDLE_DELAY_MS = 2500",
    );
    expect(storefrontShellSource).not.toMatch(
      /import\s+ProductGrid\s+from\s+["']\.\/sections\/ProductGrid["']/,
    );
    expect(componentRegistrySource).toMatch(
      /React\.lazy\(\s*\(\)\s*=>\s*import\(["']\.\.\/sections\/ProductGrid["']\)\s*\)/,
    );
  });

  it("keeps product-page motion and oversized hero images out of the critical path", () => {
    expect(readSource("src/storefront/sections/ProductInfo.tsx")).not.toContain(
      "framer-motion",
    );

    const gallerySource = readSource("src/storefront/sections/product-gallery/galleryHelpers.tsx");
    const bootstrapSource = readSource("src/storefront/StorefrontBootstrap.tsx");

    expect(gallerySource).toContain("[420, 520, 720, 960, 1280]");
    expect(gallerySource).toContain("(max-width: 767px) 82vw");
    expect(bootstrapSource).toContain("[420, 520, 720, 960, 1280]");
    expect(bootstrapSource).toContain("fallbackWidth: 720");
    expect(bootstrapSource).toContain("quality: 78");
    expect(bootstrapSource).not.toContain("fallbackWidth: 1280");
  });

  it("defers conversion hosts until after storefront first paint or user intent", () => {
    const shellControllerSource = readSource("src/storefront/shell/useStorefrontLayoutController.ts");
    const conversionHostsSource = readSource(
      "src/storefront/hooks/useDeferredStorefrontConversionHosts.ts",
    );

    expect(shellControllerSource).toContain("useDeferredStorefrontConversionHosts");
    expect(shellControllerSource).toContain("canRenderConversionHosts");
    expect(conversionHostsSource).toContain(
      "STOREFRONT_CONVERSION_HOST_INTENT_EVENTS",
    );
    expect(conversionHostsSource).toContain('"pointerdown"');
    expect(conversionHostsSource).not.toContain('addEventListener("scroll"');
  });

  it("warms the KHEMET shop list with matching card image descriptors", () => {
    const bootstrapSource = readSource("src/storefront/StorefrontBootstrap.tsx");
    const productsSource = readSource("src/storefront/hooks/useProducts.ts");

    expect(productsSource).toContain("getStorefrontProductsQueryKey");
    expect(productsSource).toContain("fetchStorefrontProducts");
    expect(productsSource).toContain(
      "queryKey: getStorefrontProductsQueryKey(params, storefrontScope, previewKey)",
    );
    expect(bootstrapSource).toContain("resolveStorefrontCatalogPathKey");
    expect(bootstrapSource).toContain("fetchStorefrontProducts(catalogPrefetchParams)");
    expect(bootstrapSource).toContain('pageKey === "shop" ? 16 : 12');
    expect(bootstrapSource).toContain("[240, 320, 420, 520]");
    expect(bootstrapSource).toContain("fallbackWidth: 420");
    expect(bootstrapSource).toContain("quality: 75");
    expect(bootstrapSource).toContain("(max-width: 767px) 68vw");
  });

  it("keeps the prioritized mobile checkout sidebar as a single ordered render", () => {
    const composerSource = readSource("src/storefront/engine/PageComposer.tsx");
    const summaryTypesSource = readSource("src/storefront/sections/order-summary/types.ts");
    const summaryControllerSource = readSource("src/storefront/sections/order-summary/useOrderSummaryController.ts");

    expect(composerSource).toContain("order-2 lg:order-1");
    expect(composerSource).toContain("order-1 lg:order-2");
    expect(composerSource).not.toContain("mb-5 lg:hidden");
    expect(summaryTypesSource).toContain("getPersistedCartItemCount");
    expect(summaryControllerSource).toContain("min-h-[46rem] lg:min-h-0");
    expect(summaryTypesSource).toContain("DEFAULT_STOREFRONT_CART_STORAGE_NAME");
    expect(composerSource).toContain("min-h-[46rem] lg:min-h-[24rem]");
  });

  it("keeps the optimized KHEMET runtime JSON aligned with generated commerce pages", () => {
    const khemetTheme = JSON.parse(
      readSource("src/storefront/themes/khemet-luxe-eg.json"),
    );

    expect(khemetTheme.pages.cart.sections[0].variant).toBe("wardrobe-cart");
    expect(khemetTheme.pages.cart.sections[1].variant).toBe("boutique-summary");
    expect(khemetTheme.pages.checkout.sections[0].variant).toBe("soft-flow");
    expect(khemetTheme.pages.checkout.sections[1].variant).toBe(
      "boutique-payment",
    );
    expect(khemetTheme.pages.checkout.sections[1].settings.showSummaryCard).toBe(
      false,
    );
    expect(khemetTheme.pages.checkout.sections[2].variant).toBe(
      "boutique-summary",
    );
    expect(khemetTheme.pages["thank-you"].sections[0].variant).toBe(
      "soft-thanks",
    );
    expect(khemetTheme.pages.privacy.sections).toHaveLength(2);
    expect(khemetTheme.pages.shipping.sections).toHaveLength(2);
    expect(khemetTheme.pages.terms.sections).toHaveLength(2);
  });

  it("keeps archetype preview datasets, order preview helpers, and shared core chunks free of storefront-preview and storefront-themes", () => {
    const themePreviewDataSource = readSource(
      "src/storefront/preview/themePreviewData.ts",
    );
    const orderConfirmationControllerSource = readSource(
      "src/storefront/sections/order-confirmation/useOrderConfirmationController.ts",
    );
    const viteConfigSource = readSource("vite.config.ts");
    const storefrontSettingsHelpersSource = readSource(
      "src/utils/storefrontSettingsHelpers.ts",
    );

    expect(themePreviewDataSource).not.toMatch(
      /from\s+["']\.\/archetypeDatasets["']/,
    );
    expect(themePreviewDataSource).toContain("import('./archetypeDatasets')");
    expect(orderConfirmationControllerSource).not.toMatch(
      /from\s+["'][^"']*marketplacePreviewOrder["']/,
    );
    expect(orderConfirmationControllerSource).toContain(
      "import('../../preview/marketplacePreviewOrder')",
    );
    expect(viteConfigSource).not.toContain("pages\\/settings\\/store-settings\\/types");
    expect(storefrontSettingsHelpersSource).not.toMatch(
      /from\s+["']\.\.\/storefront\/themes["']/,
    );
    expect(storefrontSettingsHelpersSource).toContain(
      "../storefront/engine/themeDefaults",
    );
  });

  it("decouples studio editor chunk from storefront runtime icons and removes 11-font CSS waterfall", () => {
    const iconElementSource = readSource("src/storefront/sections/elements/IconElement.tsx");
    const arabicFontsCss = readSource("src/storefront/styles/arabic-fonts.css");
    const arabicTypographySource = readSource("src/storefront/utils/arabicTypography.ts");
    const viteConfigSource = readSource("vite.config.ts");

    expect(iconElementSource).toContain("../../studio/utils/storefrontIcons");
    expect(iconElementSource).not.toContain("StudioIconPicker");
    expect(arabicFontsCss).not.toContain("fonts.googleapis.com");
    expect(arabicTypographySource).toContain("isJsdomOrTestEnv");
    expect(viteConfigSource).toContain("storefront-studio-runtime");
  });

  it("loads buy boxes and theme-only stylesheets with their own theme, not with every store", () => {
    const productInfoSource = readSource("src/storefront/sections/ProductInfo.tsx");
    const shellSource = readSource("src/storefront/StorefrontShell.tsx");
    const standardHeaderSource = readSource(
      "src/storefront/components/header/subheaders/StandardStorefrontHeader.tsx",
    );
    const standardFooterSource = readSource(
      "src/storefront/components/footer/storefrontFooter/StandardStorefrontFooter.tsx",
    );

    expect(productInfoSource).not.toMatch(/from\s+["']\.\/product-info\/buyboxes\//);
    expect(shellSource).not.toMatch(/styles\/(sense-haven|woodmart-electronics)\.css/);
    expect(standardHeaderSource).not.toMatch(/^import\s+\{[^}]*\b(Craft|Dawn)Header\b/m);
    expect(standardFooterSource).not.toMatch(/^import\s+\{[^}]*\b(Craft|Dawn)Footer\b/m);
  });
});
