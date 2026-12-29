import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { StorefrontTheme } from '../types/theme.types';
import StorefrontSkeleton from '../components/StorefrontSkeleton';
import {
  extractStorefrontThemePresetId,
  getCachedRuntimeStorefrontTheme,
  resolveRuntimeStorefrontTheme,
  type StorefrontThemeInput,
} from './runtimeThemeResolver';
import { resolvePageStyleVars, resolveActivePageKeyFromPath, extractPageStyles, type ResolvedPageStyleVars } from './themeResolverCore';
import { themeTokenVars } from './themeTokenVars';
import { getStorefrontLocale } from '../i18n/storefrontLocale';
import { localizeThemeShell } from '../i18n/shellLocale';
import type { StorefrontLocale } from '../i18n/types';
import { ensureDocumentFontAvailable } from '../utils/arabicTypography';
import { splitThemeFontFamilies } from './themeFonts';
import { isThemeStylesheetReady, loadThemeStylesheets } from './themeStylesheets';

interface ThemeContextType {
  theme: StorefrontTheme;
  setTheme: (theme: StorefrontTheme) => void;
  activePageKey?: string;
  pageStyleVars?: ResolvedPageStyleVars;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const STOREFRONT_THEME_FONT_WEIGHTS = '400;600;700;900';
const STOREFRONT_THEME_FONT_DISPLAY = 'swap';
const MAX_STOREFRONT_THEME_FONTS = 4;
const GENERIC_OR_LOCAL_FONTS = new Set([
  'ui-sans-serif',
  'system-ui',
  '-apple-system',
  'blinkmacsystemfont',
  'sans-serif',
  'serif',
  'monospace',
  'geist variable',
  'dejavu sans',
  'raleway',
  'dejavu sans bold',
  'tahoma',
  'arial',
  'segoe ui',
  'cursive',
]);

const KNOWN_ARABIC_FONTS = new Set([
  'ibm plex sans arabic',
  'cairo',
  'tajawal',
  'almarai',
  'alexandria',
  'noto kufi arabic',
  'noto naskh arabic',
  'noto sans arabic',
  'rubik',
  'baloo bhaijaan 2',
  'amiri',
  'aref ruqaa ink',
  'reem kufi',
  'el messiri',
  'changa',
  'lalezar',
  'readex pro',
]);

export const extractThemeFontFamilies = (fontStack: string): string[] => {
  if (!fontStack) return [];
  const families: string[] = [];
  const parts = fontStack.split(',').map((p) => p.trim().replace(/['"]/g, ''));

  // 1. First non-generic, non-local font family from stack
  const first = parts[0];
  if (first && !GENERIC_OR_LOCAL_FONTS.has(first.toLowerCase())) {
    families.push(first);
  }

  // 2. First known Arabic font family in same stack (if distinct from first)
  for (const part of parts) {
    if (part && KNOWN_ARABIC_FONTS.has(part.toLowerCase())) {
      if (!families.some((f) => f.toLowerCase() === part.toLowerCase())) {
        families.push(part);
      }
      break;
    }
  }

  return families;
};

const createEmptyPage = () => ({ sections: [] });

const createStorefrontThemeFallback = (
  initialTheme?: StorefrontThemeInput,
): StorefrontTheme => {
  const themeId = extractStorefrontThemePresetId(initialTheme);
  const fallbackDirection =
    initialTheme?.direction ||
    initialTheme?.tokens?.typography?.direction ||
    (themeId === 'khemet-luxe-eg' || themeId.endsWith('-eg') ? 'rtl' : 'ltr');
  const fallbackName =
    typeof initialTheme?.name === 'string' && initialTheme.name.trim()
      ? initialTheme.name
      : 'Storefront';

  const initialColors =
    initialTheme?.designTokens?.colors ||
    initialTheme?.tokens?.colors ||
    initialTheme?.colors;

  const fallback: StorefrontTheme = {
    id: themeId,
    name: fallbackName,
    direction: fallbackDirection,
    tokens: {
      colors: {
        primary: (initialColors?.primary as string) || '24 76% 54%',
        primaryForeground: (initialColors?.primaryForeground as string) || '36 100% 98%',
        secondary: (initialColors?.secondary as string) || '34 56% 94%',
        secondaryForeground: (initialColors?.secondaryForeground as string) || '24 36% 20%',
        accent: (initialColors?.accent as string) || '18 76% 54%',
        accentForeground: (initialColors?.accentForeground as string) || '36 100% 98%',
        background: (initialColors?.background as string) || '36 100% 98%',
        foreground: (initialColors?.foreground as string) || '25 30% 15%',
        muted: (initialColors?.muted as string) || '32 36% 92%',
        mutedForeground: (initialColors?.mutedForeground as string) || '24 16% 38%',
        border: (initialColors?.border as string) || '30 32% 84%',
        card: (initialColors?.card as string) || '0 0% 100%',
        cardForeground: (initialColors?.cardForeground as string) || '25 30% 15%',
        ring: (initialColors?.ring as string) || (initialColors?.primary as string) || '24 76% 54%',
      },
      typography: {
        headingFont:
          initialTheme?.designTokens?.typography?.headingFont ||
          initialTheme?.tokens?.typography?.headingFont ||
          initialTheme?.designTokens?.typography?.fontFamily ||
          initialTheme?.tokens?.typography?.fontFamily ||
          '"IBM Plex Sans Arabic", sans-serif',
        bodyFont:
          initialTheme?.designTokens?.typography?.bodyFont ||
          initialTheme?.tokens?.typography?.bodyFont ||
          initialTheme?.designTokens?.typography?.fontFamily ||
          initialTheme?.tokens?.typography?.fontFamily ||
          '"IBM Plex Sans Arabic", sans-serif',
        baseSize:
          initialTheme?.designTokens?.typography?.baseSize ||
          initialTheme?.tokens?.typography?.baseSize ||
          (initialTheme?.designTokens?.typography?.baseFontSize
            ? `${initialTheme.designTokens.typography.baseFontSize}px`
            : undefined) ||
          '16px',
        direction: fallbackDirection,
        fontFamily:
          initialTheme?.designTokens?.typography?.fontFamily ||
          initialTheme?.tokens?.typography?.fontFamily,
        baseFontSize:
          initialTheme?.designTokens?.typography?.baseFontSize ??
          initialTheme?.tokens?.typography?.baseFontSize,
        lineHeight:
          initialTheme?.designTokens?.typography?.lineHeight ??
          initialTheme?.tokens?.typography?.lineHeight,
        headingWeight:
          initialTheme?.designTokens?.typography?.headingWeight ??
          initialTheme?.tokens?.typography?.headingWeight,
        bodyWeight:
          initialTheme?.designTokens?.typography?.bodyWeight ??
          initialTheme?.tokens?.typography?.bodyWeight,
        letterSpacing:
          initialTheme?.designTokens?.typography?.letterSpacing ??
          initialTheme?.tokens?.typography?.letterSpacing,
      },
      shape: {
        borderRadius:
          initialTheme?.designTokens?.shape?.borderRadius ||
          initialTheme?.tokens?.shape?.borderRadius ||
          '1rem',
        buttonRadius:
          initialTheme?.designTokens?.shape?.buttonRadius ||
          initialTheme?.tokens?.shape?.buttonRadius ||
          '999px',
      },
      productCard: {
        borderRadius: '1rem',
        buttonRadius: '999px',
        surfaceOpacity: '1',
      },
    },
    header: {
      navigation: [],
      showSearch: true,
      showCart: true,
    },
    footer: {
      socialLinks: {},
      navigation: [],
    },
    pages: {
      home: createEmptyPage(),
      shop: createEmptyPage(),
      pdp: createEmptyPage(),
      cart: createEmptyPage(),
      checkout: createEmptyPage(),
      'thank-you': createEmptyPage(),
    },
  };

  const pageStyles = extractPageStyles(initialTheme);
  if (pageStyles && Object.keys(pageStyles).length > 0) {
    (fallback as any).pageStyles = pageStyles;
    Object.entries(pageStyles).forEach(([pKey, pStyle]) => {
      if (fallback.pages && fallback.pages[pKey]) {
        (fallback.pages[pKey] as any).pageStyle = pStyle;
      }
    });
  }

  return fallback;
};

export const StorefrontThemeProvider: React.FC<{ 
  children: React.ReactNode, 
  initialTheme?: StorefrontThemeInput,
  scoped?: boolean,
  blockUntilResolved?: boolean,
  activePageKey?: string,
  asFragment?: boolean,
}> = ({ children, initialTheme, scoped = true, blockUntilResolved = false, activePageKey: propActivePageKey, asFragment = false }) => {
  const resolveCurrentPageKey = React.useCallback(() => {
    if (propActivePageKey) return propActivePageKey;
    if (typeof window !== 'undefined' && window.location?.pathname) {
      return resolveActivePageKeyFromPath(window.location.pathname);
    }
    return (initialTheme as any)?.activePageKey || 'home';
  }, [propActivePageKey, initialTheme]);

  const [activePageKey, setActivePageKey] = useState<string>(resolveCurrentPageKey);

  useEffect(() => {
    setActivePageKey(resolveCurrentPageKey());
  }, [propActivePageKey, resolveCurrentPageKey]);

  useEffect(() => {
    if (propActivePageKey !== undefined) return;
    if (typeof window === 'undefined') return;

    const handleLocationChange = () => {
      setActivePageKey(resolveActivePageKeyFromPath(window.location.pathname));
    };

    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, [propActivePageKey]);
  const [theme, setTheme] = useState<StorefrontTheme | null>(() => {
    const syncCached = getCachedRuntimeStorefrontTheme(initialTheme);
    if (syncCached && isThemeStylesheetReady(syncCached)) return syncCached;
    return blockUntilResolved ? null : createStorefrontThemeFallback(initialTheme);
  });

  const [activeLocale, setActiveLocale] = useState<StorefrontLocale>(() =>
    typeof window !== 'undefined'
      ? getStorefrontLocale(window.location?.search, initialTheme?.defaultLocale)
      : 'ar',
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const syncFromUrl = () =>
      setActiveLocale(getStorefrontLocale(window.location?.search, theme?.defaultLocale));
    const onLocaleChange = (event: Event) => {
      const next = (event as CustomEvent<{ locale?: string }>).detail?.locale;
      if (next === 'ar' || next === 'en') {
        setActiveLocale(next);
        return;
      }
      syncFromUrl();
    };
    window.addEventListener('storefront:locale-change', onLocaleChange);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('storefront:locale-change', onLocaleChange);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, [theme?.defaultLocale]);

  // header/footer labels follow the active locale; page sections are localized by PageComposer.
  const localizedTheme = useMemo(
    () => (theme ? localizeThemeShell(theme, activeLocale) : theme),
    [theme, activeLocale],
  );

  useEffect(() => {
    let isActive = true;

    const syncCached = getCachedRuntimeStorefrontTheme(initialTheme);
    if (syncCached && isThemeStylesheetReady(syncCached)) {
      setTheme(syncCached);
      return () => {
        isActive = false;
      };
    }

    if (blockUntilResolved) {
      setTheme(null);
    } else {
      setTheme(createStorefrontThemeFallback(initialTheme));
    }

    resolveRuntimeStorefrontTheme(initialTheme)
      .then(async (resolvedTheme) => {
        await loadThemeStylesheets(resolvedTheme);
        if (isActive) {
          setTheme(resolvedTheme);
        }
      })
      .catch(() => {
        if (isActive) {
          setTheme(createStorefrontThemeFallback(initialTheme));
        }
      });

    return () => {
      isActive = false;
    };
  }, [initialTheme, blockUntilResolved]);

  // A theme set after the first load (studio, live preview) gets its stylesheet too.
  useEffect(() => {
    if (theme) {
      void loadThemeStylesheets(theme);
    }
  }, [theme]);

  useEffect(() => {
    const isTrustedPreviewOrigin = (origin: string): boolean => {
      if (!origin) return true;
      if (typeof window !== 'undefined' && origin === window.location.origin) {
        return true;
      }
      try {
        const parsed = new URL(origin);
        const host = parsed.hostname.toLowerCase();
        return (
          host === 'maxp.online' ||
          host.endsWith('.maxp.online') ||
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host.endsWith('.localhost')
        );
      } catch {
        return false;
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedPreviewOrigin(event.origin)) {
        return;
      }
      if (event.data?.type === 'UPDATE_PREVIEW_TOKENS' && event.data?.payload) {
        setTheme((currentTheme) => currentTheme ? ({
          ...currentTheme,
          tokens: {
            ...currentTheme.tokens,
            ...event.data.payload,
          },
          pages: {
            ...currentTheme.pages,
            home: event.data.payload.home || currentTheme.pages.home,
          }
        }) : currentTheme);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || scoped) return;
    const handleLocaleChange = (event: Event) => {
      const customEvent = event as CustomEvent<{ locale?: string; direction?: string }>;
      const nextDir = customEvent.detail?.direction || (customEvent.detail?.locale === 'en' ? 'ltr' : 'rtl');
      const nextLang = customEvent.detail?.locale || 'ar';
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.dir = nextDir;
        document.documentElement.lang = nextLang;
      }
    };
    window.addEventListener('storefront:locale-change', handleLocaleChange);
    return () => window.removeEventListener('storefront:locale-change', handleLocaleChange);
  }, [scoped]);

  useEffect(() => {
    if (!theme) return;

    const targetElement = scoped ? document.getElementById('storefront-engine-root') : document.documentElement;
    
    if (!targetElement) return;

    if (!scoped) {
      const activeLocale = typeof window !== 'undefined' ? getStorefrontLocale(window.location?.search, theme.defaultLocale) : 'ar';
      const resolvedDirection = activeLocale === 'en' ? 'ltr' : (theme.direction || theme.tokens?.typography?.direction || 'rtl');
      document.documentElement.dir = resolvedDirection;
      document.documentElement.lang = activeLocale === 'en' ? 'en' : (resolvedDirection === 'ltr' ? 'en' : 'ar');
    }

    const setVar = (key: string, value: string) => {
      targetElement.style.setProperty(key, value);
    };

    Object.entries(themeTokenVars(theme)).forEach(([key, value]) => setVar(key, value));

    // Page Style Scope tokens (--store-accent, --store-bg, --store-font-family, --store-density-gap, --store-radius)
    const pageVars = resolvePageStyleVars(theme, activePageKey);
    Object.entries(pageVars).forEach(([key, value]) => {
      setVar(key, value);
    });

    if (pageVars['--store-accent']) {
      setVar('--accent', pageVars['--store-accent']);
    }
    if (pageVars['--store-radius']) {
      setVar('--radius', pageVars['--store-radius']);
    }
    if (pageVars['--store-bg']) {
      setVar('--store-bg', pageVars['--store-bg']);
    }
    if (pageVars['--store-font-family']) {
      setVar('--font-sans', pageVars['--store-font-family']);
      ensureDocumentFontAvailable(pageVars['--store-font-family']);
    }
    if (pageVars['--store-font-size-base']) {
      setVar('--base-font-size', pageVars['--store-font-size-base']);
    }

  }, [theme, scoped, activePageKey]);

  const resolvedPageVars = React.useMemo(() => {
    return theme ? resolvePageStyleVars(theme, activePageKey) : ({} as ResolvedPageStyleVars);
  }, [theme, activePageKey]);

  // Dynamically load only the Google Fonts required by the active theme
  useEffect(() => {
    if (!theme?.tokens?.typography) return;

    const { headingFont, bodyFont } = theme.tokens.typography;
    const storeFontFamily = resolvedPageVars['--store-font-family'];
    const fontsToLoad = new Set<string>();

    const addFamiliesFromStack = (fontStack?: string) => {
      if (!fontStack) return;
      const families = extractThemeFontFamilies(fontStack);
      for (const font of families) {
        if (fontsToLoad.size >= MAX_STOREFRONT_THEME_FONTS) break;
        const alreadyAdded = Array.from(fontsToLoad).some(
          (f) => f.toLowerCase() === font.toLowerCase(),
        );
        if (!alreadyAdded) {
          fontsToLoad.add(font);
        }
      }
    };

    if (headingFont) addFamiliesFromStack(headingFont);
    if (bodyFont) addFamiliesFromStack(bodyFont);
    if (storeFontFamily) addFamiliesFromStack(storeFontFamily);

    if (fontsToLoad.size === 0) return;

    const { selfHosted, google } = splitThemeFontFamilies(Array.from(fontsToLoad));

    const buildGoogleFontsHref = (families: string[]) => {
      const query = families
        .slice(0, MAX_STOREFRONT_THEME_FONTS)
        .map(
          (f) =>
            `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@${STOREFRONT_THEME_FONT_WEIGHTS}`,
        )
        .join('&');
      return `https://fonts.googleapis.com/css2?${query}&display=${STOREFRONT_THEME_FONT_DISPLAY}`;
    };

    const ensureGooglePreconnects = () => {
      const origins = [
        { href: 'https://fonts.googleapis.com', crossOrigin: false },
        { href: 'https://fonts.gstatic.com', crossOrigin: true },
      ];
      for (const origin of origins) {
        if (document.head.querySelector(`link[rel="preconnect"][href="${origin.href}"]`)) {
          continue;
        }
        const preconnect = document.createElement('link');
        preconnect.rel = 'preconnect';
        preconnect.href = origin.href;
        if (origin.crossOrigin) {
          preconnect.crossOrigin = '';
        }
        document.head.appendChild(preconnect);
      }
    };

    for (const { family, href } of selfHosted) {
      const slug = family.toLowerCase().trim().replace(/\s+/g, '-');
      if (document.head.querySelector(`link[data-storefront-font="${slug}"]`)) {
        continue;
      }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.setAttribute('data-storefront-font', slug);
      // Fall back to Google Fonts if a host does not serve /fonts/.
      link.addEventListener(
        'error',
        () => {
          ensureGooglePreconnects();
          const fallback = document.createElement('link');
          fallback.rel = 'stylesheet';
          fallback.href = buildGoogleFontsHref([family]);
          fallback.setAttribute('data-storefront-font-fallback', slug);
          document.head.appendChild(fallback);
        },
        { once: true },
      );
      document.head.appendChild(link);
    }

    const LINK_ID = 'storefront-theme-fonts';
    let linkEl = document.getElementById(LINK_ID) as HTMLLinkElement | null;

    if (google.length === 0) {
      if (linkEl) linkEl.remove();
      return;
    }

    ensureGooglePreconnects();
    const href = buildGoogleFontsHref(google);

    if (linkEl) {
      if (linkEl.href === href) return; // same fonts, skip
      linkEl.href = href;
    } else {
      linkEl = document.createElement('link');
      linkEl.id = LINK_ID;
      linkEl.rel = 'stylesheet';
      linkEl.href = href;
      document.head.appendChild(linkEl);
    }
  }, [
    theme?.tokens?.typography?.headingFont,
    theme?.tokens?.typography?.bodyFont,
    resolvedPageVars['--store-font-family'],
  ]);

  useEffect(() => {
    const rawCss = (theme as unknown as { customCss?: unknown })?.customCss;
    const STYLE_ID = 'maxp-theme-custom-css';
    const existingEl = document.getElementById(STYLE_ID);
    const isProtectedPage =
      activePageKey === 'checkout' ||
      activePageKey === 'login' ||
      activePageKey === 'register';
    const css = typeof rawCss === 'string' ? rawCss.trim() : '';
    const isSafeCss =
      !isProtectedPage &&
      Boolean(css) &&
      !/<\/?script|<\/?style|javascript\s*:|vbscript\s*:|@import\b|expression\s*\(/i.test(css);

    if (!isSafeCss) {
      if (existingEl) existingEl.remove();
      return;
    }

    let styleEl = existingEl as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      document.head.appendChild(styleEl);
    }
    if (styleEl.textContent !== css) {
      styleEl.textContent = css;
    }

    return () => {
      const currentEl = document.getElementById(STYLE_ID);
      if (currentEl) currentEl.remove();
    };
  }, [(theme as unknown as { customCss?: unknown })?.customCss, activePageKey]);

  if (!theme) {
    return <StorefrontSkeleton />;
  }

  if (asFragment) {
    return (
      <ThemeContext.Provider value={{ theme: localizedTheme ?? theme, setTheme: (nextTheme) => setTheme(nextTheme), activePageKey, pageStyleVars: resolvedPageVars }}>
        {children}
      </ThemeContext.Provider>
    );
  }

  return (
    <ThemeContext.Provider value={{ theme: localizedTheme ?? theme, setTheme: (nextTheme) => setTheme(nextTheme), activePageKey, pageStyleVars: resolvedPageVars }}>
      <div 
        id="storefront-engine-root" 
        className="storefront-container isolation-auto min-h-screen bg-background text-foreground"
        style={{
          fontFamily: 'var(--store-font-family, var(--font-sans))',
          fontSize: 'var(--store-font-size-base, 16px)',
          lineHeight: 'var(--store-line-height, 1.6)',
          letterSpacing: 'var(--store-letter-spacing, 0)',
          ...resolvedPageVars,
          '--accent': 'var(--store-accent)',
          '--radius': 'var(--store-radius)',
        } as React.CSSProperties}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
};

export const useStorefrontTheme = () => {
  const context = useContext(ThemeContext);
  if (!context || !context.theme) {
    return {
      theme: {
        id: "modern-minimal",
        name: "Modern Minimal",
        tokens: {},
        chrome: {},
        pages: {},
      } as any,
      setTheme: () => {},
      activePageKey: "home",
      pageStyleVars: {},
    };
  }
  return context;
};
