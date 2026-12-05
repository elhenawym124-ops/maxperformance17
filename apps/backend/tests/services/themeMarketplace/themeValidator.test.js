'use strict';

const { validateThemePayload } = require('../../../services/themeMarketplace/themeValidator');

const buildTheme = (overrides = {}) => ({
  id: 'community-test-theme',
  name: 'Community Test Theme',
  direction: 'rtl',
  tokens: {
    colors: {
      primary: '#112233',
      primaryForeground: '#ffffff',
      secondary: '#f3efe6',
      secondaryForeground: '#111111',
      accent: '#b8a25e',
      accentForeground: '#111111',
      background: '#ffffff',
      foreground: '#111111',
      muted: '#f5f5f5',
      mutedForeground: '#666666',
      border: '#dddddd',
      card: '#ffffff',
      cardForeground: '#111111',
      ring: '#112233',
    },
    typography: {
      headingFont: 'Cairo',
      bodyFont: 'Cairo',
      baseSize: '16px',
    },
    shape: {
      borderRadius: '8px',
      buttonRadius: '8px',
    },
  },
  pages: {
    home: { sections: ['hero-banner', 'noor-home'] },
    shop: { sections: ['product-grid'] },
    pdp: { sections: ['product-info'] },
    cart: { sections: ['cart-items'] },
  },
  ...overrides,
});

describe('themeValidator tree and registry checks', () => {
  it('accepts new storefront section types and nested containers', () => {
    const report = validateThemePayload(
      buildTheme({
        pages: {
          home: {
            sections: [
              {
                type: 'container',
                children: [
                  { type: 'noor-home' },
                  { type: 'bazaar-home' },
                  { type: 'dental-sample-kit' },
                ],
              },
              { type: 'hyper-home' },
            ],
          },
          shop: { sections: ['product-grid'] },
          pdp: { sections: ['product-info'] },
          cart: { sections: ['cart-items'] },
        },
      }),
    );

    expect(report.valid).toBe(true);
    expect(report.errors).toEqual([]);
  });

  it('rejects unknown section types inside children', () => {
    const report = validateThemePayload(
      buildTheme({
        pages: {
          home: {
            sections: [
              { type: 'container', children: [{ type: 'not-a-real-section' }] },
            ],
          },
          shop: { sections: ['product-grid'] },
          pdp: { sections: ['product-info'] },
          cart: { sections: ['cart-items'] },
        },
      }),
    );

    expect(report.valid).toBe(false);
    expect(report.errors.join(' ')).toContain('not-a-real-section');
  });

  it('rejects non-array children', () => {
    const report = validateThemePayload(
      buildTheme({
        pages: {
          home: { sections: [{ type: 'container', children: 'bad' }] },
          shop: { sections: ['product-grid'] },
          pdp: { sections: ['product-info'] },
          cart: { sections: ['cart-items'] },
        },
      }),
    );

    expect(report.valid).toBe(false);
    expect(report.errors.join(' ')).toContain('children');
  });

  it('rejects competitor brand tokens in the theme name', () => {
    const report = validateThemePayload(buildTheme({ name: 'Shopify Clone' }));
    expect(report.valid).toBe(false);
    expect(report.errors.join(' ')).toContain('shopify');
  });
});
