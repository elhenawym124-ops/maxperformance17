const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { safeJsonParse } = require('../utils/jsonUtils');

let _tablesEnsured = false;

const MAX_WEBHOOK_ATTEMPTS = 8;
const MAX_CONSECUTIVE_FAILURES = 25;
// 7 retry intervals after initial attempt = 8 total attempts (~4 hours span)
const DEFAULT_RETRY_DELAYS_MS = [15000, 60000, 300000, 900000, 1800000, 3600000, 7200000];

const WEBHOOK_TOPICS = [
  { key: 'order.created', aliases: ['orders/create'], category: 'orders', labelAr: 'طلب جديد', labelEn: 'Order created' },
  { key: 'order.status_updated', aliases: ['orders/updated'], category: 'orders', labelAr: 'تحديث حالة الطلب', labelEn: 'Order status updated' },
  { key: 'orders/paid', aliases: ['order.paid'], category: 'orders', labelAr: 'دفع الطلب', labelEn: 'Order paid' },
  { key: 'orders/cancelled', aliases: ['order.cancelled'], category: 'orders', labelAr: 'إلغاء الطلب', labelEn: 'Order cancelled' },
  { key: 'fulfillments/create', aliases: ['fulfillment.created'], category: 'fulfillments', labelAr: 'إنشاء شحنة / تنفيذ', labelEn: 'Fulfillment created' },
  { key: 'refunds/create', aliases: ['refund.created'], category: 'orders', labelAr: 'استرداد / مرتجع', labelEn: 'Refund created' },
  { key: 'products/create', aliases: ['product.created'], category: 'products', labelAr: 'إضافة منتج', labelEn: 'Product created' },
  { key: 'products/update', aliases: ['product.updated'], category: 'products', labelAr: 'تعديل منتج', labelEn: 'Product updated' },
  { key: 'products/delete', aliases: ['product.deleted'], category: 'products', labelAr: 'حذف منتج', labelEn: 'Product deleted' },
  { key: 'inventory_levels/update', aliases: ['inventory.updated'], category: 'inventory', labelAr: 'تحديث رصيد المخزون', labelEn: 'Inventory level updated' },
  { key: 'customers/create', aliases: ['customer.created'], category: 'customers', labelAr: 'إضافة عميل', labelEn: 'Customer created' },
  { key: 'customers/update', aliases: ['customer.updated'], category: 'customers', labelAr: 'تحديث بيانات عميل', labelEn: 'Customer updated' },
];

function getRetryDelaysMs() {
  const raw = process.env.WEBHOOK_RETRY_DELAYS_MS;
  if (raw) {
    const parsed = String(raw)
      .split(',')
      .map((x) => parseInt(x.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 0);
    if (parsed.length > 0) return parsed;
  }
  return DEFAULT_RETRY_DELAYS_MS;
}

function getTopicAliases(eventName) {
  const normalized = String(eventName || '').trim().toLowerCase();
  const topic = WEBHOOK_TOPICS.find(
    (t) => t.key.toLowerCase() === normalized || (t.aliases || []).some((a) => a.toLowerCase() === normalized),
  );
  if (!topic) return [normalized];
  return [topic.key.toLowerCase(), ...(topic.aliases || []).map((a) => a.toLowerCase())];
}

function webhookMatchesEvent(webhook, eventName) {
  const subscribed = String(webhook?.events || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (subscribed.includes('*') || subscribed.includes('all')) return true;
  const targets = new Set(getTopicAliases(eventName));
  return subscribed.some((ev) => targets.has(ev));
}

function sanitizeWebhookFilters(filters) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return null;
  const out = {};
  if (Array.isArray(filters.statuses) && filters.statuses.length > 0) {
    out.statuses = [...new Set(filters.statuses.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))].slice(0, 30);
  }
  if (Array.isArray(filters.paymentMethods) && filters.paymentMethods.length > 0) {
    out.paymentMethods = [...new Set(filters.paymentMethods.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))].slice(0, 20);
  }
  if (Array.isArray(filters.sourceTypes) && filters.sourceTypes.length > 0) {
    out.sourceTypes = [...new Set(filters.sourceTypes.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  }
  if (filters.minTotal !== undefined && filters.minTotal !== null && filters.minTotal !== '') {
    const min = Number(filters.minTotal);
    if (Number.isFinite(min) && min >= 0) out.minTotal = min;
  }
  if (filters.maxTotal !== undefined && filters.maxTotal !== null && filters.maxTotal !== '') {
    const max = Number(filters.maxTotal);
    if (Number.isFinite(max) && max >= 0) out.maxTotal = max;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function sanitizeIncludeFields(includeFields) {
  if (!includeFields) return null;
  const list = Array.isArray(includeFields)
    ? includeFields
    : String(includeFields)
        .split(',')
        .map((s) => s.trim());
  const cleaned = [...new Set(list.filter((s) => /^[a-zA-Z0-9_.-]+$/.test(s)))].slice(0, 50);
  return cleaned.length > 0 ? cleaned.join(',') : null;
}

function matchesWebhookFilters(payload, filters) {
  const clean = sanitizeWebhookFilters(
    typeof filters === 'string' ? safeJsonParse(filters, null) : filters,
  );
  if (!clean) return true;
  const order = payload?.order || payload?.data || {};
  const total = Number(order?.financials?.total ?? order?.total ?? NaN);
  const status = String(order?.status || '').toUpperCase();
  const payMethod = String(order?.financials?.paymentMethod ?? order?.paymentMethod ?? '').toUpperCase();
  const source = String(order?.sourceType || '').toLowerCase();

  if (clean.statuses && status && !clean.statuses.includes(status)) return false;
  if (clean.paymentMethods && payMethod && !clean.paymentMethods.includes(payMethod)) return false;
  if (clean.sourceTypes && source && !clean.sourceTypes.includes(source)) return false;
  if (clean.minTotal !== undefined && Number.isFinite(total) && total < clean.minTotal) return false;
  if (clean.maxTotal !== undefined && Number.isFinite(total) && total > clean.maxTotal) return false;
  return true;
}

function getNestedValue(obj, pathStr) {
  const parts = String(pathStr || '').split('.').filter(Boolean);
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[p];
  }
  return cur;
}

function setNestedValue(target, pathStr, value) {
  if (value === undefined) return;
  const parts = String(pathStr || '').split('.').filter(Boolean);
  let cur = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const k = parts[i];
    if (!cur[k] || typeof cur[k] !== 'object' || Array.isArray(cur[k])) {
      cur[k] = {};
    }
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
}

function projectWebhookPayload(payload, includeFields) {
  const clean = sanitizeIncludeFields(includeFields);
  if (!clean || !payload || typeof payload !== 'object') return payload;
  const fields = clean.split(',');
  const out = {
    event: payload.event,
    eventId: payload.eventId,
    timestamp: payload.timestamp,
    ...(payload.company ? { company: payload.company } : {}),
  };
  for (const field of fields) {
    let val = getNestedValue(payload, field);
    let targetPath = field;
    if (val === undefined && payload.order && getNestedValue(payload.order, field) !== undefined) {
      val = getNestedValue(payload.order, field);
      targetPath = `order.${field}`;
    } else if (val === undefined && payload.data && getNestedValue(payload.data, field) !== undefined) {
      val = getNestedValue(payload.data, field);
      targetPath = `data.${field}`;
    }
    if (val !== undefined) {
      setNestedValue(out, targetPath, val);
    }
  }
  return out;
}

/**
 * 🛡️ Self-healing DDL: Ensure order webhook tables and retry/filter columns exist in PostgreSQL
 * even before `prisma db push` runs on production.
 */
async function ensureTablesExist() {
  if (_tablesEnsured) return;
  try {
    const prisma = getSharedPrismaClient();
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "order_webhook_configs" (
        "id" TEXT PRIMARY KEY,
        "companyId" TEXT NOT NULL,
        "name" TEXT DEFAULT 'Webhook Endpoint',
        "url" TEXT NOT NULL,
        "secret" TEXT NOT NULL,
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "events" TEXT NOT NULL DEFAULT 'order.created',
        "includeFields" TEXT,
        "filters" JSONB,
        "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
        "autoDisabledReason" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "lastTriggeredAt" TIMESTAMP(3),
        "lastStatusCode" INTEGER,
        "lastError" TEXT,
        "failureCount" INTEGER NOT NULL DEFAULT 0,
        "successCount" INTEGER NOT NULL DEFAULT 0
      )
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "order_webhook_configs" ADD COLUMN IF NOT EXISTS "includeFields" TEXT`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "order_webhook_configs" ADD COLUMN IF NOT EXISTS "filters" JSONB`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "order_webhook_configs" ADD COLUMN IF NOT EXISTS "consecutiveFailures" INTEGER NOT NULL DEFAULT 0`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "order_webhook_configs" ADD COLUMN IF NOT EXISTS "autoDisabledReason" TEXT`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "order_webhook_configs_companyId_idx" ON "order_webhook_configs"("companyId")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "order_webhook_configs_companyId_isActive_idx" ON "order_webhook_configs"("companyId", "isActive")`);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "order_webhook_logs" (
        "id" TEXT PRIMARY KEY,
        "webhookId" TEXT NOT NULL,
        "companyId" TEXT NOT NULL,
        "event" TEXT NOT NULL,
        "orderId" TEXT,
        "orderNumber" TEXT,
        "payload" JSONB,
        "requestHeaders" JSONB,
        "responseStatus" INTEGER,
        "responseBody" TEXT,
        "durationMs" INTEGER,
        "isSuccess" BOOLEAN NOT NULL DEFAULT false,
        "attemptCount" INTEGER NOT NULL DEFAULT 1,
        "nextRetryAt" TIMESTAMP(3),
        "status" TEXT NOT NULL DEFAULT 'DELIVERED',
        "error" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "order_webhook_logs" ADD COLUMN IF NOT EXISTS "attemptCount" INTEGER NOT NULL DEFAULT 1`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "order_webhook_logs" ADD COLUMN IF NOT EXISTS "nextRetryAt" TIMESTAMP(3)`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "order_webhook_logs" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'DELIVERED'`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "order_webhook_logs_webhookId_createdAt_idx" ON "order_webhook_logs"("webhookId", "createdAt")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "order_webhook_logs_companyId_createdAt_idx" ON "order_webhook_logs"("companyId", "createdAt")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "order_webhook_logs_orderId_idx" ON "order_webhook_logs"("orderId")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "order_webhook_logs_status_nextRetryAt_idx" ON "order_webhook_logs"("status", "nextRetryAt")`);
    _tablesEnsured = true;
  } catch (err) {
    console.warn('⚠️ [ORDER-WEBHOOK] Auto-migration check:', err.message);
  }
}

/**
 * Generate a cryptographically secure 32-byte secret key (64 hex characters)
 */
function generateSecret() {
  return 'whsec_' + crypto.randomBytes(32).toString('hex');
}

/**
 * Mask a webhook secret so raw secrets are never re-exposed after creation.
 */
function maskWebhookSecret(secret) {
  const raw = String(secret || '');
  if (!raw) return '';
  if (raw.length <= 10) return '••••••••';
  const prefix = raw.startsWith('whsec_') ? raw.slice(0, 10) : raw.slice(0, 4);
  const last4 = raw.slice(-4);
  return `${prefix}••••••••${last4}`;
}

/**
 * Serialize webhook config without plaintext secret (unless exposeSecret is explicitly true).
 */
function serializeWebhook(webhook, { exposeSecret = false } = {}) {
  if (!webhook || typeof webhook !== 'object') return webhook;
  const { secret, filters, ...rest } = webhook;
  const rawSecret = String(secret || '');
  const parsedFilters = typeof filters === 'string' ? safeJsonParse(filters, null) : (filters || null);
  return {
    ...rest,
    filters: parsedFilters,
    includeFields: webhook.includeFields || null,
    consecutiveFailures: Number(webhook.consecutiveFailures || 0),
    autoDisabledReason: webhook.autoDisabledReason || null,
    secretPrefix: rawSecret ? (rawSecret.startsWith('whsec_') ? rawSecret.slice(0, 10) : rawSecret.slice(0, 4)) : null,
    secretLast4: rawSecret.length >= 4 ? rawSecret.slice(-4) : null,
    maskedSecret: maskWebhookSecret(rawSecret),
    hasSecret: Boolean(rawSecret),
    ...(exposeSecret ? { secret: rawSecret, secretOnce: rawSecret } : {}),
  };
}

/**
 * Sign payload using HMAC-SHA256
 */
function signPayload(payloadString, secret) {
  if (!secret) return '';
  const cleanSecret = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  return crypto.createHmac('sha256', cleanSecret).update(payloadString, 'utf8').digest('hex');
}

/**
 * Extract and clean all distinct phone numbers associated with an order/customer
 */
function extractAllPhones(order, customer, parsedMetadata, shippingAddressObj) {
  const phones = new Set();

  const addCandidate = (val) => {
    if (!val) return;
    const str = String(val).trim();
    if (str.length >= 7 && str.length <= 25) {
      phones.add(str);
    }
  };

  addCandidate(order.customerPhone);
  addCandidate(customer?.phone);
  addCandidate(customer?.phoneNormalized);
  addCandidate(shippingAddressObj?.phone);
  addCandidate(shippingAddressObj?.secondaryPhone);
  addCandidate(shippingAddressObj?.phone2);
  addCandidate(shippingAddressObj?.altPhone);

  if (parsedMetadata?.secondaryPhone) addCandidate(parsedMetadata.secondaryPhone);
  if (parsedMetadata?.altPhone) addCandidate(parsedMetadata.altPhone);
  if (parsedMetadata?.whatsappPhone) addCandidate(parsedMetadata.whatsappPhone);

  // Extract phone patterns from customer notes if available
  const notesText = `${order.notes || ''} ${order.customerNotes || ''}`;
  const phoneRegex = /(?:\+?20|0)?1[0125][0-9]{8}/g;
  const matches = notesText.match(phoneRegex);
  if (matches) {
    matches.forEach(addCandidate);
  }

  return Array.from(phones);
}

/**
 * Parse structured shipping address object from string or object
 */
function parseAddress(rawAddress) {
  if (!rawAddress) return {};
  if (typeof rawAddress === 'object') return rawAddress;
  try {
    const parsed = JSON.parse(rawAddress);
    if (typeof parsed === 'object' && parsed !== null) return parsed;
  } catch (_) {}
  return { fullAddress: String(rawAddress) };
}

/**
 * 📦 Build the rich, comprehensive payload containing EVERY detail of the order
 */
function buildFullOrderPayload({ order, company, event = 'order.created', deliveryId = null, extraData = null }) {
  const parsedMetadata = typeof order.metadata === 'string'
    ? safeJsonParse(order.metadata, {})
    : (order.metadata || {});

  const customer = order.customer || {};
  const shippingAddressObj = parseAddress(order.shippingAddress || order.customerAddress);
  const billingAddressObj = parseAddress(order.billingAddress);

  const customerName = (
    order.customerName ||
    `${customer.firstName || ''} ${customer.lastName || ''}`.trim() ||
    shippingAddressObj?.name ||
    'عميل غير محدد'
  );

  const nameParts = customerName.split(' ');
  const firstName = customer.firstName || nameParts[0] || customerName;
  const lastName = customer.lastName || nameParts.slice(1).join(' ') || '';

  const allPhones = extractAllPhones(order, customer, parsedMetadata, shippingAddressObj);
  const primaryPhone = order.customerPhone || customer.phone || allPhones[0] || null;
  const secondaryPhone = (
    shippingAddressObj?.secondaryPhone ||
    shippingAddressObj?.phone2 ||
    allPhones.find(p => p !== primaryPhone) ||
    null
  );

  // Items and Variants
  const items = Array.isArray(order.orderItems) ? order.orderItems.map((item) => {
    const itemMetadata = typeof item.metadata === 'string'
      ? safeJsonParse(item.metadata, {})
      : (item.metadata || {});

    const variant = item.productVariant || {};
    const product = item.product || {};

    const color = item.productColor || variant.color || itemMetadata.color || null;
    const size = item.productSize || variant.size || itemMetadata.size || null;
    const sku = item.productSku || variant.sku || product.sku || null;
    const image = item.productImage || variant.image || product.image || null;

    return {
      id: item.id,
      productId: item.productId || null,
      productName: item.productName || product.name || 'منتج غير محدد',
      productSku: sku,
      productImage: image,
      quantity: Number(item.quantity) || 1,
      unitPrice: Number(item.price) || 0,
      totalPrice: Number(item.total) || 0,
      basePrice: item.basePrice !== null && item.basePrice !== undefined ? Number(item.basePrice) : null,
      merchantPrice: item.merchantPrice !== null && item.merchantPrice !== undefined ? Number(item.merchantPrice) : null,
      variant: {
        variantId: item.variantId || variant.id || null,
        color,
        size,
        sku,
        image,
        attributes: variant.attributes || itemMetadata.attributes || {
          ...(color ? { color } : {}),
          ...(size ? { size } : {}),
        }
      },
      details: item.productDetails || itemMetadata.details || null
    };
  }) : [];

  // Session, Telemetry, and IP
  const sessionDetails = parsedMetadata.sessionDetails || {};
  const attribution = parsedMetadata.attribution || {};
  const trafficSource = sessionDetails.trafficSource || {};

  const clientIp = (
    sessionDetails.ip ||
    parsedMetadata.clientIp ||
    parsedMetadata.ip ||
    order.registration_ip ||
    null
  );

  const ipCity = sessionDetails.ipCity || null;
  const ipGovernorate = sessionDetails.ipGovernorate || null;
  const ipCountry = sessionDetails.ipCountry || 'EG';

  // Financials
  const subtotal = Number(order.subtotal ?? 0);
  const shippingCost = Number(order.shipping ?? 0);
  const discountAmount = Number(order.discount ?? 0);
  const taxAmount = Number(order.tax ?? 0);
  const total = Number(order.total ?? (subtotal + shippingCost - discountAmount));

  // Resolved Address
  const fullAddress = (
    shippingAddressObj.fullAddress ||
    shippingAddressObj.address ||
    order.customerAddress ||
    order.shippingAddress ||
    ''
  );

  const city = order.city || shippingAddressObj.city || null;
  const governorate = order.governorate || shippingAddressObj.governorate || shippingAddressObj.state || null;

  return {
    event,
    eventId: deliveryId || crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...(extraData ? { statusUpdate: extraData } : {}),
    company: {
      id: company?.id || order.companyId,
      name: company?.name || null,
      slug: company?.slug || null,
    },
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      customStatusCode: order.customStatusCode || null,
      sourceType: order.sourceType || 'storefront',
      orderSource: order.orderSource || 'REGULAR',
      externalId: order.externalId || null,
      createdAt: order.createdAt ? new Date(order.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: order.updatedAt ? new Date(order.updatedAt).toISOString() : new Date().toISOString(),
      confirmedAt: order.confirmedAt ? new Date(order.confirmedAt).toISOString() : null,
      scheduledDeliveryDate: order.scheduledDeliveryDate ? new Date(order.scheduledDeliveryDate).toISOString() : null,

      customer: {
        id: customer.id || order.customerId || null,
        name: customerName,
        firstName,
        lastName,
        phone: primaryPhone,
        phoneNormalized: customer.phoneNormalized || (primaryPhone ? primaryPhone.replace(/\s+/g, '') : null),
        secondaryPhone,
        allPhones,
        email: order.customerEmail || customer.email || null,
        notes: customer.notes || null,
      },

      shipping: {
        recipientName: shippingAddressObj.name || customerName,
        recipientPhone: shippingAddressObj.phone || primaryPhone,
        secondaryPhone: shippingAddressObj.secondaryPhone || secondaryPhone,
        address: fullAddress,
        street: shippingAddressObj.street || shippingAddressObj.address || null,
        building: shippingAddressObj.building || shippingAddressObj.buildingNumber || null,
        floor: shippingAddressObj.floor || null,
        apartment: shippingAddressObj.apartment || shippingAddressObj.flat || null,
        landmark: shippingAddressObj.landmark || null,
        city,
        governorate,
        country: shippingAddressObj.country || 'EG',
        postalCode: shippingAddressObj.postalCode || shippingAddressObj.zipCode || null,
        shippingCost,
      },

      billing: {
        address: billingAddressObj.address || fullAddress,
        city: billingAddressObj.city || city,
        governorate: billingAddressObj.governorate || governorate,
        country: billingAddressObj.country || 'EG',
      },

      financials: {
        subtotal,
        shippingCost,
        discountAmount,
        taxAmount,
        total,
        currency: order.currency || company?.currency || 'EGP',
        paymentMethod: order.paymentMethod || 'CASH',
        paymentStatus: order.paymentStatus || 'PENDING',
        codDepositAmount: order.codDepositAmount ? Number(order.codDepositAmount) : 0,
        codDepositPaid: Boolean(order.codDepositPaid),
        couponCode: parsedMetadata.couponCode || (parsedMetadata.coupon ? parsedMetadata.coupon.code : null) || null,
        discountReason: parsedMetadata.discountReason || null,
      },

      items,

      notes: {
        customerNotes: order.notes || null,
        orderNotes: parsedMetadata.orderNotes || null,
        confirmationNotes: order.confirmationNotes || null,
      },

      attribution: {
        utm_source: attribution.utm_source || attribution.source || trafficSource.source || null,
        utm_medium: attribution.utm_medium || attribution.medium || trafficSource.medium || null,
        utm_campaign: attribution.utm_campaign || attribution.campaign || trafficSource.campaignName || null,
        utm_term: attribution.utm_term || attribution.term || null,
        utm_content: attribution.utm_content || attribution.content || null,
        platform: attribution.platform || trafficSource.platform || null,
        referrer: attribution.referrer || trafficSource.referrer || null,
        landingPath: attribution.landingPath || trafficSource.landingPath || null,
        fbclid: attribution.fbclid || null,
        gclid: attribution.gclid || null,
        ttclid: attribution.ttclid || null,
        adId: attribution.adId || trafficSource.adId || null,
        adSetId: attribution.adSetId || trafficSource.adSetId || null,
        campaignId: attribution.campaignId || trafficSource.campaignId || null,
      },

      telemetry: {
        clientIp,
        ipCity,
        ipGovernorate,
        ipCountry,
        userAgent: sessionDetails.userAgent || parsedMetadata.userAgent || null,
        durationSeconds: sessionDetails.durationSeconds || 0,
        pagesVisitedCount: Array.isArray(sessionDetails.pagesVisited) ? sessionDetails.pagesVisited.length : 0,
        firstSeenAt: sessionDetails.firstSeenAt || null,
        sessionStartedAt: sessionDetails.sessionStartedAt || null,
      },

      metadata: parsedMetadata,
    },
  };
}

/**
 * Dispatch HTTP POST request to a single webhook endpoint
 */
async function sendWebhook(
  webhook,
  event,
  payload,
  orderId = null,
  orderNumber = null,
  retryContext = {},
) {
  const deliveryId = crypto.randomUUID();
  const timestamp = Math.floor(Date.now() / 1000);
  const cleanPayload = payload && typeof payload === 'object' ? { ...payload } : payload;
  if (cleanPayload && typeof cleanPayload === 'object' && '_meta' in cleanPayload) {
    delete cleanPayload._meta;
  }
  const payloadString = JSON.stringify(cleanPayload);
  const signature = signPayload(payloadString, webhook.secret);

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'MaxP-Webhook/1.0',
    'X-Webhook-Event': event,
    'X-Webhook-Delivery': deliveryId,
    'X-Webhook-Timestamp': String(timestamp),
    'X-Webhook-Signature': `sha256=${signature}`,
    'X-MaxP-Signature': signature,
  };

  const startTime = Date.now();
  let responseStatus = null;
  let responseBody = null;
  let isSuccess = false;
  let errorMessage = null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

    const res = await fetch(webhook.url, {
      method: 'POST',
      headers,
      body: payloadString,
      signal: controller.signal,
    });

    clearTimeout(timeout);
    responseStatus = res.status;
    isSuccess = res.status >= 200 && res.status < 300;

    const text = await res.text().catch(() => '');
    responseBody = text.slice(0, 1000); // truncate response body to 1000 chars

    if (!isSuccess) {
      errorMessage = `HTTP ${res.status}: ${res.statusText || responseBody || 'Request failed'}`;
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      errorMessage = 'Timeout: Target endpoint took longer than 10 seconds to respond';
    } else {
      errorMessage = err.message || 'Network error';
    }
  }

  const durationMs = Date.now() - startTime;
  const attemptCount = Number(retryContext.attempt || payload?._meta?.attempt || 1);
  const existingLogId = retryContext.logId || payload?._meta?.logId || null;
  const isTest = event === 'test.ping' || Boolean(retryContext.noRetry || payload?._meta?.noRetry);
  const delays = getRetryDelaysMs();
  const canRetry = !isSuccess && !isTest && attemptCount < Math.min(MAX_WEBHOOK_ATTEMPTS, delays.length + 1);
  const nextDelayMs = canRetry ? delays[Math.max(0, attemptCount - 1)] : null;
  const nextRetryAt = canRetry ? new Date(Date.now() + nextDelayMs) : null;
  const deliveryStatus = isSuccess ? 'DELIVERED' : canRetry ? 'RETRY_SCHEDULED' : 'FAILED';
  const cleanOrderNumber = typeof orderNumber === 'string' ? orderNumber : null;

  // Record/update delivery log & stats in database
  try {
    const prisma = getSharedPrismaClient();
    await ensureTablesExist();

    const logId = existingLogId || crypto.randomUUID();
    if (existingLogId) {
      await prisma.$executeRawUnsafe(`
        UPDATE "order_webhook_logs"
        SET "responseStatus" = $1,
            "responseBody" = $2,
            "durationMs" = $3,
            "isSuccess" = $4,
            "attemptCount" = $5,
            "nextRetryAt" = $6,
            "status" = $7,
            "error" = $8
        WHERE "id" = $9 AND "companyId" = $10
      `,
        responseStatus,
        responseBody,
        durationMs,
        isSuccess,
        attemptCount,
        nextRetryAt,
        deliveryStatus,
        errorMessage,
        logId,
        webhook.companyId,
      );
    } else {
      await prisma.$executeRawUnsafe(`
        INSERT INTO "order_webhook_logs"
        ("id", "webhookId", "companyId", "event", "orderId", "orderNumber", "payload", "requestHeaders", "responseStatus", "responseBody", "durationMs", "isSuccess", "attemptCount", "nextRetryAt", "status", "error", "createdAt")
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16, NOW())
      `,
        logId,
        webhook.id,
        webhook.companyId,
        event,
        orderId,
        cleanOrderNumber,
        payloadString,
        JSON.stringify(headers),
        responseStatus,
        responseBody,
        durationMs,
        isSuccess,
        attemptCount,
        nextRetryAt,
        deliveryStatus,
        errorMessage,
      );
    }

    // Update config stats (+ auto-disable guard on chronic failures)
    const nextConsecutive = isSuccess ? 0 : (Number(webhook.consecutiveFailures || 0) + 1);
    const shouldAutoDisable = !isSuccess && !isTest && deliveryStatus === 'FAILED' && nextConsecutive >= MAX_CONSECUTIVE_FAILURES;
    await prisma.$executeRawUnsafe(`
      UPDATE "order_webhook_configs"
      SET
        "lastTriggeredAt" = NOW(),
        "lastStatusCode" = $1,
        "lastError" = $2,
        "successCount" = "successCount" + $3,
        "failureCount" = "failureCount" + $4,
        "consecutiveFailures" = CASE WHEN $5::boolean THEN 0 ELSE "consecutiveFailures" + 1 END,
        "isActive" = CASE WHEN $6::boolean THEN false ELSE "isActive" END,
        "autoDisabledReason" = CASE WHEN $6::boolean THEN $7 WHEN $5::boolean THEN NULL ELSE "autoDisabledReason" END,
        "updatedAt" = NOW()
      WHERE "id" = $8
    `,
      responseStatus,
      errorMessage,
      isSuccess ? 1 : 0,
      isSuccess ? 0 : 1,
      isSuccess,
      shouldAutoDisable,
      shouldAutoDisable ? `تم التعطيل تلقائياً بعد ${MAX_CONSECUTIVE_FAILURES} محاولة فاشلة متتالية` : null,
      webhook.id,
    );

    // Schedule asynchronous exponential backoff retry if recoverable
    if (canRetry && nextDelayMs !== null && typeof setTimeout === 'function') {
      const timer = setTimeout(() => {
        sendWebhook(webhook, event, cleanPayload, orderId, cleanOrderNumber, {
          attempt: attemptCount + 1,
          logId,
        }).catch(() => null);
      }, nextDelayMs);
      if (typeof timer.unref === 'function') timer.unref();
    }
  } catch (dbErr) {
    console.warn('⚠️ [ORDER-WEBHOOK] Error saving delivery log:', dbErr.message);
  }

  return {
    deliveryId,
    isSuccess,
    responseStatus,
    durationMs,
    errorMessage,
    responseBody,
    signature,
    headers,
    attemptCount,
    status: deliveryStatus,
    nextRetryAt,
  };
}

/**
 * 🚀 Main entry point to trigger order webhooks when an order is created
 * Runs asynchronously and never blocks or throws errors.
 */
function triggerOrderCreated(orderId, companyId) {
  if (!orderId || !companyId) return;

  // Run in next tick / background to guarantee zero latency on the main response
  setImmediate(async () => {
    try {
      await ensureTablesExist();
      const prisma = getSharedPrismaClient();

      // Find active webhooks for this company subscribed to order.created
      const activeWebhooks = await prisma.$queryRawUnsafe(`
        SELECT * FROM "order_webhook_configs"
        WHERE "companyId" = $1 AND "isActive" = true
      `, companyId);

      if (!activeWebhooks || activeWebhooks.length === 0) {
        return;
      }

      // Filter webhooks that listen to order.created (or alias / *)
      const matchedWebhooks = activeWebhooks.filter((wh) => webhookMatchesEvent(wh, 'order.created'));

      if (matchedWebhooks.length === 0) return;

      // Fetch the full order with relations
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          orderItems: {
            include: {
              product: true,
              productVariant: true,
            },
          },
          customer: true,
          company: {
            select: { id: true, name: true, slug: true, currency: true },
          },
        },
      });

      if (!order) return;

      const fullPayload = buildFullOrderPayload({
        order,
        company: order.company,
        event: 'order.created',
      });

      // Dispatch to each matched webhook applying filters & includeFields
      for (const webhook of matchedWebhooks) {
        if (!matchesWebhookFilters(fullPayload, webhook.filters)) continue;
        const outboundPayload = projectWebhookPayload(fullPayload, webhook.includeFields);
        sendWebhook(webhook, 'order.created', outboundPayload, order.id, order.orderNumber).catch(err => {
          console.warn(`⚠️ [ORDER-WEBHOOK] Webhook delivery failed for ${webhook.url}:`, err.message);
        });
      }
    } catch (err) {
      console.error('❌ [ORDER-WEBHOOK] triggerOrderCreated error:', err.message);
    }
  });
}

/**
 * 🔔 Trigger outgoing webhook when order status changes (order.status_updated)
 * Runs asynchronously and never blocks or throws errors.
 */
function triggerOrderStatusUpdated(orderId, companyId, previousStatus, currentStatus, notes = null) {
  if (!orderId || !companyId) return;

  setImmediate(async () => {
    try {
      await ensureTablesExist();
      const prisma = getSharedPrismaClient();

      const activeWebhooks = await prisma.$queryRawUnsafe(`
        SELECT * FROM "order_webhook_configs"
        WHERE "companyId" = $1 AND "isActive" = true
      `, companyId);

      if (!activeWebhooks || activeWebhooks.length === 0) return;

      const matchedWebhooks = activeWebhooks.filter((wh) => webhookMatchesEvent(wh, 'order.status_updated'));

      if (matchedWebhooks.length === 0) return;

      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          orderItems: {
            include: {
              product: true,
              productVariant: true,
            },
          },
          customer: true,
          company: {
            select: { id: true, name: true, slug: true, currency: true },
          },
        },
      });

      if (!order) return;

      const fullPayload = buildFullOrderPayload({
        order,
        company: order.company,
        event: 'order.status_updated',
        extraData: {
          previousStatus: previousStatus || null,
          currentStatus: currentStatus || order.status,
          statusChangeNotes: notes || null,
        },
      });

      for (const webhook of matchedWebhooks) {
        if (!matchesWebhookFilters(fullPayload, webhook.filters)) continue;
        const outboundPayload = projectWebhookPayload(fullPayload, webhook.includeFields);
        sendWebhook(webhook, 'order.status_updated', outboundPayload, order.id, order.orderNumber).catch(err => {
          console.warn(`⚠️ [ORDER-WEBHOOK] Status update webhook failed for ${webhook.url}:`, err.message);
        });
      }
    } catch (err) {
      console.error('❌ [ORDER-WEBHOOK] triggerOrderStatusUpdated error:', err.message);
    }
  });
}

/**
 * 🧪 Send a sample test webhook event
 */
async function testWebhook(webhookId, companyId) {
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();

  const webhooks = await prisma.$queryRawUnsafe(`
    SELECT * FROM "order_webhook_configs"
    WHERE "id" = $1 AND "companyId" = $2
    LIMIT 1
  `, webhookId, companyId);

  if (!webhooks || webhooks.length === 0) {
    throw new Error('الويب هوك المطلوب غير موجود');
  }

  const webhook = webhooks[0];

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, slug: true, currency: true },
  });

  const sampleOrder = {
    id: 'test_ord_' + crypto.randomBytes(4).toString('hex'),
    orderNumber: 'TEST-ORD-1001',
    status: 'PENDING',
    customStatusCode: null,
    sourceType: 'storefront',
    orderSource: 'REGULAR',
    externalId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    confirmedAt: null,
    scheduledDeliveryDate: null,
    customerName: 'أحمد محمود التست',
    customerPhone: '01012345678',
    customerEmail: 'test.customer@example.com',
    customerAddress: '15 شارع الثورة، مصر الجديدة، القاهرة',
    shippingAddress: JSON.stringify({
      name: 'أحمد محمود التست',
      phone: '01012345678',
      secondaryPhone: '01198765432',
      address: '15 شارع الثورة، مصر الجديدة، القاهرة',
      street: 'شارع الثورة',
      building: 'عمارة 15',
      floor: '4',
      apartment: '10',
      landmark: 'بجوار محطة المترو',
      city: 'مصر الجديدة',
      governorate: 'القاهرة',
      country: 'EG',
    }),
    billingAddress: null,
    city: 'مصر الجديدة',
    governorate: 'القاهرة',
    subtotal: 750,
    shipping: 50,
    discount: 50,
    tax: 0,
    total: 750,
    currency: company?.currency || 'EGP',
    paymentMethod: 'CASH',
    paymentStatus: 'PENDING',
    codDepositAmount: 0,
    codDepositPaid: false,
    notes: 'برجاء الاتصال قبل الوصول بنصف ساعة للتسليم',
    metadata: JSON.stringify({
      couponCode: 'WELCOME2026',
      discountReason: 'كوبون ترويجي 50 جنيه',
      attribution: {
        utm_source: 'facebook',
        utm_medium: 'cpc',
        utm_campaign: 'summer_sale_2026',
        utm_content: 'video_carousel_1',
        utm_term: 'fashion',
        platform: 'facebook',
        referrer: 'https://l.facebook.com/',
        landingPath: '/shop',
        fbclid: 'IwAR0123456789abcdef',
      },
      sessionDetails: {
        ip: '197.38.120.45',
        ipCity: 'Cairo',
        ipGovernorate: 'Cairo',
        ipCountry: 'EG',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        durationSeconds: 165,
        pagesVisited: [
          { path: '/', title: 'Home' },
          { path: '/shop', title: 'Shop' },
          { path: '/product/test-product', title: 'Product Detail' },
          { path: '/checkout', title: 'Checkout' }
        ],
        firstSeenAt: new Date(Date.now() - 165000).toISOString(),
        sessionStartedAt: new Date(Date.now() - 165000).toISOString(),
      },
    }),
    customer: {
      id: 'cust_sample_123',
      firstName: 'أحمد',
      lastName: 'محمود',
      phone: '01012345678',
      phoneNormalized: '+201012345678',
      email: 'test.customer@example.com',
      notes: 'عميل مميز سابق',
    },
    orderItems: [
      {
        id: 'item_sample_1',
        productId: 'prod_sample_1',
        productName: 'تيشيرت كاجوال قطني أوفر سايز',
        productSku: 'TSH-BLK-L',
        productImage: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=300',
        quantity: 2,
        price: 375,
        total: 750,
        basePrice: 220,
        merchantPrice: 260,
        productColor: 'أسود',
        productSize: 'L',
        productVariant: {
          id: 'var_sample_1',
          color: 'أسود',
          size: 'L',
          sku: 'TSH-BLK-L',
          image: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=300',
          attributes: { color: 'أسود', size: 'L' },
        },
      },
    ],
  };

  const payload = buildFullOrderPayload({
    order: sampleOrder,
    company: company || { id: companyId, name: 'Sample Store', slug: 'sample-store' },
    event: 'test.ping',
  });

  return await sendWebhook(webhook, 'test.ping', payload, sampleOrder.id, sampleOrder.orderNumber);
}

/**
 * Trigger a generic domain webhook event (products/*, inventory_levels/update, customers/*, fulfillments/create, refunds/create, orders/paid, orders/cancelled).
 */
function triggerDomainWebhook({ event, companyId, entityId = null, entityRef = null, data = {} }) {
  if (!event || !companyId) return;
  setImmediate(async () => {
    try {
      await ensureTablesExist();
      const prisma = getSharedPrismaClient();
      const activeWebhooks = await prisma.$queryRawUnsafe(
        `SELECT * FROM "order_webhook_configs" WHERE "companyId" = $1 AND "isActive" = true`,
        companyId,
      );
      if (!activeWebhooks || activeWebhooks.length === 0) return;
      const matched = activeWebhooks.filter((wh) => webhookMatchesEvent(wh, event));
      if (matched.length === 0) return;

      const envelope = {
        event,
        eventId: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        data,
      };
      for (const webhook of matched) {
        if (!matchesWebhookFilters(envelope, webhook.filters)) continue;
        const projected = projectWebhookPayload(envelope, webhook.includeFields);
        sendWebhook(webhook, event, projected, entityId, entityRef).catch(() => null);
      }
    } catch (err) {
      console.warn(`⚠️ [ORDER-WEBHOOK] triggerDomainWebhook(${event}) error:`, err?.message);
    }
  });
}

/**
 * Sweep and re-dispatch due retries from `order_webhook_logs` (crash/restart recovery).
 */
async function processDueWebhookRetries(limit = 25) {
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();
  if (typeof prisma?.$queryRawUnsafe !== 'function') return 0;

  const dueLogs = await prisma.$queryRawUnsafe(
    `SELECT l."id", l."webhookId", l."companyId", l."event", l."orderId", l."orderNumber", l."payload", l."attemptCount",
            w."url", w."secret", w."isActive", w."consecutiveFailures"
     FROM "order_webhook_logs" l
     INNER JOIN "order_webhook_configs" w ON w."id" = l."webhookId" AND w."companyId" = l."companyId"
     WHERE (l."status" = 'RETRY_SCHEDULED' OR l."status" = 'RETRY_PROCESSING')
       AND l."nextRetryAt" <= NOW()
       AND w."isActive" = true
     ORDER BY l."nextRetryAt" ASC
     LIMIT $1`,
    Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100),
  );

  let processed = 0;
  for (const row of dueLogs || []) {
    // Atomic row claim prevents duplicate dispatch across clustered PM2 instances
    const claimed = await prisma.$queryRawUnsafe(
      `UPDATE "order_webhook_logs"
       SET "status" = 'RETRY_PROCESSING', "nextRetryAt" = NOW() + INTERVAL '5 minutes'
       WHERE "id" = $1
         AND ("status" = 'RETRY_SCHEDULED' OR ("status" = 'RETRY_PROCESSING' AND "nextRetryAt" <= NOW()))
       RETURNING "id"`,
      row.id,
    );
    if (!Array.isArray(claimed) || claimed.length === 0) continue;

    const parsedPayload = typeof row.payload === 'string' ? safeJsonParse(row.payload, {}) : (row.payload || {});
    const webhook = {
      id: row.webhookId,
      companyId: row.companyId,
      url: row.url,
      secret: row.secret,
      isActive: row.isActive,
      consecutiveFailures: row.consecutiveFailures || 0,
    };
    await sendWebhook(webhook, row.event, parsedPayload, row.orderId, row.orderNumber, {
      attempt: (Number(row.attemptCount) || 1) + 1,
      logId: row.id,
    });
    processed += 1;
  }
  return processed;
}

/**
 * Manually trigger a single immediate retry for a specific OrderWebhookLog row
 * (used by Super Admin Developer Hub operational console).
 */
async function retryWebhookDeliveryByLogId(logId) {
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();
  const cleanId = String(logId || '').trim();
  if (!cleanId) {
    throw Object.assign(new Error('معرف سجل الويب هوك مطلوب'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  }

  let log = null;
  try {
    if (typeof prisma?.orderWebhookLog?.findUnique === 'function') {
      log = await prisma.orderWebhookLog.findUnique({
        where: { id: cleanId },
        include: { webhook: true },
      });
    }
  } catch (_) {
    log = null;
  }

  if (!log && typeof prisma?.$queryRawUnsafe === 'function') {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT l.*,
              w."url" AS "w_url", w."secret" AS "w_secret", w."isActive" AS "w_isActive", w."consecutiveFailures" AS "w_consecutiveFailures"
       FROM "order_webhook_logs" l
       INNER JOIN "order_webhook_configs" w ON w."id" = l."webhookId" AND w."companyId" = l."companyId"
       WHERE l."id" = $1
       LIMIT 1`,
      cleanId,
    );
    if (Array.isArray(rows) && rows[0]) {
      const r = rows[0];
      log = {
        ...r,
        webhook: {
          id: r.webhookId,
          companyId: r.companyId,
          url: r.w_url,
          secret: r.w_secret,
          isActive: r.w_isActive,
          consecutiveFailures: r.w_consecutiveFailures,
        },
      };
    }
  }

  if (!log || !log.webhook) {
    throw Object.assign(new Error('سجل التوصيل غير موجود'), { statusCode: 404, code: 'NOT_FOUND' });
  }
  if (!log.webhook.isActive) {
    throw Object.assign(
      new Error('الويب هوك موقوف حالياً — قم بتفعيله أولاً قبل إعادة الإرسال'),
      { statusCode: 400, code: 'WEBHOOK_DISABLED' },
    );
  }

  const parsedPayload = typeof log.payload === 'string'
    ? safeJsonParse(log.payload, {})
    : (log.payload || {});

  const result = await sendWebhook(
    log.webhook,
    log.event,
    parsedPayload,
    log.orderId || null,
    log.orderNumber || null,
    { attempt: (Number(log.attemptCount) || 1) + 1, logId: log.id },
  );

  return {
    logId: log.id,
    webhookId: log.webhook.id,
    companyId: log.companyId,
    event: log.event,
    ...result,
  };
}

// ─── Shared CRUD helpers (reused by both /order-webhooks and /public/ext/webhooks) ──

async function listWebhookConfigs(companyId) {
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();
  let webhooks = [];
  try {
    webhooks = await prisma.orderWebhookConfig.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
  } catch (_) {
    webhooks = await prisma.$queryRawUnsafe(
      `SELECT * FROM "order_webhook_configs" WHERE "companyId" = $1 ORDER BY "createdAt" DESC`,
      companyId,
    );
  }
  return (webhooks || []).map((wh) => serializeWebhook(wh));
}

async function createWebhookConfig({ companyId, url, secret, name, events, isActive = true, includeFields = null, filters = null }) {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl || (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://'))) {
    throw Object.assign(new Error('رابط الويب هوك غير صالح، يجب أن يبدأ بـ http:// أو https://'), { statusCode: 400 });
  }
  const finalSecret = secret && String(secret).trim() ? String(secret).trim() : generateSecret();
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();
  const webhookId = 'whk_' + crypto.randomBytes(12).toString('hex');
  const webhookName = name && String(name).trim() ? String(name).trim().slice(0, 120) : 'Webhook Endpoint';
  const webhookEvents = events && String(events).trim() ? String(events).trim() : 'order.created';
  const webhookIsActive = isActive !== undefined ? Boolean(isActive) : true;
  const cleanIncludeFields = sanitizeIncludeFields(includeFields);
  const cleanFilters = sanitizeWebhookFilters(filters);

  let created = null;
  try {
    created = await prisma.orderWebhookConfig.create({
      data: {
        id: webhookId,
        companyId,
        name: webhookName,
        url: cleanUrl,
        secret: finalSecret,
        events: webhookEvents,
        isActive: webhookIsActive,
        includeFields: cleanIncludeFields,
        filters: cleanFilters,
      },
    });
  } catch (_) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "order_webhook_configs"
       ("id", "companyId", "name", "url", "secret", "events", "includeFields", "filters", "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, NOW(), NOW())`,
      webhookId,
      companyId,
      webhookName,
      cleanUrl,
      finalSecret,
      webhookEvents,
      cleanIncludeFields,
      cleanFilters ? JSON.stringify(cleanFilters) : null,
      webhookIsActive,
    );
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "order_webhook_configs" WHERE "id" = $1 AND "companyId" = $2 LIMIT 1`,
      webhookId,
      companyId,
    );
    created = rows[0];
  }
  return serializeWebhook(created, { exposeSecret: true });
}

async function updateWebhookConfig({ companyId, id, url, secret, name, events, isActive, includeFields, filters }) {
  if (url !== undefined && !String(url).trim().startsWith('http')) {
    throw Object.assign(new Error('رابط الويب هوك غير صالح، يجب أن يبدأ بـ http:// أو https://'), { statusCode: 400 });
  }
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();
  const cleanSecret = typeof secret === 'string' && secret.trim() && !secret.includes('•') ? secret.trim() : undefined;
  const cleanIncludeFields = includeFields !== undefined ? sanitizeIncludeFields(includeFields) : undefined;
  const cleanFilters = filters !== undefined ? sanitizeWebhookFilters(filters) : undefined;

  let updated = null;
  try {
    const existing = await prisma.orderWebhookConfig.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!existing) return null;
    updated = await prisma.orderWebhookConfig.update({
      where: { id },
      data: {
        ...(url !== undefined && { url: String(url).trim() }),
        ...(cleanSecret !== undefined && { secret: cleanSecret }),
        ...(name !== undefined && { name: String(name).trim() }),
        ...(events !== undefined && { events: String(events).trim() }),
        ...(isActive !== undefined && { isActive: Boolean(isActive), ...(isActive ? { consecutiveFailures: 0, autoDisabledReason: null } : {}) }),
        ...(cleanIncludeFields !== undefined && { includeFields: cleanIncludeFields }),
        ...(cleanFilters !== undefined && { filters: cleanFilters }),
      },
    });
  } catch (_) {
    const existingRows = await prisma.$queryRawUnsafe(
      `SELECT "id" FROM "order_webhook_configs" WHERE "id" = $1 AND "companyId" = $2 LIMIT 1`,
      id,
      companyId,
    );
    if (!existingRows || existingRows.length === 0) return null;

    const updates = [];
    const values = [id, companyId];
    let idx = 3;
    if (url !== undefined) { updates.push(`"url" = $${idx++}`); values.push(String(url).trim()); }
    if (cleanSecret !== undefined) { updates.push(`"secret" = $${idx++}`); values.push(cleanSecret); }
    if (name !== undefined) { updates.push(`"name" = $${idx++}`); values.push(String(name).trim()); }
    if (events !== undefined) { updates.push(`"events" = $${idx++}`); values.push(String(events).trim()); }
    if (isActive !== undefined) {
      updates.push(`"isActive" = $${idx++}`); values.push(Boolean(isActive));
      if (isActive) { updates.push(`"consecutiveFailures" = 0`); updates.push(`"autoDisabledReason" = NULL`); }
    }
    if (cleanIncludeFields !== undefined) { updates.push(`"includeFields" = $${idx++}`); values.push(cleanIncludeFields); }
    if (cleanFilters !== undefined) {
      updates.push(`"filters" = $${idx++}::jsonb`);
      values.push(cleanFilters ? JSON.stringify(cleanFilters) : null);
    }
    updates.push(`"updatedAt" = NOW()`);

    await prisma.$executeRawUnsafe(
      `UPDATE "order_webhook_configs" SET ${updates.join(', ')} WHERE "id" = $1 AND "companyId" = $2`,
      ...values,
    );
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "order_webhook_configs" WHERE "id" = $1 AND "companyId" = $2 LIMIT 1`,
      id,
      companyId,
    );
    updated = rows[0];
  }
  return updated ? serializeWebhook(updated) : null;
}

async function rotateWebhookSecret({ companyId, id }) {
  const nextSecret = generateSecret();
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();
  let updated = null;
  try {
    const existing = await prisma.orderWebhookConfig.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!existing) return null;
    updated = await prisma.orderWebhookConfig.update({ where: { id }, data: { secret: nextSecret } });
  } catch (_) {
    const existingRows = await prisma.$queryRawUnsafe(
      `SELECT "id" FROM "order_webhook_configs" WHERE "id" = $1 AND "companyId" = $2 LIMIT 1`,
      id,
      companyId,
    );
    if (!existingRows || existingRows.length === 0) return null;
    await prisma.$executeRawUnsafe(
      `UPDATE "order_webhook_configs" SET "secret" = $1, "updatedAt" = NOW() WHERE "id" = $2 AND "companyId" = $3`,
      nextSecret,
      id,
      companyId,
    );
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "order_webhook_configs" WHERE "id" = $1 AND "companyId" = $2 LIMIT 1`,
      id,
      companyId,
    );
    updated = rows[0];
  }
  return serializeWebhook(updated, { exposeSecret: true });
}

async function deleteWebhookConfig({ companyId, id }) {
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();
  try {
    const res = await prisma.orderWebhookConfig.deleteMany({ where: { id, companyId } });
    if (res.count > 0 && typeof prisma.orderWebhookLog?.deleteMany === 'function') {
      await prisma.orderWebhookLog.deleteMany({ where: { webhookId: id, companyId } }).catch(() => null);
    }
    return res.count > 0;
  } catch (_) {
    await prisma.$executeRawUnsafe(`DELETE FROM "order_webhook_logs" WHERE "webhookId" = $1 AND "companyId" = $2`, id, companyId);
    const count = await prisma.$executeRawUnsafe(`DELETE FROM "order_webhook_configs" WHERE "id" = $1 AND "companyId" = $2`, id, companyId);
    return Number(count) > 0;
  }
}

async function listWebhookLogs({ companyId, webhookId, limit = 30 }) {
  await ensureTablesExist();
  const prisma = getSharedPrismaClient();
  const safeLimit = Math.min(100, Math.max(parseInt(limit, 10) || 30, 1));
  try {
    return await prisma.orderWebhookLog.findMany({
      where: { webhookId, companyId },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });
  } catch (_) {
    return prisma.$queryRawUnsafe(
      `SELECT * FROM "order_webhook_logs" WHERE "webhookId" = $1 AND "companyId" = $2 ORDER BY "createdAt" DESC LIMIT $3`,
      webhookId,
      companyId,
      safeLimit,
    );
  }
}

module.exports = {
  ensureTablesExist,
  WEBHOOK_TOPICS,
  MAX_WEBHOOK_ATTEMPTS,
  MAX_CONSECUTIVE_FAILURES,
  generateSecret,
  maskWebhookSecret,
  serializeWebhook,
  webhookMatchesEvent,
  sanitizeWebhookFilters,
  sanitizeIncludeFields,
  matchesWebhookFilters,
  projectWebhookPayload,
  signPayload,
  buildFullOrderPayload,
  sendWebhook,
  triggerOrderCreated,
  triggerOrderStatusUpdated,
  triggerDomainWebhook,
  processDueWebhookRetries,
  retryWebhookDeliveryByLogId,
  listWebhookConfigs,
  createWebhookConfig,
  updateWebhookConfig,
  rotateWebhookSecret,
  deleteWebhookConfig,
  listWebhookLogs,
  testWebhook,
};
