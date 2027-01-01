// Adapter-level offer update contracts that need no prisma harness.
const jumia = require('../services/marketplaceListingJumia');
const amazon = require('../services/marketplaceListingAmazon');

const makeRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('jumia updateOffer adapter', () => {
  const ctxWith = (handler) => ({
    country: 'EGY',
    session: {
      creds: {},
      extra: {},
      request: async (method, url, options) => handler(method || 'GET', url, options),
    },
  });

  test('sends stock and price feeds with catalog SID and returns queue warning', async () => {
    const posts = [];
    const ctx = ctxWith((method, url, options) => {
      if (url.endsWith('/shops')) return makeRes(200, [{ id: 'shop-1', businessClients: [{ countryCode: 'EG', status: 'ACTIVE' }] }]);
      if (url.includes('/catalog/products')) {
        return makeRes(200, { products: [{ id: 'P1', variations: [{ id: 'V1', sellerSku: 'SKU-1' }] }] });
      }
      if (url.endsWith('/feeds/products/stock')) {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
        posts.push({ path: 'stock', body });
        return makeRes(200, { feedId: 'F1' });
      }
      if (url.endsWith('/feeds/products/price')) {
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
        posts.push({ path: 'price', body });
        return makeRes(200, { feedId: 'F2' });
      }
      throw new Error(`unexpected ${method} ${url}`);
    });
    const listing = { sku: 'SKU-1', country: 'EGY', remote: { id: 'F0' } };
    const res = await jumia.updateOffer(listing, ctx, { price: 123.45, stock: 7 });
    const stockPost = posts.find((p) => p.path === 'stock');
    const pricePost = posts.find((p) => p.path === 'price');
    expect(stockPost.body).toEqual({ products: [{ sellerSku: 'SKU-1', id: 'V1', stock: 7 }] });
    expect(pricePost.body).toEqual({ products: [{ id: 'V1', sellerSku: 'SKU-1', price: { currency: 'EGP', value: 123.45 } }] });
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0].message).toContain('feed');
  });

  test('falls back to product id and yields NOT_REVIEWED_YET when absent', async () => {
    let found = true;
    const ctx = ctxWith((method, url) => {
      if (url.endsWith('/shops')) return makeRes(200, [{ id: 'shop-1', businessClients: [{ countryCode: 'EG', status: 'ACTIVE' }] }]);
      if (url.includes('/catalog/products')) {
        return makeRes(200, { products: found ? [{ id: 'P9', variations: [{ sellerSku: 'SKU-1' }] }] : [] });
      }
      if (url.endsWith('/feeds/products/stock')) return makeRes(200, { feedId: 'F1' });
      throw new Error(`unexpected ${method} ${url}`);
    });
    const listing = { sku: 'SKU-1', country: 'EGY' };
    const res = await jumia.updateOffer(listing, ctx, { stock: 0 });
    expect(res.warnings).toHaveLength(1);
    found = false;
    await expect(jumia.updateOffer(listing, ctx, { stock: 0 })).rejects.toMatchObject({ code: 'NOT_REVIEWED_YET', statusCode: 409 });
  });
});

describe('amazon updateOffer adapter', () => {
  const defMarketplace = { type: 'array', items: { type: 'object', properties: { value: {}, marketplace_id: {} } } };
  const schema = {
    type: 'object',
    properties: {
      purchasable_offer: defMarketplace,
      fulfillment_availability: defMarketplace,
    },
    required: [],
  };

  test('PATCHes only the needed attributes and accepts ACCEPTED status', async () => {
    const requests = [];
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (String(url).includes('offer-schema.json')) return makeRes(200, schema);
      throw new Error(`unexpected fetch ${url}`);
    };
    const ctx = {
      country: 'EGY',
      session: {
        creds: { sellingPartnerId: 'S1' },
        extra: { marketplaceId: 'M1' },
        request: async (method, url, options) => {
          requests.push({ method, url, options });
          if (method === 'GET' && url.includes('/definitions/')) {
            return makeRes(200, { schema: { link: { resource: 'https://bucket.s3.amazonaws.com/offer-schema.json' } } });
          }
          if (method === 'PATCH') return makeRes(200, { status: 'ACCEPTED', issues: [] });
          throw new Error(`unexpected ${method} ${url}`);
        },
      },
    };
    try {
      const listing = { sku: 'SKU-1', draft: { category: 'offer-type-1' }, pricing: { currency: 'EGP' } };
      const res = await amazon.updateOffer(listing, ctx, { price: 99.5, stock: 4 });
      const patch = requests.find((r) => r.method === 'PATCH');
      expect(patch.url).toContain('/listings/2021-08-01/items/S1/SKU-1');
      expect(patch.options.query).toEqual({ marketplaceIds: 'M1', includedData: 'issues' });
      expect(patch.options.body.productType).toBe('offer-type-1');
      const stockPatch = patch.options.body.patches.find((p) => p.path === '/attributes/fulfillment_availability');
      const pricePatch = patch.options.body.patches.find((p) => p.path === '/attributes/purchasable_offer');
      expect(stockPatch.value).toEqual([{ fulfillment_channel_code: 'DEFAULT', quantity: 4, marketplace_id: 'M1' }]);
      expect(pricePatch.value).toEqual([{
        currency: 'EGP',
        our_price: [{ schedule: [{ value_with_tax: 99.5 }] }],
        marketplace_id: 'M1',
      }]);
      expect(res.warnings).toEqual([]);

      const priceOnly = await amazon.updateOffer(listing, ctx, { price: 50 });
      const secondPatch = requests.filter((r) => r.method === 'PATCH')[1];
      expect(priceOnly.warnings).toEqual([]);
      expect(secondPatch.options.body.patches).toHaveLength(1);

      global.fetch = async () => makeRes(200, schema);
      const ctxRejected = {
        ...ctx,
        session: {
          ...ctx.session,
          request: async (method, url, options) => {
            requests.push({ method, url, options });
            if (method === 'GET' && url.includes('/definitions/')) {
              return makeRes(200, { schema: { link: { resource: 'https://bucket.s3.amazonaws.com/offer-schema.json' } } });
            }
            return makeRes(200, {
              status: 'INVALID',
              issues: [{ code: '100470', message: 'Repeated', severity: 'ERROR', attributeNames: ['item_name'] }],
            });
          },
        },
      };
      await expect(amazon.updateOffer(listing, ctxRejected, { stock: 1 }))
        .rejects.toMatchObject({
          code: 'PLATFORM_REJECTED',
          errors: [expect.objectContaining({ code: '100470', field: 'item_name' })],
        });
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe('noon fetchStatus approved flag', () => {
  const noon = require('../services/marketplaceListingNoon');
  const ctxWith = (handler) => ({
    country: 'EGY',
    session: { creds: {}, extra: {}, request: async (method, url, options) => handler(url, options) },
  });
  const listing = { sku: 'SKU-1', country: 'EGY', remote: { id: 'P' } };

  test('approved only when every status entry is QC_STATUS_APPROVED', async () => {
    let statuses = [{ qc: { status: 'QC_STATUS_APPROVED' } }];
    const ctx = ctxWith((url) => {
      if (url.includes('/offer/')) return makeRes(200, { offers: [] });
      return makeRes(200, { statuses });
    });
    expect((await noon.fetchStatus(listing, ctx)).approved).toBe(true);
    statuses = [
      { qc: { status: 'QC_STATUS_APPROVED' } },
      { qc: { status: 'QC_STATUS_PENDING' } },
    ];
    expect((await noon.fetchStatus(listing, ctx)).approved).toBe(false);
    statuses = [];
    expect((await noon.fetchStatus(listing, ctx)).approved).toBe(false);
    statuses = [{ qc: { status: 'QC_STATUS_REJECTED', rejection_reasons: ['Bad'] } }];
    const rejected = await noon.fetchStatus(listing, ctx);
    expect(rejected.approved).toBe(false);
    expect(rejected.status).toBe('REJECTED');
  });
});
