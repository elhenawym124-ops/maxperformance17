const getPreviewSearchParams = (search?: string): URLSearchParams => {
  if (typeof window === 'undefined' && !search) {
    return new URLSearchParams();
  }

  return new URLSearchParams(search ?? window.location.search);
};

const SAFE_PREVIEW_THEME_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,80}$/i;

const THEME_ID_ALIASES: Record<string, string> = {
  allura: 'allure',
};

export const resolvePreviewThemeId = (search?: string): string => {
  const params = getPreviewSearchParams(search);
  const clearFlag = params.get('clearPreview') === '1' || params.get('preview') === '0';
  if (clearFlag && typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('storefront_preview_theme');
      sessionStorage.removeItem('storefront_preview_source');
    } catch {}
  }

  const candidate = params.get('previewTheme')?.trim().toLowerCase() || '';
  if (candidate && SAFE_PREVIEW_THEME_ID_PATTERN.test(candidate)) {
    const resolved = THEME_ID_ALIASES[candidate] || candidate;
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
        return THEME_ID_ALIASES[stored] || stored;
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

export const isMarketplaceThemePreview = (search?: string): boolean =>
  resolvePreviewSource(search) === 'marketplace' && Boolean(resolvePreviewThemeId(search));
