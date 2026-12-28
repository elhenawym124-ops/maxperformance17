const fs = require('fs');
const path = require('path');
const rules = require('../../services/storefrontDesignRules');

const themePath = path.resolve(
  __dirname,
  '../../../frontend/src/storefront/themes/modern-minimal.json'
);
const modernMinimal = JSON.parse(fs.readFileSync(themePath, 'utf8'));
const baseTokens = { themeId: 'modern-minimal' };

const validThemePayload = (overrides = {}) => ({
  id: 'modern-minimal',
  name: 'Modern Minimal',
  direction: 'rtl',
  tokens: {
    colors: Object.fromEntries(rules.REQUIRED_COLORS.map((key) => [key, '0 0% 10%'])),
    typography: { headingFont: 'Cairo', bodyFont: 'Cairo', baseSize: '16px' },
    shape: { borderRadius: '1rem', buttonRadius: '999px' },
  },
  pages: {
    home: { sections: ['hero-banner'] },
    shop: { sections: ['product-grid'] },
    pdp: { sections: ['product-info'] },
    cart: { sections: ['cart-items'] },
  },
  ...overrides,
});

describe('storefrontDesignRules', () => {
  test('hex -> HSL -> hex round trip', () => {
    for (const hex of ['#0f172a', '#112233', '#ff00aa', '#ffffff', '#000000', '#abc']) {
      const parsed = rules.parseColorInput(hex);
      expect(parsed).toBeTruthy();
      expect(rules.colorToHex(parsed.hsl)).toBe(parsed.hex);
    }
    expect(rules.parseColorInput('24 26% 16%').hsl).toBe('24 26% 16%');
    expect(rules.colorToHex('24 26% 16%')).toBe('#33271e');
    expect(rules.parseColorInput('not-a-color')).toBeNull();
  });

  test('applyColors converts hex and HSL inputs to stored HSL triplets', () => {
    const result = rules.applyColors(baseTokens, {
      background: '#ffffff',
      primary: '24 26% 16%',
      unknown: '#000000',
    });
    expect(result.tokens.colors).toEqual({ background: '0 0% 100%', primary: '24 26% 16%' });
    expect(result.touchedKeys).toEqual(['background', 'primary']);
    expect(result.errors.some((e) => e.includes('unknown'))).toBe(true);
    expect(baseTokens).toEqual({ themeId: 'modern-minimal' });
  });

  test('contrast: below 3 is an error, below 4.5 is a warning, untouched pairs ignored', () => {
    const error = rules.checkContrast({ foreground: '#cccccc', background: '#ffffff' }, ['foreground']);
    expect(error.errors).toHaveLength(1);
    const warning = rules.checkContrast({ foreground: '#777777', background: '#ffffff' }, ['foreground']);
    expect(warning.errors).toHaveLength(0);
    expect(warning.warnings).toHaveLength(1);
    const untouched = rules.checkContrast({ foreground: '#cccccc', background: '#ffffff' }, ['accent']);
    expect(untouched.errors).toHaveLength(0);
    expect(untouched.warnings).toHaveLength(0);
  });

  test('typography allow-list, legacy fontFamily sync and size range', () => {
    const result = rules.applyTypography(baseTokens, {
      headingFont: 'IBM Plex Sans Arabic',
      bodyFont: 'Cairo',
      baseFontSize: 18,
    });
    expect(result.errors).toEqual([]);
    expect(result.tokens.typography).toMatchObject({
      headingFont: 'IBM Plex Sans Arabic',
      bodyFont: 'Cairo',
      fontFamily: 'Cairo',
      baseFontSize: 18,
      baseSize: '18px',
    });
    const bad = rules.applyTypography(baseTokens, {
      headingFont: 'Comic Sans',
      baseFontSize: 25,
    });
    expect(bad.errors).toHaveLength(2);
  });

  test('shape radii accept 0-32px, rem equivalents and 999px', () => {
    const ok = rules.applyShape(baseTokens, { borderRadius: '2rem', buttonRadius: 16 });
    expect(ok.errors).toEqual([]);
    expect(ok.tokens.shape).toEqual({ borderRadius: '2rem', buttonRadius: '16px' });
    expect(rules.normalizeRadius('999px')).toBe('999px');
    expect(rules.normalizeRadius('33px')).toBeNull();
    expect(rules.normalizeRadius('3rem')).toBeNull();
    expect(rules.normalizeRadius('-2px')).toBeNull();
  });

  test('unknown section, unknown key, select option and text limits are rejected in Arabic', () => {
    expect(rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'add', page: 'home', type: 'not-a-section' },
    ]).errors[0]).toContain('غير متاح');
    const unknownKey = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'add', page: 'home', type: 'hero-banner', settings: { nope: 'x' } },
    ]);
    expect(unknownKey.errors[0]).toContain('الحقول المتاحة');
    expect(unknownKey.errors[0]).toContain('ctaLink');
    const selectError = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'add', page: 'home', type: 'hero-banner', settings: { contentAlign: 'explode' } },
    ]);
    expect(selectError.errors[0]).toContain('center');
    const longText = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'add', page: 'home', type: 'hero-banner', settings: { title: 'x'.repeat(501) } },
    ]);
    expect(longText.errors[0]).toContain('500');
  });

  test('url fields reject javascript: and allow site paths or https', () => {
    const bad = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'add', page: 'home', type: 'hero-banner', settings: { ctaLink: 'javascript:alert(1)' } },
    ]);
    expect(bad.errors[0]).toContain('https://');
    const existingKey = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'update', page: 'home', index: 1, expectType: 'hero-banner', settings: { panelImage: 'javascript:alert(1)' } },
    ]);
    expect(existingKey.errors[0]).toContain('panelImage');
    const ok = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'add', page: 'home', type: 'hero-banner', settings: { ctaLink: '/shop', backgroundImage: 'https://example.com/a.png' } },
    ]);
    expect(ok.errors).toEqual([]);
  });

  test('expectType mismatch reports the real type and checkout page is never editable', () => {
    const mismatch = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'update', page: 'home', index: 1, expectType: 'product-grid', settings: { title: 'x' } },
    ]);
    expect(mismatch.errors[0]).toContain('hero-banner');
    const checkout = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'remove', page: 'checkout', index: 0, expectType: 'checkout-form' },
    ]);
    expect(checkout.errors[0]).toContain('إتمام الطلب');
  });

  test('essential sections cannot be removed from shop, pdp or cart', () => {
    const shop = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'remove', page: 'shop', index: 2, expectType: 'product-grid' },
    ]);
    expect(shop.errors[0]).toContain('أساسي');
    const pdp = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'remove', page: 'pdp', index: 1, expectType: 'product-info' },
    ]);
    expect(pdp.errors[0]).toContain('أساسي');
    const cart = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'remove', page: 'cart', index: 0, expectType: 'cart-items' },
    ]);
    expect(cart.errors[0]).toContain('أساسي');
    const home = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'remove', page: 'home', index: 1, expectType: 'hero-banner' },
    ]);
    expect(home.errors).toEqual([]);
    const wholePageTheme = {
      id: 'whole',
      tokens: {},
      pages: { pdp: { sections: ['beyours-product'] }, cart: { sections: ['beyours-cart'] }, shop: { sections: ['beyours-shop'] } },
    };
    expect(rules.applySectionOps(baseTokens, wholePageTheme, [
      { op: 'remove', page: 'pdp', index: 0, expectType: 'beyours-product' },
    ]).errors[0]).toContain('أساسي');
  });

  test('indexes refer to the state after previous op and ops chain add/move/update/remove', () => {
    const result = rules.applySectionOps(baseTokens, modernMinimal, [
      { op: 'add', page: 'home', index: 0, type: 'heading', settings: { text: 'مرحبا' } },
      { op: 'update', page: 'home', index: 0, expectType: 'heading', settings: { text: 'أهلا' } },
      { op: 'move', page: 'home', index: 0, expectType: 'heading', toIndex: 2 },
      { op: 'remove', page: 'home', index: 0, expectType: 'promo-strip' },
    ]);
    expect(result.errors).toEqual([]);
    const sections = result.tokens.pageOverrides.home.sections;
    expect(sections[1].type).toBe('heading');
    expect(sections[1].settings.text).toBe('أهلا');
    expect(sections[0].type).toBe('hero-banner');
    expect(result.changes.map((c) => c.label)).toEqual([
      'sections.home.add',
      'sections.home[0]',
      'sections.home.move',
      'sections.home.remove',
    ]);
  });

  test('old invalid content does not block a colour change; new errors surface as Arabic', () => {
    const base = validThemePayload();
    base.pages.home.sections = ['hero-banner', 'mystery-section'];
    const next = validThemePayload();
    next.pages.home.sections = ['hero-banner', 'mystery-section'];
    next.tokens.colors.primary = '24 26% 16%';
    expect(rules.validatePayloadAgainstBase(base, next)).toEqual([]);

    const worse = validThemePayload();
    worse.pages.home.sections = ['hero-banner', 'mystery-section', 'another-unknown'];
    const errors = rules.validatePayloadAgainstBase(base, worse);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('another-unknown');
  });

  test('size limit errors compare by presence, not exact text', () => {
    const withLargeSection = (size) => {
      const payload = validThemePayload();
      payload.pages.home.sections = [
        'hero-banner',
        { type: 'heading', settings: { text: 'x'.repeat(size) } },
      ];
      return payload;
    };
    const baseHuge = withLargeSection(70000);
    const nextHuge = withLargeSection(90000);
    expect(rules.validatePayloadAgainstBase(baseHuge, nextHuge)).toEqual([]);
    const freshSizeError = rules.validatePayloadAgainstBase(validThemePayload(), withLargeSection(70000));
    expect(freshSizeError.some((e) => e.includes('حجم'))).toBe(true);
  });

  test('list settings can only be replaced by a list built the same way', () => {
    const existingSettings = { items: [{ title: 'أ', link: '/a' }], badge: 'x' };
    const check = (items) =>
      rules.validateSettings({ type: 'hero-banner', settings: { items }, existingSettings });
    expect(check([{ title: 'ب', link: '/b' }, { title: 'ج' }])).toEqual([]);
    expect(check('[1 items]')).toHaveLength(1);
    expect(check(['ب'])).toHaveLength(1);
    expect(check([{ title: 'ب', script: 'x' }])).toHaveLength(1);
    expect(check([{ title: 'ب', link: 'javascript:alert(1)' }])).toHaveLength(1);
  });

  test('a picture or link can be cleared, and a yes/no field named after a picture is not a link', () => {
    const [type, entry] = Object.entries(rules.sectionCatalog).find(([, e]) =>
      e.fields.some((f) => f.type === 'checkbox' && /image$/i.test(f.key))
    );
    const key = entry.fields.find((f) => f.type === 'checkbox' && /image$/i.test(f.key)).key;
    expect(rules.validateSettings({ type, settings: { [key]: true } })).toEqual([]);
    expect(rules.isSafeUrlValue('')).toBe(true);
    expect(rules.isSafeUrlValue('//evil.example')).toBe(false);
  });

  test('one page is listed with whole lists, all pages with counts', () => {
    const theme = { pages: { home: { sections: [{ type: 'hero-banner', settings: { items: [{ t: 1 }] } }] } } };
    expect(rules.listDesignPage({}, theme, 'home').sections[0].settings.items).toBe('[1 items]');
    expect(rules.listDesignPage({}, theme, 'home', { detailed: true }).sections[0].settings.items).toEqual([{ t: 1 }]);
  });

  test('sections saved under `pages` are read like the live store, and a removal there sticks', () => {
    const theme = { pages: { home: { sections: ['hero-banner'] } } };
    const pages = { home: { pageGoal: 'conversion', sections: [{ type: 'promo-strip' }, { type: 'hero-banner' }, { type: 'newsletter' }] } };
    const types = (tokens) => rules.resolvePageSections(tokens, theme, 'home').sections.map((s) => s.type || s);

    expect(types({ pages })).toEqual(['promo-strip', 'hero-banner', 'newsletter']);
    expect(types({ pages, pageOverrides: { home: { sections: [{ type: 'heading' }] } } })).toHaveLength(3);
    expect(types({})).toEqual(['hero-banner']);

    const { tokens, errors } = rules.applySectionOps({ pages }, theme, [
      { op: 'remove', page: 'home', index: 2, expectType: 'newsletter' },
    ]);
    expect(errors).toEqual([]);
    expect(types(tokens)).toEqual(['promo-strip', 'hero-banner']);
    expect(tokens.pages.home.sections).toHaveLength(2);
    expect(tokens.pages.home.pageGoal).toBe('conversion');
    expect(pages.home.sections).toHaveLength(3);
  });
});
