import themesManifestRaw from '../themes/themes-manifest.json';

const getPreviewSearchParams = (search?: string): URLSearchParams => {
  if (typeof window === 'undefined' && !search) {
    return new URLSearchParams();
  }

  return new URLSearchParams(search ?? window.location.search);
};

const SAFE_PREVIEW_THEME_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,80}$/i;
const SAFE_PREVIEW_RELEASE_ID_PATTERN = /^[a-z0-9]{8,40}$/i;
const SAFE_PREVIEW_PRESET_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/i;
const SAFE_PREVIEW_TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export const TPL_PREFIX_TO_CANONICAL_ID: Record<string, string> = {
  'tpl-001': 'tpl-001-bulk-commerce-women-fashion',
  'tpl-002': 'tpl-002-marketplace-multi-women-fashion',
  'tpl-003': 'tpl-003-local-market-women-fashion',
  'tpl-004': 'tpl-004-original-women-fashion',
  'tpl-009': 'tpl-009-modular-catalog-kids-fashion',
  'tpl-010': 'tpl-010-multi-department-kids-fashion',
  'tpl-011': 'tpl-011-local-market-kids-fashion',
  'tpl-012': 'tpl-012-original-kids-fashion',
  'tpl-013': 'tpl-013-modest-warehouse-atelier',
  'tpl-014': 'tpl-014-modest-porto-editorial',
  'tpl-015': 'tpl-015-modest-souq-cod',
  'tpl-016': 'tpl-016-modest-veil-story',
  'tpl-017': 'tpl-017-shoes-impulse-grid',
  'tpl-018': 'tpl-018-shoes-kadence-clean',
  'tpl-019': 'tpl-019-shoes-cairo-cod',
  'tpl-020': 'tpl-020-shoes-sole-atelier',
  'tpl-021': 'tpl-021-bags-motion-rail',
  'tpl-022': 'tpl-022-bags-blocksy-mosaic',
  'tpl-023': 'tpl-023-bags-souq-bazaar',
  'tpl-024': 'tpl-024-bags-maison-story',
  'tpl-025': 'tpl-025-cinematic-fragrance-perfume',
  'tpl-123': 'tpl-123-luxury-fashion',
  'tpl-125': 'tpl-125-chantilly-swimwear',
  'tpl-026': 'tpl-026-paper-fragrance-perfume',
  'tpl-027': 'tpl-027-attar-market-perfume',
  'tpl-028': 'tpl-028-ritual-apothecary-perfume',
  'tpl-029': 'tpl-029-beauty-expanse-editorial',
  'tpl-030': 'tpl-030-beauty-neve-light',
  'tpl-031': 'tpl-031-beauty-ritual-cod',
  'tpl-032': 'tpl-032-beauty-glow-lab',
  'tpl-033': 'tpl-033-skincare-derme-editorial',
  'tpl-034': 'tpl-034-skincare-pure-neve',
  'tpl-035': 'tpl-035-skincare-ritual-cod',
  'tpl-036': 'tpl-036-skincare-atelier-origin',
  'tpl-037': 'tpl-037-bilateral-contrast-electronics',
  'tpl-038': 'tpl-038-lean-panel-electronics',
  'tpl-039': 'tpl-039-souq-counter-electronics',
  'tpl-040': 'tpl-040-circuit-atelier-electronics',
  'tpl-041': 'tpl-041-chroma-drop-mobiles',
  'tpl-042': 'tpl-042-depot-grid-mobiles',
  'tpl-043': 'tpl-043-gilded-boutique-mobiles',
  'tpl-044': 'tpl-044-orbit-motion-mobiles',
  'tpl-045': 'tpl-045-brightstage-gaming',
  'tpl-046': 'tpl-046-forgebox-gaming',
  'tpl-047': 'tpl-047-nocturne-gaming',
  'tpl-048': 'tpl-048-loadout-arena-gaming',
  'tpl-049': 'tpl-049-oakline-furniture',
  'tpl-050': 'tpl-050-marlin-furniture',
  'tpl-051': 'tpl-051-sadou-furniture',
  'tpl-052': 'tpl-052-riwaq-furniture',
  'tpl-053': 'tpl-053-haven-housewares',
  'tpl-054': 'tpl-054-culina-housewares',
  'tpl-055': 'tpl-055-daralbait-housewares',
  'tpl-056': 'tpl-056-beit-housewares',
  'tpl-057': 'tpl-057-baqala-grocery',
  'tpl-058': 'tpl-058-souq-grocery',
  'tpl-059': 'tpl-059-khayr-grocery',
  'tpl-060': 'tpl-060-makhzan-grocery',
  'tpl-061': 'tpl-061-bustan-produce',
  'tpl-062': 'tpl-062-khudra-produce',
  'tpl-063': 'tpl-063-rawda-produce',
  'tpl-064': 'tpl-064-mazra3a-produce',
  'tpl-065': 'tpl-065-qassab-noir',
  'tpl-066': 'tpl-066-lahma-fresh',
  'tpl-067': 'tpl-067-dahab-meat',
  'tpl-068': 'tpl-068-baladi-butchery',
  'tpl-069': 'tpl-069-noor-pharmacy',
  'tpl-070': 'tpl-070-afia-pharmacy',
  'tpl-071': 'tpl-071-salama-pharmacy',
  'tpl-072': 'tpl-072-sehaty-pharmacy',
  'tpl-073': 'tpl-073-bulk-warehouse-restaurants',
  'tpl-074': 'tpl-074-sabah-cafe',
  'tpl-075': 'tpl-075-layali-dining',
  'tpl-076': 'tpl-076-wasla-cloud-kitchen',
  'tpl-077': 'tpl-077-volt-sports',
  'tpl-078': 'tpl-078-rafiq-pets',
  'tpl-079': 'tpl-079-hadiya-gifts',
  'tpl-080': 'tpl-080-furn-al-hara',
  'tpl-081': 'tpl-081-rafiq-sunroom',
  'tpl-082': 'tpl-082-miao-playhouse',
  'tpl-083': 'tpl-083-anees-supply',
  'tpl-084': 'tpl-084-kufuf-care',
  'tpl-089': 'tpl-089-nafas-athletic',
  'tpl-090': 'tpl-090-hadid-gym',
  'tpl-091': 'tpl-091-midan-sports',
  'tpl-092': 'tpl-092-khatwa-daily',
  'tpl-093': 'tpl-093-waraq-books',
  'tpl-094': 'tpl-094-nile-library',
  'tpl-095': 'tpl-095-qalam-stationery',
  'tpl-096': 'tpl-096-raff-home-library',
  'tpl-097': 'tpl-097-hadiya-boxes',
  'tpl-098': 'tpl-098-sanaa-crafts',
  'tpl-099': 'tpl-099-zeina-gifts',
  'tpl-100': 'tpl-100-box-gifting',
  'tpl-101': 'tpl-101-shatla-plants',
  'tpl-102': 'tpl-102-khadra-nursery',
  'tpl-103': 'tpl-103-waha-plants',
  'tpl-104': 'tpl-104-aseesa-decor',
  'tpl-105': 'tpl-105-nazra-optical',
  'tpl-106': 'tpl-106-adasa-eyewear',
  'tpl-107': 'tpl-107-bareq-sunglasses',
  'tpl-108': 'tpl-108-atar-daily',
  'tpl-117': 'tpl-117-bazaar-editorial',
  'tpl-118': 'tpl-118-marsa-department',
  'tpl-119': 'tpl-119-waha-market',
  'tpl-120': 'tpl-120-plaza-market',
};

const THEME_ID_ALIASES: Record<string, string> = {
  allura: 'allure',
  'tpl-077-furn-al-nour': 'tpl-077-conversion-fashion-bakery',
  'tpl-078-furn-dafy': 'tpl-078-lean-astra-bakery',
  'tpl-079-furn-lulua': 'tpl-079-gulf-luxurious-bakery',
  'tpl-080-original-bakery': 'tpl-080-original-bakery',
  'tpl-081-motion-story-pets': 'tpl-081-motion-story-pets',
  'tpl-082-marketplace-multi-pets': 'tpl-082-marketplace-multi-pets',
  'tpl-083-gulf-market-pets': 'tpl-083-gulf-market-pets',
  'tpl-084-original-pets': 'tpl-084-original-pets',
  'tpl-089-image-led-sports': 'tpl-089-image-led-sports',
  'tpl-090-multi-department-sports': 'tpl-090-multi-department-sports',
  'tpl-091-gulf-market-sports': 'tpl-091-gulf-market-sports',
  'tpl-092-original-sports': 'tpl-092-original-sports',
  'tpl-093-friendly-craft-stationery': 'tpl-093-friendly-craft-stationery',
  'tpl-094-commercial-grid-stationery': 'tpl-094-commercial-grid-stationery',
  'tpl-095-gulf-market-stationery': 'tpl-095-gulf-market-stationery',
  'tpl-096-original-stationery': 'tpl-096-original-stationery',
  'tpl-097-symmetric-clean-gifts': 'tpl-097-symmetric-clean-gifts',
  'tpl-098-fast-blocks-gifts': 'tpl-098-fast-blocks-gifts',
  'tpl-099-gulf-market-gifts': 'tpl-099-gulf-market-gifts',
  'tpl-100-original-gifts': 'tpl-100-box-gifting',
  'tpl-101-bold-color-plants': 'tpl-101-shatla-plants',
  'tpl-102-performance-custom-plants': 'tpl-102-khadra-nursery',
  'tpl-103-gulf-market-plants': 'tpl-103-waha-plants',
  'tpl-104-original-plants': 'tpl-104-aseesa-decor',
  'tpl-105-classic-baseline-eyewear': 'tpl-105-nazra-optical',
  'tpl-106-official-woo-eyewear': 'tpl-106-adasa-eyewear',
  'tpl-107-gulf-market-eyewear': 'tpl-107-bareq-sunglasses',
  'tpl-108-original-eyewear': 'tpl-108-atar-daily',
  'tpl-117-heritage-craft-general-market': 'tpl-117-bazaar-editorial',
  'tpl-118-lean-astra-general-market': 'tpl-118-marsa-department',
  'tpl-119-gulf-market-general-market': 'tpl-119-waha-market',
  'tpl-120-original-general-market': 'tpl-120-plaza-market',
  'tpl-122': 'tpl-122-layan-beauty',
};

// Exact theme ids that exist in the catalogue (generated manifest). A full id
// like `tpl-074-flex-store-restaurants` must win over the legacy bare-prefix
// alias `tpl-074` — otherwise any second theme sharing a number previews the
// first one silently.
const KNOWN_THEME_IDS: Record<string, true> = (() => {
  const ids: Record<string, true> = {};
  (Array.isArray(themesManifestRaw) ? themesManifestRaw : []).forEach((item: { id?: string }) => {
    if (item && typeof item.id === 'string' && item.id) ids[item.id.toLowerCase()] = true;
  });
  return ids;
})();

const hasOwnKey = <T extends Record<string, unknown>>(obj: T, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);

export const resolveCanonicalPreviewThemeId = (candidate: string): string => {
  if (typeof candidate !== 'string') return '';
  const normalized = candidate.trim().toLowerCase();
  if (!normalized) return '';
  if (hasOwnKey(THEME_ID_ALIASES, normalized)) return THEME_ID_ALIASES[normalized];
  if (hasOwnKey(KNOWN_THEME_IDS, normalized)) return normalized;
  if (hasOwnKey(TPL_PREFIX_TO_CANONICAL_ID, normalized)) return TPL_PREFIX_TO_CANONICAL_ID[normalized];
  const tplMatch = normalized.match(/^(tpl-\d{3})(?:-.*)?$/i);
  if (tplMatch && hasOwnKey(TPL_PREFIX_TO_CANONICAL_ID, tplMatch[1].toLowerCase())) {
    return TPL_PREFIX_TO_CANONICAL_ID[tplMatch[1].toLowerCase()];
  }
  return normalized;
};

export const resolvePreviewThemeId = (search?: string): string => {
  const params = getPreviewSearchParams(search);
  const clearFlag = params.get('clearPreview') === '1' || params.get('preview') === '0';
  if (clearFlag && typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('storefront_preview_theme');
      sessionStorage.removeItem('storefront_preview_source');
      sessionStorage.removeItem('storefront_preview_release_id');
      sessionStorage.removeItem('storefront_preview_token');
    } catch {}
  }

  const candidate = params.get('previewTheme')?.trim().toLowerCase() || '';
  if (candidate && SAFE_PREVIEW_THEME_ID_PATTERN.test(candidate)) {
    const resolved = resolveCanonicalPreviewThemeId(candidate);
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('storefront_preview_theme', resolved);
      } catch {}
    }
    return resolved;
  }

  // Fallback to session storage when navigating to inner pages without search params
  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem('storefront_preview_theme')?.trim().toLowerCase() || '';
      if (stored && SAFE_PREVIEW_THEME_ID_PATTERN.test(stored)) {
        return resolveCanonicalPreviewThemeId(stored);
      }
    } catch {}
  }

  return '';
};

export const resolvePreviewSource = (search?: string): string => {
  const params = getPreviewSearchParams(search);
  const clearFlag = params.get('clearPreview') === '1' || params.get('preview') === '0';
  if (clearFlag && typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('storefront_preview_theme');
      sessionStorage.removeItem('storefront_preview_source');
      sessionStorage.removeItem('storefront_preview_release_id');
      sessionStorage.removeItem('storefront_preview_token');
    } catch {}
  }

  const candidate = params.get('previewSource')?.trim().toLowerCase() || '';
  if (candidate) {
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('storefront_preview_source', candidate);
      } catch {}
    }
    return candidate;
  }

  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem('storefront_preview_source')?.trim().toLowerCase() || '';
      if (stored) return stored;
    } catch {}
  }

  return '';
};

export const resolvePreviewReleaseId = (search?: string): string => {
  const params = getPreviewSearchParams(search);
  const candidate = params.get('previewReleaseId')?.trim() || '';

  if (candidate && SAFE_PREVIEW_RELEASE_ID_PATTERN.test(candidate)) {
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('storefront_preview_release_id', candidate);
      } catch {}
    }
    return candidate;
  }

  if (params.has('previewTheme') && typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('storefront_preview_release_id');
      sessionStorage.removeItem('storefront_preview_preset_id');
      sessionStorage.removeItem('storefront_preview_token');
    } catch {}
  }

  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem('storefront_preview_release_id')?.trim() || '';
      if (stored && SAFE_PREVIEW_RELEASE_ID_PATTERN.test(stored)) {
        return stored;
      }
    } catch {}
  }

  return '';
};

export const resolvePreviewToken = (search?: string): string => {
  const params = getPreviewSearchParams(search);
  const candidate = params.get('previewToken')?.trim() || '';

  if (candidate && SAFE_PREVIEW_TOKEN_PATTERN.test(candidate)) {
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('storefront_preview_token', candidate);
      } catch {}
    }
    return candidate;
  }

  if (params.has('previewTheme') && typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('storefront_preview_token');
    } catch {}
  }

  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem('storefront_preview_token')?.trim() || '';
      if (stored && SAFE_PREVIEW_TOKEN_PATTERN.test(stored)) {
        return stored;
      }
    } catch {}
  }

  return '';
};

export const resolvePreviewPresetId = (search?: string): string => {
  const params = getPreviewSearchParams(search);
  const candidate = params.get('previewPreset')?.trim() || '';

  if (candidate && SAFE_PREVIEW_PRESET_ID_PATTERN.test(candidate)) {
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('storefront_preview_preset_id', candidate);
      } catch {}
    }
    return candidate;
  }

  if (params.has('previewTheme') && typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('storefront_preview_preset_id');
    } catch {}
  }

  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem('storefront_preview_preset_id')?.trim() || '';
      if (stored && SAFE_PREVIEW_PRESET_ID_PATTERN.test(stored)) {
        return stored;
      }
    } catch {}
  }

  return '';
};

const DEV_SANDBOX_HOST_RE = /^dev-[a-z0-9-]+\./i;

export const isDevSandboxPreviewHost = (hostname?: string): boolean => {
  const resolved =
    hostname ??
    (typeof window !== 'undefined' ? window.location.hostname : '');
  return DEV_SANDBOX_HOST_RE.test(String(resolved || '').trim());
};

export const isMarketplaceThemePreview = (search?: string): boolean =>
  resolvePreviewSource(search) === 'marketplace' && Boolean(resolvePreviewThemeId(search));
