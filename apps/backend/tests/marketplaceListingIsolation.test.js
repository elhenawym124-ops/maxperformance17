process.env.JWT_SECRET = process.env.JWT_SECRET || 'marketplace-listing-test-secret';

jest.mock('../services/productImageIsolation', () => ({
  isolateProductImage: jest.fn(),
}), { virtual: true });

jest.mock('../services/marketplaceListingImages', () => ({
  fetchImage: jest.fn(),
  inspectImages: jest.fn(async () => ({ blockers: [], warnings: [] })),
}));

const fs = require('fs');
const path = require('path');
const service = require('../services/marketplaceListingService');
const isolation = require('../services/marketplaceListingIsolation');
const listingImages = require('../services/marketplaceListingImages');
const productImageIsolation = require('../services/productImageIsolation');
const storage = require('../services/marketplaceListingStorage');

const GTIN = '4006381333931';

function makePrisma(seed = {}) {
  const configs = new Map();
  const products = new Map((seed.products || []).map((p) => [p.id, p]));
  let seq = 0;
  const matchCfg = (row, w = {}) => {
    if (w.id && row.id !== w.id) return false;
    if (w.companyId && row.companyId !== w.companyId) return false;
    if (w.category && row.category !== w.category) return false;
    if (w.payloadJson !== undefined && row.payloadJson !== w.payloadJson) return false;
    if (typeof w.itemKey === 'string' && row.itemKey !== w.itemKey) return false;
    return true;
  };
  return {
    __configs: configs,
    marketplaceHubConfig: {
      findFirst: async ({ where }) => {
        for (const row of configs.values()) if (matchCfg(row, where)) return { ...row };
        return null;
      },
      findMany: async ({ where }) => [...configs.values()].filter((r) => matchCfg(r, where)).map((r) => ({ ...r })),
      create: async ({ data }) => {
        seq += 1;
        const row = { id: `cfg-${seq}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        configs.set(`${data.companyId}|${data.category}|${data.itemKey}`, row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [k, row] of configs) {
          if (matchCfg(row, where)) {
            configs.set(k, { ...row, ...data, updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        let count = 0;
        for (const [k, row] of configs) {
          if (matchCfg(row, where)) { configs.delete(k); count += 1; }
        }
        return { count };
      },
    },
    product: {
      findFirst: async ({ where }) => {
        for (const p of products.values()) {
          if (p.id === where.id && p.companyId === where.companyId && !p.deletedAt) return { ...p };
        }
        return null;
      },
    },
    productVariant: {
      findFirst: async () => null,
      count: async () => 0,
    },
  };
}

function baseProduct(over = {}) {
  return {
    id: 'p1', companyId: 'co-a', name: 'منتج', nameEn: 'Test Product', description: 'desc',
    sku: 'SKU-1', barcode: GTIN, price: 500, cost: 100, stock: 5, weight: 0.5,
    images: JSON.stringify(['https://cdn.example.com/p.jpg']), mainImage: null, deletedAt: null, ...over,
  };
}

function makeDraft(prisma) {
  return service.saveDraft('co-a', {
    platform: 'noon',
    country: 'EGY',
    productId: 'p1',
    category: 'electronics-phones',
    brand: 'Acme',
    titleEn: 'Useful English Product Title',
    descriptionEn: 'Useful English description',
  }, prisma);
}

function patchCfg(prisma, id, patch) {
  for (const [key, row] of prisma.__configs) {
    if (row.id !== id) continue;
    const next = { ...JSON.parse(row.payloadJson), ...patch };
    prisma.__configs.set(key, { ...row, payloadJson: JSON.stringify(next) });
  }
}

describe('listing image isolation', () => {
  let mkdirSpy;
  let writeSpy;
  let unlinkSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    mkdirSpy = jest.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined);
    writeSpy = jest.spyOn(fs, 'writeFileSync').mockImplementation(() => undefined);
    unlinkSpy = jest.spyOn(fs, 'unlinkSync').mockImplementation(() => undefined);
    listingImages.fetchImage.mockResolvedValue({ buffer: Buffer.from('source-image') });
    productImageIsolation.isolateProductImage.mockResolvedValue({
      buffer: Buffer.from('isolated-jpeg'),
      notes: ['الخلفية أصبحت بيضاء'],
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('happy path saves a pending isolated image and reuses it while pending', async () => {
    const product = baseProduct();
    const prisma = makePrisma({ products: [product] });
    const draft = await makeDraft(prisma);

    const result = await isolation.isolateListingImage('co-a', draft.id, prisma);

    expect(listingImages.fetchImage).toHaveBeenCalledWith('https://cdn.example.com/p.jpg', 1, 'noon');
    expect(productImageIsolation.isolateProductImage).toHaveBeenCalledWith(Buffer.from('source-image'));
    expect(result.isolatedImage).toMatchObject({
      status: 'PENDING',
      sourceUrl: 'https://cdn.example.com/p.jpg',
      notes: ['الخلفية أصبحت بيضاء'],
    });
    expect(result.isolatedImage.url).toMatch(/^https?:\/\/.+\/uploads\/products\/isolated-[0-9a-f-]{36}\.jpg$/);
    expect(result.isolatedImage.createdAt).toBeTruthy();
    expect(result.updatedAt).toBeTruthy();
    expect(result.images[0]).toBe('https://cdn.example.com/p.jpg');
    expect(mkdirSpy).toHaveBeenCalledWith(expect.stringContaining(path.join('uploads', 'products')), { recursive: true });
    expect(writeSpy).toHaveBeenCalledTimes(1);
    expect(writeSpy.mock.calls[0][0]).toBe(path.join(mkdirSpy.mock.calls[0][0], path.basename(result.isolatedImage.url)));
    expect(writeSpy.mock.calls[0][1]).toEqual(Buffer.from('isolated-jpeg'));
    expect(JSON.parse(product.images)).toEqual(['https://cdn.example.com/p.jpg']);

    const saved = await service.getListing('co-a', draft.id, prisma);
    expect(saved.isolatedImage).toEqual(result.isolatedImage);

    const again = await isolation.isolateListingImage('co-a', draft.id, prisma);
    expect(again.isolatedImage).toEqual(result.isolatedImage);
    expect(listingImages.fetchImage).toHaveBeenCalledTimes(1);
    expect(productImageIsolation.isolateProductImage).toHaveBeenCalledTimes(1);
  });

  test('no usable product images returns NO_IMAGES', async () => {
    const prisma = makePrisma({ products: [baseProduct({ images: null, mainImage: null })] });
    const draft = await makeDraft(prisma);
    await expect(isolation.isolateListingImage('co-a', draft.id, prisma))
      .rejects.toMatchObject({ code: 'NO_IMAGES', statusCode: 400 });
    expect(listingImages.fetchImage).not.toHaveBeenCalled();
    expect(writeSpy).not.toHaveBeenCalled();
  });

  test('a bad cut error passes through without writing a file', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    productImageIsolation.isolateProductImage.mockRejectedValueOnce(
      Object.assign(new Error('لم يتم التعرف على المنتج'), { code: 'IMAGE_NOT_SUITABLE', statusCode: 422 }),
    );
    await expect(isolation.isolateListingImage('co-a', draft.id, prisma))
      .rejects.toMatchObject({ code: 'IMAGE_NOT_SUITABLE', statusCode: 422 });
    expect(writeSpy).not.toHaveBeenCalled();
    expect((await service.getListing('co-a', draft.id, prisma)).isolatedImage).toBeUndefined();
  });

  test('download failure returns IMAGE_DOWNLOAD_FAILED with the fetch message', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    listingImages.fetchImage.mockResolvedValueOnce({
      kind: 'blocker',
      blocker: { field: 'images', message: 'تعذر تحميل الصورة رقم 1 (HTTP 404)' },
    });
    await expect(isolation.isolateListingImage('co-a', draft.id, prisma))
      .rejects.toMatchObject({ code: 'IMAGE_DOWNLOAD_FAILED', statusCode: 422, message: 'تعذر تحميل الصورة رقم 1 (HTTP 404)' });
    expect(productImageIsolation.isolateProductImage).not.toHaveBeenCalled();
    expect(writeSpy).not.toHaveBeenCalled();
  });

  test('decision approves, rejects, refuses a wrong url and resets READY to DRAFT', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    const pending = (await isolation.isolateListingImage('co-a', draft.id, prisma)).isolatedImage;

    await expect(isolation.decideIsolatedImage('co-a', draft.id, { use: true, url: 'https://wrong.example.com/x.jpg' }, prisma))
      .rejects.toMatchObject({ code: 'DRAFT_CHANGED', statusCode: 409 });
    await expect(isolation.decideIsolatedImage('co-a', draft.id, { use: 'yes', url: pending.url }, prisma))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });

    patchCfg(prisma, draft.id, { status: 'READY' });
    const approved = await isolation.decideIsolatedImage('co-a', draft.id, { use: true, url: pending.url }, prisma);
    expect(approved.isolatedImage.status).toBe('APPROVED');
    expect(approved.images[0]).toBe(pending.url);
    expect(approved.status).toBe('DRAFT');

    const saved = await service.getListing('co-a', draft.id, prisma);
    expect(saved.isolatedImage.status).toBe('APPROVED');
    expect(saved.images[0]).toBe(pending.url);

    patchCfg(prisma, draft.id, { status: 'LIVE', publishedAt: new Date().toISOString() });
    const rejected = await isolation.decideIsolatedImage('co-a', draft.id, { use: false, url: pending.url }, prisma);
    expect(rejected.isolatedImage).toBeUndefined();
    expect(rejected.images[0]).toBe('https://cdn.example.com/p.jpg');
    expect(rejected.status).toBe('LIVE');
  });

  test('approved isolated image is used in compile only while the source is still the first photo', async () => {
    const product = baseProduct();
    const prisma = makePrisma({ products: [product] });
    const draft = await makeDraft(prisma);
    const pending = (await isolation.isolateListingImage('co-a', draft.id, prisma)).isolatedImage;
    await isolation.decideIsolatedImage('co-a', draft.id, { use: true, url: pending.url }, prisma);

    const recompiled = await makeDraft(prisma);
    expect(recompiled.images[0]).toBe(pending.url);

    product.images = JSON.stringify(['https://cdn.example.com/new-main.jpg', 'https://cdn.example.com/other.jpg']);
    const changed = await makeDraft(prisma);
    expect(changed.images[0]).toBe('https://cdn.example.com/new-main.jpg');
    expect(changed.images).not.toContain(pending.url);
  });

  test("another company's listing id returns 404 for isolate and decide", async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    await expect(isolation.isolateListingImage('co-b', draft.id, prisma))
      .rejects.toMatchObject({ code: 'LISTING_NOT_FOUND', statusCode: 404 });
    await expect(isolation.decideIsolatedImage('co-b', draft.id, { use: false }, prisma))
      .rejects.toMatchObject({ code: 'LISTING_NOT_FOUND', statusCode: 404 });
  });

  test('a listing being published is refused', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    patchCfg(prisma, draft.id, { status: 'PUBLISHING', publishingStartedAt: new Date().toISOString() });
    await expect(isolation.isolateListingImage('co-a', draft.id, prisma))
      .rejects.toMatchObject({ code: 'PUBLISH_IN_PROGRESS', statusCode: 409 });
    await expect(isolation.decideIsolatedImage('co-a', draft.id, { use: false }, prisma))
      .rejects.toMatchObject({ code: 'PUBLISH_IN_PROGRESS', statusCode: 409 });
    expect(listingImages.fetchImage).not.toHaveBeenCalled();
  });

  test('a failed conditional save removes the written file', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    jest.spyOn(storage, 'saveListingConditional').mockResolvedValueOnce(0);
    await expect(isolation.isolateListingImage('co-a', draft.id, prisma))
      .rejects.toMatchObject({ code: 'DRAFT_CHANGED', statusCode: 409 });
    expect(writeSpy).toHaveBeenCalledTimes(1);
    expect(unlinkSpy).toHaveBeenCalledWith(writeSpy.mock.calls[0][0]);
  });
});
