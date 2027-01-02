// Isolates a listing's product photos on white and applies the merchant's decision.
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

function isolatedEntries(listing) {
  if (Array.isArray(listing?.isolatedImages)) return listing.isolatedImages;
  const old = listing?.isolatedImage;
  return old && typeof old === 'object' ? [old] : [];
}

function applyIsolatedImages(images, listing) {
  const list = Array.isArray(images) ? images : [];
  const approved = new Map();
  isolatedEntries(listing).forEach((entry) => {
    if (entry?.status !== 'APPROVED' || !entry.url || !entry.sourceUrl) return;
    approved.set(entry.sourceUrl, entry.url);
  });
  if (!approved.size) return list;
  return list.map((image) => (approved.has(image) ? approved.get(image) : image));
}

async function loadListing(companyId, id, prisma) {
  const row = await storage.getListingRow(companyId, id, prisma);
  if (!row) throw listingNotFound();
  return { row, listing: storage.parseListingRow(row) };
}

function isolationResult(entry, imageNumber, imageCount) {
  return {
    imageNumber,
    imageCount,
    status: entry.status,
    sourceUrl: entry.sourceUrl,
    url: entry.url,
    notes: Array.isArray(entry.notes) ? entry.notes : [],
  };
}

async function isolateListingImage(companyId, id, { imageNumber } = {}, prisma) {
  const { row, listing } = await loadListing(companyId, id, prisma);
  assertNotPublishing(listing);
  const platform = String(listing.platform || '').trim().toLowerCase();
  const { product, variant } = await loadProductContext(companyId, listing.productId, listing.variantId, prisma);
  const images = resolveImages(product, variant).filter(rules.isValidPublicHttpsImage);
  if (!images.length) {
    throw listingError('NO_IMAGES', 400, 'لا توجد صورة صالحة للمنتج لعزلها');
  }
  const number = imageNumber === undefined ? 1 : imageNumber;
  if (!Number.isInteger(number) || number < 1 || number > images.length) {
    throw listingError('IMAGE_NUMBER_INVALID', 400, `رقم الصورة غير صالح. عدد صور المنتج: ${images.length}`);
  }
  const sourceUrl = images[number - 1];
  const entries = isolatedEntries(listing);
  const current = entries.find((entry) => entry?.sourceUrl === sourceUrl
    && (entry.status === 'PENDING' || entry.status === 'APPROVED'));
  if (current) {
    return { ...listing, isolation: isolationResult(current, number, images.length) };
  }

  const fetched = await listingImages.fetchImage(sourceUrl, number, platform);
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

  const entry = {
    status: 'PENDING',
    sourceUrl,
    url: toPublicUrl(`/uploads/products/${filename}`),
    notes: Array.isArray(notes) ? notes : [],
    createdAt: nowIso(),
  };
  const productImages = new Set(images);
  const next = {
    ...listing,
    isolatedImages: [
      ...entries.filter((item) => item?.sourceUrl !== sourceUrl && productImages.has(item?.sourceUrl)),
      entry,
    ],
    updatedAt: nowIso(),
  };
  delete next.isolatedImage;
  try {
    const itemKey = storage.buildItemKey(listing.platform, listing.country, listing.productId, listing.variantId || '');
    const count = await storage.saveListingConditional(companyId, itemKey, row.payloadJson, next, prisma);
    if (count === 0) throw draftChanged();
  } catch (err) {
    try { fs.unlinkSync(filePath); } catch { /* ignore */ }
    throw err;
  }
  return { ...next, isolation: isolationResult(entry, number, images.length) };
}

async function decideIsolatedImage(companyId, id, { use, url, urls } = {}, prisma) {
  const { row, listing } = await loadListing(companyId, id, prisma);
  assertNotPublishing(listing);
  if (typeof use !== 'boolean') throw invalidInput('قيمة use يجب أن تكون true أو false');
  const entries = isolatedEntries(listing);
  const targets = Array.isArray(urls) ? urls : (url !== undefined && url !== null ? [url] : []);
  const entryUrls = new Set(entries.map((entry) => entry?.url).filter(Boolean));
  if (use === true && (!targets.length || !targets.every((target) => entryUrls.has(target)))) {
    throw draftChanged();
  }
  const targetSet = new Set(targets);

  let nextEntries;
  if (use === true) {
    nextEntries = entries.map((entry) => (
      targetSet.has(entry?.url) ? { ...entry, status: 'APPROVED' } : { ...entry }
    ));
  } else if (!targets.length) {
    nextEntries = [];
  } else {
    nextEntries = entries.filter((entry) => !targetSet.has(entry?.url));
  }

  const next = { ...listing };
  delete next.isolatedImage;
  if (nextEntries.length) next.isolatedImages = nextEntries;
  else delete next.isolatedImages;
  const images = Array.isArray(listing.images) ? [...listing.images] : [];
  const restored = images.map((image) => {
    const original = entries.find((entry) => entry?.url && entry.url === image);
    return original ? original.sourceUrl : image;
  });
  next.images = applyIsolatedImages(restored, next);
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
  applyIsolatedImages,
  assertNotPublishing,
  isStalePublishing,
  listingNotFound,
  draftChanged,
  nowIso,
};
