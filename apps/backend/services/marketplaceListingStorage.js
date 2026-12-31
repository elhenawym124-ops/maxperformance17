// Storage layer for channel listings in MarketplaceHubConfig (category channel_listing).
const CATEGORY = 'channel_listing';
const memoryRows = new Map();
let memorySeq = 0;
let sharedDbModule = null;

function safeGetPrisma() {
  if (!sharedDbModule) {
    try {
      sharedDbModule = require('./sharedDatabase');
    } catch {
      return null;
    }
  }
  try {
    return sharedDbModule.getSharedPrismaClient ? sharedDbModule.getSharedPrismaClient() : null;
  } catch {
    return null;
  }
}

function resolvePrisma(prisma) {
  return prisma || safeGetPrisma();
}

function buildItemKey(platform, country, productId, variantId) {
  return `${String(platform || '').toLowerCase()}:${String(country || '').toUpperCase()}:${String(productId || '')}:${String(variantId || '')}`;
}

function parseListingRow(row) {
  if (!row) return null;
  let payload;
  try {
    payload = JSON.parse(row.payloadJson || '{}');
  } catch {
    payload = {};
  }
  if (!payload || typeof payload !== 'object') payload = {};
  return { ...payload, id: row.id || payload.id };
}

function memoryKey(companyId, id) {
  return `${companyId}|${id}`;
}

async function listListingRows(companyId, { platform, country, status } = {}, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const key = String(companyId || '');
  if (!key) return [];
  if (!prisma?.marketplaceHubConfig?.findMany) {
    const out = [];
    for (const [rowKey, row] of memoryRows) {
      if (!rowKey.startsWith(`${key}|`)) continue;
      const listing = parseListingRow(row);
      if (!listing) continue;
      if (platform && listing.platform !== platform) continue;
      if (country && listing.country !== country) continue;
      if (status && listing.status !== status) continue;
      out.push(listing);
    }
    return out.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }
  const where = { companyId: key, category: CATEGORY };
  if (platform && country) where.itemKey = { startsWith: `${platform}:${country}:` };
  const rows = await prisma.marketplaceHubConfig.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 500 });
  const listings = rows.map(parseListingRow).filter(Boolean);
  return listings.filter((listing) => {
    if (platform && listing.platform !== platform) return false;
    if (country && listing.country !== country) return false;
    if (status && listing.status !== status) return false;
    return true;
  });
}

async function getListingRow(companyId, id, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const key = String(companyId || '');
  if (!key) return null;
  if (!prisma?.marketplaceHubConfig?.findFirst) {
    return memoryRows.get(memoryKey(key, id)) || null;
  }
  return prisma.marketplaceHubConfig.findFirst({
    where: { id: String(id), companyId: key, category: CATEGORY },
  });
}

async function findListingRowByKey(companyId, itemKey, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const key = String(companyId || '');
  if (!key) return null;
  if (!prisma?.marketplaceHubConfig?.findFirst) {
    for (const [rowKey, row] of memoryRows) {
      if (!rowKey.startsWith(`${key}|`)) continue;
      if (row.companyId === key && row.category === CATEGORY && row.itemKey === itemKey) return row;
    }
    return null;
  }
  return prisma.marketplaceHubConfig.findFirst({
    where: { companyId: key, category: CATEGORY, itemKey },
  });
}

async function createListingRow(companyId, itemKey, listing, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const key = String(companyId || '');
  const payloadJson = JSON.stringify(listing);
  if (!prisma?.marketplaceHubConfig?.create) {
    memorySeq += 1;
    const row = {
      id: `listing-${memorySeq}`,
      companyId: key,
      category: CATEGORY,
      itemKey,
      payloadJson,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryRows.set(memoryKey(key, row.id), row);
    return row;
  }
  return prisma.marketplaceHubConfig.create({
    data: { companyId: key, category: CATEGORY, itemKey, payloadJson },
  });
}

async function saveListingConditional(companyId, itemKey, expectedPayloadJson, listing, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const key = String(companyId || '');
  const payloadJson = JSON.stringify(listing);
  if (!prisma?.marketplaceHubConfig?.updateMany) {
    let updated = 0;
    for (const [rowKey, row] of memoryRows) {
      if (!rowKey.startsWith(`${key}|`)) continue;
      if (row.companyId === key && row.category === CATEGORY && row.itemKey === itemKey && row.payloadJson === expectedPayloadJson) {
        memoryRows.set(rowKey, { ...row, payloadJson, updatedAt: new Date() });
        updated = 1;
      }
    }
    return updated;
  }
  const result = await prisma.marketplaceHubConfig.updateMany({
    where: { companyId: key, category: CATEGORY, itemKey, payloadJson: expectedPayloadJson },
    data: { payloadJson },
  });
  return Number(result?.count || 0);
}

async function deleteListingRow(companyId, id, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const key = String(companyId || '');
  if (!prisma?.marketplaceHubConfig?.deleteMany) {
    const row = memoryRows.get(memoryKey(key, id));
    if (!row) return 0;
    memoryRows.delete(memoryKey(key, id));
    return 1;
  }
  const result = await prisma.marketplaceHubConfig.deleteMany({
    where: { id: String(id), companyId: key, category: CATEGORY },
  });
  return Number(result?.count || 0);
}

module.exports = {
  CATEGORY,
  safeGetPrisma,
  resolvePrisma,
  buildItemKey,
  parseListingRow,
  listListingRows,
  getListingRow,
  findListingRowByKey,
  createListingRow,
  saveListingConditional,
  deleteListingRow,
};
