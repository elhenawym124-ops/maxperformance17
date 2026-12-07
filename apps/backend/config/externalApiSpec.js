'use strict';

/**
 * @module externalApiSpec
 * @description Single source of truth for MaxP Public API versions,
 * deprecation policy, changelog, error/429 catalog, and OpenAPI 3.0.3 JSON.
 */

const CURRENT_API_VERSION = '2026-10';
const MAX_CURSOR_LIMIT = 250;

const API_VERSIONS = {
  '2026-10': {
    version: '2026-10',
    status: 'stable',
    deprecated: false,
    releasedAt: '2026-10-01',
    sunsetAt: null,
    supportMonths: 12,
  },
  '2026-07': {
    version: '2026-07',
    status: 'deprecated',
    deprecated: true,
    releasedAt: '2026-07-01',
    sunsetAt: '2027-07-01T00:00:00Z',
    supportMonths: 12,
  },
  '2026-04': {
    version: '2026-04',
    status: 'sunset',
    deprecated: true,
    releasedAt: '2026-04-01',
    sunsetAt: '2026-10-01T00:00:00Z',
    supportMonths: 12,
  },
};

const DEPRECATION_POLICY = {
  releaseCadence: 'quarterly',
  minimumSupportMonths: 12,
  versionHeader: 'X-MaxP-API-Version',
  urlPrefixPattern: '/api/v1/public/ext/{version}',
  deprecationHeaders: ['Deprecation', 'Sunset', 'X-MaxP-API-Version'],
  noteAr: 'تصدر إصدارات الـ API بشكل ربع سنوي وتُدعم لمدة 12 شهراً على الأقل قبل الإهلاك النهائي.',
  noteEn: 'Quarterly API versions remain supported for at least 12 months before sunset.',
};

const API_CHANGELOG = [
  {
    version: '2026-10',
    date: '2026-12-06',
    highlights: [
      'Full write CRUD endpoints for Products, Inventory, Orders (status/fulfillment), and Customers.',
      'Programmatic Webhooks subscription CRUD, secret rotation, topic filters, includeFields, and 8-attempt exponential backoff retries.',
      'Partner agent submissions API enabled under /partner/agents with agents:write scope.',
      'Cursor pagination (limit up to 250) alongside offset pagination, OpenAPI 3.0.3 JSON URL, Status, and Error Catalog.',
    ],
  },
  {
    version: '2026-07',
    date: '2026-07-01',
    highlights: [
      'Added attribution telemetry & delivery timestamps on /orders endpoints.',
      'Added AI agent chat & session history endpoints under /agents/*.',
    ],
  },
];

const ERROR_CATALOG = [
  { status: 400, code: 'BAD_REQUEST', title: 'Invalid Request', retryable: false, description: 'معاملات غير صالحة أو جسم طلب ناقص.' },
  { status: 401, code: 'API_KEY_REQUIRED', title: 'Missing Credentials', retryable: false, description: 'أرسل المفتاح في Authorization: Bearer <key> أو x-api-key.' },
  { status: 401, code: 'INVALID_API_KEY', title: 'Invalid Credentials', retryable: false, description: 'المفتاح غير صحيح أو نوعه لا يطابق الواجهة.' },
  { status: 403, code: 'INSUFFICIENT_SCOPE', title: 'Missing Scope', retryable: false, description: 'المفتاح لا يملك الصلاحية (scope) المطلوبة لهذا الإجراء.' },
  { status: 403, code: 'API_KEY_INACTIVE', title: 'Disabled Key', retryable: false, description: 'تم تعطيل أو انتهاء صلاحية المفتاح.' },
  { status: 404, code: 'NOT_FOUND', title: 'Resource Not Found', retryable: false, description: 'المورد غير موجود أو لا يخص المتجر الحالي.' },
  { status: 409, code: 'DUPLICATE_PRODUCT', title: 'Conflict', retryable: false, description: 'تعارض في معرف فريد مثل SKU أو slug.' },
  { status: 409, code: 'IDEMPOTENCY_CONFLICT', title: 'Idempotency Key Conflict', retryable: false, description: 'تم استخدام نفس مفتاح Idempotency-Key مع جسم طلب مختلف.' },
  { status: 422, code: 'VALIDATION_ERROR', title: 'Unprocessable Entity', retryable: false, description: 'قيمة حقل غير صالحة أو رصيد مخزون غير كافٍ.' },
  {
    status: 429,
    code: 'RATE_LIMITED',
    title: 'Too Many Requests',
    retryable: true,
    headers: ['Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
    description: 'تجاوزت الحد المسموح في الدقيقة (rateLimitPerMin). انتظر ثواني Retry-After ثم أعد المحاولة.',
  },
  { status: 503, code: 'DATA_UNAVAILABLE', title: 'Temporary Unavailable', retryable: true, description: 'تعذر مؤقت في الخدمة — آمن لإعادة المحاولة بعد تأخير قصير.' },
];

const standardErrorResponses = {
  '400': { description: 'Bad Request / Unsupported API version' },
  '401': { description: 'Missing or invalid API credential (API_KEY_REQUIRED / INVALID_API_KEY)' },
  '403': { description: 'Insufficient scope or disabled key (INSUFFICIENT_SCOPE / API_KEY_INACTIVE)' },
  '404': { description: 'Resource not found within company scope' },
  '422': { description: 'Validation error or insufficient stock' },
  '429': {
    description: 'Rate limit exceeded — inspect Retry-After and X-RateLimit-* headers',
    headers: {
      'Retry-After': { schema: { type: 'integer' }, description: 'Seconds until window reset' },
      'X-RateLimit-Limit': { schema: { type: 'integer' } },
      'X-RateLimit-Remaining': { schema: { type: 'integer' } },
    },
  },
  '503': { description: 'Service temporarily unavailable (retryable)' },
};

const idempotencyHeaderParam = {
  name: 'Idempotency-Key',
  in: 'header',
  required: false,
  schema: { type: 'string', maxLength: 255 },
  description: 'Optional idempotency key (24h dedupe on LIVE writes; returns X-Idempotency-Replayed: true)',
};

const op = (tag, summary, { scope = '', params = [], hasBody = false, statusOk = '200' } = {}) => ({
  tags: [tag],
  summary,
  ...(scope ? { 'x-required-scope': scope } : {}),
  parameters: hasBody ? [idempotencyHeaderParam, ...params] : params,
  ...(hasBody
    ? {
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object' } } },
        },
      }
    : {}),
  responses: {
    [statusOk]: { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } },
    ...standardErrorResponses,
  },
});

const cursorParams = [
  { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: MAX_CURSOR_LIMIT } },
  { name: 'cursor', in: 'query', schema: { type: 'string' }, description: 'Opaque cursor from previous pagination.nextCursor' },
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 }, description: 'Legacy 1-based offset page (used if cursor omitted)' },
];

function buildExternalOpenApiSpec({ baseUrl = '' } = {}) {
  const normalizedBase = String(baseUrl || '').replace(/\/+$/, '');
  return {
    openapi: '3.0.3',
    info: {
      title: 'MaxP Merchant & Partner Public API',
      version: CURRENT_API_VERSION,
      description: 'Versioned REST API for merchants, integrations, webhooks, and AI agent partners.',
    },
    servers: [
      { url: `${normalizedBase}/api/v1/public/ext`, description: 'Default (latest stable)' },
      { url: `${normalizedBase}/api/v1/public/ext/${CURRENT_API_VERSION}`, description: 'Pinned API version' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', description: 'API key (mxp_live_*) or OAuth access token' },
        apiKeyHeader: { type: 'apiKey', in: 'header', name: 'x-api-key' },
      },
    },
    security: [{ bearerAuth: [] }, { apiKeyHeader: [] }],
    paths: {
      '/status': op('Meta', 'Public API status, supported versions & limits'),
      '/changelog': op('Meta', 'API version changelog & deprecation policy'),
      '/errors': op('Meta', 'Error code & 429 rate-limit catalog'),
      '/me': op('Auth', 'Inspect authenticated API key metadata & scopes'),
      '/products': {
        get: op('Products', 'List products (cursor up to 250 or offset)', { scope: 'products:read', params: cursorParams }),
        post: op('Products', 'Create product', { scope: 'products:write', hasBody: true, statusOk: '201' }),
      },
      '/products/{id}': {
        get: op('Products', 'Get product details', { scope: 'products:read', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
        put: op('Products', 'Update product', { scope: 'products:write', hasBody: true, params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
        patch: op('Products', 'Partially update product', { scope: 'products:write', hasBody: true, params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
        delete: op('Products', 'Archive / soft-delete product', { scope: 'products:write', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
      '/inventory': {
        get: op('Inventory', 'List inventory levels (optional ?warehouseId= filter)', {
          scope: 'inventory:read',
          params: [...cursorParams, { name: 'warehouseId', in: 'query', schema: { type: 'string' }, description: 'Optional warehouse/location ID' }],
        }),
      },
      '/inventory/adjust': {
        post: op('Inventory', 'Set or adjust product/variant or warehouse stock', { scope: 'inventory:write', hasBody: true }),
      },
      '/orders': {
        get: op('Orders', 'List orders (cursor up to 250 or offset)', { scope: 'orders:read', params: cursorParams }),
        post: op('Orders', 'Create order with atomic stock deduction', { scope: 'orders:write', hasBody: true, statusOk: '201' }),
      },
      '/orders/{id}': {
        get: op('Orders', 'Get order detail by id or orderNumber', { scope: 'orders:read', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
        put: op('Orders', 'Update order status / paymentStatus / tracking', { scope: 'orders:write', hasBody: true, params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
      '/orders/{id}/status': {
        patch: op('Orders', 'Transition order status / fulfillment', { scope: 'orders:write', hasBody: true, params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
      '/customers': {
        get: op('Customers', 'List customers (cursor up to 250 or offset)', { scope: 'customers:read', params: cursorParams }),
        post: op('Customers', 'Create customer', { scope: 'customers:write', hasBody: true, statusOk: '201' }),
      },
      '/customers/{id}': {
        patch: op('Customers', 'Update customer', { scope: 'customers:write', hasBody: true, params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
      '/coupons': {
        get: op('Coupons', 'List coupons (cursor up to 250 or offset)', { scope: 'coupons:read', params: cursorParams }),
      },
      '/analytics/summary': {
        get: op('Analytics', 'Store orders & revenue summary', { scope: 'analytics:read' }),
      },
      '/webhooks/topics': {
        get: op('Webhooks', 'List available webhook topics', { scope: 'webhooks:read' }),
      },
      '/webhooks': {
        get: op('Webhooks', 'List webhook subscriptions (secrets masked)', { scope: 'webhooks:read' }),
        post: op('Webhooks', 'Create webhook subscription (returns secretOnce)', { scope: 'webhooks:write', hasBody: true, statusOk: '201' }),
      },
      '/webhooks/{id}': {
        put: op('Webhooks', 'Update webhook subscription (events, filters, includeFields)', { scope: 'webhooks:write', hasBody: true, params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
        delete: op('Webhooks', 'Delete webhook subscription', { scope: 'webhooks:write', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
      '/webhooks/{id}/rotate-secret': {
        post: op('Webhooks', 'Rotate webhook HMAC signing secret', { scope: 'webhooks:write', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
      '/webhooks/{id}/logs': {
        get: op('Webhooks', 'List webhook delivery logs & retry status', { scope: 'webhooks:read', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
      '/metafields': {
        get: op('Metafields', 'List custom typed metafields (PRODUCT / ORDER / CUSTOMER)', {
          scope: 'metafields:read',
          params: [
            { name: 'ownerType', in: 'query', schema: { type: 'string', enum: ['PRODUCT', 'ORDER', 'CUSTOMER'] } },
            { name: 'ownerId', in: 'query', schema: { type: 'string' } },
            { name: 'namespace', in: 'query', schema: { type: 'string' } },
          ],
        }),
        post: op('Metafields', 'Create or upsert a typed metafield', { scope: 'metafields:write', hasBody: true, statusOk: '201' }),
      },
      '/metafields/{id}': {
        put: op('Metafields', 'Update metafield value or type', { scope: 'metafields:write', hasBody: true, params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
        delete: op('Metafields', 'Delete metafield', { scope: 'metafields:write', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
      '/agents': { get: op('AI Agents', 'List company AI agents', { scope: 'agents:read' }) },
      '/agents/chat': { post: op('AI Agents', 'Send message to AI agent', { scope: 'agents:chat', hasBody: true }) },
      '/agents/chat/history': { get: op('AI Agents', 'Get AI agent session history', { scope: 'agents:read' }) },
      '/partner/agents': {
        get: op('Partner Agents', 'List partner agent submissions', { scope: 'agents:write' }),
        post: op('Partner Agents', 'Create partner agent draft submission', { scope: 'agents:write', hasBody: true, statusOk: '201' }),
      },
      '/partner/agents/{id}/submit': {
        post: op('Partner Agents', 'Submit partner agent draft for review', { scope: 'agents:write', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] }),
      },
    },
  };
}

module.exports = {
  CURRENT_API_VERSION,
  MAX_CURSOR_LIMIT,
  API_VERSIONS,
  DEPRECATION_POLICY,
  API_CHANGELOG,
  ERROR_CATALOG,
  buildExternalOpenApiSpec,
};
