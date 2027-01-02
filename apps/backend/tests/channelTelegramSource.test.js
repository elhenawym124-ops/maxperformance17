process.env.JWT_SECRET = process.env.JWT_SECRET || 'channel-telegram-source-test-secret';
jest.mock('../services/TelegramUserbotService', () => ({ getDialogs: jest.fn(), getChannelPosts: jest.fn(), downloadMedia: jest.fn() }));
jest.mock('../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const sharedDb = require('../services/sharedDatabase');
const userbot = require('../services/TelegramUserbotService');
const source = require('../services/channelTelegramSource');
const importer = require('../services/channelTelegramImport');
const controller = require('../controller/channelTelegramSourceController');
const UPLOAD_DIR = path.join(__dirname, '../uploads/products');
const state = { prisma: null };
let jpeg;
function makePrisma(seed = {}) {
  const configs = new Map();
  const products = new Map();
  const variants = new Map();
  let seq = 0;
  const matchCfg = (row, w = {}) => {
    if (w.id !== undefined && row.id !== w.id) return false;
    if (w.companyId && row.companyId !== w.companyId) return false;
    if (w.category && row.category !== w.category) return false;
    if (typeof w.itemKey === 'string' && row.itemKey !== w.itemKey) return false;
    if (w.itemKey && typeof w.itemKey === 'object' && Array.isArray(w.itemKey.in) && !w.itemKey.in.includes(row.itemKey)) return false;
    if (w.payloadJson !== undefined && row.payloadJson !== w.payloadJson) return false;
    return true;
  };
  const addCfg = (data) => {
    for (const r of configs.values()) {
      if (r.companyId === data.companyId && r.category === data.category && r.itemKey === data.itemKey) {
        const err = new Error('Unique constraint'); err.code = 'P2002'; throw err;
      }
    }
    seq += 1;
    const row = { id: `cfg-${seq}`, ...data, createdAt: new Date(), updatedAt: new Date() };
    configs.set(row.id, row);
    return { ...row };
  };
  const matchProduct = (p, w = {}) => {
    if (w.id !== undefined) {
      if (typeof w.id === 'string' && p.id !== w.id) return false;
      if (w.id && typeof w.id === 'object' && Array.isArray(w.id.in) && !w.id.in.includes(p.id)) return false;
    }
    if (w.companyId && p.companyId !== w.companyId) return false;
    if (w.sku !== undefined && p.sku !== w.sku) return false;
    if (w.slug !== undefined && p.slug !== w.slug) return false;
    if (w.deletedAt === null && p.deletedAt) return false;
    return true;
  };
  for (const cfg of seed.configs || []) addCfg(cfg); for (const p of seed.products || []) products.set(p.id, { ...p });
  const prisma = {
    __configs: configs,
    __products: products,
    __variants: variants,
    __failProductCreate: false,
    marketplaceHubConfig: {
      findFirst: async ({ where }) => {
        for (const r of configs.values()) if (matchCfg(r, where)) return { ...r };
        return null;
      },
      findMany: async ({ where }) => [...configs.values()].filter((r) => matchCfg(r, where)).map((r) => ({ ...r })),
      create: async ({ data }) => addCfg(data),
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [k, r] of configs) {
          if (matchCfg(r, where)) { configs.set(k, { ...r, ...data, updatedAt: new Date() }); count += 1; }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        let count = 0;
        for (const [k, r] of configs) if (matchCfg(r, where)) { configs.delete(k); count += 1; }
        return { count };
      },
    },
    telegramConfig: {
      findMany: async ({ where }) => (seed.accounts || []).filter((a) => a.companyId === where.companyId && (!where.type || a.type === where.type)).map((a) => ({ ...a })),
      findFirst: async ({ where }) => {
        const hit = (seed.accounts || []).find((a) => (!where.id || a.id === where.id)
          && (!where.companyId || a.companyId === where.companyId) && (!where.type || a.type === where.type));
        return hit ? { ...hit } : null;
      },
    },
    product: {
      findFirst: async ({ where }) => {
        for (const p of products.values()) if (matchProduct(p, where)) return { ...p };
        return null;
      },
      findMany: async ({ where }) => [...products.values()].filter((p) => matchProduct(p, where)).map((p) => ({ ...p })),
      create: async ({ data }) => {
        if (prisma.__failProductCreate) throw new Error('raw-secret-session must not leak');
        seq += 1;
        const p = { id: `p-${seq}`, deletedAt: null, ...data };
        products.set(p.id, p);
        return { ...p };
      },
    },
    productVariant: {
      create: async ({ data }) => {
        seq += 1;
        const v = { id: `v-${seq}`, ...data };
        variants.set(v.id, v);
        return { ...v };
      },
    },
    $transaction: async (fn) => fn(prisma),
  };
  return prisma;
}
const accountA = { id: 'acc-a', companyId: 'co-a', type: 'USERBOT', label: 'رقم المتجر', clientPhone: '+201234567890', isActive: true, sessionString: 'secret-session-a', apiId: '123', apiHash: 'HASH_SECRET' };
const accountB = { id: 'acc-b', companyId: 'co-b', type: 'USERBOT', label: 'رقم تاني', clientPhone: '+201000001234', isActive: true, sessionString: 'secret-session-b' };
const sourcePayload = { accountId: 'acc-a', chatId: '-100777', channelId: '777', peerType: 'channel', accessHash: 'ACCESS_SECRET', title: 'قناة منتجات', username: 'shop_channel', updatedAt: '2026-01-01T00:00:00.000Z' };
function sourceConfig(companyId = 'co-a', over = {}) {
  return { companyId, category: source.CATEGORY_SOURCE, itemKey: source.SOURCE_ITEM_KEY, payloadJson: JSON.stringify({ ...sourcePayload, ...over }) };
}
function makeDialog(over = {}) {
  return {
    id: '-100777', name: 'قناة تجريبية', username: 'demo_channel', isChannel: true, isGroup: false, isUser: false,
    inputPeer: { className: 'InputPeerChannel', peerType: 'channel', channelId: '777', id: '777', accessHash: 'ACCESS_HASH_SECRET' },
    ...over,
  };
}
function applySource(prisma, accounts = [accountA, accountB]) {
  state.prisma = makePrisma({ accounts, configs: [sourceConfig()] });
  sharedDb.getSharedPrismaClient.mockReturnValue(state.prisma);
  return state.prisma;
}
async function callController(handler, req = {}) {
  const out = { statusCode: 200, body: null };
  const res = { status(code) { out.statusCode = code; return res; }, json(body) { out.body = body; return res; } };
  await handler({ user: { companyId: req.companyId || 'co-a' }, query: req.query || {}, body: req.body || {}, params: {} }, res);
  return out;
}
function historyMock(history) {
  return jest.fn(async (cfg, companyId, chatId, options = {}) => {
    if (options.ids) return { success: true, data: history.filter((m) => options.ids.includes(Number(m.id))) };
    let list = history;
    if (options.before) list = list.filter((m) => Number(m.id) < Number(options.before));
    return { success: true, data: list.slice(0, options.limit) };
  });
}
function photoMsg(id, over = {}) {
  return { id, media: { photo: { id: `photo-${id}` } }, date: Date.UTC(2026, 0, 2, 10) / 1000, message: '', ...over };
}
function cleanupTelegramFiles(prisma) {
  const dirFiles = fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR).filter((f) => f.startsWith('telegram-')) : [];
  const used = new Set();
  for (const p of prisma.__products.values()) {
    try {
      for (const url of JSON.parse(p.images || '[]')) used.add(path.basename(String(url).split('?')[0]));
    } catch { /* ignore */ }
  }
  for (const f of used) { try { fs.unlinkSync(path.join(UPLOAD_DIR, f)); } catch { /* ignore */ } }
  return dirFiles;
}
beforeAll(async () => {
  jpeg = await sharp({ create: { width: 32, height: 24, channels: 3, background: { r: 180, g: 90, b: 60 } } }).jpeg().toBuffer();
});
beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.MAXP_DEV_COPY;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  state.prisma = null;
});
afterEach(() => {
  if (state.prisma) cleanupTelegramFiles(state.prisma);
  jest.restoreAllMocks();
});
describe('telegram channel source settings', () => {
  test('overview hides secrets, masks phone and isolates tenants', async () => {
    const prisma = makePrisma({ accounts: [accountA, accountB], configs: [sourceConfig()] });
    state.prisma = prisma;
    sharedDb.getSharedPrismaClient.mockReturnValue(prisma);
    const resA = await callController(controller.getSource);
    expect(resA.body.success).toBe(true);
    expect(resA.body.data.source).toEqual({ accountId: 'acc-a', title: 'قناة منتجات', username: 'shop_channel', updatedAt: sourcePayload.updatedAt });
    expect(resA.body.data.accounts).toEqual([{ id: 'acc-a', label: 'رقم المتجر', phone: '•••7890', connected: true }]);
    const text = JSON.stringify(resA.body);
    expect(text).not.toContain('ACCESS_SECRET');
    expect(text).not.toContain('secret-session');
    expect(text).not.toContain('HASH_SECRET');
    expect(text).not.toContain('201234567890');
    expect(text).not.toContain('accessHash');
    const resB = await callController(controller.getSource, { companyId: 'co-b' });
    expect(resB.body.data.source).toBeNull();
    expect(resB.body.data.accounts).toEqual([{ id: 'acc-b', label: 'رقم تاني', phone: '•••1234', connected: true }]);
    expect(await source.getSourceSetting('co-b', prisma)).toBeNull();
    await expect(source.saveSource('co-b', { accountId: 'acc-a', chatId: '-100777' }, prisma)).rejects.toMatchObject({ code: 'INVALID_INPUT', statusCode: 400 });
    expect(userbot.getDialogs).not.toHaveBeenCalled();
  });
  test('channels skip users, private chats are refused, saved values come from the server', async () => {
    const prisma = applySource(state.prisma);
    const userDialog = makeDialog({ id: '555', name: 'شخص', isUser: true, isChannel: false, username: 'person', inputPeer: { className: 'InputPeerUser', peerType: 'user', userId: '555', id: '555', accessHash: 'X' } });
    const groupDialog = makeDialog({ id: '-44', name: 'جروب', isGroup: true, isChannel: false, username: null, inputPeer: { className: 'InputPeerChat', peerType: 'chat', chatId: '44', id: '44' } });
    userbot.getDialogs.mockResolvedValue({ success: true, data: [userDialog, makeDialog(), groupDialog] });
    const channels = await callController(controller.getChannels, { query: { accountId: 'acc-a' } });
    expect(channels.body.data.channels).toEqual([
      { id: '-100777', title: 'قناة تجريبية', username: 'demo_channel', kind: 'channel' },
      { id: '-44', title: 'جروب', username: null, kind: 'group' },
    ]);
    expect(JSON.stringify(channels.body)).not.toContain('ACCESS_HASH_SECRET');
    await expect(source.saveSource('co-a', { accountId: 'acc-a', chatId: '555' }, prisma)).rejects.toMatchObject({ code: 'INVALID_INPUT', statusCode: 400 });
    expect(await source.getSourceSetting('co-a', prisma)).toMatchObject({ chatId: '-100777' });
    const saved = await callController(controller.saveSource, { body: { accountId: 'acc-a', chatId: '-100777', title: 'HACK', accessHash: 'EVIL' } });
    expect(saved.body.data).toMatchObject({ accountId: 'acc-a', title: 'قناة تجريبية', username: 'demo_channel' });
    expect(JSON.stringify(saved.body)).not.toContain('ACCESS_HASH_SECRET');
    const stored = await source.getSourceSetting('co-a', prisma);
    expect(stored).toMatchObject({ accessHash: 'ACCESS_HASH_SECRET', title: 'قناة تجريبية' });
    expect(JSON.stringify(stored)).not.toContain('EVIL');
    const deleted = await callController(controller.deleteSource);
    expect(deleted.body.data.removed).toBe(true);
    expect(await source.getSourceSetting('co-a', prisma)).toBeNull();
    expect(prisma.__products.size).toBe(0);
  });
});
describe('telegram channel posts', () => {
  test('albums group in one post, image documents count, service messages skip', async () => {
    const prisma = applySource(state.prisma);
    const history = [
      photoMsg(10, { groupedId: 'g1', message: 'كابشن الألبوم' }),
      photoMsg(11, { groupedId: 'g1', media: { document: { mimeType: 'image/jpeg' } } }),
      photoMsg(12, { groupedId: 'g1', media: { document: { mimeType: 'video/mp4' } } }),
      { id: 9, action: { className: 'MessageActionPinMessage' }, date: new Date() },
      { id: 8, message: 'x'.repeat(5000), date: new Date('2026-01-01T00:00:00Z') },
      photoMsg(7, { media: { document: { mimeType: 'image/png' } } }),
      // gramjs exposes the picture of a link preview as msg.photo; it is not a product photo.
      { id: 6, message: 'https://example.com', photo: { id: 'preview' }, media: { className: 'MessageMediaWebPage', webpage: {} }, date: 1767225600 },
    ];
    userbot.getChannelPosts.mockImplementation(historyMock(history));
    const res = await callController(controller.getPosts, { query: { limit: '20', chatId: '-999', channelId: '999' } });
    expect(res.body.data.channel).toEqual({ title: 'قناة منتجات', username: 'shop_channel' });
    const posts = res.body.data.posts;
    expect(posts.map((p) => p.postId)).toEqual([10, 8, 7, 6]);
    expect(posts[3]).toMatchObject({ photoCount: 0, hasOtherMedia: false });
    expect(posts[0]).toMatchObject({ photoCount: 2, hasOtherMedia: true, imported: false, productId: null, link: 'https://t.me/shop_channel/10' });
    expect(posts[0].text).toBe('كابشن الألبوم');
    expect(posts[0].date).toBe('2026-01-02T10:00:00.000Z');
    expect(posts[1].text).toHaveLength(4000);
    expect(posts[1].link).toBe('https://t.me/shop_channel/8');
    expect(posts[2].photoCount).toBe(1);
    expect(userbot.getChannelPosts).toHaveBeenCalledWith('acc-a', 'co-a', '-100777', expect.objectContaining({ limit: expect.any(Number) }), expect.any(Object));
    expect(res.body.data.nextBefore).toBeNull();
    expect(JSON.stringify(res.body)).not.toContain('ACCESS_SECRET');
    expect(prisma.__products.size).toBe(0);
  });
  test('album cut at raw boundary is completed and paging has no loss or repeat', async () => {
    applySource(state.prisma);
    const history = [];
    let id = 1000;
    for (let a = 0; a < 52; a += 1) {
      for (let i = 0; i < 8; i += 1) {
        history.push(photoMsg(id, { groupedId: `album-${a}`, message: i === 0 ? `منتج ${a}` : '' }));
        id -= 1;
      }
    }
    const mock = historyMock(history);
    userbot.getChannelPosts.mockImplementation(mock);
    const expected = Array.from({ length: 52 }, (_, a) => 1000 - a * 8 - 7);
    const first = await callController(controller.getPosts, { query: { limit: '50' } });
    expect(first.body.data.posts).toHaveLength(50);
    expect(first.body.data.posts.every((p) => p.photoCount === 8)).toBe(true);
    expect(first.body.data.nextBefore).toBe(expected[49]);
    const second = await callController(controller.getPosts, { query: { limit: '50', before: String(first.body.data.nextBefore) } });
    expect(second.body.data.posts).toHaveLength(2);
    expect(second.body.data.posts.every((p) => p.photoCount === 8)).toBe(true);
    expect(second.body.data.nextBefore).toBeNull();
    const all = [...first.body.data.posts, ...second.body.data.posts].map((p) => p.postId);
    expect(all).toEqual(expected);
    expect(new Set(all).size).toBe(52);
    expect(mock.mock.calls.every((call) => call[2] === '-100777')).toBe(true);
  });
});
describe('telegram import', () => {
  const postMessages = (postId, count = 3) => Array.from({ length: count }, (_, i) => photoMsg(postId + i, {
    groupedId: `imp-${postId}`,
    message: i === 0 ? 'وصف من المنشور' : '',
    media: i === 2 ? { document: { mimeType: 'image/jpeg' } } : { photo: { id: `p-${i}` } },
  }));
  test('creates DRAFT inactive product with images, variants and source; repeat and parallel dedupe', async () => {
    const prisma = applySource(state.prisma);
    const history = [...postMessages(500), ...postMessages(501, 1)];
    userbot.getChannelPosts.mockImplementation(historyMock(history));
    userbot.downloadMedia.mockResolvedValue({ success: true, buffer: jpeg });
    const item = {
      postId: 500, name: 'منتج تجريبي', price: 250, cost: 120, stock: 5, sku: 'SKU-TG-1',
      variants: [{ name: 'أحمر', price: 260, stock: 2 }, { name: 'أزرق', type: 'color', stock: 3 }],
    };
    const res = await importer.importPosts('co-a', [item], prisma);
    expect(res.created).toBe(1);
    expect(res.results[0]).toMatchObject({ postId: 500, status: 'CREATED', name: 'منتج تجريبي', photoCount: 3 });
    expect(prisma.__products.size).toBe(1);
    const product = [...prisma.__products.values()][0];
    const images = JSON.parse(product.images);
    expect(images).toHaveLength(3);
    expect(images.every((u) => /\/uploads\/products\/telegram-.*\.jpg$/.test(u))).toBe(true);
    expect(product).toMatchObject({
      name: 'منتج تجريبي', description: '', price: 250, cost: 120, stock: 5,
      source: 'telegram', externalId: '777:500', isActive: false, mainImage: images[0], sku: 'SKU-TG-1', trackInventory: true,
    });
    expect(JSON.parse(product.metadata).workflow.status).toBe('DRAFT');
    expect(product.slug).toBeTruthy();
    for (const url of images) expect(fs.existsSync(path.join(UPLOAD_DIR, path.basename(url)))).toBe(true);
    const variants = [...prisma.__variants.values()];
    expect(variants).toHaveLength(2);
    expect(variants.map((v) => ({ name: v.name, type: v.type, price: v.price, stock: v.stock, sortOrder: v.sortOrder, isActive: v.isActive }))).toEqual([
      { name: 'أحمر', type: 'combined', price: 260, stock: 2, sortOrder: 0, isActive: true },
      { name: 'أزرق', type: 'color', price: 250, stock: 3, sortOrder: 1, isActive: true },
    ]);
    const rec = await source.getImportRow('co-a', '777:500', prisma);
    expect(JSON.parse(rec.payloadJson)).toMatchObject({ status: 'DONE', productId: product.id, name: 'منتج تجريبي' });
    const posts = await source.getSourcePosts('co-a', { limit: 20 }, prisma);
    expect(posts.posts.find((p) => p.postId === 500)).toMatchObject({ imported: true, productId: product.id });
    const callsBefore = userbot.getChannelPosts.mock.calls.length;
    const again = await importer.importPosts('co-a', [item], prisma);
    expect(again.created).toBe(0);
    expect(again.results[0]).toMatchObject({ postId: 500, status: 'ALREADY_IMPORTED', productId: product.id });
    expect(prisma.__products.size).toBe(1);
    expect(userbot.getChannelPosts.mock.calls.length).toBe(callsBefore);
    const parallelItem = { postId: 501, name: 'منتج متوازي', price: 99 };
    const [a, b] = await Promise.all([
      importer.importPosts('co-a', [parallelItem], prisma),
      importer.importPosts('co-a', [parallelItem], prisma),
    ]);
    const statuses = [a.results[0].status, b.results[0].status].sort();
    expect(statuses).toEqual(['ALREADY_IMPORTED', 'CREATED']);
    expect(prisma.__products.size).toBe(2);
  });
  test('stale IMPORTING is taken over, fresh IMPORTING and missing price are refused', async () => {
    const prisma = applySource(state.prisma);
    const staleAt = new Date(Date.now() - 11 * 60 * 1000).toISOString();
    await prisma.marketplaceHubConfig.create({
      data: { companyId: 'co-a', category: source.CATEGORY_IMPORT, itemKey: '777:600', payloadJson: JSON.stringify({ status: 'IMPORTING', productId: null, name: 'قديم', at: staleAt }) },
    });
    await prisma.marketplaceHubConfig.create({
      data: { companyId: 'co-a', category: source.CATEGORY_IMPORT, itemKey: '777:601', payloadJson: JSON.stringify({ status: 'IMPORTING', productId: null, name: 'جاري', at: new Date().toISOString() }) },
    });
    userbot.getChannelPosts.mockImplementation(historyMock([...postMessages(600, 1), ...postMessages(601, 1)]));
    userbot.downloadMedia.mockResolvedValue({ success: true, buffer: jpeg });
    const fresh = await importer.importPosts('co-a', [{ postId: 601, name: 'جاري', price: 50 }], prisma);
    expect(fresh.results[0].status).toBe('ALREADY_IMPORTED');
    expect(fresh.created).toBe(0);
    const stale = await importer.importPosts('co-a', [{ postId: 600, name: 'منتج جديد', price: 80 }], prisma);
    expect(stale.results[0].status).toBe('CREATED');
    expect(JSON.parse((await source.getImportRow('co-a', '777:600', prisma)).payloadJson)).toMatchObject({ status: 'DONE', name: 'منتج جديد' });
    const beforeConfigs = prisma.__configs.size;
    const noPrice = await callController(controller.importPosts, { body: { items: [{ postId: 602, name: 'بدون سعر' }] } });
    expect(noPrice.statusCode).toBe(400);
    expect(noPrice.body).toMatchObject({ success: false, code: 'INVALID_INPUT' });
    expect(prisma.__configs.size).toBe(beforeConfigs);
  });
  test('failure cleans saved files and import record without leaking raw errors', async () => {
    const prisma = applySource(state.prisma);
    userbot.getChannelPosts.mockImplementation(historyMock(postMessages(700, 2)));
    userbot.downloadMedia.mockResolvedValue({ success: true, buffer: jpeg });
    prisma.__failProductCreate = true;
    const before = fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR).filter((f) => f.startsWith('telegram-')) : [];
    const res = await importer.importPosts('co-a', [{ postId: 700, name: 'سيفشل', price: 100 }], prisma);
    expect(res.created).toBe(0);
    expect(res.results[0].status).toBe('FAILED');
    expect(res.results[0].message).not.toContain('raw-secret');
    expect(JSON.stringify(res)).not.toContain('raw-secret');
    expect(prisma.__products.size).toBe(0);
    expect(await source.getImportRow('co-a', '777:700', prisma)).toBeNull();
    const after = fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR).filter((f) => f.startsWith('telegram-')) : [];
    expect(after.sort()).toEqual(before.sort());
  });
});
describe('import safety', () => {
  test('a claim taken over by another run is left alone and no product is reported', async () => {
    const prisma = applySource(state.prisma);
    userbot.getChannelPosts.mockImplementation(historyMock([photoMsg(800)]));
    userbot.downloadMedia.mockImplementation(async () => {
      const row = await source.getImportRow('co-a', '777:800', prisma);
      await prisma.marketplaceHubConfig.updateMany({ where: { id: row.id }, data: { payloadJson: '{"status":"IMPORTING","at":"other"}' } });
      return { success: true, buffer: jpeg };
    });
    const res = await importer.importPosts('co-a', [{ postId: 800, name: 'منتج', price: 10 }], prisma);
    expect(res.results[0].status).toBe('FAILED');
    expect((await source.getImportRow('co-a', '777:800', prisma)).payloadJson).toContain('other');
  });

  test('the approval card shows the real names and prices', () => {
    const { summarizeApprovalArgs } = require('../utils/agentApprovalText');
    expect(summarizeApprovalArgs('telegram_products_import', { summary: 'منتج بـ 10', items: [{ name: 'شنطة', price: 900 }] })).toBe('«شنطة» 900');
  });
});
describe('telegram error mapping', () => {
  test('source not set, dev copy, FLOOD_WAIT, auth and channel errors stay safe', async () => {
    state.prisma = makePrisma({ accounts: [accountA] });
    sharedDb.getSharedPrismaClient.mockReturnValue(state.prisma);
    const notSet = await callController(controller.getPosts);
    expect(notSet.statusCode).toBe(409);
    expect(notSet.body).toMatchObject({ success: false, code: 'TELEGRAM_SOURCE_NOT_SET' });
    expect(notSet.body.message).toContain('ربط المنصات');
    const prisma = applySource(state.prisma);
    process.env.MAXP_DEV_COPY = 'true';
    const dev = await callController(controller.getPosts);
    expect(dev.statusCode).toBe(503);
    expect(dev.body).toMatchObject({ success: false, code: 'TELEGRAM_UNAVAILABLE' });
    expect(dev.body.message).toContain('disabled on the development copy');
    const devChannels = await callController(controller.getChannels, { query: { accountId: 'acc-a' } });
    expect(devChannels.statusCode).toBe(503);
    expect(devChannels.body.code).toBe('TELEGRAM_UNAVAILABLE');
    delete process.env.MAXP_DEV_COPY;
    userbot.getChannelPosts.mockResolvedValue({ success: false, error: 'FLOOD_WAIT_180' });
    await expect(source.getSourcePosts('co-a', {}, prisma)).rejects.toMatchObject({
      code: 'TELEGRAM_UNAVAILABLE', statusCode: 503, message: expect.stringContaining('3 دقيقة'),
    });
    userbot.getChannelPosts.mockResolvedValue({ success: false, error: 'A wait of 120 seconds is required' });
    await expect(source.getSourcePosts('co-a', {}, prisma)).rejects.toMatchObject({
      code: 'TELEGRAM_UNAVAILABLE', statusCode: 503, message: expect.stringContaining('2 دقيقة'),
    });
    userbot.getChannelPosts.mockResolvedValue({ success: false, error: 'AUTH_KEY_UNREGISTERED', requiresReauth: true });
    await expect(source.getSourcePosts('co-a', {}, prisma)).rejects.toMatchObject({ code: 'TELEGRAM_NOT_CONNECTED', statusCode: 409 });
    userbot.getChannelPosts.mockResolvedValue({ success: false, error: 'CHANNEL_INVALID' });
    await expect(source.getSourcePosts('co-a', {}, prisma)).rejects.toMatchObject({ code: 'TELEGRAM_CHANNEL_NOT_FOUND', statusCode: 404 });
    await expect(source.getSourcePosts('co-a', { limit: 51 }, prisma)).rejects.toMatchObject({ code: 'INVALID_INPUT', statusCode: 400 });
  });
});
