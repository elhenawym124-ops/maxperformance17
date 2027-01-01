// Amazon SP-API Listings Items adapter.
const { openPlatformSession } = require('./marketplaceListingSession');
const {
  listingError,
  platformRejected,
  platformUnavailable,
  readJsonSafe,
  isRetryableStatus,
  callPlatformJson,
  roundPrice,
} = require('./marketplaceListingShared');
const { resolveDef, hasSelector, languageTag, wrapValue, schemaToFields } = require('./marketplaceListingAmazonSchema');
const { amazonHint } = require('./marketplaceListingAmazonHints');

const HOST = 'sellingpartnerapi-eu.amazon.com';
const BASE = `https://${HOST}`;
const schemaCache = new Map();

function clearAmazonCaches() {
  schemaCache.clear();
}

async function getSession(ctx) {
  if (ctx?.session) return ctx.session;
  ctx.session = await openPlatformSession(ctx.companyId, 'amazon', ctx.country, ctx.prisma);
  return ctx.session;
}

function sellerIdOf(session) {
  const sellerId = session?.creds?.sellingPartnerId;
  if (!sellerId) {
    throw listingError('SELLER_ID_MISSING', 422, 'معرّف البائع (sellingPartnerId) مطلوب لربط حساب أمازون');
  }
  return String(sellerId);
}

function marketplaceIdOf(session) {
  return session?.extra?.marketplaceId;
}

async function fetchSchema(session, ctx, productType) {
  const marketplaceId = marketplaceIdOf(session);
  const cacheKey = `${marketplaceId}|${productType}`;
  if (schemaCache.has(cacheKey)) return schemaCache.get(cacheKey);
  const res = await session.request('GET', `${BASE}/definitions/2020-09-01/productTypes/${encodeURIComponent(productType)}`, {
    query: { marketplaceIds: marketplaceId, requirements: 'LISTING', requirementsEnforced: 'ENFORCED' },
  });
  const json = await readJsonSafe(res);
  if (res.status === 404) throw listingError('INVALID_INPUT', 400, 'فئة المنتج غير موجودة في أمازون');
  if (!res.ok) {
    if (isRetryableStatus(res.status)) throw platformUnavailable();
    throw platformRejected(json?.errors?.[0]?.message || 'فئة المنتج غير مدعومة في أمازون');
  }
  const resource = json?.schema?.link?.resource;
  if (!resource) throw platformUnavailable('تعذر تحميل مخطط فئة أمازون');
  let schemaUrl;
  try {
    schemaUrl = new URL(resource);
  } catch {
    throw platformUnavailable('رابط مخطط فئة أمازون غير صالح');
  }
  if (schemaUrl.protocol !== 'https:' || !schemaUrl.hostname.toLowerCase().endsWith('.amazonaws.com')) {
    throw platformUnavailable('رابط مخطط فئة أمازون غير مسموح');
  }
  let schemaRes;
  try {
    schemaRes = await fetch(schemaUrl.toString(), { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000) });
  } catch {
    throw platformUnavailable();
  }
  if (!schemaRes.ok) throw platformUnavailable('تعذر تحميل مخطط فئة أمازون');
  const schema = await readJsonSafe(schemaRes);
  schemaCache.set(cacheKey, schema);
  return schema;
}

async function searchCategories({ companyId, country, query, prisma, session }) {
  const ctx = { companyId, country, prisma, session };
  const live = await getSession(ctx);
  const keyword = String(query || '').trim();
  const { json } = await callPlatformJson(live, 'Amazon', 'GET', `${BASE}/definitions/2020-09-01/productTypes`, {
    query: { marketplaceIds: marketplaceIdOf(live), ...(keyword ? { keywords: keyword } : {}) },
  });
  const list = Array.isArray(json?.productTypes) ? json.productTypes : [];
  // Amazon already matched the keywords; its names rarely contain the words that were searched.
  return list
    .map((item) => ({ code: item.name, name: item.displayName || item.name }))
    .filter((item) => item.code)
    .slice(0, 30);
}

async function getFields({ companyId, country, category, prisma, session }) {
  const code = String(category || '').trim();
  if (!code) throw listingError('INVALID_INPUT', 400, 'الفئة مطلوبة');
  const ctx = { companyId, country, prisma, session };
  const live = await getSession(ctx);
  const schema = await fetchSchema(live, ctx, code);
  return { category: code, fields: schemaToFields(schema) };
}

function buildAttributes(listing, session, schema, resolved) {
  const props = schema?.properties && typeof schema.properties === 'object' ? schema.properties : {};
  const selectors = { marketplaceId: marketplaceIdOf(session), languageTag: languageTag(schema, 'en') };
  const arabicTag = languageTag(schema, 'ar');
  const draft = listing.draft || {};
  const attributes = {};
  const put = (key, value) => {
    const def = resolveDef(schema, props[key]);
    if (!props[key] || value === undefined || value === null) return;
    attributes[key] = wrapValue(def, value, selectors);
  };

  const putText = (key, en, ar) => {
    const localized = arabicTag && hasSelector(props[key], 'language_tag') ? [].concat(ar || []) : [];
    put(key, [...[].concat(en || []), ...localized.map((value) => ({ value, language_tag: arabicTag }))]);
  };
  putText('item_name', draft.titleEn, draft.titleAr);
  put('brand', draft.brand);
  putText('product_description', draft.descriptionEn, draft.descriptionAr);
  if (Array.isArray(draft.bulletsEn) && draft.bulletsEn.length) putText('bullet_point', draft.bulletsEn, draft.bulletsAr);
  const images = Array.isArray(listing.images) ? listing.images : [];
  if (images.length) {
    const imageShape = (url) => (hasSelector(props.main_product_image_locator, 'media_location') ? { media_location: url } : { value: url });
    if (props.main_product_image_locator) {
      attributes.main_product_image_locator = wrapValue(resolveDef(schema, props.main_product_image_locator), imageShape(images[0]), selectors);
    }
    if (props.other_product_image_locator && images.length > 1) {
      put('other_product_image_locator', images.slice(1, 9).map(imageShape));
    }
  }
  const price = roundPrice(listing.pricing?.price ?? resolved?.price);
  if (props.purchasable_offer) {
    put('purchasable_offer', [{
      currency: listing.pricing?.currency || 'EGP',
      our_price: [{ schedule: [{ value_with_tax: price }] }],
    }]);
  } else if (props.standard_price) {
    put('standard_price', price);
  }
  if (props.fulfillment_availability) {
    put('fulfillment_availability', [{ fulfillment_channel_code: 'DEFAULT', quantity: resolved?.stock ?? 0 }]);
  }
  const barcode = resolved?.barcode;
  if (barcode && props.externally_assigned_product_identifier) {
    const barcodeType = { 12: 'upc', 13: 'ean' }[barcode.length] || 'gtin';
    put('externally_assigned_product_identifier', [{ type: barcodeType, value: barcode }]);
  } else if (!barcode && draft.barcodeExempt && props.supplier_declared_has_product_identifier_exemption) {
    put('supplier_declared_has_product_identifier_exemption', true);
  }
  const draftAttrs = draft.attributes && typeof draft.attributes === 'object' ? draft.attributes : {};
  Object.entries(draftAttrs).forEach(([key, value]) => {
    if (!props[key] || attributes[key] !== undefined) return;
    if (value === undefined || value === null || value === '') return;
    const unit = draftAttrs[`${key}_unit`];
    put(key, unit && typeof value !== 'object' ? { value, unit } : value);
  });
  return attributes;
}

function parseIssues(json) {
  const blockers = [];
  const warnings = [];
  (Array.isArray(json?.issues) ? json.issues : []).forEach((issue) => {
    const code = issue?.code;
    const hint = amazonHint(code);
    const baseMessage = issue?.message || (code !== undefined && code !== null ? String(code) : 'مشكلة من أمازون');
    const entry = {
      field: Array.isArray(issue?.attributeNames) && issue.attributeNames[0] ? issue.attributeNames[0] : (code || 'amazon'),
      code,
      message: hint ? `${baseMessage} — الحل: ${hint}` : baseMessage,
    };
    if (String(issue?.severity || '').toUpperCase() === 'ERROR') blockers.push(entry);
    else if (String(issue?.severity || '').toUpperCase() === 'WARNING') warnings.push(entry);
  });
  return { blockers, warnings };
}

async function submitListing(listing, ctx, mode) {
  const session = await getSession(ctx);
  const sellerId = sellerIdOf(session);
  const sku = String(listing.sku || '').trim();
  const draft = listing.draft || {};
  const productType = String(draft.category || '').trim();
  if (!sku) throw listingError('INVALID_INPUT', 400, 'رمز SKU مطلوب');
  if (!productType) throw listingError('INVALID_INPUT', 400, 'فئة المنتج مطلوبة');
  const schema = await fetchSchema(session, ctx, productType);
  const attributes = buildAttributes(listing, session, schema, ctx.resolved);
  const query = { marketplaceIds: marketplaceIdOf(session), includedData: 'issues' };
  if (mode) query.mode = mode;
  const { json } = await callPlatformJson(
    session,
    'Amazon',
    'PUT',
    `${BASE}/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${encodeURIComponent(sku)}`,
    {
      query,
      body: { productType, requirements: 'LISTING', attributes },
    },
  );
  return { session, json, sku };
}

async function findExisting(sku, ctx) {
  const session = await getSession(ctx);
  const sellerId = sellerIdOf(session);
  const res = await session.request('GET', `${BASE}/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${encodeURIComponent(sku)}`, {
    query: { marketplaceIds: marketplaceIdOf(session), includedData: 'summaries' },
  });
  const json = await readJsonSafe(res);
  if (res.status === 404) return { exists: false };
  if (res.ok) return { exists: true, id: json?.sku || sku };
  if (isRetryableStatus(res.status)) throw platformUnavailable();
  throw platformRejected(json?.errors?.[0]?.message || 'تعذر التحقق من وجود SKU في أمازون');
}

async function validate(listing, ctx) {
  const { json } = await submitListing(listing, ctx, 'VALIDATION_PREVIEW');
  const { blockers, warnings } = parseIssues(json);
  if (String(json?.status || '').toUpperCase() === 'INVALID' && blockers.length === 0) {
    blockers.push({ field: 'amazon', message: 'أمازون رفضت صحة بيانات الإعلان' });
  }
  return { blockers, warnings };
}

async function publish(listing, ctx) {
  const { json, sku } = await submitListing(listing, ctx, undefined);
  const { blockers, warnings } = parseIssues(json);
  if (String(json?.status || '').toUpperCase() === 'INVALID' || blockers.length > 0) {
    const messages = blockers.map((b) => b.message);
    throw platformRejected(messages[0] || 'أمازون رفضت الإعلان', {
      remote: { id: json?.submissionId || sku, status: 'REJECTED', messages },
      errors: blockers,
    });
  }
  const status = json?.status || 'ACCEPTED';
  return {
    status: 'IN_REVIEW',
    remote: {
      id: json?.submissionId || sku,
      status,
      messages: warnings.map((w) => w.message),
    },
    warnings,
  };
}

async function updateOffer(listing, ctx, { price, stock } = {}) {
  const session = await getSession(ctx);
  const sellerId = sellerIdOf(session);
  const sku = String(listing.sku || '').trim();
  const draft = listing.draft || {};
  const productType = String(draft.category || '').trim();
  if (!sku) throw listingError('INVALID_INPUT', 400, 'رمز SKU مطلوب');
  if (!productType) throw listingError('INVALID_INPUT', 400, 'فئة المنتج مطلوبة');
  const schema = await fetchSchema(session, ctx, productType);
  const props = schema?.properties && typeof schema.properties === 'object' ? schema.properties : {};
  const selectors = { marketplaceId: marketplaceIdOf(session), languageTag: languageTag(schema, 'en') };
  const patches = [];
  if (stock !== undefined && stock !== null) {
    const quantity = Math.max(0, Math.floor(Number(stock) || 0));
    const raw = [{ fulfillment_channel_code: 'DEFAULT', quantity }];
    const value = props.fulfillment_availability
      ? wrapValue(resolveDef(schema, props.fulfillment_availability), raw, selectors)
      : raw;
    patches.push({ op: 'replace', path: '/attributes/fulfillment_availability', value });
  }
  if (price !== undefined && price !== null) {
    const amount = roundPrice(price);
    const raw = [{
      currency: listing.pricing?.currency || 'EGP',
      our_price: [{ schedule: [{ value_with_tax: amount }] }],
    }];
    if (props.purchasable_offer) {
      const value = wrapValue(resolveDef(schema, props.purchasable_offer), raw, selectors);
      patches.push({ op: 'replace', path: '/attributes/purchasable_offer', value });
    } else if (props.standard_price) {
      const value = wrapValue(resolveDef(schema, props.standard_price), amount, selectors);
      patches.push({ op: 'replace', path: '/attributes/standard_price', value });
    } else {
      patches.push({ op: 'replace', path: '/attributes/purchasable_offer', value: raw });
    }
  }
  const { json } = await callPlatformJson(
    session,
    'Amazon',
    'PATCH',
    `${BASE}/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${encodeURIComponent(sku)}`,
    {
      query: { marketplaceIds: marketplaceIdOf(session), includedData: 'issues' },
      body: { productType, patches },
    },
  );
  const { blockers, warnings } = parseIssues(json);
  const status = String(json?.status || '').toUpperCase();
  if (status !== 'ACCEPTED' || blockers.length > 0) {
    const messages = blockers.map((item) => item.message);
    throw platformRejected(messages[0] || `أمازون لم تقبل تحديث العرض (${status || 'UNKNOWN'})`, {
      errors: blockers,
    });
  }
  return { warnings };
}

async function fetchStatus(listing, ctx) {
  const session = await getSession(ctx);
  const sellerId = sellerIdOf(session);
  const sku = String(listing.sku || '').trim();
  const res = await session.request('GET', `${BASE}/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${encodeURIComponent(sku)}`, {
    query: { marketplaceIds: marketplaceIdOf(session), includedData: 'summaries,issues' },
  });
  if (res.status === 404) {
    return {
      status: 'FAILED',
      remote: { id: listing.remote?.id || sku, status: 'NOT_FOUND', messages: ['الإعلان غير موجود في أمازون'] },
      approved: false,
    };
  }
  const json = await readJsonSafe(res);
  if (!res.ok) {
    if (isRetryableStatus(res.status)) throw platformUnavailable();
    throw platformRejected(json?.errors?.[0]?.message || 'تعذر جلب حالة الإعلان من أمازون');
  }
  const { blockers, warnings } = parseIssues(json);
  const summaries = Array.isArray(json?.summaries) ? json.summaries : [];
  const summary = summaries.find((s) => s?.marketplaceId === marketplaceIdOf(session)) || summaries[0] || {};
  const statuses = Array.isArray(summary.status) ? summary.status.map((s) => String(s).toUpperCase()) : [];
  let status = 'IN_REVIEW';
  if (blockers.length > 0) status = 'REJECTED';
  else if (statuses.includes('BUYABLE')) status = 'LIVE';
  const messages = [...blockers, ...warnings].map((item) => item.message);
  const approved = blockers.length === 0 && (statuses.includes('DISCOVERABLE') || statuses.includes('BUYABLE'));
  return {
    status,
    remote: {
      id: listing.remote?.id || json?.sku || sku,
      status: statuses.join(',') || summary.status || 'UNKNOWN',
      messages,
    },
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
  // exported for unit tests
  wrapValue,
  buildAttributes,
  parseIssues,
  schemaToFields,
  clearAmazonCaches,
};
