const opsService = require('./marketplaceHubOpsService');
const stage3Service = require('./marketplaceHubStage3Service');
const { assertSafeOutboundUrl } = require('../utils/safeOutboundUrl');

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

const MAX_PAGES = 20;
const FETCH_TIMEOUT_MS = 15000;
const DISTRIBUTION_CATEGORY = 'STOCK_DISTRIBUTION_RULES';
const TEMP_CONNECTION_MESSAGE = 'تعذر الاتصال بالقناة مؤقتًا. حاول مرة أخرى.';

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function isTemporaryStatus(status) {
  return status === 408 || status === 429 || status >= 500;
}

async function stockFetch(url, options = {}) {
  try {
    return await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'error',
    });
  } catch {
    throw httpError(424, TEMP_CONNECTION_MESSAGE);
  }
}

async function readJson(res) {
  return res.json().catch(() => ({}));
}

function platformResponseError(res, json, label) {
  if (isTemporaryStatus(res.status)) {
    return httpError(424, `تعذر الاتصال بمنصة ${label} مؤقتًا. حاول مرة أخرى.`);
  }
  const detail =
    json?.message ||
    json?.errors?.[0]?.message ||
    (typeof json?.errors === 'string' ? json.errors : '') ||
    json?.error_description ||
    json?.error;
  return httpError(400, detail ? `رفضت منصة ${label} الطلب: ${detail}` : `رفضت منصة ${label} الطلب.`);
}

function withEnvAmazonSecret(creds) {
  const envClientId = String(process.env.AMAZON_SP_API_CLIENT_ID || '').trim();
  const envSecret = String(process.env.AMAZON_SP_API_CLIENT_SECRET || '').trim();
  if (envClientId && envSecret && creds?.apiKey === envClientId) {
    return { ...creds, apiSecret: envSecret };
  }
  return creds;
}

function shopifyHost(storeUrl) {
  const host = String(storeUrl || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(host)) {
    throw httpError(400, 'نطاق متجر Shopify غير صالح. يجب أن يكون بصيغة your-store.myshopify.com');
  }
  return host;
}

function parseNextLink(linkHeader, expectedHost) {
  if (!linkHeader) return null;
  const parts = String(linkHeader).split(',');
  for (const part of parts) {
    const match = part.match(/<([^>]+)>\s*;\s*rel\s*=\s*"?next"?/i);
    if (!match) continue;
    try {
      const parsed = new URL(match[1]);
      if (parsed.protocol === 'https:' && parsed.host === expectedHost) return parsed.toString();
    } catch {
      // ignore malformed next link
    }
  }
  return null;
}

async function fetchShopifyListings(creds) {
  const host = shopifyHost(creds.storeUrl);
  const headers = { 'X-Shopify-Access-Token': creds.apiSecret, Accept: 'application/json' };
  const listings = [];
  let nextUrl = `https://${host}/admin/api/2024-10/products.json?limit=250&fields=id,title,variants`;

  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await stockFetch(nextUrl, { method: 'GET', headers });
    const json = await readJson(res);
    if (!res.ok) throw platformResponseError(res, json, 'Shopify');
    const products = Array.isArray(json?.products) ? json.products : [];
    for (const product of products) {
      const variants = Array.isArray(product?.variants) ? product.variants : [];
      for (const variant of variants) {
        if (variant?.inventory_management !== 'shopify') continue;
        const sku = String(variant?.sku || '').trim();
        if (!sku) continue;
        listings.push({
          sku,
          productName: String(product?.title || variant?.title || sku),
          quantity: Number(variant?.inventory_quantity || 0),
          remote: {
            platform: 'shopify',
            inventoryItemId: variant?.inventory_item_id,
            productId: product?.id,
            variantId: variant?.id,
          },
        });
      }
    }
    const next = parseNextLink(res.headers?.get?.('link'), host);
    if (!next) return { listings, truncated: false };
    nextUrl = next;
  }
  return { listings, truncated: true };
}

async function fetchWooVariations(base, headers, productId, productName, listings) {
  let truncated = false;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const pageQuery = page === 1 ? '' : `&page=${page}`;
    const res = await stockFetch(
      `${base}/wp-json/wc/v3/products/${productId}/variations?per_page=100${pageQuery}`,
      { method: 'GET', headers },
    );
    const json = await readJson(res);
    if (!res.ok) throw platformResponseError(res, json, 'WooCommerce');
    const rows = Array.isArray(json) ? json : [];
    for (const row of rows) {
      if (row?.manage_stock !== true) continue;
      const sku = String(row?.sku || '').trim();
      if (!sku) continue;
      listings.push({
        sku,
        productName,
        quantity: Number(row?.stock_quantity || 0),
        remote: { platform: 'woocommerce', productId, variationId: row?.id },
      });
    }
    if (rows.length < 100) return truncated;
    if (page === MAX_PAGES) truncated = true;
  }
  return truncated;
}

async function fetchWooListings(creds) {
  await assertSafeOutboundUrl(creds.storeUrl);
  const base = String(creds.storeUrl || '').trim().replace(/\/+$/, '');
  const basicAuth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString('base64');
  const headers = { Authorization: `Basic ${basicAuth}`, Accept: 'application/json' };
  const listings = [];
  let truncated = false;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await stockFetch(`${base}/wp-json/wc/v3/products?per_page=100&page=${page}`, {
      method: 'GET',
      headers,
    });
    const json = await readJson(res);
    if (!res.ok) throw platformResponseError(res, json, 'WooCommerce');
    const products = Array.isArray(json) ? json : [];
    for (const product of products) {
      if (product?.type === 'variable') {
        const variationsTruncated = await fetchWooVariations(
          base,
          headers,
          product?.id,
          String(product?.name || product?.id),
          listings,
        );
        if (variationsTruncated) truncated = true;
        continue;
      }
      if (product?.manage_stock !== true) continue;
      const sku = String(product?.sku || '').trim();
      if (!sku) continue;
      listings.push({
        sku,
        productName: String(product?.name || sku),
        quantity: Number(product?.stock_quantity || 0),
        remote: { platform: 'woocommerce', productId: product?.id, variationId: null },
      });
    }
    if (products.length < 100) return { listings, truncated };
    if (page === MAX_PAGES) truncated = true;
  }
  return { listings, truncated };
}

async function getAmazonAccessToken(rawCreds) {
  const creds = withEnvAmazonSecret(rawCreds);
  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: creds.refreshToken,
    client_id: creds.apiKey,
    client_secret: creds.apiSecret,
  });
  const res = await stockFetch('https://api.amazon.com/auth/o2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json' },
    body: params.toString(),
  });
  const json = await readJson(res);
  if (!res.ok || !json.access_token) {
    if (isTemporaryStatus(res.status)) {
      throw httpError(424, 'تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.');
    }
    throw httpError(400, 'بيانات اعتماد Amazon غير صحيحة أو منتهية الصلاحية.');
  }
  return json.access_token;
}

async function fetchAmazonListings(creds, country) {
  const sellerId = String(creds.sellingPartnerId || '').trim();
  if (!sellerId) {
    throw httpError(400, 'معرّف البائع (Seller ID) مطلوب لقراءة مخزون أمازون.');
  }
  const resolved = opsService.resolveAmazonMarketplace({ country, mode: 'production' });
  const marketplaceId = resolved.marketplaceId;
  const accessToken = await getAmazonAccessToken(creds);
  const listings = [];
  let pageToken = '';

  for (let page = 0; page < MAX_PAGES; page++) {
    let url =
      `https://sellingpartnerapi-eu.amazon.com/listings/2021-08-01/items/${encodeURIComponent(sellerId)}` +
      `?marketplaceIds=${encodeURIComponent(marketplaceId)}` +
      '&includedData=summaries,fulfillmentAvailability&pageSize=20';
    if (pageToken) url += `&pageToken=${encodeURIComponent(pageToken)}`;
    const res = await stockFetch(url, {
      method: 'GET',
      headers: { 'x-amz-access-token': accessToken, Accept: 'application/json' },
    });
    const json = await readJson(res);
    if (!res.ok) {
      const issueMsg = json?.errors?.[0]?.message;
      if (isTemporaryStatus(res.status)) throw httpError(424, 'تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.');
      throw httpError(400, issueMsg || `رفضت أمازون قراءة القوائم (HTTP ${res.status}).`);
    }
    const items = Array.isArray(json?.items) ? json.items : [];
    for (const item of items) {
      const sku = String(item?.sku || '').trim();
      if (!sku) continue;
      const availability = Array.isArray(item?.fulfillmentAvailability) ? item.fulfillmentAvailability : [];
      const merchantEntries = availability.filter(
        (entry) => String(entry?.fulfillmentChannelCode || '').toUpperCase() === 'DEFAULT',
      );
      if (merchantEntries.length === 0) continue;
      const quantity = merchantEntries.reduce((acc, entry) => acc + Number(entry?.quantity || 0), 0);
      const summary = Array.isArray(item?.summaries) ? item.summaries[0] : null;
      listings.push({
        sku,
        productName: String(summary?.itemName || sku),
        quantity,
        remote: {
          platform: 'amazon',
          sellerId,
          marketplaceId,
          productType: summary?.productType || '',
          sku,
        },
      });
    }
    const nextToken = json?.pagination?.nextToken;
    if (!nextToken) return { listings, truncated: false };
    if (page === MAX_PAGES - 1) return { listings, truncated: true };
    pageToken = nextToken;
  }
  return { listings, truncated: true };
}

async function loadDistributionRules(companyId, prisma) {
  if (!prisma?.marketplaceHubConfig?.findFirst) return null;
  const row = await prisma.marketplaceHubConfig.findFirst({
    where: { companyId: String(companyId || ''), category: DISTRIBUTION_CATEGORY, itemKey: 'default' },
    select: { payloadJson: true },
  });
  if (!row?.payloadJson) return null;
  try {
    const parsed = JSON.parse(row.payloadJson);
    return {
      safetyBuffer: Math.max(0, Math.floor(Number(parsed?.safetyBuffer ?? 2))),
      channelShares:
        parsed?.channelShares && typeof parsed.channelShares === 'object' ? parsed.channelShares : {},
    };
  } catch {
    return null;
  }
}

async function loadMaxpSkus(companyId, prisma) {
  const cid = String(companyId || '');
  const map = new Map();
  // An untracked product has no real quantity: pushing its 0 would empty the live store.
  const add = (sku, stock, name, trackInventory) => {
    const key = String(sku || '').trim();
    if (!key) return;
    if (map.has(key)) {
      map.get(key).ambiguous = true;
      return;
    }
    map.set(key, { stock: Number(stock || 0), name: String(name || key), ambiguous: trackInventory === false });
  };

  const [products, variants] = await Promise.all([
    prisma?.product?.findMany
      ? prisma.product.findMany({
          where: { companyId: cid, deletedAt: null },
          select: { sku: true, stock: true, name: true, trackInventory: true },
        })
      : [],
    prisma?.productVariant?.findMany
      ? prisma.productVariant.findMany({
          where: { isActive: true, product: { companyId: cid, deletedAt: null } },
          select: { sku: true, stock: true, name: true, trackInventory: true, product: { select: { name: true } } },
        })
      : [],
  ]);

  for (const product of Array.isArray(products) ? products : []) {
    add(product?.sku, product?.stock, product?.name, product?.trackInventory);
  }
  for (const variant of Array.isArray(variants) ? variants : []) {
    add(variant?.sku, variant?.stock, variant?.product?.name || variant?.name, variant?.trackInventory);
  }
  return map;
}

function expectedQtyFor(stock, platform, rules) {
  const base = Math.max(0, Number(stock || 0));
  if (!rules) return base;
  const shares = rules.channelShares || {};
  const key = Object.prototype.hasOwnProperty.call(shares, platform) ? platform : String(platform).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(shares, key)) return base;
  const share = Number(shares[key]);
  if (!Number.isFinite(share) || share < 0) return base;
  const safetyBuffer = Math.max(0, Math.floor(Number(rules.safetyBuffer ?? 2)));
  const distributable = Math.max(0, base - safetyBuffer);
  return Math.floor((distributable * share) / 100);
}

async function scanChannelStock(companyId, prisma = safeGetPrisma()) {
  const cid = String(companyId || '');
  const connections = prisma?.marketplaceChannelConnection?.findMany
    ? await prisma.marketplaceChannelConnection.findMany({
        where: { companyId: cid, status: 'CONNECTED' },
      })
    : [];
  if (!connections || connections.length === 0) {
    throw httpError(400, 'اربط قناة بيع أولاً لفحص المخزون.');
  }

  const policy = await stage3Service.getInventorySyncPolicy(cid, prisma);
  const tolerance = Math.max(0, Number(policy?.toleranceQty ?? 2));
  const rules = await loadDistributionRules(cid, prisma);
  const skuMap = await loadMaxpSkus(cid, prisma);
  const existingTickets = await stage3Service.listStockTickets(cid, prisma);
  const existingById = new Map(existingTickets.map((t) => [t.itemKey || t.id, t]));

  const channels = [];
  const ticketsCreated = [];
  let scannedCount = 0;
  let anyComplete = false;

  for (const conn of connections) {
    const platform = String(conn.platform || '').toLowerCase();
    const country = String(conn.country || 'EGY').toUpperCase();
    let listings = [];
    let truncated = false;
    let error = null;

    try {
      const creds = opsService.decryptConfig(conn.encryptedConfig || '');
      let result;
      if (platform === 'shopify') result = await fetchShopifyListings(creds);
      else if (platform === 'woocommerce') result = await fetchWooListings(creds);
      else if (platform === 'amazon') result = await fetchAmazonListings(creds, country);
      else throw httpError(400, 'مزامنة المخزون غير متاحة حاليًا لهذه المنصة.');
      listings = result.listings;
      truncated = result.truncated;
    } catch (err) {
      error = err?.message || 'تعذر قراءة مخزون القناة.';
    }

    if (error) {
      channels.push({ platform, country, scanned: 0, error });
      continue;
    }

    scannedCount += listings.length;
    const foundSet = new Set();
    for (const listing of listings) {
      const maxpEntry = skuMap.get(listing.sku);
      if (!maxpEntry || maxpEntry.ambiguous) continue;
      const expected = expectedQtyFor(maxpEntry.stock, platform, rules);
      const diff = listing.quantity - expected;
      if (Math.abs(diff) <= tolerance) continue;
      const id = `tkt-${platform}-${country}-${listing.sku}`;
      const prev = existingById.get(id);
      const ticket = {
        id,
        sku: listing.sku,
        productName: listing.productName || maxpEntry.name || listing.sku,
        channel: platform,
        country,
        maxpQty: expected,
        channelQty: listing.quantity,
        diff,
        status: 'UNRESOLVED',
        resolution: null,
        createdAt: prev?.createdAt || new Date().toISOString(),
        remote: listing.remote,
      };
      const saved = await stage3Service.upsertStockTicket(cid, id, ticket, prisma);
      foundSet.add(id);
      ticketsCreated.push(saved);
    }

    channels.push({ platform, country, scanned: listings.length, error: null });

    if (!truncated) {
      anyComplete = true;
      for (const ticket of existingTickets) {
        if (ticket?.status !== 'UNRESOLVED') continue;
        const key = ticket.itemKey || ticket.id;
        const sameChannel =
          String(ticket.channel || '').toLowerCase() === platform &&
          String(ticket.country || '').toUpperCase() === country;
        if (sameChannel && !foundSet.has(key) && !foundSet.has(ticket.id)) {
          await stage3Service.deleteStockTicket(cid, key, prisma);
        }
      }
    }
  }

  if (anyComplete) {
    for (const ticket of existingTickets) {
      if (ticket?.status !== 'UNRESOLVED') continue;
      if (!ticket.country) {
        await stage3Service.deleteStockTicket(cid, ticket.itemKey || ticket.id, prisma);
      }
    }
  }

  const tickets = await stage3Service.listStockTickets(cid, prisma);
  return {
    scannedCount,
    ticketsCreatedOrUpdated: ticketsCreated.length,
    channels,
    tickets,
  };
}

async function pushShopifyStock(creds, remote, qty) {
  const host = shopifyHost(creds.storeUrl);
  const itemId = remote?.inventoryItemId;
  if (itemId === undefined || itemId === null || itemId === '') {
    throw httpError(409, 'أعد فحص المخزون أولاً.');
  }
  const headers = { 'X-Shopify-Access-Token': creds.apiSecret, Accept: 'application/json' };
  const levelsRes = await stockFetch(
    `https://${host}/admin/api/2024-10/inventory_levels.json?inventory_item_ids=${encodeURIComponent(itemId)}`,
    { method: 'GET', headers },
  );
  const levelsJson = await readJson(levelsRes);
  if (!levelsRes.ok) throw platformResponseError(levelsRes, levelsJson, 'Shopify');
  const levels = Array.isArray(levelsJson?.inventory_levels) ? levelsJson.inventory_levels : [];
  if (levels.length > 1) {
    throw httpError(409, 'المنتج موزع على أكثر من موقع في Shopify. عدّل الكمية من Shopify.');
  }
  if (levels.length === 0) throw httpError(409, 'أعد فحص المخزون أولاً.');

  const setRes = await stockFetch(`https://${host}/admin/api/2024-10/inventory_levels/set.json`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      location_id: levels[0].location_id,
      inventory_item_id: itemId,
      available: qty,
    }),
  });
  const setJson = await readJson(setRes);
  if (!setRes.ok) throw platformResponseError(setRes, setJson, 'Shopify');
}

async function pushWooCommerceStock(creds, remote, qty) {
  await assertSafeOutboundUrl(creds.storeUrl);
  const base = String(creds.storeUrl || '').trim().replace(/\/+$/, '');
  const basicAuth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString('base64');
  const url = remote?.variationId
    ? `${base}/wp-json/wc/v3/products/${remote.productId}/variations/${remote.variationId}`
    : `${base}/wp-json/wc/v3/products/${remote?.productId}`;
  const res = await stockFetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ stock_quantity: qty }),
  });
  const json = await readJson(res);
  if (!res.ok) throw platformResponseError(res, json, 'WooCommerce');
}

async function pushAmazonStock(creds, remote, qty, country) {
  const sellerId = String(remote?.sellerId || creds.sellingPartnerId || '').trim();
  const productType = String(remote?.productType || '').trim();
  if (!sellerId || !productType) throw httpError(409, 'أعد فحص المخزون أولاً.');
  const marketplaceId =
    remote?.marketplaceId ||
    opsService.resolveAmazonMarketplace({ country, mode: 'production' }).marketplaceId;
  const accessToken = await getAmazonAccessToken(creds);
  const skuParam = encodeURIComponent(String(remote?.sku || ''));
  const url = `https://sellingpartnerapi-eu.amazon.com/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${skuParam}?marketplaceIds=${encodeURIComponent(marketplaceId)}`;
  const res = await stockFetch(url, {
    method: 'PATCH',
    headers: {
      'x-amz-access-token': accessToken,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      productType,
      patches: [
        {
          op: 'replace',
          path: '/attributes/fulfillment_availability',
          value: [{ fulfillment_channel_code: 'DEFAULT', quantity: qty }],
        },
      ],
    }),
  });
  const json = await readJson(res);
  const accepted = res.ok && String(json?.status || '').toUpperCase() === 'ACCEPTED';
  if (accepted) return;
  if (isTemporaryStatus(res.status)) {
    throw httpError(424, 'تعذر تحديث مخزون أمازون مؤقتًا. حاول مرة أخرى.');
  }
  const issueMessage = json?.issues?.[0]?.message || json?.errors?.[0]?.message;
  throw httpError(400, issueMessage || 'رفضت أمازون تحديث الكمية.');
}

async function pushTicketStock(companyId, ticketId, prisma = safeGetPrisma()) {
  const cid = String(companyId || '');
  const all = await stage3Service.listStockTickets(cid, prisma);
  const found = all.find((t) => t?.itemKey === ticketId || t?.id === ticketId);
  if (!found) throw httpError(404, 'التذكرة غير موجودة');
  if (found.status === 'RESOLVED') throw httpError(409, 'تمت معالجة التذكرة مسبقًا.');

  const country = String(found.country || '').trim().toUpperCase();
  const remote = found.remote;
  if (!country || !remote || typeof remote !== 'object') {
    throw httpError(409, 'أعد فحص المخزون أولاً.');
  }

  const platform = String(found.channel || remote.platform || '').toLowerCase();
  const connection = await opsService.getConnectionRecord(cid, platform, country, prisma);
  if (!connection || connection.status !== 'CONNECTED') {
    throw httpError(409, 'أعد ربط القناة أولاً.');
  }
  const creds = opsService.decryptConfig(connection.encryptedConfig || '');

  const rules = await loadDistributionRules(cid, prisma);
  const skuMap = await loadMaxpSkus(cid, prisma);
  const entry = skuMap.get(String(found.sku || '').trim());
  if (!entry || entry.ambiguous) {
    throw httpError(409, 'المنتج غير موجود في كتالوج MaxP، أو الـ SKU مكرر، أو تتبع مخزونه متوقف.');
  }
  const expected = expectedQtyFor(entry.stock, platform, rules);

  try {
    if (platform === 'shopify') {
      await pushShopifyStock(creds, remote, expected);
    } else if (platform === 'woocommerce') {
      await pushWooCommerceStock(creds, remote, expected);
    } else if (platform === 'amazon') {
      await pushAmazonStock(creds, { ...remote, sku: remote.sku || found.sku }, expected, country);
    } else {
      throw httpError(400, 'مزامنة المخزون غير متاحة حاليًا لهذه المنصة.');
    }
  } catch (err) {
    if (!err.statusCode) err.statusCode = 400;
    throw err;
  }

  const { itemKey: _itemKey, updatedAt: _updatedAt, ...ticketData } = found;
  return stage3Service.upsertStockTicket(
    cid,
    found.itemKey || found.id,
    {
      ...ticketData,
      id: found.id || found.itemKey,
      status: 'RESOLVED',
      resolution: 'PUSHED_TO_CHANNEL',
      pushedQty: expected,
      resolvedAt: new Date().toISOString(),
    },
    prisma,
  );
}

module.exports = {
  scanChannelStock,
  pushTicketStock,
};
