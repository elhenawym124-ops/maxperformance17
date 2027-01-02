// Imports chosen Telegram channel posts as DRAFT products.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { v4: uuidv4 } = require('uuid');
const { invalidInput } = require('./marketplaceListingShared');
const { resolvePrisma } = require('./marketplaceListingStorage');
const { toPublicUrl } = require('./social/utils');
const source = require('./channelTelegramSource');

const { MAX_PHOTO_BYTES, STALE_IMPORT_MS } = source;

const MAX_ITEMS = 10;
const MAX_VARIANTS = 50;
const MAX_PHOTOS = 8;
const MAX_SIDE = 2500;
const nowIso = () => new Date().toISOString();

function parseOptionalNumber(value, label, { min = 0, required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw invalidInput(`${label} مطلوب`);
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || (min !== null && num < min)) throw invalidInput(`${label} غير صالح`);
  return num;
}

function validateItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > MAX_ITEMS) throw invalidInput('يجب اختيار من 1 إلى 10 منشورات');
  const seen = new Set();
  return rawItems.map((raw) => {
    if (!raw || typeof raw !== 'object') throw invalidInput('بيانات المنتج غير صالحة');
    const postId = parseOptionalNumber(raw.postId, 'رقم المنشور', { min: 1, required: true });
    if (!Number.isSafeInteger(postId)) throw invalidInput('رقم المنشور غير صالح');
    if (seen.has(postId)) throw invalidInput('لا يمكن تكرار نفس المنشور في الطلب');
    seen.add(postId);
    const name = String(raw.name || '').trim();
    if (name.length < 1 || name.length > 200) throw invalidInput('اسم المنتج يجب أن يكون من 1 إلى 200 حرف');
    if (raw.price === undefined || raw.price === null || raw.price === '') throw invalidInput('سعر المنتج مطلوب');
    const price = parseOptionalNumber(raw.price, 'سعر المنتج', { min: 0, required: true });
    if (!(price > 0)) throw invalidInput('سعر المنتج يجب أن يكون أكبر من صفر');
    const cost = parseOptionalNumber(raw.cost, 'التكلفة', { min: 0 });
    let stock = 0;
    if (raw.stock !== undefined && raw.stock !== null && raw.stock !== '') {
      stock = parseOptionalNumber(raw.stock, 'المخزون', { min: 0 });
      if (!Number.isInteger(stock) || stock < 0) throw invalidInput('المخزون غير صالح');
    }
    const rawVariants = raw.variants === undefined || raw.variants === null ? [] : raw.variants;
    if (!Array.isArray(rawVariants)) throw invalidInput('المتغيرات غير صالحة');
    if (rawVariants.length > MAX_VARIANTS) throw invalidInput('عدد المتغيرات لا يزيد عن 50');
    const variants = rawVariants.map((v) => {
      if (!v || typeof v !== 'object') throw invalidInput('بيانات المتغير غير صالحة');
      const vName = String(v.name || '').trim();
      if (!vName || vName.length > 200) throw invalidInput('اسم المتغير مطلوب');
      const vPrice = parseOptionalNumber(v.price, 'سعر المتغير', { min: 0.01 });
      const vStock = v.stock === undefined || v.stock === null || v.stock === ''
        ? 0 : parseOptionalNumber(v.stock, 'مخزون المتغير', { min: 0 });
      if (!Number.isInteger(vStock) || vStock < 0) throw invalidInput('مخزون المتغير غير صالح');
      return { name: vName, type: String(v.type || 'combined').trim() || 'combined', price: vPrice !== null ? vPrice : null, stock: vStock };
    });
    return {
      postId, name, price, cost,
      description: raw.description === undefined || raw.description === null ? '' : String(raw.description).trim(),
      stock,
      sku: raw.sku === undefined || raw.sku === null ? '' : String(raw.sku).trim(),
      variants,
    };
  });
}

function safeErrorMessage(err) {
  const known = ['POST_NOT_FOUND', 'TELEGRAM_SOURCE_NOT_SET', 'TELEGRAM_NOT_CONNECTED', 'TELEGRAM_UNAVAILABLE', 'TELEGRAM_CHANNEL_NOT_FOUND', 'INVALID_INPUT'];
  if (err && known.includes(err.code) && err.message) return String(err.message);
  return 'تعذر استيراد المنشور. حاول مرة أخرى';
}

function resultBody(postId, status, item, extra = {}) {
  return { postId, status, productId: null, name: item?.name || '', photoCount: 0, warnings: [], message: '', ...extra };
}

async function claimImportRecord(companyId, itemKey, name, prisma) {
  const payload = { status: 'IMPORTING', productId: null, name, at: nowIso() };
  const where = { companyId: String(companyId), category: source.CATEGORY_IMPORT, itemKey };
  const create = () => prisma.marketplaceHubConfig.create({ data: { ...where, payloadJson: JSON.stringify(payload) } });
  try {
    const row = await create();
    return { claimed: true, row, payload };
  } catch (err) {
    if (err?.code !== 'P2002') throw err;
  }
  let existing = await source.getImportRow(companyId, itemKey, prisma);
  if (!existing) {
    try {
      const row = await create();
      return { claimed: true, row, payload };
    } catch (err) {
      if (err?.code !== 'P2002') throw err;
      existing = await source.getImportRow(companyId, itemKey, prisma);
      if (!existing) throw err;
    }
  }
  const old = source.parsePayload(existing) || {};
  if (old.status === 'DONE') {
    let product = null;
    if (old.productId) {
      product = await prisma.product.findFirst({ where: { id: String(old.productId), companyId: String(companyId), deletedAt: null } });
    }
    if (product) return { claimed: false, existing: old, reason: 'DONE' };
    const removed = await prisma.marketplaceHubConfig.deleteMany({ where: { id: existing.id, ...where, payloadJson: existing.payloadJson } });
    if (Number(removed?.count || 0) !== 1) return { claimed: false, existing: old, reason: 'DONE' };
    try {
      const row = await create();
      return { claimed: true, row, payload };
    } catch (err) {
      if (err?.code !== 'P2002') throw err;
      const again = await source.getImportRow(companyId, itemKey, prisma);
      return { claimed: false, existing: source.parsePayload(again) || old, reason: 'DONE' };
    }
  }
  if (old.status === 'IMPORTING') {
    const started = Date.parse(old.at || existing.updatedAt || '');
    const stale = !Number.isFinite(started) || (Date.now() - started > STALE_IMPORT_MS);
    if (!stale) return { claimed: false, existing: old, reason: 'RUNNING' };
    const updated = await prisma.marketplaceHubConfig.updateMany({
      where: { id: existing.id, ...where, payloadJson: existing.payloadJson },
      data: { payloadJson: JSON.stringify(payload) },
    });
    if (Number(updated?.count || 0) === 1) {
      return { claimed: true, row: { ...existing, payloadJson: JSON.stringify(payload) }, payload };
    }
    const again = await source.getImportRow(companyId, itemKey, prisma);
    return { claimed: false, existing: source.parsePayload(again) || old, reason: 'RUNNING' };
  }
  await prisma.marketplaceHubConfig.deleteMany({ where: { id: existing.id, ...where } });
  try {
    const row = await create();
    return { claimed: true, row, payload };
  } catch (err) {
    if (err?.code !== 'P2002') throw err;
    const again = await source.getImportRow(companyId, itemKey, prisma);
    return { claimed: false, existing: source.parsePayload(again) || old, reason: 'RUNNING' };
  }
}

const buildPostNotFound = () => source.sourceError('POST_NOT_FOUND', 404, 'المنشور غير موجود في القناة المختارة');

async function readPostById(account, companyId, setting, postId) {
  const ids = Array.from({ length: 10 }, (_, i) => postId + i);
  const messages = await source.callGetChannelPosts(account.id, companyId, setting.chatId, { ids }, source.buildChatReference(setting));
  const post = source.groupRawMessages(messages).find((p) => p.postId === postId);
  if (!post) throw buildPostNotFound();
  return post;
}

function sameAuthError(res) {
  const raw = `${res?.error || ''} ${res?.message || ''}`;
  return /AUTH_KEY_UNREGISTERED|AUTH_KEY_INVALID|SESSION_REVOKED|SESSION_EXPIRED|\b401\b/i.test(raw);
}

async function downloadPhotoBuffer(account, companyId, setting, messageId) {
  const userbot = require('./TelegramUserbotService');
  let res;
  try {
    res = await userbot.downloadMedia(account.id, companyId, setting.chatId, messageId, source.buildChatReference(setting));
  } catch (err) {
    const mapped = source.mapTelegramError(err);
    if (mapped.code === 'TELEGRAM_NOT_CONNECTED') throw mapped;
    return null;
  }
  if (res?.requiresReauth || sameAuthError(res)) throw source.telegramNotConnected();
  if (!res || res.success !== true || !Buffer.isBuffer(res.buffer) || !res.buffer.length) return null;
  return res.buffer;
}

async function savePhotos(account, companyId, setting, post, warnings, savedFiles) {
  const images = [];
  const photoIds = post.photoIds.slice(0, MAX_PHOTOS);
  if (post.photoIds.length > MAX_PHOTOS) warnings.push('تم استخدام أول 8 صور فقط من المنشور');
  const dir = path.join(__dirname, '../uploads/products');
  for (let idx = 0; idx < photoIds.length; idx += 1) {
    const buffer = await downloadPhotoBuffer(account, companyId, setting, photoIds[idx]);
    if (!buffer) { warnings.push(`تعذر تحميل الصورة رقم ${idx + 1}`); continue; }
    if (buffer.length > MAX_PHOTO_BYTES) { warnings.push(`الصورة رقم ${idx + 1} أكبر من 15 ميجابايت`); continue; }
    try {
      const meta = await sharp(buffer, { failOn: 'truncated', limitInputPixels: 100000000 }).metadata();
      if (!meta || !meta.width || !meta.height) throw new Error('invalid image');
      const output = await sharp(buffer, { failOn: 'truncated', limitInputPixels: 100000000 })
        .rotate()
        .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 90 })
        .toBuffer();
      const filename = `telegram-${uuidv4()}.jpg`;
      const filePath = path.join(dir, filename);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(filePath, output);
      savedFiles.push(filePath);
      images.push(toPublicUrl(`/uploads/products/${filename}`));
    } catch {
      warnings.push(`الصورة رقم ${idx + 1} غير صالحة وتم تخطيها`);
    }
  }
  if (!images.length) warnings.push('تم إنشاء المنتج بدون صور');
  return images;
}

function slugifyName(name) {
  const clean = String(name || '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim()
    .replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  return clean || 'product';
}

async function uniqueSku(prisma, companyId, rawSku, postId) {
  const base = String(rawSku || '').trim() || `PRD-${Math.floor(Date.now() / 1000)}`;
  let sku = base;
  for (let tries = 0; tries < 4; tries += 1) {
    if (!(await prisma.product.findFirst({ where: { companyId, sku } }))) return sku;
    if (tries === 0) sku = `${base}-${Math.floor(Date.now() / 1000) % 10000}`;
    else sku = `${base}-${String(postId || '')}-${tries}`;
  }
  return `${base}-${uuidv4().slice(0, 6)}`;
}

async function uniqueSlug(prisma, companyId, name) {
  const base = `${slugifyName(name)}-${Math.floor(Date.now() / 1000)}`;
  let slug = base;
  for (let tries = 0; tries < 4; tries += 1) {
    if (!(await prisma.product.findFirst({ where: { companyId, slug } }))) return slug;
    slug = `${base}-${uuidv4().slice(0, 4)}`;
  }
  return `${base}-${uuidv4().slice(0, 6)}`;
}

async function createDraftProduct(prisma, { companyId, item, images, channelId, claim }) {
  const sku = await uniqueSku(prisma, companyId, item.sku, item.postId);
  const slug = await uniqueSlug(prisma, companyId, item.name);
  const variants = item.variants || [];
  const variantsStock = variants.reduce((sum, v) => sum + Number(v.stock || 0), 0);
  const baseStock = Number(item.stock || 0);
  const finalStock = variantsStock > 0 && baseStock === 0 ? variantsStock : (baseStock || variantsStock);
  const externalId = `${String(channelId)}:${item.postId}`;
  // The post text is never copied as is: it often holds the supplier's price and phone.
  const { description } = item;
  const metadata = JSON.stringify({
    workflow: { status: 'DRAFT', publishedAt: null, createdBy: 'channel-listing-agent' },
  });
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        name: item.name, description, sku, price: item.price, comparePrice: null, cost: item.cost,
        stock: finalStock, trackInventory: true, categoryId: null, slug, companyId,
        images: images.length ? JSON.stringify(images) : null,
        mainImage: images.length ? images[0] : null,
        tags: null, metadata, isActive: false, source: 'telegram', externalId,
      },
    });
    const seenSkus = new Set();
    for (let idx = 0; idx < variants.length; idx += 1) {
      const variant = variants[idx];
      let variantSku = `${sku}-${idx + 1}`;
      if (seenSkus.has(variantSku)) variantSku = `${variantSku}-${idx + 1}`;
      seenSkus.add(variantSku);
      await tx.productVariant.create({
        data: {
          productId: product.id, name: variant.name, type: variant.type || 'combined', sku: variantSku,
          price: variant.price !== null && variant.price !== undefined ? variant.price : item.price,
          comparePrice: null, cost: item.cost, stock: Number(variant.stock || 0),
          trackInventory: true, isActive: true, sortOrder: idx, images: null, metadata: null,
        },
      });
    }
    // Saved together with the product: a retry can never create it twice, and a claim lost to another run undoes it.
    const done = await tx.marketplaceHubConfig.updateMany({
      where: { id: claim.row.id, companyId, category: source.CATEGORY_IMPORT, payloadJson: JSON.stringify(claim.payload) },
      data: { payloadJson: JSON.stringify({ status: 'DONE', productId: product.id, name: item.name, at: nowIso() }) },
    });
    if (done.count !== 1) throw new Error('import claim lost');
    return product;
  });
}

async function importOne(companyId, item, setting, account, prisma) {
  const channelKey = String(setting.channelId || setting.chatId);
  const itemKey = source.importKey(channelKey, item.postId);
  let claim;
  try {
    claim = await claimImportRecord(companyId, itemKey, item.name, prisma);
  } catch {
    return resultBody(item.postId, 'FAILED', item, { message: 'تعذر استيراد المنشور. حاول مرة أخرى' });
  }
  if (!claim.claimed) {
    const old = claim.existing || {};
    return resultBody(item.postId, 'ALREADY_IMPORTED', item, {
      productId: old.productId ? String(old.productId) : null,
      name: old.name || item.name,
      message: claim.reason === 'RUNNING' ? 'هذا المنشور قيد الاستيراد حاليًا' : 'تم استيراد هذا المنشور بالفعل',
    });
  }
  const savedFiles = [];
  try {
    const post = await readPostById(account, companyId, setting, item.postId);
    const warnings = [];
    const images = await savePhotos(account, companyId, setting, post, warnings, savedFiles);
    const product = await createDraftProduct(prisma, { companyId, item, images, channelId: channelKey, claim });
    return resultBody(item.postId, 'CREATED', item, {
      productId: product.id, name: item.name, photoCount: images.length, warnings, message: 'تم إنشاء المنتج كمسودة',
    });
  } catch (err) {
    for (const file of savedFiles) {
      try { fs.unlinkSync(file); } catch { /* ignore */ }
    }
    try {
      await prisma.marketplaceHubConfig.deleteMany({
        where: {
          id: claim.row.id, companyId: String(companyId), category: source.CATEGORY_IMPORT, itemKey, payloadJson: JSON.stringify(claim.payload),
        },
      });
    } catch { /* ignore */ }
    return resultBody(item.postId, 'FAILED', item, {
      message: safeErrorMessage(err),
      ...(err?.code === 'POST_NOT_FOUND' ? { code: 'POST_NOT_FOUND' } : {}),
    });
  }
}

async function importPosts(companyId, rawItems, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const items = validateItems(rawItems);
  source.ensureTelegramAvailable();
  const { setting, account } = await source.loadSavedContext(companyId, prisma);
  source.ensureTelegramAvailable();
  const results = [];
  for (const item of items) results.push(await importOne(companyId, item, setting, account, prisma));
  return { results, created: results.filter((r) => r.status === 'CREATED').length };
}

module.exports = { importPosts, validateItems };
