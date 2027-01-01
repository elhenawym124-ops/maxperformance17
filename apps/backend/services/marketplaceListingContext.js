// Product context + catalog listing helpers for marketplace listings.
const storage = require('./marketplaceListingStorage');
const rules = require('./marketplaceListingRules');
const opsService = require('./marketplaceHubOpsService');
const { normalizeImageCollection } = require('../utils/productMediaUtils');
const { toPublicUrl } = require('./social/utils');
const { listingError, assertPlatformCountry } = require('./marketplaceListingShared');

function productNotFound() {
  return listingError('PRODUCT_NOT_FOUND', 404, 'المنتج غير موجود');
}

async function loadProductContext(companyId, productId, variantId, prisma) {
  const client = storage.resolvePrisma(prisma);
  if (!client?.product?.findFirst) throw productNotFound();
  const product = await client.product.findFirst({
    where: { id: String(productId || ''), companyId: String(companyId || ''), deletedAt: null },
  });
  if (!product) throw productNotFound();
  let variant = null;
  const variantCount = client.productVariant?.count
    ? await client.productVariant.count({ where: { productId: product.id, isActive: true } })
    : 0;
  const company = client.company?.findUnique
    ? await client.company.findUnique({ where: { id: String(companyId) }, select: { currency: true } })
    : null;
  if (variantId) {
    if (!client.productVariant?.findFirst) throw productNotFound();
    variant = await client.productVariant.findFirst({
      where: { id: String(variantId), productId: product.id },
    });
    if (!variant) throw productNotFound();
  }
  return { product, variant, hasVariants: variantCount > 0, storeCurrency: company?.currency || 'EGP' };
}

function resolveImages(product, variant) {
  const merged = [
    ...normalizeImageCollection(variant?.images),
    ...normalizeImageCollection(product?.mainImage),
    ...normalizeImageCollection(product?.images),
  ];
  const unique = [];
  const seen = new Set();
  merged.forEach((item) => {
    const absolute = toPublicUrl(item);
    if (!absolute || seen.has(absolute)) return;
    seen.add(absolute);
    unique.push(absolute);
  });
  return unique;
}

function productDisplayName(product, variant) {
  const base = String(product?.nameEn || product?.name || '').trim();
  if (!variant?.name) return base;
  return `${base} - ${variant.name}`.trim();
}

async function listProducts(companyId, { platform, country, search, limit } = {}, prisma) {
  const { platform: plat, country: ctry } = assertPlatformCountry(platform, country);
  const client = storage.resolvePrisma(prisma);
  const take = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 20));
  let connection = null;
  try {
    connection = await opsService.getChannelAccountSummary(companyId, { platform: plat, country: ctry }, client);
  } catch {
    connection = null;
  }
  if (!client?.product?.findMany) return { products: [], connection };
  const needle = String(search || '').trim();
  const where = {
    companyId: String(companyId || ''),
    deletedAt: null,
    ...(needle
      ? { OR: ['name', 'nameEn', 'sku', 'barcode'].map((key) => ({ [key]: { contains: needle, mode: 'insensitive' } })) }
      : {}),
  };
  const total = client.product.count ? await client.product.count({ where }) : null;
  const rows = await client.product.findMany({
    where,
    include: { productVariants: true },
    orderBy: { updatedAt: 'desc' },
    take,
  });
  const listingRows = await storage.listListingRows(companyId, { platform: plat, country: ctry }, prisma);
  const listingMap = new Map();
  listingRows.forEach((item) => {
    listingMap.set(`${item.productId}:${item.variantId || ''}`, { id: item.id, status: item.status });
  });
  const products = (Array.isArray(rows) ? rows : []).map((product) => {
    const variantsRaw = Array.isArray(product.productVariants)
      ? product.productVariants
      : (Array.isArray(product.variants) ? product.variants : []);
    const variants = variantsRaw.map((variant) => ({
      variantId: variant.id,
      name: variant.name || '',
      sku: variant.sku || null,
      barcode: variant.barcode || null,
      price: Number(variant.price ?? product.price ?? 0),
      stock: Number(variant.stock ?? 0),
      listing: listingMap.get(`${product.id}:${variant.id}`) || null,
    }));
    const images = resolveImages(product, null);
    const price = Number(product.price ?? 0);
    const cost = product.cost === null || product.cost === undefined ? null : Number(product.cost);
    return {
      productId: product.id,
      name: product.name,
      nameEn: product.nameEn || null,
      sku: product.sku || null,
      barcode: product.barcode || null,
      price,
      cost,
      stock: Number(product.stock ?? 0),
      imageCount: images.length,
      variants,
      missing: rules.productDataIssues({ product, variant: null, imageCount: images.length }),
      listing: listingMap.get(`${product.id}:`) || null,
    };
  });
  return { products, total, connection };
}

module.exports = {
  loadProductContext,
  resolveImages,
  productDisplayName,
  listProducts,
};
