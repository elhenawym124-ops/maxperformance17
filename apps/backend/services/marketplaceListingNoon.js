// noon Seller Lab Content + Pricing + Stock adapter.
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
  COUNTRY_CODES,
} = require('./marketplaceListingShared');
const { filterAttributeFields, sortRequiredFirst } = require('./marketplaceListingRules');

const BASE = 'https://noon-api-gateway.noon.partners';
const SERVICE_CODES = new Set(['product_title', 'long_description', 'feature_bullet', 'brand', 'images', 'price', 'stock', 'barcode', 'sku', 'seller_sku', 'partner_sku']);

async function getSession(ctx) {
  if (ctx?.session) return ctx.session;
  ctx.session = await openPlatformSession(ctx.companyId, 'noon', ctx.country, ctx.prisma);
  return ctx.session;
}

function mapAttributeType(type) {
  const map = {
    ATTRIBUTE_TYPE_TEXT: 'text',
    ATTRIBUTE_TYPE_NUMERIC: 'number',
    ATTRIBUTE_TYPE_SELECT: 'select',
    ATTRIBUTE_TYPE_METRIC: 'metric',
    ATTRIBUTE_TYPE_BOOL: 'boolean',
    ATTRIBUTE_TYPE_DATETIME: 'datetime',
    ATTRIBUTE_TYPE_FILE: 'file',
    ATTRIBUTE_TYPE_JSONDICT: 'json',
  };
  return map[String(type || '').toUpperCase()] || 'text';
}

function labelOf(code) {
  return String(code || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function mapFields(rawAttributes) {
  const fields = (Array.isArray(rawAttributes) ? rawAttributes : [])
    .filter((attr) => attr?.attribute_code && !SERVICE_CODES.has(String(attr.attribute_code).toLowerCase()))
    .map((attr) => {
      const options = Array.isArray(attr.attribute_options) ? attr.attribute_options.map(String) : [];
      const field = {
        key: attr.attribute_code,
        label: labelOf(attr.attribute_code),
        type: mapAttributeType(attr.attribute_type),
        required: Boolean(attr.is_mandatory),
        localizable: Boolean(attr.is_localizable),
        multiple: Boolean(attr.is_multivalued),
      };
      if (options.length) {
        field.options = options;
      }
      const units = Array.isArray(attr.attribute_metric_units) ? attr.attribute_metric_units.map(String) : [];
      if (units.length) field.unitOptions = units;
      if (attr.max_characters) field.maxLength = attr.max_characters;
      return field;
    });
  return sortRequiredFirst(filterAttributeFields(fields));
}

async function loadCategoryAttributes(session, category) {
  const { json } = await callPlatformJson(session, 'Noon', 'POST', `${BASE}/content/v1/categories/attributes/list`, {
    body: { category_code: category },
  });
  return Array.isArray(json?.attributes) ? json.attributes : [];
}

async function searchCategories({ companyId, country, query, prisma, session }) {
  const ctx = { companyId, country, prisma, session };
  const live = await getSession(ctx);
  const { json } = await callPlatformJson(live, 'Noon', 'POST', `${BASE}/content/v1/categories/list`, { body: {} });
  const list = Array.isArray(json?.categories) ? json.categories : [];
  return rankByWords(list.map((code) => ({ code, name: code })), query, (item) => item.name).slice(0, 30);
}

async function getFields({ companyId, country, category, prisma, session }) {
  const code = String(category || '').trim();
  if (!code) throw listingError('INVALID_INPUT', 400, 'الفئة مطلوبة');
  const live = await getSession({ companyId, country, prisma, session });
  const raw = await loadCategoryAttributes(live, code);
  return { category: code, fields: mapFields(raw) };
}

function pushValues(target, code, entries) {
  if (!entries || entries.length === 0) return;
  target[code] = { values: entries };
}

function localizableEntries(attr, value) {
  const localizable = Boolean(attr.is_localizable);
  const multivalued = Boolean(attr.is_multivalued);
  const entries = [];
  const add = (raw, language) => {
    const list = Array.isArray(raw) ? raw : [raw];
    let sort = 1;
    list.forEach((item) => {
      if (item === undefined || item === null || String(item).trim() === '') return;
      const entry = { value: item };
      if (localizable) entry.language = language;
      if (multivalued) entry.sort = sort;
      sort += 1;
      entries.push(entry);
    });
  };
  if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
    if (value.en !== undefined) add(value.en, 'LANGUAGE_EN');
    if (value.ar !== undefined) add(value.ar, 'LANGUAGE_AR');
  } else {
    add(value, 'LANGUAGE_EN');
  }
  return entries;
}

function buildAttributes(listing, rawAttributes) {
  const rawMap = new Map();
  rawAttributes.forEach((attr) => rawMap.set(String(attr.attribute_code), attr));
  const draft = listing.draft || {};
  const attributes = {};
  const buildSimple = (code, en, ar) => {
    const attr = rawMap.get(code);
    if (!attr) return;
    const entries = [];
    const localizable = Boolean(attr.is_localizable);
    const addOne = (value, language) => {
      if (value === undefined || value === null || String(value).trim() === '') return;
      const entry = { value };
      if (localizable) entry.language = language;
      entries.push(entry);
    };
    if (Array.isArray(en)) {
      const multivalued = Boolean(attr.is_multivalued);
      const useList = multivalued ? en : [en.join('\n')];
      useList.forEach((item, idx) => {
        if (item === undefined || item === null || String(item).trim() === '') return;
        const entry = { value: item };
        if (localizable) entry.language = 'LANGUAGE_EN';
        if (multivalued) entry.sort = idx + 1;
        entries.push(entry);
      });
    } else {
      addOne(en, 'LANGUAGE_EN');
    }
    if (localizable && ar !== undefined) {
      if (Array.isArray(ar)) {
        const multivalued = Boolean(attr.is_multivalued);
        const useList = multivalued ? ar : [ar.join('\n')];
        useList.forEach((item, idx) => {
          if (item === undefined || item === null || String(item).trim() === '') return;
          const entry = { value: item, language: 'LANGUAGE_AR' };
          if (multivalued) entry.sort = idx + 1;
          entries.push(entry);
        });
      } else {
        addOne(ar, 'LANGUAGE_AR');
      }
    }
    pushValues(attributes, code, entries);
  };

  buildSimple('product_title', draft.titleEn, draft.titleAr);
  buildSimple('long_description', draft.descriptionEn, draft.descriptionAr);
  buildSimple('feature_bullet', draft.bulletsEn, draft.bulletsAr);

  const draftAttrs = draft.attributes && typeof draft.attributes === 'object' ? draft.attributes : {};
  for (const [code, attr] of rawMap.entries()) {
    if (SERVICE_CODES.has(code.toLowerCase())) continue;
    if (draftAttrs[code] === undefined) continue;
    const rawValue = draftAttrs[code];
    if (attr.attribute_type === 'ATTRIBUTE_TYPE_METRIC') {
      let metricValue = rawValue;
      let unit = draftAttrs[`${code}_unit`];
      if (rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue)) {
        if (rawValue.value !== undefined) metricValue = rawValue.value;
        if (rawValue.unit !== undefined) unit = rawValue.unit;
      }
      const numeric = Number(metricValue);
      if (Number.isFinite(numeric)) {
        const entries = [{ value: numeric }];
        if (attr.is_localizable) entries[0].language = 'LANGUAGE_EN';
        pushValues(attributes, code, entries);
      }
      if (unit !== undefined && unit !== null && String(unit).trim() !== '') {
        const unitEntry = { value: String(unit) };
        if (attr.is_localizable) unitEntry.language = 'LANGUAGE_EN';
        pushValues(attributes, `${code}_unit`, [unitEntry]);
      }
      continue;
    }
    pushValues(attributes, code, localizableEntries(attr, rawValue));
  }
  return attributes;
}

function statusOkItem(item, step) {
  const status = item?.status;
  if (!status || typeof status !== 'object') return;
  if (Number(status.status_id) !== 0) {
    throw platformRejected(`رفضت منصة Noon الخطوة (${step}): ${status.message || status.status_code || status.status_id}`, {
      step,
      platformStatus: status,
    });
  }
}

function stepError(err, step, remoteId) {
  const out = err && err.code ? err : platformRejected(err?.message || 'فشل نشر الإعلان على Noon');
  out.step = step;
  const messages = Array.isArray(err?.remote?.messages) ? err.remote.messages : [];
  out.remote = { id: remoteId || null, status: 'FAILED', messages: [...messages, `فشل خطوة ${step}: ${out.message}`] };
  return out;
}

async function upsertPrice(session, { sku, countryCode, price }) {
  const { json } = await callPlatformJson(session, 'Noon', 'POST', `${BASE}/pricing/v1/pricing/upsert`, {
    body: {
      items: [{ partner_sku: sku, country_code: countryCode, price, is_active: true }],
    },
  });
  statusOkItem(Array.isArray(json?.items) ? json.items[0] : null, 'pricing');
}

async function resolveWarehouse(session, draft) {
  const preset = draft?.warehouseCode ? String(draft.warehouseCode).trim() : '';
  if (preset) return { warehouseCode: preset, reason: null };
  try {
    const { json } = await callPlatformJson(session, 'Noon', 'POST', `${BASE}/warehouse-platform/v1/warehouses/list`, { body: {} });
    const warehouses = (Array.isArray(json?.warehouses) ? json.warehouses : []).filter((w) => w && w.is_active !== false);
    if (warehouses.length === 1) {
      const code = String(warehouses[0].warehouse_code || '').trim();
      return { warehouseCode: code, reason: code ? null : 'none' };
    }
    return { warehouseCode: '', reason: warehouses.length === 0 ? 'none' : 'multiple' };
  } catch {
    return { warehouseCode: '', reason: 'error' };
  }
}

async function updateStock(session, { warehouseCode, sku, stock }) {
  const { json } = await callPlatformJson(session, 'Noon', 'POST', `${BASE}/stock/v1/stock-update`, {
    body: { items: [{ warehouse_code: warehouseCode, partner_sku: sku, qty: stock }] },
  });
  statusOkItem(Array.isArray(json?.items) ? json.items[0] : null, 'stock');
}

async function publish(listing, ctx) {
  const session = await getSession(ctx);
  const draft = listing.draft || {};
  const sku = String(listing.sku || '').trim();
  const category = String(draft.category || '').trim();
  if (!sku) throw listingError('INVALID_INPUT', 400, 'رمز SKU مطلوب');
  if (!category) throw listingError('INVALID_INPUT', 400, 'الفئة مطلوبة');
  const resolved = ctx.resolved || {};
  const price = roundPrice(listing.pricing?.price ?? resolved.price);
  const stock = Number.isFinite(Number(resolved.stock)) ? Math.max(0, Math.floor(Number(resolved.stock))) : 0;
  const countryCode = COUNTRY_CODES[listing.country] || 'eg';
  const warnings = [];
  const messages = [];
  let remoteId = listing.remote?.id || null;

  const rawAttributes = await loadCategoryAttributes(session, category).catch((err) => {
    throw stepError(err, 'category', remoteId);
  });
  const attributes = buildAttributes(listing, rawAttributes);
  const images = (Array.isArray(listing.images) ? listing.images : []).map((url, idx) => ({ url, sort: idx + 1 }));

  try {
    const { json } = await callPlatformJson(session, 'Noon', 'POST', `${BASE}/content/v1/product/upsert`, {
      body: {
        skus: [{ partner_sku: sku }],
        brand: draft.brand,
        category,
        images,
        attributes,
      },
    });
    const statusId = Number(json?.status?.status_id);
    if (statusId !== 0 && statusId !== 3) {
      throw platformRejected(json?.status?.message || 'رفضت منصة Noon حفظ المنتج');
    }
    if (json?.sku_parent) remoteId = String(json.sku_parent);
    if (statusId === 3) messages.push(json?.status?.message || 'تم حفظ المحتوى مع ملاحظات');
    if (!remoteId) throw platformRejected('لم تُرجع منصة Noon معرّف المنتج (sku_parent)');
  } catch (err) {
    throw stepError(err, 'product', remoteId);
  }

  if (resolved.barcode) {
    try {
      const { json } = await callPlatformJson(session, 'Noon', 'POST', `${BASE}/catplat/v1/barcode/map`, {
        body: { items: [{ barcode: resolved.barcode, partner_sku: sku }] },
      });
      statusOkItem(Array.isArray(json?.items) ? json.items[0] : null, 'barcode');
    } catch (err) {
      throw stepError(err, 'barcode', remoteId);
    }
  }

  try {
    await upsertPrice(session, { sku, countryCode, price });
  } catch (err) {
    throw stepError(err, 'pricing', remoteId);
  }

  const warehouse = await resolveWarehouse(session, draft);
  const warehouseCode = warehouse.warehouseCode;
  if (!warehouseCode) {
    if (warehouse.reason === 'error') {
      warnings.push({ field: 'warehouseCode', message: 'تعذر جلب مستودعات Noon، تم تخطي تحديث المخزون' });
    } else if (warehouse.reason === 'multiple') {
      warnings.push({ field: 'warehouseCode', message: 'يوجد أكثر من مستودع في Noon، اختر مستودعًا لتحديث المخزون' });
    } else {
      warnings.push({ field: 'warehouseCode', message: 'لا يوجد مستودع فعّال في Noon، تم تخطي تحديث المخزون' });
    }
  }
  if (warehouseCode) {
    try {
      await updateStock(session, { warehouseCode, sku, stock });
    } catch (err) {
      throw stepError(err, 'stock', remoteId);
    }
  }

  return {
    status: 'IN_REVIEW',
    remote: { id: remoteId, status: 'IN_REVIEW', messages },
    warnings,
  };
}

async function updateOffer(listing, ctx, { price, stock } = {}) {
  const session = await getSession(ctx);
  const draft = listing.draft || {};
  const sku = String(listing.sku || '').trim();
  if (!sku) throw listingError('INVALID_INPUT', 400, 'رمز SKU مطلوب');
  const countryCode = COUNTRY_CODES[listing.country] || 'eg';
  const remoteId = listing.remote?.id || null;
  const warnings = [];
  const hasPrice = price !== undefined && price !== null;
  const hasStock = stock !== undefined && stock !== null;
  // Resolve the warehouse first so a missing one changes nothing on noon.
  const warehouse = hasStock ? await resolveWarehouse(session, draft) : null;
  if (hasStock && !warehouse.warehouseCode) {
    if (warehouse.reason === 'error') throw platformUnavailable('تعذر جلب مستودعات Noon، أعد المحاولة بعد قليل');
    throw listingError('WAREHOUSE_REQUIRED', 422, 'حدد مستودع Noon أولًا لتحديث المخزون');
  }
  if (hasPrice) {
    try {
      await upsertPrice(session, { sku, countryCode, price: roundPrice(price) });
    } catch (err) {
      throw stepError(err, 'pricing', remoteId);
    }
  }
  if (hasStock) {
    const suffix = hasPrice ? ' — تم تحديث السعر بالفعل في Noon' : '';
    try {
      await updateStock(session, {
        warehouseCode: warehouse.warehouseCode,
        sku,
        stock: Math.max(0, Math.floor(Number(stock) || 0)),
      });
    } catch (err) {
      const out = stepError(err, 'stock', remoteId);
      if (hasPrice) out.message = `${out.message}${suffix}`;
      throw out;
    }
  }
  return { warnings };
}

async function validate(listing) {
  // noon reviews English and Arabic content separately, so a missing language never goes live.
  const draft = listing.draft || {};
  const warnings = [];
  if (!draft.titleAr) warnings.push({ field: 'titleAr', message: 'نون تراجع المحتوى العربي منفصلًا: أضف العنوان العربي' });
  if (!draft.descriptionAr) warnings.push({ field: 'descriptionAr', message: 'نون تراجع المحتوى العربي منفصلًا: أضف الوصف العربي' });
  return { blockers: [], warnings };
}

async function findExisting(sku, ctx) {
  const session = await getSession(ctx);
  const res = await session.request('GET', `${BASE}/offer/v1/product/${encodeURIComponent(sku)}`);
  const json = await readJsonSafe(res);
  if (res.status === 404) return { exists: false };
  if (res.ok) return { exists: Boolean(json?.sku), id: json?.sku || null };
  if (isRetryableStatus(res.status)) throw platformUnavailable();
  throw platformRejected(json?.message || 'تعذر التحقق من وجود SKU في Noon');
}

async function fetchStatus(listing, ctx) {
  const session = await getSession(ctx);
  const remoteId = listing.remote?.id;
  if (!remoteId) throw listingError('INVALID_INPUT', 400, 'لم يتم نشر هذا الإعلان بعد');
  const sku = String(listing.sku || '').trim();
  const { json: content } = await callPlatformJson(session, 'Noon', 'POST', `${BASE}/content/v1/product/content/get`, {
    body: { sku_parent: remoteId },
  });
  let offersJson = {};
  try {
    const res = await session.request('GET', `${BASE}/offer/v1/product/${encodeURIComponent(sku)}`);
    offersJson = await readJsonSafe(res);
  } catch {
    offersJson = {};
  }
  const statuses = Array.isArray(content?.statuses) ? content.statuses : [];
  const messages = [];
  let rejected = false;
  statuses.forEach((entry) => {
    const qc = String(entry?.qc?.status || '').toUpperCase();
    if (qc === 'QC_STATUS_REJECTED') {
      rejected = true;
      (entry.qc.rejection_reasons || []).forEach((reason) => messages.push(String(reason)));
      if (entry.qc.comment) messages.push(String(entry.qc.comment));
    }
    const contentInfo = entry?.content || {};
    (contentInfo.missing_attributes || []).forEach((attr) => messages.push(`حقل مطلوب: ${attr}`));
    (contentInfo.invalid_attributes || []).forEach((attr) => messages.push(`حقل غير صالح: ${attr}`));
    (entry?.errors || []).forEach((err) => messages.push(err?.message || err?.code || 'خطأ من Noon'));
  });
  const offers = Array.isArray(offersJson?.offers) ? offersJson.offers : [];
  offers.forEach((offer) => {
    (offer?.offer_issues || []).forEach((issue) => messages.push(issue?.description || issue?.reason || 'مشكلة في العرض'));
  });
  const liveOffer = offers.some((offer) => offer?.live_status === true
    && String(offer?.country_code || '').toLowerCase() === COUNTRY_CODES[listing.country]);
  let status = 'IN_REVIEW';
  if (rejected) status = 'REJECTED';
  else if (liveOffer) status = 'LIVE';
  const uniqueMessages = [...new Set(messages)].slice(0, 20);
  const approved = !rejected && statuses.length > 0
    && statuses.every((entry) => String(entry?.qc?.status || '').toUpperCase() === 'QC_STATUS_APPROVED');
  return {
    status,
    remote: { id: remoteId, status: status === 'LIVE' ? 'LIVE' : status, messages: uniqueMessages },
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
  buildAttributes,
  mapFields,
};
