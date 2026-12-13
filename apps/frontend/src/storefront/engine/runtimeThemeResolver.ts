import type { StorefrontTheme } from '../types/theme.types';
import { DEFAULT_STOREFRONT_THEME_ID } from './themeDefaults';
import {
  extractStorefrontThemePresetId,
  resolveStorefrontThemeFromPreset,
  type StorefrontThemeInput,
} from './themeResolverCore';

export type { StorefrontThemeInput } from './themeResolverCore';
export {
  extractStorefrontThemePresetId,
  resolveStorefrontThemeFromPreset,
  resolvePageStyleVars,
  resolveActivePageKeyFromPath,
  extractPageStyles,
  PAGE_STYLE_DENSITY_GAPS,
  PAGE_STYLE_PRESETS,
} from './themeResolverCore';
import { resolveStorefrontThemeId, normalizeStorefrontThemeCommercePages } from '../themes/themeNormalization';
import { storefrontFetch } from '../../utils/storefrontApi';

const RUNTIME_THEME_ASSET_LOADERS: Record<string, () => Promise<string>> = {
  [DEFAULT_STOREFRONT_THEME_ID]: () =>
    import('../themes/modern-minimal.json?url').then((module) => module.default),
  'khemet-luxe-eg': () =>
    import('../themes/khemet-luxe-eg.json?url').then((module) => module.default),
  'khemet-fashion-eg': () =>
    import('../themes/khemet-fashion-eg.json?url').then((module) => module.default),
  'redline-auto': () =>
    import('../themes/redline-auto.json?url').then((module) => module.default),
  'tpl-121-classic': () =>
    import('../themes/tpl-121-classic.json?url').then((module) => module.default),
  'tpl-126-classic-clean': () =>
    import('../themes/tpl-126-classic-clean.json?url').then((module) => module.default),
};

const ALL_THEME_URL_LOADERS = import.meta.glob<string>('../themes/*.json', {
  query: '?url',
  import: 'default',
});

const cloneThemePresetData = <T,>(value: T): T =>
  JSON.parse(JSON.stringify(value)) as T;

const themeAssetPromiseCache = new Map<string, Promise<StorefrontTheme>>();
const resolvedPresetCache = new Map<string, StorefrontTheme>();

const loadThemeJsonAsset = async (
  assetUrl: string,
  canonicalThemeId?: string,
): Promise<StorefrontTheme> => {
  const existing = themeAssetPromiseCache.get(assetUrl);
  if (existing) {
    const resolved = await existing;
    if (canonicalThemeId && !resolvedPresetCache.has(canonicalThemeId)) {
      resolvedPresetCache.set(canonicalThemeId, resolved);
    }
    return cloneThemePresetData(resolved);
  }

  const fetchPromise = (async () => {
    const response = await fetch(assetUrl);
    if (!response.ok) {
      throw new Error(`Failed to load storefront theme asset: ${response.status}`);
    }
    const parsed = (await response.json()) as StorefrontTheme;
    if (canonicalThemeId) {
      resolvedPresetCache.set(canonicalThemeId, parsed);
    }
    return parsed;
  })();

  themeAssetPromiseCache.set(assetUrl, fetchPromise);
  return cloneThemePresetData(await fetchPromise);
};

const resolveCanonicalThemeId = (themeId: string): string => {
  const normalizedThemeId =
    typeof themeId === 'string' && themeId.trim()
      ? themeId.trim()
      : DEFAULT_STOREFRONT_THEME_ID;
  return resolveStorefrontThemeId(normalizedThemeId);
};

const resolveThemeAssetLoader = (
  themeId: string,
): (() => Promise<string>) | null => {
  const canonicalThemeId = resolveCanonicalThemeId(themeId);

  if (RUNTIME_THEME_ASSET_LOADERS[canonicalThemeId]) {
    return RUNTIME_THEME_ASSET_LOADERS[canonicalThemeId];
  }

  const globKey = `../themes/${canonicalThemeId}.json`;
  if (ALL_THEME_URL_LOADERS[globKey]) {
    return ALL_THEME_URL_LOADERS[globKey];
  }

  return null;
};

const loadRuntimeThemePreset = async (
  themeId: string,
): Promise<StorefrontTheme | null> => {
  const canonicalThemeId = resolveCanonicalThemeId(themeId);
  const cached = resolvedPresetCache.get(canonicalThemeId);
  if (cached) {
    return cloneThemePresetData(cached);
  }

  const loadAssetUrl = resolveThemeAssetLoader(themeId);
  if (!loadAssetUrl) {
    return null;
  }

  return loadThemeJsonAsset(await loadAssetUrl(), canonicalThemeId);
};

export const getCachedRuntimeStorefrontTheme = (
  input?: StorefrontThemeInput,
): StorefrontTheme | null => {
  const presetId = extractStorefrontThemePresetId(input);
  const canonicalThemeId = resolveCanonicalThemeId(presetId);
  const cachedRequested = resolvedPresetCache.get(canonicalThemeId);
  if (cachedRequested) {
    return resolveStorefrontThemeFromPreset(
      input,
      cloneThemePresetData(cachedRequested),
      { presetId, normalizeTheme: normalizeStorefrontThemeCommercePages },
    );
  }

  const cachedDefault = resolvedPresetCache.get(DEFAULT_STOREFRONT_THEME_ID);
  if (cachedDefault && !hasRuntimeStorefrontThemePreset(presetId)) {
    return resolveStorefrontThemeFromPreset(
      input,
      cloneThemePresetData(cachedDefault),
      {
        presetId: DEFAULT_STOREFRONT_THEME_ID,
        normalizeTheme: normalizeStorefrontThemeCommercePages,
      },
    );
  }

  return null;
};

export const hasRuntimeStorefrontThemePreset = (themeId: string): boolean =>
  Boolean(resolveThemeAssetLoader(themeId));

export const preloadRuntimeStorefrontTheme = async (
  themeId: string,
): Promise<void> => {
  try {
    await loadRuntimeThemePreset(themeId);
  } catch {
    // Ignore preload failures; runtime resolver will fall back cleanly
  }
};

export type RemoteThemePreset = {
  id?: string;
  name?: string;
  tokens?: {
    colors?: Record<string, string>;
    typography?: Record<string, string>;
    shape?: Record<string, string>;
  };
};

export type RemoteThemePayload = {
  themeId: string;
  version?: string;
  assetBaseUrl?: string | null;
  presets?: RemoteThemePreset[];
  theme: StorefrontTheme;
};

/**
 * Fetch a published theme release from the marketplace runtime endpoint.
 * Returns null on any failure so callers can fall back cleanly.
 */
export const loadRemoteThemeRelease = async (
  releaseId: string,
  previewToken = '',
): Promise<RemoteThemePayload | null> => {
  if (typeof releaseId !== 'string' || !releaseId.trim()) {
    return null;
  }
  try {
    const tokenQuery = previewToken
      ? `?previewToken=${encodeURIComponent(previewToken)}`
      : '';
    const payload = await storefrontFetch(
      `/themes/releases/${encodeURIComponent(releaseId)}/theme.json${tokenQuery}`,
    );
    const data = payload?.data ?? payload;
    if (!data?.theme) {
      return null;
    }
    return {
      themeId: data.themeId,
      version: data.version,
      assetBaseUrl: data.assetBaseUrl ?? null,
      presets: Array.isArray(data.presets) ? data.presets : [],
      theme: data.theme as StorefrontTheme,
    };
  } catch {
    return null;
  }
};

const extractThemePresetId = (input?: StorefrontThemeInput): string => {
  const root = input as Record<string, unknown> | undefined;
  if (!root) return '';
  const designTokens = root['designTokens'] as Record<string, unknown> | undefined;
  const settings = root['settings'] as Record<string, unknown> | undefined;
  const storefront = root['storefront'] as Record<string, unknown> | undefined;
  const candidates = [
    root['themePresetId'],
    designTokens?.['themePresetId'],
    (settings?.['designTokens'] as Record<string, unknown> | undefined)?.['themePresetId'],
    settings?.['themePresetId'],
    (storefront?.['designTokens'] as Record<string, unknown> | undefined)?.['themePresetId'],
    storefront?.['themePresetId'],
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
};

const applyStylePresetToTheme = (
  theme: StorefrontTheme,
  presetId: string,
  extraPresets?: RemoteThemePreset[],
): StorefrontTheme => {
  if (!presetId) return theme;
  const rawTheme = theme as unknown as {
    presets?: RemoteThemePreset[];
    tokens?: Record<string, unknown>;
  };
  const candidates = Array.isArray(extraPresets) && extraPresets.length > 0
    ? extraPresets
    : Array.isArray(rawTheme.presets)
      ? rawTheme.presets
      : [];
  const matched = candidates.find((p) => p?.id === presetId);
  if (!matched?.tokens || typeof matched.tokens !== 'object') {
    return theme;
  }
  const cloned = cloneThemePresetData(theme) as StorefrontTheme & {
    tokens?: Record<string, Record<string, unknown>>;
  };
  cloned.tokens = cloned.tokens || {};
  if (matched.tokens.colors) {
    cloned.tokens.colors = { ...(cloned.tokens.colors || {}), ...matched.tokens.colors };
  }
  if (matched.tokens.typography) {
    cloned.tokens.typography = {
      ...(cloned.tokens.typography || {}),
      ...matched.tokens.typography,
    };
  }
  if (matched.tokens.shape) {
    cloned.tokens.shape = { ...(cloned.tokens.shape || {}), ...matched.tokens.shape };
  }
  return cloned;
};

/**
 * Resolve a remote release payload against the merchant's overrides.
 */
export const resolveRemoteStorefrontTheme = (
  payload: RemoteThemePayload,
  input?: StorefrontThemeInput,
): StorefrontTheme => {
  const themedBase = applyStylePresetToTheme(
    payload.theme,
    extractThemePresetId(input),
    payload.presets,
  );
  return resolveStorefrontThemeFromPreset(input, themedBase, {
    presetId: payload.themeId,
    normalizeTheme: normalizeStorefrontThemeCommercePages,
  });
};

const extractPreviewToken = (input?: StorefrontThemeInput): string => {
  const root = input as Record<string, unknown> | undefined;
  if (!root) return '';
  const designTokens = root.designTokens as Record<string, unknown> | undefined;
  const settings = root.settings as Record<string, unknown> | undefined;
  const storefront = root.storefront as Record<string, unknown> | undefined;
  const candidates = [
    root.previewToken,
    designTokens?.previewToken,
    (settings?.designTokens as Record<string, unknown> | undefined)?.previewToken,
    settings?.previewToken,
    (storefront?.designTokens as Record<string, unknown> | undefined)?.previewToken,
    storefront?.previewToken,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
};

const extractThemeReleaseId = (input?: StorefrontThemeInput): string => {
  const root = input as Record<string, unknown> | undefined;
  if (!root) return '';
  const designTokens = root.designTokens as Record<string, unknown> | undefined;
  const settings = root.settings as Record<string, unknown> | undefined;
  const storefront = root.storefront as Record<string, unknown> | undefined;
  const candidates = [
    root.themeReleaseId,
    designTokens?.themeReleaseId,
    (settings?.designTokens as Record<string, unknown> | undefined)?.themeReleaseId,
    settings?.themeReleaseId,
    (storefront?.designTokens as Record<string, unknown> | undefined)?.themeReleaseId,
    storefront?.themeReleaseId,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
};

export const resolveRuntimeStorefrontTheme = async (
  input?: StorefrontThemeInput,
): Promise<StorefrontTheme> => {
  const presetId = extractStorefrontThemePresetId(input);

  try {
    const baseTheme = await loadRuntimeThemePreset(presetId);
    if (baseTheme) {
      return resolveStorefrontThemeFromPreset(
        input,
        applyStylePresetToTheme(baseTheme, extractThemePresetId(input)),
        { presetId, normalizeTheme: normalizeStorefrontThemeCommercePages },
      );
    }
  } catch {
    // Fall back to the default theme asset below if the requested preset is unavailable.
  }

  // External themes: the settings carry a themeReleaseId; the built-in bundle has
  // no preset for them, so load the published release from the API.
  const remoteReleaseId = extractThemeReleaseId(input);
  if (remoteReleaseId) {
    try {
      const remote = await loadRemoteThemeRelease(
        remoteReleaseId,
        extractPreviewToken(input),
      );
      if (remote) {
        return resolveRemoteStorefrontTheme(remote, input);
      }
    } catch {
      // Fall through to the default theme.
    }
  }

  try {
    const defaultTheme = await loadRuntimeThemePreset(DEFAULT_STOREFRONT_THEME_ID);
    if (defaultTheme) {
      return resolveStorefrontThemeFromPreset(input, defaultTheme, {
        presetId: DEFAULT_STOREFRONT_THEME_ID,
        normalizeTheme: normalizeStorefrontThemeCommercePages,
      });
    }
  } catch {
    // Ignore secondary fallback errors
  }

  return resolveStorefrontThemeFromPreset(
    input,
    {
      id: presetId || DEFAULT_STOREFRONT_THEME_ID,
      name: presetId || 'Storefront',
      pages: {
        home: { sections: [] },
        shop: { sections: [] },
        product: { sections: [] },
        pdp: { sections: [] },
        cart: { sections: [] },
        checkout: { sections: [] },
      },
    } as unknown as StorefrontTheme,
    { presetId },
  );
};
