// Orchestration service for marketplace channel listings.
const storage = require('./marketplaceListingStorage');
const rules = require('./marketplaceListingRules');
const {
  loadProductContext,
  resolveImages,
  productDisplayName,
  listProducts,
} = require('./marketplaceListingContext');
const { pickDraftFields } = require('./marketplaceListingDraft');
const { openPlatformSession } = require('./marketplaceListingSession');
const {
  listingError,
  invalidInput,
  assertPlatformCountry,
  platformUnavailable,
} = require('./marketplaceListingShared');

const ADAPTERS = {
  amazon: require('./marketplaceListingAmazon'),
  noon: require('./marketplaceListingNoon'),
  jumia: require('./marketplaceListingJumia'),
};

const MAX_OPTIONS = 60;
const PUBLISHING_STALE_MS = 5 * 60 * 1000;

function draftChanged() {
  return listingError('DRAFT_CHANGED', 409, 'تم تعديل المسودة بعد القراءة. أعد تحميل الإعلان وحاول مرة أخرى');
}

function listingNotFound() {
  return listingError('LISTING_NOT_FOUND', 404, 'الإعلان غير موجود');
}

function nowIso() {
  return new Date().toISOString();
}

function assertNotPublishing(listing) {
  if (listing?.status === 'PUBLISHING' && !isStalePublishing(listing)) {
    throw listingError('PUBLISH_IN_PROGRESS', 409, 'الإعلان قيد النشر حاليًا');
  }
}

function isStalePublishing(listing) {
  const time = Date.parse(listing?.publishingStartedAt || listing?.updatedAt || '');
  if (!Number.isFinite(time)) return true;
  return Date.now() - time > PUBLISHING_STALE_MS;
}

function mergeWarnings(existing, extra) {
  const out = Array.isArray(existing) ? [...existing] : [];
  const seen = new Set(out.map((item) => `${item.field}|${item.message}`));
  (Array.isArray(extra) ? extra : []).forEach((item) => {
    if (!item) return;
    const key = `${item.field}|${item.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  });
  return out;
}

async function loadFields(listing, ctx, { bestEffort = false } = {}) {
  const category = String(listing?.draft?.category || '').trim();
  if (!category) return [];
  const adapter = ADAPTERS[listing.platform];
  try {
    const result = await adapter.getFields({
      companyId: ctx.companyId,
      country: ctx.country,
      category,
      prisma: ctx.prisma,
      session: ctx.session,
    });
    return Array.isArray(result?.fields) ? result.fields : [];
  } catch (err) {
    if (bestEffort && ['NOT_CONNECTED', 'PLATFORM_UNAVAILABLE'].includes(err?.code)) return [];
    throw err;
  }
}

async function compileListing({ listing, ctx, fields }) {
  const images = resolveImages(ctx.product, ctx.variant).filter(rules.isValidPublicHttpsImage);
  const result = rules.validateListing({
    listing,
    product: ctx.product,
    variant: ctx.variant,
    images,
    fields,
    platform: listing.platform,
    country: listing.country,
    storeCurrency: ctx.storeCurrency,
    hasVariants: ctx.hasVariants,
  });
  listing.images = images;
  listing.blockers = result.blockers;
  listing.warnings = result.warnings;
  listing.pricing = result.pricing;
  ctx.resolved = result.resolved;
  return result;
}

async function listListings(companyId, filters = {}, prisma) {
  return storage.listListingRows(companyId, filters, prisma);
}

async function getListing(companyId, id, prisma) {
  const row = await storage.getListingRow(companyId, id, prisma);
  if (!row) throw listingNotFound();
  return storage.parseListingRow(row);
}

async function deleteListing(companyId, id, prisma) {
  const row = await storage.getListingRow(companyId, id, prisma);
  if (!row) throw listingNotFound();
  const listing = storage.parseListingRow(row);
  if (listing.remote || listing.publishedAt) {
    throw listingError('INVALID_INPUT', 400, 'لا يمكن حذف إعلان تم نشره على المنصة');
  }
  const removed = await storage.deleteListingRow(companyId, id, prisma);
  if (!removed) throw listingNotFound();
  return { deleted: true };
}

async function saveDraft(companyId, body = {}, prisma) {
  const { platform, country } = assertPlatformCountry(body.platform, body.country);
  const productId = String(body.productId || '').trim();
  const variantId = body.variantId ? String(body.variantId).trim() : null;
  if (!productId) throw invalidInput('productId مطلوب');
  const ctx = { companyId, platform, country, prisma, productId, variantId };
  Object.assign(ctx, await loadProductContext(companyId, productId, variantId, prisma));

  const itemKey = storage.buildItemKey(platform, country, productId, variantId || '');
  const row = await storage.findListingRowByKey(companyId, itemKey, prisma);
  const existing = row ? storage.parseListingRow(row) : null;
  assertNotPublishing(existing);

  const draft = existing?.draft && typeof existing.draft === 'object' ? { ...existing.draft } : {};
  draft.platform = platform;
  draft.country = country;
  draft.productId = productId;
  if (variantId) draft.variantId = variantId;
  else delete draft.variantId;
  Object.assign(draft, pickDraftFields(body));

  const sku = String((ctx.variant ? ctx.variant.sku : ctx.product?.sku) || '').trim();
  const listing = {
    ...(existing || {}),
    platform,
    country,
    productId,
    variantId,
    productName: productDisplayName(ctx.product, ctx.variant),
    sku,
    status: 'DRAFT',
    draft,
    images: existing?.images || [],
    blockers: existing?.blockers || [],
    warnings: existing?.warnings || [],
    pricing: existing?.pricing || null,
    remote: existing?.remote || null,
    publishedAt: existing?.publishedAt || null,
    updatedAt: nowIso(),
  };
  delete listing.publishingStartedAt;

  const fields = await loadFields(listing, ctx, { bestEffort: true });
  await compileListing({ listing, ctx, fields });

  if (row) {
    listing.id = row.id;
    const count = await storage.saveListingConditional(companyId, itemKey, row.payloadJson, listing, prisma);
    if (count === 0) throw draftChanged();
    return listing;
  }
  try {
    const created = await storage.createListingRow(companyId, itemKey, listing, prisma);
    listing.id = created.id;
    return listing;
  } catch (err) {
    if (err?.code === 'P2002') throw draftChanged();
    throw err;
  }
}

async function validateListingById(companyId, id, prisma) {
  const row = await storage.getListingRow(companyId, id, prisma);
  if (!row) throw listingNotFound();
  const listing = storage.parseListingRow(row);
  assertNotPublishing(listing);
  const { platform, country } = assertPlatformCountry(listing.platform, listing.country);
  const adapter = ADAPTERS[platform];
  const ctx = { companyId, platform, country, prisma };
  Object.assign(ctx, await loadProductContext(companyId, listing.productId, listing.variantId, prisma));
  ctx.session = await openPlatformSession(companyId, platform, country, prisma);

  const fields = await loadFields(listing, ctx);
  await compileListing({ listing, ctx, fields });
  const adapterResult = await adapter.validate(listing, ctx);
  listing.blockers = mergeWarnings(listing.blockers, adapterResult?.blockers);
  listing.warnings = mergeWarnings(listing.warnings, adapterResult?.warnings);
  listing.status = listing.blockers.length ? 'DRAFT' : 'READY';
  listing.updatedAt = nowIso();
  const count = await storage.saveListingConditional(companyId, storage.buildItemKey(listing.platform, listing.country, listing.productId, listing.variantId || ''), row.payloadJson, listing, prisma);
  if (count === 0) throw draftChanged();
  return listing;
}

async function publishListing(companyId, id, { draftUpdatedAt, price } = {}, prisma) {
  const row = await storage.getListingRow(companyId, id, prisma);
  if (!row) throw listingNotFound();
  const listing = storage.parseListingRow(row);
  if (!draftUpdatedAt || draftUpdatedAt !== listing.updatedAt) throw draftChanged();
  assertNotPublishing(listing);
  const { platform, country } = assertPlatformCountry(listing.platform, listing.country);
  const adapter = ADAPTERS[platform];
  const itemKey = storage.buildItemKey(platform, country, listing.productId, listing.variantId || '');
  const ctx = { companyId, platform, country, prisma };
  Object.assign(ctx, await loadProductContext(companyId, listing.productId, listing.variantId, prisma));
  ctx.session = await openPlatformSession(companyId, platform, country, prisma);

  const fields = await loadFields(listing, ctx);
  await compileListing({ listing, ctx, fields });
  // The price can come from the product itself, so it may have moved since the merchant approved it.
  if (Number(price) !== Number(listing.pricing?.price)) {
    throw listingError('DRAFT_CHANGED', 409, `سعر النشر الحالي ${listing.pricing?.price} ${listing.pricing?.currency} يختلف عن السعر الموافق عليه`);
  }
  const adapterResult = await adapter.validate(listing, ctx);
  listing.blockers = mergeWarnings(listing.blockers, adapterResult?.blockers);
  listing.warnings = mergeWarnings(listing.warnings, adapterResult?.warnings);
  if (listing.blockers.length) {
    await storage.saveListingConditional(companyId, itemKey, row.payloadJson, listing, prisma);
    throw listingError('HAS_BLOCKERS', 422, 'يوجد أخطاء تمنع نشر الإعلان', { errors: listing.blockers });
  }

  // Once our own attempt started, the SKU may already be ours there even if the answer was lost.
  const firstPublish = listing.attemptedSku !== listing.sku;
  if (firstPublish) {
    const existingRemote = await adapter.findExisting(listing.sku, ctx);
    if (existingRemote?.exists) {
      throw listingError('SKU_EXISTS', 409, 'رمز SKU موجود بالفعل على المنصة ولم يتم نشره من MaxP');
    }
  }

  const publishing = { ...listing, status: 'PUBLISHING', attemptedSku: listing.sku, publishingStartedAt: nowIso() };
  const locked = await storage.saveListingConditional(companyId, itemKey, row.payloadJson, publishing, prisma);
  if (locked === 0) {
    const latestRow = await storage.getListingRow(companyId, id, prisma);
    const latest = latestRow ? storage.parseListingRow(latestRow) : null;
    if (latest?.status === 'PUBLISHING') {
      throw listingError('PUBLISH_IN_PROGRESS', 409, 'الإعلان قيد النشر حاليًا');
    }
    throw draftChanged();
  }
  const publishingRaw = JSON.stringify(publishing);

  let outcome;
  try {
    outcome = await adapter.publish(publishing, ctx);
  } catch (err) {
    const failure = err && err.code ? err : platformUnavailable(err?.message);
    const remote = failure.remote || publishing.remote || null;
    const next = {
      ...publishing,
      status: failure.code === 'PLATFORM_REJECTED' ? 'REJECTED' : 'FAILED',
      remote,
      updatedAt: nowIso(),
    };
    delete next.publishingStartedAt;
    try {
      await storage.saveListingConditional(companyId, itemKey, publishingRaw, next, prisma);
    } catch (saveErr) {
      console.error('[marketplace-listing] publish failure save failed', listing.id, saveErr?.message);
    }
    throw failure;
  }

  const next = {
    ...publishing,
    status: outcome?.status || 'IN_REVIEW',
    remote: outcome?.remote || { id: null, status: 'UNKNOWN', messages: [] },
    warnings: mergeWarnings(publishing.warnings, outcome?.warnings),
    publishedAt: publishing.publishedAt || nowIso(),
    updatedAt: nowIso(),
  };
  delete next.publishingStartedAt;
  try {
    const saved = await storage.saveListingConditional(companyId, itemKey, publishingRaw, next, prisma);
    if (saved === 0) {
      console.error('[marketplace-listing] publish outcome not saved (concurrent change)', listing.id);
    }
  } catch (saveErr) {
    console.error('[marketplace-listing] publish outcome save failed', listing.id, saveErr?.message);
  }
  return next;
}

async function refreshListing(companyId, id, prisma) {
  const row = await storage.getListingRow(companyId, id, prisma);
  if (!row) throw listingNotFound();
  const listing = storage.parseListingRow(row);
  assertNotPublishing(listing);
  if (!listing.remote?.id) throw invalidInput('لم يتم نشر هذا الإعلان بعد');
  const { platform, country } = assertPlatformCountry(listing.platform, listing.country);
  const adapter = ADAPTERS[platform];
  const ctx = { companyId, platform, country, prisma };
  ctx.session = await openPlatformSession(companyId, platform, country, prisma);
  const result = await adapter.fetchStatus(listing, ctx);
  const next = {
    ...listing,
    status: result?.status || listing.status,
    remote: result?.remote || listing.remote,
    updatedAt: nowIso(),
  };
  const itemKey = storage.buildItemKey(platform, country, listing.productId, listing.variantId || '');
  const count = await storage.saveListingConditional(companyId, itemKey, row.payloadJson, next, prisma);
  if (count === 0) throw draftChanged();
  return next;
}

async function searchCategories(companyId, { platform, country, query } = {}, prisma) {
  const normalized = assertPlatformCountry(platform, country);
  const adapter = ADAPTERS[normalized.platform];
  const session = await openPlatformSession(companyId, normalized.platform, normalized.country, prisma);
  const categories = await adapter.searchCategories({
    companyId,
    country: normalized.country,
    query,
    prisma,
    session,
  });
  return { categories: Array.isArray(categories) ? categories.slice(0, 30) : [] };
}

async function getCategoryFields(companyId, { platform, country, category } = {}, prisma) {
  const normalized = assertPlatformCountry(platform, country);
  const code = String(category || '').trim();
  if (!code) throw invalidInput('category مطلوب');
  const adapter = ADAPTERS[normalized.platform];
  const session = await openPlatformSession(companyId, normalized.platform, normalized.country, prisma);
  const result = await adapter.getFields({
    companyId,
    country: normalized.country,
    category: code,
    prisma,
    session,
  });
  const fields = (Array.isArray(result?.fields) ? result.fields : []).map((field) => (
    field.options?.length > MAX_OPTIONS
      ? { ...field, options: field.options.slice(0, MAX_OPTIONS), optionsTruncated: true }
      : field
  ));
  return { category: result?.category || code, fields };
}

module.exports = {
  listProducts,
  listListings,
  getListing,
  saveDraft,
  validateListingById,
  publishListing,
  refreshListing,
  deleteListing,
  searchCategories,
  getCategoryFields,
  resolveImages,
};
