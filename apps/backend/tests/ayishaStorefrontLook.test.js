const { applyLook } = require('../scripts/ayisha_storefront_look');
const DATA = require('../scripts/data/ayisha_hijab_store.json');

const nav = (label, index) => ({ label, to: `/shop?category=${index}` });
const tokens = {
  themeId: 'hayah-modest-eg',
  storeName: 'عائشة',
  global: { footer: { showPaymentBadges: false } },
  header: { logoUrl: 'logo.webp', navigation: ['إدناء عائشة', 'عبايات', 'إسدالات'].map(nav) },
  footer: { copyrightText: '© 2026' },
  pages: {
    home: { sections: [
      { type: 'hero-banner', variant: 'modest-cascade', settings: { ctaLink: '/shop', backgroundImage: 'hero.jpg' } },
      { type: 'featured-collections', settings: { title: 'تشكيلة عائشة', collections: [] } },
    ] },
    shop: { sections: [{ type: 'product-grid', settings: { limit: 24 } }] },
    sale: { sections: [{ type: 'product-grid', settings: { saleOnly: true } }] },
    collections: { sections: [{ type: 'featured-collections', settings: {} }] },
    pdp: { sections: [{ type: 'product-gallery' }, { type: 'quantity-offers', settings: { title: 'العروض', placement: 'companion' } }] },
    contact: { sections: [{ type: 'info-content' }] },
  },
};
const missing = new Set();
const next = applyLook(tokens, missing);

describe('Ayisha storefront look', () => {
  it('only names products that exist in her store', () => {
    const slugs = DATA.products.map((p) => p.slug);
    const used = next.pages.home.sections.flatMap((s) => s.settings.includeProductIds || []);
    expect(used).toHaveLength(12);
    expect(slugs).toEqual(expect.arrayContaining(used));
  });

  it('keeps her other pages, menu and footer as they are', () => {
    expect(next.header).toMatchObject(tokens.header);
    expect(next.footer).toMatchObject(tokens.footer);
    expect(next.global.footer).toBe(tokens.global.footer);
    expect(next.pages.contact).toEqual(tokens.pages.contact);
    expect(next.pages.sale.sections[0].settings).toEqual({ saleOnly: true });
    expect(next.pages.pdp.sections[1].settings.title).toBe('العروض');
  });

  it('has English for every text it adds', () => {
    expect([...missing]).toEqual([]);
    expect(next.global.header.announcement.i18n.en.text).toMatch(/^Delivery/);
  });

  it('gives the same result when it runs again', () => {
    expect(applyLook(next)).toEqual(next);
  });

  it('ships CSS the storefront accepts', () => {
    expect(next.customCss).not.toMatch(/<\/?script|<\/?style|javascript\s*:|@import\b|expression\s*\(|url\(/i);
  });
});
