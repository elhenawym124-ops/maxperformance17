// Jumia Vendor Center adapter (Egypt only).
const { openPlatformSession } = require('./marketplaceListingSession');
const {
  listingError,
  platformRejected,
  platformUnavailable,
  readJsonSafe,
  isRetryableStatus,
  callPlatformJson,
  roundPrice,
  rankByWords,
} = require('./marketplaceListingShared');
const { filterAttributeFields, sortRequiredFirst } = require('./marketplaceListingRules');

const BASE = 'https://vendor-api.jumia.com';
const CACHE_TTL_MS = 60 * 60 * 1000;
const GENERIC_BRAND = { code: 1045133, name: 'Generic' };
const categoryCache = { items: null, fetchedAt: 0 };
const brandCache = { byName: new Map(), nextPage: 1, done: false, startedAt: 0 };
const BRAND_SEARCH_MS = 40000;
const attributeSetCache = new Map();

function clearJumiaCaches() {
  categoryCache.items = null;
  categoryCache.fetchedAt = 0;
  Object.assign(brandCache, { byName: new Map(), nextPage: 1, done: false, startedAt: 0 });
  attributeSetCache.clear();
}

async function getSession(ctx) {
  if (ctx?.session) return ctx.session;
  ctx.session = await openPlatformSession(ctx.companyId, 'jumia', ctx.country || 'EGY', ctx.prisma);
  return ctx.session;
}

function totalPagesOf(json) {
  const page = json?.page || {};
  const total = Number(page.totalOfPages ?? page.totalPages ?? 1);
  return Number.isFinite(total) && total > 0 ? total : 1;
}

async function loadAllPages(session, path, listKey, query = {}) {
  const out = [];
  let page = 1;
  let totalPages = 1;
  do {
    const { json } = await callPlatformJson(session, 'Jumia', 'GET', `${BASE}${path}`, {
      query: { ...query, page },
    });
    const list = Array.isArray(json?.[listKey]) ? json[listKey] : [];
    out.push(...list);
    totalPages = totalPagesOf(json);
    page += 1;
  } while (page <= totalPages && page <= 100);
  return out;
}

async function loadCategories(session) {
  if (categoryCache.items && Date.now() - categoryCache.fetchedAt < CACHE_TTL_MS) return categoryCache.items;
  const items = await loadAllPages(session, '/catalog/categories', 'categories', { size: 100 });
  categoryCache.items = items;
  categoryCache.fetchedAt = Date.now();
  return items;
}

async function loadAttributeSet(session, sid) {
  if (!sid) return [];
  if (attributeSetCache.has(sid)) return attributeSetCache.get(sid);
  const { json } = await callPlatformJson(session, 'Jumia', 'GET', `${BASE}/catalog/attribute-sets/${encodeURIComponent(sid)}`);
  const attrs = Array.isArray(json?.attributes) ? json.attributes : [];
  attributeSetCache.set(sid, attrs);
  return attrs;
}

async function getShopId(session) {
  const { json } = await callPlatformJson(session, 'Jumia', 'GET', `${BASE}/shops`);
  const shops = Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : []);
  const match = shops.find((shop) => Array.isArray(shop?.businessClients) && shop.businessClients.some((client) => {
    const code = String(client?.countryCode || '').toUpperCase();
    const status = String(client?.status || 'ACTIVE').toUpperCase();
    return code === 'EG' && status === 'ACTIVE';
  }));
  if (!match?.id) throw platformRejected('لا يوجد متجر Jumia مرتبط بمصر في هذا الحساب');
  return String(match.id);
}

async function findCategory(session, category) {
  const cats = await loadCategories(session);
  const needle = String(category || '').trim();
  const found = cats.find((cat) => String(cat?.code) === needle)
    || cats.find((cat) => String(cat?.name || '').toLowerCase() === needle.toLowerCase());
  if (!found) throw listingError('INVALID_INPUT', 400, 'فئة Jumia غير موجودة');
  return found;
}

/**
 * Jumia has no brand search, only pages. Read them until the name turns up and keep what was read,
 * so a long list that runs out of time continues from the same page on the next try.
 */
async function findBrand(session, brandName) {
  const name = String(brandName || '').trim();
  const key = name.toLowerCase();
  if (key === 'generic') return { ...GENERIC_BRAND };
  if (Date.now() - brandCache.startedAt > CACHE_TTL_MS) {
    Object.assign(brandCache, { byName: new Map(), nextPage: 1, done: false, startedAt: Date.now() });
  }
  const deadline = Date.now() + BRAND_SEARCH_MS;
  while (!brandCache.byName.has(key) && !brandCache.done) {
    if (Date.now() > deadline) throw platformUnavailable('البحث عن الماركة في جوميا لم يكتمل بعد. حاول مرة أخرى.');
    const page = brandCache.nextPage;
    const { json } = await callPlatformJson(session, 'Jumia', 'GET', `${BASE}/catalog/brands`, { query: { page } });
    (Array.isArray(json?.brands) ? json.brands : []).forEach((brand) => {
      const brandKey = String(brand?.name || '').trim().toLowerCase();
      if (brandKey) brandCache.byName.set(brandKey, { code: Number(brand.code), name: brand.name });
    });
    if (brandCache.nextPage === page) {
      brandCache.nextPage = page + 1;
      brandCache.done = page >= totalPagesOf(json);
    }
  }
  const found = brandCache.byName.get(key);
  if (!found) throw platformRejected(`الماركة غير موجودة في كتالوج جوميا: ${name}`);
  return { ...found };
}

async function searchCategories({ companyId, country, query, prisma, session }) {
  const live = await getSession({ companyId, country, prisma, session });
  const cats = await loadCategories(live);
  const usable = cats.filter((cat) => cat?.code && !cat.hasChildren);
  return rankByWords(usable, query, (cat) => `${cat.name} ${cat.completePath}`)
    .slice(0, 30)
    .map((cat) => ({ code: String(cat.code), name: cat.completePath || cat.name || String(cat.code) }));
}

function mapJumiaFields(attrs) {
  const typeMap = { 0: 'text', 1: 'text', 2: 'number', 3: 'select', 4: 'select', 5: 'date', 6: 'boolean', 7: 'datetime', 8: 'number' };
  const fields = (Array.isArray(attrs) ? attrs : [])
    .filter((attr) => attr?.name)
    .map((attr) => {
      const options = Array.isArray(attr.options)
        ? attr.options.filter((opt) => !opt?.status || String(opt.status).toUpperCase() === 'ACTIVE').map((opt) => String(opt.name))
        : [];
      const field = {
        key: String(attr.name),
        label: String(attr.description || attr.name),
        type: typeMap[Number(attr.type)] || 'text',
        required: Boolean(attr.mandatory),
        localizable: Boolean(attr.translatable),
        multiple: Number(attr.type) === 3,
      };
      if (options.length) {
        field.options = options;
      }
      if (attr.validations?.maxLength) field.maxLength = attr.validations.maxLength;
      return field;
    });
  return sortRequiredFirst(filterAttributeFields(fields));
}

async function getFields({ companyId, country, category, prisma, session }) {
  const code = String(category || '').trim();
  if (!code) throw listingError('INVALID_INPUT', 400, 'الفئة مطلوبة');
  const live = await getSession({ companyId, country, prisma, session });
  const cat = await findCategory(live, code);
  const attrs = await loadAttributeSet(live, cat.attributeSet?.sid || cat.attributeSet);
  return { category: String(cat.code), fields: mapJumiaFields(attrs) };
}

function buildJumiaAttributes(draftAttrs, attrs) {
  const byName = new Map();
  (Array.isArray(attrs) ? attrs : []).forEach((attr) => {
    if (attr?.name) byName.set(String(attr.name), attr);
  });
  const out = [];
  const source = draftAttrs && typeof draftAttrs === 'object' ? draftAttrs : {};
  Object.entries(source).forEach(([key, rawValue]) => {
    if (key.endsWith('_unit')) return;
    const attr = byName.get(String(key));
    if (!attr) return;
    if (rawValue === undefined || rawValue === null || rawValue === '') return;
    let value = rawValue;
    let translations;
    if (attr.translatable && rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue)) {
      if (rawValue.en !== undefined) value = rawValue.en;
      else if (rawValue.ar !== undefined) value = rawValue.ar;
      if (rawValue.ar !== undefined && rawValue.ar !== null && String(rawValue.ar).trim() !== '') {
        translations = [{ language: 'AR', value: String(rawValue.ar) }];
      }
    }
    if (Array.isArray(value)) value = value.map((v) => String(v)).join(', ');
    if (value === undefined || value === null || String(value).trim() === '') return;
    const entry = { name: String(attr.name || key), value: String(value) };
    if (translations && translations.length) entry.translations = translations;
    out.push(entry);
  });
  return out;
}

async function publish(listing, ctx) {
  const session = await getSession(ctx);
  const draft = listing.draft || {};
  const sku = String(listing.sku || '').trim();
  const categoryCode = String(draft.category || '').trim();
  if (!sku) throw listingError('INVALID_INPUT', 400, 'رمز SKU مطلوب');
  if (!categoryCode) throw listingError('INVALID_INPUT', 400, 'الفئة مطلوبة');
  const resolved = ctx.resolved || {};
  const shopId = await getShopId(session);
  const brand = await findBrand(session, draft.brand);
  const cat = await findCategory(session, categoryCode);
  const attrSetSid = cat.attributeSet?.sid || cat.attributeSet;
  const attrDefs = await loadAttributeSet(session, attrSetSid);
  const price = roundPrice(listing.pricing?.price ?? resolved.price);
  const stock = Number.isFinite(Number(resolved.stock)) ? Math.max(0, Math.floor(Number(resolved.stock))) : 0;
  const images = (Array.isArray(listing.images) ? listing.images : []).map((url, idx) => ({ url, primary: idx === 0 }));
  const name = { value: draft.titleEn };
  if (draft.titleAr) name.translations = [{ language: 'AR', value: draft.titleAr }];
  const description = { value: draft.descriptionEn };
  if (draft.descriptionAr) description.translations = [{ language: 'AR', value: draft.descriptionAr }];
  const product = {
    name,
    description,
    parentSku: sku,
    sellerSku: sku,
    variation: '1',
    brand,
    category: { code: Number.isFinite(Number(cat.code)) ? Number(cat.code) : cat.code, name: cat.name || String(cat.code) },
    images,
    price: { currency: 'EGP', value: price },
    stock,
    attributes: buildJumiaAttributes(draft.attributes, attrDefs),
  };
  if (resolved.barcode) product.gtinBarcode = String(resolved.barcode);
  const { json } = await callPlatformJson(session, 'Jumia', 'POST', `${BASE}/feeds/products/create`, {
    body: { shopId, products: [product] },
  });
  const feedId = json?.feedId || json?.feedSid || json?.id;
  if (!feedId) throw platformRejected('لم تُرجع منصة Jumia معرّف التغذية (feedId)');
  return {
    status: 'IN_REVIEW',
    remote: { id: String(feedId), status: 'IN_REVIEW', messages: [] },
    warnings: [],
  };
}

function findCatalogEntry(json, sku) {
  const products = Array.isArray(json?.products) ? json.products : [];
  for (const product of products) {
    const variations = Array.isArray(product?.variations) ? product.variations : [];
    const variation = variations.find((item) => String(item?.sellerSku || '') === String(sku));
    if (variation) return { id: variation.id || product?.id || null };
    if (String(product?.sellerSku || '') === String(sku)) return { id: product?.id || null };
  }
  return null;
}

async function updateOffer(listing, ctx, { price, stock } = {}) {
  const session = await getSession(ctx);
  const sku = String(listing.sku || '').trim();
  if (!sku) throw listingError('INVALID_INPUT', 400, 'رمز SKU مطلوب');
  const hasPrice = price !== undefined && price !== null;
  const hasStock = stock !== undefined && stock !== null;
  const shopId = await getShopId(session);
  const { json } = await callPlatformJson(session, 'Jumia', 'GET', `${BASE}/catalog/products`, {
    query: { sellerSku: sku, shopId, size: 10 },
  });
  const entry = findCatalogEntry(json, sku);
  if (!entry || !entry.id) {
    throw listingError('NOT_REVIEWED_YET', 409, 'المنتج لم يظهر بعد في كتالوج Jumia؛ حدّث حالة الإعلان أولًا ثم أعد المحاولة');
  }
  const id = String(entry.id);
  const warnings = [{
    field: 'offer',
    message: 'Jumia تنفذ تحديث السعر/المخزون عبر قائمة انتظار (feed) وقد يستغرق ظهوره بعض الوقت',
  }];
  if (hasPrice) {
    const { json: priceJson } = await callPlatformJson(session, 'Jumia', 'POST', `${BASE}/feeds/products/price`, {
      body: { products: [{ id, sellerSku: sku, price: { currency: 'EGP', value: roundPrice(price) } }] },
    });
    if (!(priceJson?.feedId || priceJson?.feedSid || priceJson?.id)) {
      throw platformRejected('لم تُرجع منصة Jumia معرّف التغذية (feedId)');
    }
  }
  if (hasStock) {
    const quantity = Math.max(0, Math.floor(Number(stock) || 0));
    try {
      const { json: stockJson } = await callPlatformJson(session, 'Jumia', 'POST', `${BASE}/feeds/products/stock`, {
        body: { products: [{ sellerSku: sku, id, stock: quantity }] },
      });
      if (!(stockJson?.feedId || stockJson?.feedSid || stockJson?.id)) {
        throw platformRejected('لم تُرجع منصة Jumia معرّف التغذية (feedId)');
      }
    } catch (err) {
      if (hasPrice) err.message = `${err.message} — تم إرسال السعر الجديد بالفعل إلى Jumia`;
      throw err;
    }
  }
  return { warnings };
}

async function validate(listing, ctx) {
  const session = await getSession(ctx);
  const blockers = [];
  const checks = { brand: () => findBrand(session, listing.draft?.brand), category: () => findCategory(session, listing.draft?.category) };
  for (const [field, check] of Object.entries(checks)) {
    if (!listing.draft?.[field]) continue; // already reported as missing
    try {
      await check();
    } catch (err) {
      if (err?.code === 'PLATFORM_UNAVAILABLE' || err?.code === 'NOT_CONNECTED') throw err;
      blockers.push({ field, message: err.message });
    }
  }
  return { blockers, warnings: [] };
}

/** The seller SKU, status and QC result live on the product's variations. */
function findVariation(json, sku) {
  const products = Array.isArray(json?.products) ? json.products : [];
  return products
    .flatMap((product) => (Array.isArray(product?.variations) ? product.variations : []))
    .find((variation) => String(variation?.sellerSku || '') === String(sku)) || null;
}

async function findExisting(sku, ctx) {
  const session = await getSession(ctx);
  const shopId = await getShopId(session);
  const { json } = await callPlatformJson(session, 'Jumia', 'GET', `${BASE}/catalog/products`, {
    query: { sellerSku: sku, shopId, size: 10 },
  });
  const variation = findVariation(json, sku);
  return variation ? { exists: true, id: variation.id || sku } : { exists: false };
}

async function fetchStatus(listing, ctx) {
  const session = await getSession(ctx);
  const remoteId = listing.remote?.id;
  if (!remoteId) throw listingError('INVALID_INPUT', 400, 'لم يتم نشر هذا الإعلان بعد');
  const sku = String(listing.sku || '').trim();
  const { json: feed } = await callPlatformJson(session, 'Jumia', 'GET', `${BASE}/feeds/${encodeURIComponent(remoteId)}`);
  const feedStatus = String(feed?.status || '').toUpperCase();
  const messages = [];
  if (feed?.errorMessage) messages.push(String(feed.errorMessage));
  (Array.isArray(feed?.feedItems) ? feed.feedItems : []).forEach((item) => {
    if (item?.errorMessage) messages.push(String(item.errorMessage));
    const errors = item?.errors || {};
    (errors.globalMessages || []).forEach((m) => messages.push(String(m)));
    [].concat(errors.businessClients || []).forEach((client) => (client?.messages || []).forEach((m) => messages.push(String(m))));
  });
  let variation = null;
  try {
    const shopId = await getShopId(session);
    const { json } = await callPlatformJson(session, 'Jumia', 'GET', `${BASE}/catalog/products`, {
      query: { sellerSku: sku, shopId, size: 10 },
    });
    variation = findVariation(json, sku);
  } catch (err) {
    if (feedStatus !== 'FAILED') messages.push(err?.message || 'تعذر جلب حالة المنتج من Jumia');
  }
  let status = 'IN_REVIEW';
  let approved = false;
  const failedItem = (Array.isArray(feed?.feedItems) ? feed.feedItems : [])
    .some((item) => String(item?.sellerSKU || sku) === sku && String(item?.status || '').toUpperCase() === 'FAILED');
  if (feedStatus === 'FAILED' || failedItem) {
    status = 'REJECTED';
  } else if (variation) {
    const client = (Array.isArray(variation.businessClients) ? variation.businessClients : [])
      .find((c) => String(c?.countryCode || '').toUpperCase() === 'EG') || null;
    const qcStatus = String(client?.qc?.status || '').toUpperCase();
    const productStatus = String(client?.status || '').toUpperCase();
    approved = qcStatus === 'APPROVED';
    if (client?.qc?.rejectionReason) messages.push(String(client.qc.rejectionReason));
    if (client?.qc?.rejectionComment) messages.push(String(client.qc.rejectionComment));
    if (qcStatus === 'REJECTED') status = 'REJECTED';
    else if (qcStatus === 'APPROVED' && productStatus === 'ACTIVE' && client?.visible === true) status = 'LIVE';
    else status = 'IN_REVIEW';
  }
  const uniqueMessages = [...new Set(messages)].slice(0, 20);
  return {
    status,
    remote: { id: String(remoteId), status: feedStatus || status, messages: uniqueMessages },
    approved,
  };
}

module.exports = {
  searchCategories,
  getFields,
  findExisting,
  validate,
  publish,
  fetchStatus,
  updateOffer,
  findCatalogEntry,
  buildJumiaAttributes,
  mapJumiaFields,
  clearJumiaCaches,
};
