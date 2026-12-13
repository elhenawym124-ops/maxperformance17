import { useQuery } from '@tanstack/react-query';
import { getStorefrontScope, storefrontFetch } from '../../utils/storefrontApi';
import {
  registerStorefrontFetchPromise,
  storefrontSettingsService,
  type StorefrontSettings as PublicStorefrontSettings,
} from '../../services/storefrontSettingsService';
import {
  resolvePreviewPresetId,
  resolvePreviewReleaseId,
  resolvePreviewSource,
  resolvePreviewThemeId,
  resolvePreviewToken,
} from '../preview/previewContext';
import {
  applyThemePreviewSettingsPatch,
  preloadActiveThemePreviewDataset,
} from '../preview/themePreviewData';

export interface StorefrontSettings {
  company: {
    id: string;
    name: string;
    slug: string;
    logo: string | null;
    currency: string;
    settings: Record<string, unknown>;
  };
  storefront: {
    themeId?: string;
    apps?: Record<
      string,
      {
        enabled: boolean;
        status?: string;
        settings?: Record<string, unknown>;
      }
    >;
    designTokens?: {
      colors?: Record<string, string>;
      typography?: Record<string, string>;
      shape?: Record<string, string>;
    };
    storefrontFeatures: {
      quickViewEnabled: boolean;
      comparisonEnabled: boolean;
      wishlistEnabled: boolean;
      recentlyViewedEnabled?: boolean;
      advancedFiltersEnabled: boolean;
      productCardStyle: string;
      gridAddToCartIcon: string;
      gridDiscountBanner: boolean;
    };
    settings: {
      storeName: string;
      currency: string;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  storefrontSettings?: PublicStorefrontSettings;
  templateId: string | null;
  lastUpdated: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export { resolvePreviewThemeId } from '../preview/previewContext';

const DEFAULT_STOREFRONT_FEATURES = {
  quickViewEnabled: true,
  comparisonEnabled: false,
  wishlistEnabled: true,
  recentlyViewedEnabled: true,
  advancedFiltersEnabled: true,
  productCardStyle: 'default',
  gridAddToCartIcon: 'bag',
  gridDiscountBanner: true,
} satisfies StorefrontSettings['storefront']['storefrontFeatures'];

const PREVIEW_THEME_CURRENCY: Record<string, string> = {
  // Saudi reference themes must preview with the reference currency, not the
  // merchant demo store's local currency (EGP).
  'tpl-051-sadou-furniture': 'SAR',
  'tpl-122-layan-beauty': 'SAR',
};

const applyPreviewTheme = (
  settings: StorefrontSettings,
  previewThemeId: string,
  previewSource: string,
): StorefrontSettings => {
  if (!previewThemeId) {
    return settings;
  }

  const currentStorefrontSettings: Record<string, unknown> = isRecord(settings.storefront?.settings)
    ? settings.storefront.settings
    : {};
  const previewCurrency =
    PREVIEW_THEME_CURRENCY[previewThemeId] ||
    (typeof currentStorefrontSettings["currency"] === 'string' &&
    currentStorefrontSettings["currency"].trim()
      ? currentStorefrontSettings["currency"]
      : settings.company?.currency || 'EGP');
  const previewStorefrontSettings = {
    themeId: previewThemeId,
    storeName:
      typeof currentStorefrontSettings["storeName"] === 'string' &&
      currentStorefrontSettings["storeName"].trim()
        ? currentStorefrontSettings["storeName"]
        : settings.company?.name || 'Storefront',
    currency: previewCurrency,
  };

  const previewReleaseId = resolvePreviewReleaseId();
  const previewPresetId = resolvePreviewPresetId();
  const previewToken = resolvePreviewToken();
  const previewDesignTokens: Record<string, string> = {};
  if (previewReleaseId) previewDesignTokens['themeReleaseId'] = previewReleaseId;
  if (previewPresetId) previewDesignTokens['themePresetId'] = previewPresetId;
  if (previewToken) previewDesignTokens['previewToken'] = previewToken;
  const previewSettings: StorefrontSettings = {
    ...settings,
    company: {
      ...settings.company,
      currency: previewCurrency,
    },
    storefrontSettings: settings.storefrontSettings
      ? { ...settings.storefrontSettings, currency: previewCurrency }
      : settings.storefrontSettings,
    storefront: {
      ...settings.storefront,
      themeId: previewThemeId,
      // Clear out stale design tokens and pages to let the preset theme values shine through.
      // External themes need their pinned release so the runtime can load theme.json.
      designTokens: previewDesignTokens,
      pages: undefined,
      sections: undefined,
      settings: previewStorefrontSettings,
      isPreview: true,
    },
  };

  return applyThemePreviewSettingsPatch(
    previewSettings,
    previewThemeId,
    previewSource,
  );
};

const buildPreviewThemeDisplayName = (previewThemeId: string): string => {
  const readable = previewThemeId
    .replace(/^tpl-\d+-/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!readable) return previewThemeId;
  return readable.charAt(0).toUpperCase() + readable.slice(1);
};

const buildPreviewSettingsFallbackInternal = async (
  previewThemeId: string,
  previewSource: string,
): Promise<StorefrontSettings | null> => {
  if (!previewThemeId || previewSource !== 'marketplace') {
    return null;
  }

  const [{ loadStorefrontThemeAsync }, { hasMarketplacePreviewDataset }] =
    await Promise.all([
      import('../themes/themeLoaders'),
      import('../preview/marketplaceSampleData'),
    ]);

  // A missing dedicated preview dataset is NOT a reason to give up: every theme
  // id ships a runtime JSON asset + a generated archetype dataset, so the preview
  // can always render. Returning `null` here fell through to
  // `/public/storefront/settings?companyId=company123` (400) and produced the
  // "Error Loading Storefront" page for 200+ templates.
  const previewDataFallback = !hasMarketplacePreviewDataset(previewThemeId);
  const loadedTheme = await loadStorefrontThemeAsync(previewThemeId);
  const presetTheme =
    loadedTheme && !loadedTheme.name.startsWith('Unregistered Storefront Theme')
      ? loadedTheme
      : null;
  const previewStoreName =
    presetTheme?.name || buildPreviewThemeDisplayName(previewThemeId);
  const fallbackSettings: StorefrontSettings = {
    company: {
      id: `preview-${previewThemeId}`,
      name: previewStoreName,
      slug: previewThemeId,
      logo: null,
      currency: 'EGP',
      settings: {},
    },
    storefront: {
      themeId: previewThemeId,
      apps: {},
      designTokens: {},
      storefrontFeatures: DEFAULT_STOREFRONT_FEATURES,
      settings: {
        storeName: previewStoreName,
        currency: 'EGP',
      },
      isPreview: true,
    },
    storefrontSettings: {
      storeName: previewStoreName,
      currency: 'EGP',
      companySlug: previewThemeId,
      description:
        presetTheme?.seo?.description ||
        'Preview storefront settings generated from the local theme preset.',
    } as PublicStorefrontSettings,
    templateId: null,
    lastUpdated: new Date().toISOString(),
  };

  const previewSettings = applyPreviewTheme(
    fallbackSettings,
    previewThemeId,
    previewSource,
  );

  // `applyPreviewTheme` rebuilds `storefront.settings`, so re-attach the flag
  // after it runs (consumers use it to tell a generated dataset from a real one).
  return {
    ...previewSettings,
    storefront: {
      ...previewSettings.storefront,
      settings: {
        ...previewSettings.storefront.settings,
        previewDataFallback,
      },
    },
  };
};

// Both branches intentionally resolve to the same implementation. The previous
// PROD-only allowlist (`tpl-025` / `tpl-123`) meant every other registered preset
// preview hit the real settings API and rendered an error page.
export const buildPreviewStorefrontSettingsFallback = import.meta.env.PROD
  ? buildPreviewSettingsFallbackInternal
  : buildPreviewSettingsFallbackInternal;

export const getStorefrontSettingsQueryKey = (
  storefrontScope = getStorefrontScope(),
  previewThemeId = resolvePreviewThemeId(),
  previewSource = resolvePreviewSource(),
  previewReleaseId = resolvePreviewReleaseId(),
  previewToken = resolvePreviewToken(),
  previewPresetId = resolvePreviewPresetId(),
) =>
  [
    'storefront',
    'settings',
    storefrontScope,
    previewSource,
    previewThemeId,
    previewReleaseId,
    previewToken,
    previewPresetId,
  ] as const;

export const fetchStorefrontSettings = async (
  previewThemeId = resolvePreviewThemeId(),
  previewSource = resolvePreviewSource(),
): Promise<StorefrontSettings> => {
  if (previewThemeId) {
    void preloadActiveThemePreviewDataset().catch(() => null);
  }

  if (previewSource === 'marketplace' && previewThemeId) {
    const previewFallback = await buildPreviewStorefrontSettingsFallback(
      previewThemeId,
      previewSource,
    );
    if (previewFallback) {
      return previewFallback;
    }
  }

  try {
    const fetchPromise = storefrontFetch('/storefront/settings').catch((err) => ({
      success: false,
      error: err,
      message: err?.message,
    }));
    registerStorefrontFetchPromise(fetchPromise);

    const storefrontRes = await fetchPromise;

    if (storefrontRes && storefrontRes.success) {
      const data = storefrontRes.data;
      const companyId = data?.company?.id;
      if (typeof window !== 'undefined' && typeof companyId === 'string' && companyId.trim()) {
        try {
          window.localStorage.setItem('storefront_companyId', companyId);
        } catch {
          // Ignore storage failures in restricted browser contexts.
        }
      }

      if (data?.storefrontSettings) {
        storefrontSettingsService.seedPublicSettings(data.storefrontSettings);
      }

      const finalSettings = applyPreviewTheme(data, previewThemeId, previewSource);
      if (!previewThemeId && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `sf_settings_cache_v2_${getStorefrontScope()}`,
            JSON.stringify(finalSettings),
          );
        } catch {
          // ignore storage failures
        }
      }
      return finalSettings;
    }

    const fallbackPublicRes = await storefrontSettingsService
      .getPublicSettings()
      .catch(() => null);
    if (fallbackPublicRes?.success && fallbackPublicRes.data) {
      const pubData = fallbackPublicRes.data;
      const fallbackSettings: StorefrontSettings = {
        company: {
          id: pubData.companyId || 'company',
          name: pubData.storeName || 'Storefront',
          slug: pubData.companySlug || 'store',
          logo: null,
          currency: pubData.currency || 'EGP',
          settings: {},
        },
        storefront: {
          themeId: pubData.themeId || 'modern-minimal',
          apps: {},
          designTokens: pubData.designTokens || {},
          storefrontFeatures: DEFAULT_STOREFRONT_FEATURES,
          settings: {
            storeName: pubData.storeName || 'Storefront',
            currency: pubData.currency || 'EGP',
          },
        },
        storefrontSettings: pubData,
        templateId: null,
        lastUpdated: pubData.updatedAt || new Date().toISOString(),
      };
      return applyPreviewTheme(fallbackSettings, previewThemeId, previewSource);
    }

    const effectiveThemeId = previewThemeId || 'tpl-001-bulk-commerce-women-fashion';
    const effectiveSource = previewSource || 'marketplace';
    const previewFallback = await buildPreviewStorefrontSettingsFallback(
      effectiveThemeId,
      effectiveSource,
    );
    if (previewFallback) {
      return previewFallback;
    }

    throw new Error(storefrontRes?.message || 'Failed to fetch settings');
  } catch (error) {
    const effectiveThemeId = previewThemeId || 'tpl-001-bulk-commerce-women-fashion';
    const effectiveSource = previewSource || 'marketplace';
    const previewFallback = await buildPreviewStorefrontSettingsFallback(
      effectiveThemeId,
      effectiveSource,
    );
    if (previewFallback) {
      return previewFallback;
    }

    throw error;
  }
};

interface UseStorefrontSettingsOptions {
  enabled?: boolean;
}

export const useStorefrontSettings = (
  options: UseStorefrontSettingsOptions = {},
) => {
  const storefrontScope = getStorefrontScope();
  const previewThemeId = resolvePreviewThemeId();
  const previewSource = resolvePreviewSource();
  const previewReleaseId = resolvePreviewReleaseId();
  const previewPresetId = resolvePreviewPresetId();
  const previewToken = resolvePreviewToken();

  const { data: settings, isLoading, error } = useQuery<StorefrontSettings>({
    queryKey: getStorefrontSettingsQueryKey(
      storefrontScope,
      previewThemeId,
      previewSource,
      previewReleaseId,
      previewToken,
      previewPresetId,
    ),
    queryFn: () => fetchStorefrontSettings(previewThemeId, previewSource),
    placeholderData: () => {
      if (previewThemeId) return undefined;
      if (typeof window === 'undefined') return undefined;
      try {
        const cached = window.localStorage.getItem(`sf_settings_cache_v2_${storefrontScope}`);
        return cached ? (JSON.parse(cached) as StorefrontSettings) : undefined;
      } catch {
        return undefined;
      }
    },
    enabled: options.enabled ?? true,
    staleTime: 5 * 60 * 1000, // was Infinity — 5min so store updates appear without hard refresh (deploy purges via version check)
    gcTime: 60 * 60 * 1000, // Keep in cache for 1 hour
  });

  return {
    settings: settings || null,
    isLoading,
    error: error as Error | null,
    previewThemeId: previewThemeId || null,
  };
};
