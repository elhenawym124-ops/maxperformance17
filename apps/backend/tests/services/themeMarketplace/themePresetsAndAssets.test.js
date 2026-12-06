'use strict';

const {
  validateThemePayload,
  validateThemePricing,
  sanitizePricing,
  sanitizeThemeAssetUrl,
  sanitizeThemeManifest,
  getDeveloperSpec,
  MIN_PAID_THEME_PRICE,
  MAX_PAID_THEME_PRICE,
} = require('../../../services/themeMarketplace/themeValidator');

const buildValidTheme = (overrides = {}) => ({
  id: 'community-luxe-shop',
  name: 'Community Luxe Shop',
  description: 'Arabic-first luxury theme',
  direction: 'rtl',
  tokens: {
    colors: {
      primary: '222 47% 11%',
      primaryForeground: '210 40% 98%',
      secondary: '210 40% 96%',
      secondaryForeground: '222 47% 11%',
      accent: '160 84% 39%',
      accentForeground: '0 0% 100%',
      background: '0 0% 100%',
      foreground: '222 47% 11%',
      muted: '210 40% 96%',
      mutedForeground: '215 16% 47%',
      border: '214 32% 91%',
      card: '0 0% 100%',
      cardForeground: '222 47% 11%',
      ring: '160 84% 39%',
    },
    typography: {
      headingFont: 'Cairo',
      bodyFont: 'Cairo',
      baseSize: '16px',
    },
    shape: {
      borderRadius: '12px',
      buttonRadius: '10px',
    },
  },
  pages: {
    home: { sections: [{ type: 'hero-banner' }] },
    shop: { sections: [{ type: 'product-grid' }] },
    pdp: { sections: [{ type: 'product-gallery' }] },
    cart: { sections: [{ type: 'cart-items' }] },
  },
  ...overrides,
});

describe('themeValidator presets & asset manifest sanitization', () => {
  it('accepts valid multi-presets in themeJson and exposes limits in getDeveloperSpec', () => {
    const report = validateThemePayload(
      buildValidTheme({
        presets: [
          {
            id: 'gold-edition',
            name: 'ذهبي فاخر',
            previewImage: '/uploads/theme-marketplace/gold.webp',
            tokens: { colors: { accent: '38 92% 50%' } },
          },
          {
            id: 'emerald-clean',
            name: 'زمردي هادئ',
            tokens: { colors: { accent: '160 84% 39%' } },
          },
        ],
      }),
    );

    expect(report.valid).toBe(true);
    expect(report.errors).toEqual([]);

    const spec = getDeveloperSpec();
    expect(spec.maxPresets).toBe(6);
    expect(spec.maxGalleryImages).toBe(6);
    expect(spec.supportedImageMimeTypes).toEqual([
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);
  });

  it('rejects duplicate preset ids, invalid slugs, and unsafe preset preview URLs', () => {
    const report = validateThemePayload(
      buildValidTheme({
        presets: [
          { id: 'dup', name: 'First', previewImage: 'javascript:alert(1)' },
          { id: 'dup', name: 'Second' },
          { id: 'bad slug!', name: '' },
        ],
      }),
    );

    expect(report.valid).toBe(false);
    expect(report.errors.some((e) => e.includes('Duplicate preset id'))).toBe(true);
    expect(report.errors.some((e) => e.includes('invalid "previewImage"'))).toBe(true);
    expect(report.errors.some((e) => e.includes('valid slug "id"'))).toBe(true);
  });

  it('sanitizes manifest galleryImages, highlights, and presets while blocking dangerous URLs', () => {
    expect(sanitizeThemeAssetUrl('/uploads/theme-marketplace/cover.webp')).toBe(
      '/uploads/theme-marketplace/cover.webp',
    );
    expect(sanitizeThemeAssetUrl('https://cdn.shopify.com/evil.png')).toBeNull();
    expect(sanitizeThemeAssetUrl('javascript:alert(1)')).toBeNull();

    const sanitized = sanitizeThemeManifest(
      {
        category: 'أزياء',
        galleryImages: [
          '/uploads/theme-marketplace/shot1.webp',
          '/uploads/theme-marketplace/shot1.webp',
          'https://cdn.shopify.com/blocked.png',
          '/uploads/theme-marketplace/shot2.webp',
        ],
        highlights: ['دعم RTL', 'دعم RTL', 'سريع التحميل'],
      },
      buildValidTheme({
        presets: [
          {
            id: 'noir',
            name: 'داكن',
            tokens: { colors: { accent: '0 0% 10%' } },
          },
        ],
      }),
    );

    expect(sanitized.category).toBe('أزياء');
    expect(sanitized.galleryImages).toEqual([
      '/uploads/theme-marketplace/shot1.webp',
      '/uploads/theme-marketplace/shot2.webp',
    ]);
    expect(sanitized.highlights).toEqual(['دعم RTL', 'سريع التحميل']);
    expect(sanitized.presets).toHaveLength(1);
    expect(sanitized.presets[0].id).toBe('noir');
  });

  it('validates developer-controlled theme pricing (FREE vs ONE_TIME within EGP bounds)', () => {
    const freeRes = validateThemePricing({ pricingModel: 'FREE', monthlyPrice: 200 });
    expect(freeRes.valid).toBe(true);
    expect(freeRes.pricing).toEqual({ pricingModel: 'FREE', monthlyPrice: 0, currency: 'EGP' });

    const paidRes = validateThemePricing({ pricingModel: 'ONE_TIME', monthlyPrice: 490 });
    expect(paidRes.valid).toBe(true);
    expect(paidRes.pricing).toEqual({ pricingModel: 'ONE_TIME', monthlyPrice: 490, currency: 'EGP' });

    expect(validateThemePricing({ pricingModel: 'ONE_TIME', monthlyPrice: 20 }).valid).toBe(false);
    expect(validateThemePricing({ pricingModel: 'ONE_TIME', monthlyPrice: 90000 }).valid).toBe(false);
    expect(validateThemePricing({ pricingModel: 'RENTAL' }).valid).toBe(false);
    expect(sanitizePricing({ pricingModel: 'ONE_TIME', monthlyPrice: 20 })).toBeNull();

    const manifestWithPricing = sanitizeThemeManifest(
      { pricing: { pricingModel: 'ONE_TIME', monthlyPrice: 650 } },
      buildValidTheme(),
    );
    expect(manifestWithPricing.pricing).toEqual({
      pricingModel: 'ONE_TIME',
      monthlyPrice: 650,
      currency: 'EGP',
    });

    const spec = getDeveloperSpec();
    expect(spec.minPaidThemePrice).toBe(MIN_PAID_THEME_PRICE);
    expect(spec.maxPaidThemePrice).toBe(MAX_PAID_THEME_PRICE);
  });
});
