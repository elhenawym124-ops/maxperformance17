const rules = require('../services/marketplaceListingRules');
const { calculateMarketplaceProfit } = require('../services/marketplaceHubCalculatorService');

const baseProduct = {
  id: 'p1', name: 'Test Product', nameEn: 'Test Product', sku: 'SKU-1',
  barcode: '4006381333931', price: 500, cost: 100, stock: 10, weight: 0.5,
  images: JSON.stringify(['https://cdn.example.com/a.jpg']),
};

function listing(overrides = {}, draftOverrides = {}) {
  return {
    platform: 'amazon', country: 'EGY', sku: 'SKU-1',
    ...overrides,
    draft: {
      category: 'home', brand: 'Acme', titleEn: 'Useful English Product Title',
      descriptionEn: 'Useful English description', barcode: '4006381333931',
      ...draftOverrides,
    },
  };
}

describe('marketplaceListingRules GTIN and barcode', () => {
  test('validates GTIN check digits and lengths', () => {
    expect(rules.isValidGtin('4006381333931')).toBe(true);
    expect(rules.isValidGtin('036000291452')).toBe(true);
    expect(rules.isValidGtin('96385074')).toBe(true);
    expect(rules.isValidGtin('4006381333932')).toBe(false);
    expect(rules.isValidGtin('12345')).toBe(false);
    expect(rules.isValidGtin('abc')).toBe(false);
  });

  test('barcode equal to SKU counts as missing', () => {
    const res = rules.validateListing({
      listing: listing({ sku: '4006381333931' }, { barcode: '4006381333931' }),
      product: baseProduct, images: ['https://cdn.example.com/a.jpg'], fields: [],
    });
    expect(res.resolved.barcode).toBeNull();
    expect(res.blockers.some((b) => b.field === 'barcode')).toBe(true);
  });

  test('missing barcode blocks amazon unless exempt and warns on noon', () => {
    const product = { ...baseProduct, barcode: null };
    const amazon = rules.validateListing({
      listing: listing({}, { barcode: null }), product, images: ['https://cdn.example.com/a.jpg'], fields: [],
    });
    expect(amazon.blockers.some((b) => b.field === 'barcode')).toBe(true);

    const exempt = rules.validateListing({
      listing: listing({}, { barcode: null, barcodeExempt: true }), product, images: ['https://cdn.example.com/a.jpg'], fields: [],
    });
    expect(exempt.blockers.some((b) => b.field === 'barcode')).toBe(false);

    const noon = rules.validateListing({
      listing: listing({ platform: 'noon' }, { barcode: null }), product, images: ['https://cdn.example.com/a.jpg'], fields: [],
    });
    expect(noon.blockers.some((b) => b.field === 'barcode')).toBe(false);
    expect(noon.warnings.some((w) => w.field === 'barcode')).toBe(true);
  });
});

describe('marketplaceListingRules pricing and fields', () => {
  test('price below breakEven blocks unless acceptLoss, missing cost warns', () => {
    const calc = calculateMarketplaceProfit({ platform: 'amazon', country: 'EGY', productCost: 100, weightKg: 0.5, profitMarginPct: 0 });
    const below = calc.finalSellingPrice - 1;
    const blocked = rules.validateListing({
      listing: listing({}, { price: below }),
      product: baseProduct, images: ['https://cdn.example.com/a.jpg'], fields: [],
    });
    expect(blocked.blockers.some((b) => b.field === 'price')).toBe(true);

    const accepted = rules.validateListing({
      listing: listing({}, { price: below, acceptLoss: true }),
      product: baseProduct, images: ['https://cdn.example.com/a.jpg'], fields: [],
    });
    expect(accepted.blockers.some((b) => b.field === 'price')).toBe(false);

    const noCost = rules.validateListing({
      listing: listing({}, { price: 500 }),
      product: { ...baseProduct, cost: null }, images: ['https://cdn.example.com/a.jpg'], fields: [],
    });
    expect(noCost.warnings.some((w) => w.field === 'cost')).toBe(true);
    expect(noCost.pricing.breakEven).toBeNull();
  });

  test('required fields and option values are enforced', () => {
    const fields = [
      { key: 'color', label: 'Color', type: 'select', required: true, options: ['Red', 'Blue'] },
      { key: 'note', label: 'Note', type: 'text', required: false },
    ];
    const missing = rules.validateListing({
      listing: listing({}, { price: 500, attributes: {} }),
      product: baseProduct, images: ['https://cdn.example.com/a.jpg'], fields,
    });
    expect(missing.blockers.some((b) => b.field === 'attributes.color')).toBe(true);

    const badOption = rules.validateListing({
      listing: listing({}, { price: 500, attributes: { color: 'Green' } }),
      product: baseProduct, images: ['https://cdn.example.com/a.jpg'], fields,
    });
    expect(badOption.blockers.some((b) => b.field === 'attributes.color')).toBe(true);

    const ok = rules.validateListing({
      listing: listing({}, { price: 500, attributes: { color: 'Red' } }),
      product: baseProduct, images: ['https://cdn.example.com/a.jpg'], fields,
    });
    expect(ok.blockers.some((b) => b.field === 'attributes.color')).toBe(false);
  });

  test('duplicateIssues detects title, sku and main image duplicates', () => {
    const base = {
      id: 'l1', productId: 'p1', variantId: '', sku: 'SKU-1',
      draft: { titleEn: 'Useful  English Product Title' },
      images: ['https://cdn.example.com/main.jpg'],
    };
    const self = rules.duplicateIssues(base, [{ ...base }]);
    expect(self.blockers).toHaveLength(0);
    expect(self.warnings).toHaveLength(0);

    const otherProductSameTitle = rules.duplicateIssues(base, [{
      id: 'l2', productId: 'p2', variantId: '', sku: 'SKU-2',
      draft: { titleEn: 'useful english product title' },
      images: ['https://cdn.example.com/other.jpg'],
    }]);
    expect(otherProductSameTitle.blockers.some((b) => b.field === 'titleEn')).toBe(true);
    expect(otherProductSameTitle.warnings.some((w) => w.field === 'images')).toBe(false);

    const otherVariantSameTitle = rules.duplicateIssues(base, [{
      id: 'l3', productId: 'p1', variantId: 'v2', sku: 'SKU-3',
      draft: { titleEn: 'Useful English Product Title' },
      images: ['https://cdn.example.com/other.jpg'],
    }]);
    expect(otherVariantSameTitle.blockers).toHaveLength(0);
    expect(otherVariantSameTitle.warnings.some((w) => w.field === 'titleEn')).toBe(true);

    const sameSku = rules.duplicateIssues(base, [{
      id: 'l4', productId: 'p3', variantId: '', sku: 'SKU-1',
      draft: { titleEn: 'Totally Different Title' },
      images: ['https://cdn.example.com/other.jpg'],
    }]);
    expect(sameSku.blockers.some((b) => b.field === 'sku')).toBe(true);

    const sameImage = rules.duplicateIssues(base, [{
      id: 'l5', productId: 'p4', variantId: '', sku: 'SKU-5',
      draft: { titleEn: 'Another Different Title' },
      images: ['https://cdn.example.com/main.jpg'],
    }]);
    expect(sameImage.blockers).toHaveLength(0);
    expect(sameImage.warnings.some((w) => w.field === 'images')).toBe(true);
  });

  test('jumia title length and public https image are blockers', () => {
    const res = rules.validateListing({
      listing: listing({ platform: 'jumia' }, { price: 500, titleEn: 'Short' }),
      product: baseProduct, images: ['http://localhost/a.jpg'], fields: [],
    });
    expect(res.blockers.some((b) => b.field === 'titleEn')).toBe(true);
    expect(res.blockers.some((b) => b.field === 'images')).toBe(true);
  });
});
