process.env.JWT_SECRET = process.env.JWT_SECRET || 'marketplace-hub-channel-stock-test-secret';

const assert = require('assert');
const ops = require('../services/marketplaceHubOpsService');
const stage3 = require('../services/marketplaceHubStage3Service');
const channelStock = require('../services/marketplaceHubChannelStockService');

const originalFetch = global.fetch;

function makeRes(status, body, headers = {}) {
  const map = {};
  Object.entries(headers).forEach(([k, v]) => {
    map[String(k).toLowerCase()] = v;
  });
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        const value = map[String(name).toLowerCase()];
        return value === undefined ? null : value;
      },
    },
    json: async () => body,
  };
}

function stubFetch(handler) {
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return handler(String(url), options, calls.length);
  };
  return calls;
}

function createFakePrisma({ connections = [], products = [], variants = [] } = {}) {
  const configRows = new Map();
  const configKey = (companyId, category, itemKey) => `${companyId}|${category}|${itemKey}`;
  const prisma = {
    configRows,
    connections,
    products,
    variants,
    marketplaceChannelConnection: {
      findMany: async ({ where } = {}) =>
        connections.filter(
          (c) =>
            (!where?.companyId || c.companyId === where.companyId) &&
            (!where?.status || c.status === where.status),
        ),
      findFirst: async ({ where }) =>
        connections.find(
          (c) => c.companyId === where.companyId && c.platform === where.platform && c.country === where.country,
        ) || null,
      updateMany: async () => ({ count: 0 }),
    },
    marketplaceHubConfig: {
      findFirst: async ({ where }) => {
        const row = configRows.get(configKey(where.companyId, where.category, where.itemKey));
        return row ? { ...row } : null;
      },
      findMany: async ({ where }) =>
        [...configRows.values()]
          .filter((r) => r.companyId === where.companyId && r.category === where.category)
          .map((r) => ({ ...r })),
      create: async ({ data }) => {
        const key = configKey(data.companyId, data.category, data.itemKey);
        const row = { id: `cfg-${configRows.size + 1}`, ...data };
        configRows.set(key, row);
        return { ...row };
      },
      update: async ({ where, data }) => {
        for (const [key, row] of configRows) {
          if (row.id === where.id) {
            const next = { ...row, ...data };
            configRows.set(key, next);
            return { ...next };
          }
        }
        throw new Error('config row not found');
      },
      upsert: async ({ where, update, create }) => {
        const composite = where.companyId_category_itemKey;
        const key = configKey(composite.companyId, composite.category, composite.itemKey);
        const existing = configRows.get(key);
        const row = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: `cfg-${configRows.size + 1}`, ...create, updatedAt: new Date() };
        configRows.set(key, row);
        return { ...row };
      },
      deleteMany: async ({ where }) => {
        const key = configKey(where.companyId, where.category, where.itemKey);
        return { count: configRows.delete(key) ? 1 : 0 };
      },
    },
    product: {
      findMany: async ({ where }) =>
        products.filter((p) => p.companyId === where.companyId && !p.deletedAt),
      findFirst: async ({ where }) =>
        products.find((p) => p.companyId === where.companyId && p.sku === where.sku && !p.deletedAt) || null,
      update: async ({ where, data }) => {
        const found = products.find((p) => p.id === where.id);
        if (found) Object.assign(found, data);
        return found;
      },
      create: async ({ data }) => {
        const created = { id: `p-${products.length + 1}`, ...data };
        products.push(created);
        return created;
      },
    },
    productVariant: {
      findMany: async () =>
        variants
          .filter((v) => v.isActive && !v.productDeleted)
          .map((v) => ({
            sku: v.sku,
            stock: v.stock,
            name: v.name,
            product: { name: v.productName || v.name },
          })),
    },
  };
  return prisma;
}

function connection(platform, creds, extra = {}) {
  return {
    id: `conn-${platform}`,
    companyId: 'company-stock',
    platform,
    country: 'EGY',
    status: 'CONNECTED',
    authMode: 'API_KEY',
    encryptedConfig: ops.encryptConfig(creds),
    ...extra,
  };
}

async function testNoConnectedChannel() {
  const prisma = createFakePrisma({ connections: [] });
  await assert.rejects(
    () => channelStock.scanChannelStock('company-stock', prisma),
    (err) => err.statusCode === 400 && /اربط قناة بيع/.test(err.message),
  );
}

async function testShopifyScanAndStaleCleanup() {
  const prisma = createFakePrisma({
    connections: [
      connection('shopify', { storeUrl: 'demo-store.myshopify.com', apiSecret: 'shpat_x' }),
      connection('amazon', { apiKey: 'cid', apiSecret: 'csec', refreshToken: 'rt' }, { id: 'conn-amazon' }),
      connection('noon', { keyId: 'k', privateKey: 'p', projectCode: 'proj' }, { id: 'conn-noon' }),
    ],
    products: [
      { id: 'p1', companyId: 'company-stock', sku: 'SKU-1', stock: 20, name: 'Product One', deletedAt: null },
      { id: 'p2', companyId: 'company-stock', sku: 'SKU-2', stock: 10, name: 'Product Two', deletedAt: null },
      { id: 'p3', companyId: 'company-stock', sku: 'SKU-AMB', stock: 5, name: 'Ambiguous', deletedAt: null },
      { id: 'p4', companyId: 'company-stock', sku: 'SKU-TOL', stock: 10, name: 'Tolerance', deletedAt: null },
    ],
    variants: [
      { sku: 'SKU-AMB', stock: 3, isActive: true, productName: 'Ambiguous Variant' },
    ],
  });

  await stage3.saveInventorySyncPolicy('company-stock', { toleranceQty: 1 }, prisma);
  await ops.saveStockDistributionRules('company-stock', {
    safetyBuffer: 2,
    channelShares: { shopify: 50 },
  }, prisma);

  // Pre-existing tickets: one stale shopify ticket, one invented ticket with no country, one resolved ticket.
  await stage3.upsertStockTicket('company-stock', 'tkt-shopify-EGY-OLD', {
    id: 'tkt-shopify-EGY-OLD',
    sku: 'OLD',
    channel: 'shopify',
    country: 'EGY',
    status: 'UNRESOLVED',
  }, prisma);
  await stage3.upsertStockTicket('company-stock', 'tkt-amazon-EGY-INVENTED', {
    id: 'tkt-amazon-EGY-INVENTED',
    sku: 'INVENTED',
    channel: 'amazon',
    status: 'UNRESOLVED',
  }, prisma);
  await stage3.upsertStockTicket('company-stock', 'tkt-shopify-EGY-DONE', {
    id: 'tkt-shopify-EGY-DONE',
    sku: 'DONE',
    channel: 'shopify',
    country: 'EGY',
    status: 'RESOLVED',
  }, prisma);

  const calls = stubFetch((url, options) => {
    if (url.includes('/products.json?limit=250')) {
      return makeRes(
        200,
        {
          products: [
            {
              id: 101,
              title: 'Product One',
              variants: [
                { id: 1, sku: 'SKU-1', inventory_quantity: 3, inventory_item_id: 111, inventory_management: 'shopify' },
                { id: 2, sku: 'SKU-TOL', inventory_quantity: 5, inventory_item_id: 222, inventory_management: 'shopify' },
                { id: 3, sku: 'SKU-AMB', inventory_quantity: 99, inventory_item_id: 333, inventory_management: 'shopify' },
                { id: 4, sku: 'SKU-MISSING', inventory_quantity: 99, inventory_item_id: 444, inventory_management: 'shopify' },
                { id: 5, sku: 'SKU-IGNORED', inventory_quantity: 99, inventory_item_id: 555, inventory_management: 'not_managed' },
              ],
            },
          ],
        },
        { link: '<https://demo-store.myshopify.com/admin/api/2024-10/products.json?page_info=next-page>; rel="next"' },
      );
    }
    if (url.includes('page_info=next-page')) {
      return makeRes(200, {
        products: [
          {
            id: 102,
            title: 'Product Two',
            variants: [
              { id: 6, sku: 'SKU-2', inventory_quantity: 0, inventory_item_id: 666, inventory_management: 'shopify' },
            ],
          },
        ],
      });
    }
    if (url.includes('products.json')) {
      return makeRes(200, { products: [] });
    }
    return makeRes(404, {});
  });

  const result = await channelStock.scanChannelStock('company-stock', prisma);
  assert.strictEqual(result.channels.length, 3);
  const shopifyChannel = result.channels.find((c) => c.platform === 'shopify');
  assert.strictEqual(shopifyChannel.error, null);
  assert.strictEqual(shopifyChannel.scanned, 5, 'only managed variants with SKU are counted');

  const amazonChannel = result.channels.find((c) => c.platform === 'amazon');
  assert.strictEqual(amazonChannel.error, 'معرّف البائع (Seller ID) مطلوب لقراءة مخزون أمازون.');
  const noonChannel = result.channels.find((c) => c.platform === 'noon');
  assert.strictEqual(noonChannel.error, 'مزامنة المخزون غير متاحة حاليًا لهذه المنصة.');

  // Every fetch uses 15s timeout and redirect: error.
  assert.ok(calls.length >= 2);
  calls.forEach((call) => {
    assert.strictEqual(call.options.redirect, 'error');
    assert.ok(call.options.signal);
  });

  const t1 = result.tickets.find((t) => t.id === 'tkt-shopify-EGY-SKU-1');
  assert.ok(t1, 'SKU-1 ticket must exist');
  assert.strictEqual(t1.maxpQty, 9);
  assert.strictEqual(t1.channelQty, 3);
  assert.strictEqual(t1.diff, -6);
  assert.strictEqual(t1.status, 'UNRESOLVED');
  assert.strictEqual(t1.remote.inventoryItemId, 111);

  // Distribution rule 50% of (10 - 2) = 4; channel 0 -> diff -4 > tolerance 1.
  const t2 = result.tickets.find((t) => t.id === 'tkt-shopify-EGY-SKU-2');
  assert.ok(t2, 'SKU-2 ticket must exist with distribution expectation');
  assert.strictEqual(t2.maxpQty, 4);
  assert.strictEqual(t2.channelQty, 0);
  assert.strictEqual(t2.diff, -4);

  assert.ok(!result.tickets.find((t) => t.sku === 'SKU-TOL'), 'within tolerance must not create a ticket');
  assert.ok(!result.tickets.find((t) => t.sku === 'SKU-AMB'), 'ambiguous SKU must be skipped');
  assert.ok(!result.tickets.find((t) => t.sku === 'SKU-MISSING'), 'unknown SKU must be skipped');
  assert.ok(!result.tickets.find((t) => t.id === 'tkt-shopify-EGY-OLD'), 'stale ticket must be deleted');
  assert.ok(!result.tickets.find((t) => t.id === 'tkt-amazon-EGY-INVENTED'), 'invented ticket without country must be deleted');
  assert.ok(result.tickets.find((t) => t.id === 'tkt-shopify-EGY-DONE'), 'resolved ticket must stay');
  assert.strictEqual(result.ticketsCreatedOrUpdated, 2);
  assert.strictEqual(result.scannedCount, 5);
}

async function testTruncatedChannelDoesNotDeleteTickets() {
  const prisma = createFakePrisma({
    connections: [connection('shopify', { storeUrl: 'demo.myshopify.com', apiSecret: 'shpat_x' })],
    products: [{ id: 'p1', companyId: 'company-stock', sku: 'SKU-1', stock: 5, name: 'One', deletedAt: null }],
  });
  await stage3.upsertStockTicket('company-stock', 'tkt-shopify-EGY-KEEP', {
    id: 'tkt-shopify-EGY-KEEP',
    sku: 'KEEP',
    channel: 'shopify',
    country: 'EGY',
    status: 'UNRESOLVED',
  }, prisma);

  // Always return a next link -> scan hits the 20 page cap and is marked truncated.
  stubFetch((url) => {
    if (url.includes('products.json')) {
      return makeRes(
        200,
        { products: [] },
        { link: `<https://demo.myshopify.com/admin/api/2024-10/products.json?page=${Math.random()}>; rel="next"` },
      );
    }
    return makeRes(200, {});
  });

  const result = await channelStock.scanChannelStock('company-stock', prisma);
  assert.ok(result.tickets.find((t) => t.id === 'tkt-shopify-EGY-KEEP'), 'truncated channel must keep tickets');
}

async function testShopifyPush() {
  const prisma = createFakePrisma({
    connections: [connection('shopify', { storeUrl: 'demo.myshopify.com', apiSecret: 'shpat_x' })],
    products: [{ id: 'p1', companyId: 'company-stock', sku: 'SKU-1', stock: 10, name: 'One', deletedAt: null }],
  });
  await stage3.saveInventorySyncPolicy('company-stock', { toleranceQty: 0 }, prisma);
  await stage3.upsertStockTicket('company-stock', 'tkt-shopify-EGY-SKU-1', {
    id: 'tkt-shopify-EGY-SKU-1',
    sku: 'SKU-1',
    productName: 'One',
    channel: 'shopify',
    country: 'EGY',
    maxpQty: 10,
    channelQty: 3,
    diff: -7,
    status: 'UNRESOLVED',
    createdAt: '2026-01-01T00:00:00.000Z',
    remote: { platform: 'shopify', inventoryItemId: 111, productId: 101 },
  }, prisma);

  // Current MaxP stock changed to 20 -> push must use 20, not the ticket's 10.
  prisma.products[0].stock = 20;

  const calls = stubFetch((url, options) => {
    if (url.includes('/inventory_levels.json?inventory_item_ids=111')) {
      return makeRes(200, { inventory_levels: [{ inventory_item_id: 111, location_id: 9, available: 3 }] });
    }
    if (url.includes('/inventory_levels/set.json')) {
      assert.strictEqual(options.method, 'POST');
      const body = JSON.parse(options.body);
      assert.deepStrictEqual(body, { location_id: 9, inventory_item_id: 111, available: 20 });
      return makeRes(200, { inventory_level: { inventory_item_id: 111, available: 20 } });
    }
    return makeRes(404, {});
  });

  const updated = await channelStock.pushTicketStock('company-stock', 'tkt-shopify-EGY-SKU-1', prisma);
  assert.strictEqual(updated.status, 'RESOLVED');
  assert.strictEqual(updated.resolution, 'PUSHED_TO_CHANNEL');
  assert.strictEqual(updated.pushedQty, 20);
  assert.ok(calls.some((c) => c.url.includes('inventory_levels/set.json')));

  // Multi-location conflict -> 409 and ticket stays UNRESOLVED.
  prisma.products[0].stock = 25;
  await stage3.upsertStockTicket('company-stock', 'tkt-shopify-EGY-SKU-1', {
    ...updated,
    status: 'UNRESOLVED',
    resolution: null,
  }, prisma);
  stubFetch((url) => {
    if (url.includes('/inventory_levels.json')) {
      return makeRes(200, {
        inventory_levels: [
          { inventory_item_id: 111, location_id: 9 },
          { inventory_item_id: 111, location_id: 10 },
        ],
      });
    }
    return makeRes(200, {});
  });
  await assert.rejects(
    () => channelStock.pushTicketStock('company-stock', 'tkt-shopify-EGY-SKU-1', prisma),
    (err) => err.statusCode === 409 && /أكثر من موقع/.test(err.message),
  );
  let stored = (await stage3.listStockTickets('company-stock', prisma)).find((t) => t.id === 'tkt-shopify-EGY-SKU-1');
  assert.strictEqual(stored.status, 'UNRESOLVED');

  // Platform failure -> 424 and ticket stays UNRESOLVED.
  stubFetch((url) => {
    if (url.includes('/inventory_levels.json')) {
      return makeRes(200, { inventory_levels: [{ inventory_item_id: 111, location_id: 9 }] });
    }
    return makeRes(502, {});
  });
  await assert.rejects(
    () => channelStock.pushTicketStock('company-stock', 'tkt-shopify-EGY-SKU-1', prisma),
    (err) => err.statusCode === 424,
  );
  stored = (await stage3.listStockTickets('company-stock', prisma)).find((t) => t.id === 'tkt-shopify-EGY-SKU-1');
  assert.strictEqual(stored.status, 'UNRESOLVED');

  // Ticket without country/remote -> 409.
  await stage3.upsertStockTicket('company-stock', 'tkt-legacy', {
    id: 'tkt-legacy',
    sku: 'SKU-1',
    channel: 'shopify',
    status: 'UNRESOLVED',
  }, prisma);
  await assert.rejects(
    () => channelStock.pushTicketStock('company-stock', 'tkt-legacy', prisma),
    (err) => err.statusCode === 409 && err.message === 'أعد فحص المخزون أولاً.',
  );

  // SKU gone from MaxP -> 409.
  prisma.products.length = 0;
  await assert.rejects(
    () => channelStock.pushTicketStock('company-stock', 'tkt-shopify-EGY-SKU-1', prisma),
    (err) => err.statusCode === 409,
  );
}

async function run() {
  try {
    await testNoConnectedChannel();
    await testShopifyScanAndStaleCleanup();
    await testTruncatedChannelDoesNotDeleteTickets();
    await testShopifyPush();
    console.log('ALL OMNISELLER CHANNEL STOCK TESTS PASSED');
  } finally {
    global.fetch = originalFetch;
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
