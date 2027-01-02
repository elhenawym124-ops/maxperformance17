// Isolates a listing's main product photo on white and applies the merchant's decision.
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const storage = require('./marketplaceListingStorage');
const rules = require('./marketplaceListingRules');
const { loadProductContext, resolveImages } = require('./marketplaceListingContext');
const listingImages = require('./marketplaceListingImages');
const { toPublicUrl } = require('./social/utils');
const { listingError, invalidInput } = require('./marketplaceListingShared');

const PUBLISHING_STALE_MS = 5 * 60 * 1000;

function nowIso() {
  return new Date().toISOString();
}

function draftChanged() {
  return listingError('DRAFT_CHANGED', 409, 'تم تعديل المسودة بعد القراءة. أعد تحميل الإعلان وحاول مرة أخرى');
}

function listingNotFound() {
  return listingError('LISTING_NOT_FOUND', 404, 'الإعلان غير موجود');
}

function isStalePublishing(listing) {
  const time = Date.parse(listing?.publishingStartedAt || listing?.updatedAt || '');
  if (!Number.isFinite(time)) return true;
  return Date.now() - time > PUBLISHING_STALE_MS;
}

function assertNotPublishing(listing) {
  if (listing?.status === 'PUBLISHING' && !isStalePublishing(listing)) {
    throw listingError('PUBLISH_IN_PROGRESS', 409, 'الإعلان قيد النشر حاليًا');
  }
}

function applyIsolatedImage(images, isolatedImage) {
  const list = Array.isArray(images) ? images : [];
  if (!isolatedImage || isolatedImage.status !== 'APPROVED' || !isolatedImage.url) return list;
  if (!list.length || isolatedImage.sourceUrl !== list[0]) return list;
  return [isolatedImage.url, ...list.slice(1)];
}

async function loadListing(companyId, id, prisma) {
  const row = await storage.getListingRow(companyId, id, prisma);
  if (!row) throw listingNotFound();
  return { row, listing: storage.parseListingRow(row) };
}

async function isolateListingImage(companyId, id, prisma) {
  const { row, listing } = await loadListing(companyId, id, prisma);
  assertNotPublishing(listing);
  const platform = String(listing.platform || '').trim().toLowerCase();
  const { product, variant } = await loadProductContext(companyId, listing.productId, listing.variantId, prisma);
  const images = resolveImages(product, variant).filter(rules.isValidPublicHttpsImage);
  if (!images.length) {
    throw listingError('NO_IMAGES', 400, 'لا توجد صورة صالحة للمنتج لعزلها');
  }
  const sourceUrl = images[0];
  const current = listing.isolatedImage;
  if (current && current.sourceUrl === sourceUrl
    && (current.status === 'PENDING' || current.status === 'APPROVED')) {
    return listing;
  }

  const fetched = await listingImages.fetchImage(sourceUrl, 1, platform);
  if (!fetched?.buffer) {
    const message = fetched?.blocker?.message || fetched?.warning?.message || 'تعذر تحميل صورة المنتج';
    throw listingError('IMAGE_DOWNLOAD_FAILED', 422, message);
  }
  const { isolateProductImage } = require('./productImageIsolation');
  const { buffer, notes } = await isolateProductImage(fetched.buffer);

  const dir = path.join(__dirname, '../uploads/products');
  const filename = `isolated-${uuidv4()}.jpg`;
  const filePath = path.join(dir, filename);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, buffer);

  const next = {
    ...listing,
    isolatedImage: {
      status: 'PENDING',
      sourceUrl,
      url: toPublicUrl(`/uploads/products/${filename}`),
      notes: Array.isArray(notes) ? notes : [],
      createdAt: nowIso(),
    },
    updatedAt: nowIso(),
  };
  try {
    const itemKey = storage.buildItemKey(listing.platform, listing.country, listing.productId, listing.variantId || '');
    const count = await storage.saveListingConditional(companyId, itemKey, row.payloadJson, next, prisma);
    if (count === 0) throw draftChanged();
  } catch (err) {
    try { fs.unlinkSync(filePath); } catch { /* ignore */ }
    throw err;
  }
  return next;
}

async function decideIsolatedImage(companyId, id, { use, url } = {}, prisma) {
  const { row, listing } = await loadListing(companyId, id, prisma);
  assertNotPublishing(listing);
  if (typeof use !== 'boolean') throw invalidInput('قيمة use يجب أن تكون true أو false');
  const current = listing.isolatedImage || null;
  if (use === true && (!current || url !== current.url)) throw draftChanged();

  const next = { ...listing };
  const images = Array.isArray(listing.images) ? [...listing.images] : [];
  if (current?.url && images[0] === current.url) images[0] = current.sourceUrl;
  if (use === true) next.isolatedImage = { ...current, status: 'APPROVED' };
  else delete next.isolatedImage;
  next.images = applyIsolatedImage(images, next.isolatedImage);
  if (listing.status === 'READY' && !listing.publishedAt) next.status = 'DRAFT';
  next.updatedAt = nowIso();

  const itemKey = storage.buildItemKey(listing.platform, listing.country, listing.productId, listing.variantId || '');
  const count = await storage.saveListingConditional(companyId, itemKey, row.payloadJson, next, prisma);
  if (count === 0) throw draftChanged();
  return next;
}

module.exports = {
  isolateListingImage,
  decideIsolatedImage,
  applyIsolatedImage,
  assertNotPublishing,
  isStalePublishing,
  listingNotFound,
  draftChanged,
  nowIso,
};
