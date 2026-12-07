/**
 * @module externalApiV1Routes
 * @description Public merchant REST API — read-only, authenticated with
 * Developer Hub API keys (`mxp_live_…`). Mounted at /api/v1/public/ext.
 *
 * Public (credential-free) probe: GET /mcp/status reports whether the MCP
 * servers are actually deployed, so the Developer Hub never advertises a dead
 * MCP endpoint. See config/mcpDeployment for the source of truth.
 *
 * Isolation contract:
 *  - company scope comes from the credential row (req.merchantCredential)
 *  - every query filters by that companyId
 *  - scopes gate each resource group
 */
const express = require('express');
const router = express.Router();

const { merchantApiAuth, requireScope, createMerchantApiAuth } = require('../middleware/merchantApiAuth');
const { externalApiIdempotency } = require('../middleware/externalApiIdempotency');
const { getMcpDeploymentStatus } = require('../config/mcpDeployment');
const videoGenerationController = require('../controller/videoGenerationController');
const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
const {
  formatExternalOrderListRow,
  formatExternalOrderDetail,
} = require('../utils/externalOrderPayload');
const externalApiWriteService = require('../services/externalApiWriteService');
const orderWebhookService = require('../services/orderWebhookService');
const metafieldService = require('../services/metafieldService');
const {
  CURRENT_API_VERSION,
  MAX_CURSOR_LIMIT,
  API_VERSIONS,
  DEPRECATION_POLICY,
  API_CHANGELOG,
  ERROR_CATALOG,
  buildExternalOpenApiSpec,
} = require('../config/externalApiSpec');

const getPrisma = () => getSharedPrismaClientAsync();

const MAX_PAGE_SIZE = MAX_CURSOR_LIMIT;

// ─── API Versioning Middleware (URL prefix /2026-10/... or X-MaxP-API-Version) ─
router.use((req, res, next) => {
  let requestedVersion = null;
  const pathMatch = String(req.url || '').match(/^\/(20\d{2}-\d{2})(?=\/|$|\?)(.*)$/);
  if (pathMatch) {
    requestedVersion = pathMatch[1];
    req.url = pathMatch[2] || '/';
  } else if (req.headers['x-maxp-api-version'] || req.headers['x-api-version']) {
    requestedVersion = String(req.headers['x-maxp-api-version'] || req.headers['x-api-version']).trim();
  }

  const resolvedVersion = requestedVersion || CURRENT_API_VERSION;
  const meta = API_VERSIONS[resolvedVersion];
  if (!meta) {
    return res.status(400).json({
      success: false,
      code: 'UNSUPPORTED_API_VERSION',
      message: `إصدار الـ API (${resolvedVersion}) غير مدعوم`,
      supportedVersions: Object.keys(API_VERSIONS),
    });
  }

  req.apiVersion = resolvedVersion;
  res.setHeader('X-MaxP-API-Version', resolvedVersion);
  if (meta.deprecated) {
    res.setHeader('Deprecation', 'true');
    if (meta.sunsetAt) res.setHeader('Sunset', meta.sunsetAt);
  }
  return next();
});

const encodeCursor = (row, sortKey = 'createdAt') => {
  if (!row?.id) return null;
  const rawVal = row[sortKey];
  const val = rawVal instanceof Date ? rawVal.toISOString() : (rawVal ?? null);
  return Buffer.from(JSON.stringify({ id: row.id, k: sortKey, v: val }), 'utf8').toString('base64url');
};

const decodeCursor = (raw, expectedSortKey = 'createdAt') => {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!parsed?.id || parsed.k !== expectedSortKey) return null;
    return parsed;
  } catch {
    return null;
  }
};

const parsePagination = (query) => {
  const cursorRaw = typeof query.cursor === 'string' && query.cursor.trim() ? query.cursor.trim() : null;
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 20, 1), MAX_PAGE_SIZE);
  return { page, limit, skip: (page - 1) * limit, cursorRaw };
};

const buildCursorWhere = (baseWhere, cursorObj, sortKey = 'createdAt', dir = 'desc') => {
  if (!cursorObj) return baseWhere;
  const op = dir === 'asc' ? 'gt' : 'lt';
  const sortValue = ['stock', 'quantity'].includes(sortKey) ? Number(cursorObj.v) : new Date(cursorObj.v);
  const cursorClause = {
    OR: [
      { [sortKey]: { [op]: sortValue } },
      { [sortKey]: sortValue, id: { [op]: String(cursorObj.id) } },
    ],
  };
  return { ...baseWhere, AND: [...(baseWhere.AND || []), cursorClause] };
};

async function executePaginatedList({
  req,
  res,
  findMany,
  count,
  where,
  select,
  orderBy,
  sortKey = 'createdAt',
  sortDir = 'desc',
  transformRow = (r) => r,
  extraBody = {},
}) {
  const { page, limit, skip, cursorRaw } = parsePagination(req.query);
  if (cursorRaw) {
    const decoded = decodeCursor(cursorRaw, sortKey);
    if (!decoded) {
      return res.status(400).json({ success: false, code: 'INVALID_CURSOR', message: 'مؤشر التصفح cursor غير صالح' });
    }
    const cursorWhere = buildCursorWhere(where, decoded, sortKey, sortDir);
    const rows = await findMany({
      where: cursorWhere,
      take: limit + 1,
      orderBy,
      select,
    });
    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];
    const nextCursor = hasMore && last ? encodeCursor(last, sortKey) : null;
    if (nextCursor) {
      res.setHeader('Link', `<${req.baseUrl}${req.path}?limit=${limit}&cursor=${encodeURIComponent(nextCursor)}>; rel="next"`);
    }
    return res.json({
      success: true,
      data: sliced.map(transformRow),
      ...extraBody,
      pagination: { mode: 'cursor', limit, hasMore, nextCursor },
    });
  }

  const [rows, total] = await Promise.all([
    findMany({ where, skip, take: limit, orderBy, select }),
    count({ where }),
  ]);
  const hasMore = skip + rows.length < total;
  const last = rows[rows.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(last, sortKey) : null;
  if (nextCursor) {
    res.setHeader('Link', `<${req.baseUrl}${req.path}?limit=${limit}&cursor=${encodeURIComponent(nextCursor)}>; rel="next"`);
  }
  return res.json({
    success: true,
    data: rows.map(transformRow),
    ...extraBody,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / Math.max(limit, 1)),
      hasMore,
      nextCursor,
    },
  });
}

const degrade = (res, context, error) => {
  if (error?.statusCode) {
    return res.status(error.statusCode).json({
      success: false,
      code: error.code || 'BAD_REQUEST',
      message: error.message,
    });
  }
  console.error(`[ext-api] ${context} failed:`, error?.message || error);
  return res.status(503).json({ success: false, code: 'DATA_UNAVAILABLE', message: 'البيانات غير متاحة حالياً' });
};

// ─── Public Meta, OpenAPI, Status & Changelog (credential-free) ──────────────
router.get('/openapi.json', (req, res) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.get('host');
  const baseUrl = host ? `${proto}://${host}` : '';
  return res.json(buildExternalOpenApiSpec({ baseUrl }));
});

router.get('/errors', (_req, res) => {
  return res.json({
    success: true,
    currentVersion: CURRENT_API_VERSION,
    rateLimitHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'Retry-After'],
    errors: ERROR_CATALOG,
  });
});

router.get('/status', async (_req, res) => {
  let dbHealthy = false;
  try {
    const prisma = await getPrisma();
    if (typeof prisma?.$queryRawUnsafe === 'function') {
      await prisma.$queryRawUnsafe('SELECT 1');
    }
    dbHealthy = true;
  } catch {
    dbHealthy = false;
  }
  return res.json({
    success: true,
    status: dbHealthy ? 'operational' : 'degraded',
    timestamp: new Date().toISOString(),
    currentVersion: CURRENT_API_VERSION,
    supportedVersions: Object.values(API_VERSIONS),
    pagination: {
      defaultLimit: 20,
      maxLimit: MAX_CURSOR_LIMIT,
      modes: ['cursor', 'offset'],
    },
    checks: { database: dbHealthy ? 'ok' : 'unavailable' },
  });
});

router.get('/changelog', (_req, res) => {
  return res.json({
    success: true,
    currentVersion: CURRENT_API_VERSION,
    deprecationPolicy: DEPRECATION_POLICY,
    versions: API_VERSIONS,
    changelog: API_CHANGELOG,
  });
});

// ─── MCP availability probe (public, no credential) ─────────────────────────
router.get('/mcp/status', (_req, res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  return res.json({ success: true, ...getMcpDeploymentStatus() });
});

// ─── Video bridge (merchant MCP tokens) ─────────────────────────────────────
// Registered BEFORE the REST-key gate below on purpose: this surface accepts
// merchant MCP tokens (mxp_mcp_…) presented by the video-mcp server, while all
// other /ext routes require a REST API key (mxp_live_…).
const videoMcpAuth = createMerchantApiAuth({ credentialType: 'MCP' });

router.use('/video', videoMcpAuth);
router.use('/video', (req, _res, next) => {
  // Tenant scope always comes from the verified credential row.
  req.companyId = req.merchantCredential.companyId;
  next();
});
router.post('/video/generate', requireScope('video:create'), (req, res) =>
  videoGenerationController.generateVideo(req, res),
);
router.get('/video/status/:taskId', requireScope('video:read'), (req, res) =>
  videoGenerationController.getVideoStatus(req, res),
);
router.get('/video/history', requireScope('video:read'), (req, res) =>
  videoGenerationController.getHistory(req, res),
);

router.use(merchantApiAuth);
router.use(externalApiIdempotency);

// GET /api/v1/ext/me — identity probe for the presented key
router.get('/me', (req, res) => {
  const c = req.merchantCredential;
  return res.json({
    success: true,
    apiVersion: req.apiVersion || CURRENT_API_VERSION,
    key: {
      id: c.id,
      name: c.name,
      maskedKey: c.maskedKey,
      environment: c.environment || 'LIVE',
      authType: c.authType || 'API_KEY',
      scopes: c.scopes,
      rateLimitPerMin: c.rateLimitPerMin,
    },
    companyId: c.companyId,
  });
});

// ─── Products ───────────────────────────────────────────────────────────────
router.get('/products', requireScope('products:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const where = { companyId: req.merchantCredential.companyId, deletedAt: null };
    if (req.query.search) {
      const q = String(req.query.search).trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { sku: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (req.query.active === 'true') where.isActive = true;
    if (req.query.active === 'false') where.isActive = false;

    return await executePaginatedList({
      req,
      res,
      findMany: (args) => prisma.product.findMany(args),
      count: (args) => prisma.product.count(args),
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      sortKey: 'createdAt',
      sortDir: 'desc',
      select: {
        id: true, name: true, sku: true, price: true, comparePrice: true,
        stock: true, isActive: true, mainImage: true, categoryId: true,
        createdAt: true, updatedAt: true,
      },
    });
  } catch (error) {
    return degrade(res, 'products list', error);
  }
});

router.get('/products/:id', requireScope('products:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const product = await prisma.product.findFirst({
      where: { id: req.params.id, companyId: req.merchantCredential.companyId, deletedAt: null },
      select: {
        id: true, name: true, description: true, sku: true, price: true, comparePrice: true,
        stock: true, isActive: true, mainImage: true, images: true, categoryId: true,
        barcode: true, createdAt: true, updatedAt: true,
      },
    });
    if (!product) {
      return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'المنتج غير موجود' });
    }
    const wantMeta = String(req.query.includeMetafields || '').toLowerCase() === 'true';
    const hasMetaScope = Array.isArray(req.merchantCredential.scopes) && req.merchantCredential.scopes.includes('metafields:read');
    if (wantMeta && hasMetaScope) {
      product.metafields = await metafieldService.listMetafields(prisma, {
        companyId: req.merchantCredential.companyId,
        ownerType: 'PRODUCT',
        ownerId: product.id,
      });
    }
    return res.json({ success: true, data: product });
  } catch (error) {
    return degrade(res, 'product get', error);
  }
});

router.post('/products', requireScope('products:write'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await externalApiWriteService.createProduct(prisma, {
      companyId: req.merchantCredential.companyId,
      actorKeyId: req.merchantCredential.id,
      body: req.body,
    });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return degrade(res, 'product create', error);
  }
});

const handleProductUpdate = async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await externalApiWriteService.updateProduct(prisma, {
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
      actorKeyId: req.merchantCredential.id,
      body: req.body,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'product update', error);
  }
};
router.put('/products/:id', requireScope('products:write'), handleProductUpdate);
router.patch('/products/:id', requireScope('products:write'), handleProductUpdate);

router.delete('/products/:id', requireScope('products:write'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await externalApiWriteService.deleteProduct(prisma, {
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'product delete', error);
  }
});

// ─── Inventory ──────────────────────────────────────────────────────────────
router.get('/inventory', requireScope('inventory:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const companyId = req.merchantCredential.companyId;
    const threshold = Math.max(parseInt(req.query.lowStockThreshold, 10) || 5, 0);
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId).trim() : null;

    if (warehouseId) {
      const warehouse = await prisma.warehouse?.findFirst({
        where: { id: warehouseId, companyId },
        select: { id: true, name: true, location: true, isActive: true },
      });
      if (!warehouse) {
        return res.status(404).json({ success: false, code: 'WAREHOUSE_NOT_FOUND', message: 'المستودع غير موجود' });
      }
      const invWhere = {
        warehouseId,
        product: { companyId, deletedAt: null },
        ...(req.query.lowStock === 'true' ? { quantity: { lte: threshold } } : {}),
      };
      const agg = typeof prisma.inventory?.aggregate === 'function'
        ? await prisma.inventory.aggregate({ where: invWhere, _sum: { quantity: true }, _count: { id: true } })
        : { _sum: { quantity: 0 }, _count: { id: 0 } };

      return await executePaginatedList({
        req,
        res,
        findMany: (args) => prisma.inventory.findMany(args),
        count: (args) => prisma.inventory.count(args),
        where: invWhere,
        orderBy: [{ quantity: 'asc' }, { id: 'asc' }],
        sortKey: 'quantity',
        sortDir: 'asc',
        select: {
          id: true,
          warehouseId: true,
          quantity: true,
          reserved: true,
          available: true,
          product: { select: { id: true, name: true, sku: true, isActive: true, trackInventory: true } },
        },
        transformRow: (r) => ({
          id: r.product?.id || r.id,
          inventoryId: r.id,
          warehouseId: r.warehouseId,
          name: r.product?.name || '',
          sku: r.product?.sku || null,
          stock: r.quantity,
          reserved: r.reserved,
          available: r.available,
          isActive: r.product?.isActive ?? true,
          trackInventory: r.product?.trackInventory ?? true,
        }),
        extraBody: {
          warehouse,
          summary: {
            totalProducts: agg._count.id,
            totalStock: agg._sum.quantity || 0,
            lowStockThreshold: threshold,
          },
        },
      });
    }

    const where = { companyId, deletedAt: null, trackInventory: true };
    if (req.query.lowStock === 'true') where.stock = { lte: threshold };

    const aggregates = await prisma.product.aggregate({
      where: { companyId, deletedAt: null },
      _sum: { stock: true },
      _count: { id: true },
    });

    return await executePaginatedList({
      req,
      res,
      findMany: (args) => prisma.product.findMany(args),
      count: (args) => prisma.product.count(args),
      where,
      orderBy: [{ stock: 'asc' }, { id: 'asc' }],
      sortKey: 'stock',
      sortDir: 'asc',
      select: { id: true, name: true, sku: true, stock: true, isActive: true, trackInventory: true },
      extraBody: {
        summary: {
          totalProducts: aggregates._count.id,
          totalStock: aggregates._sum.stock || 0,
          lowStockThreshold: threshold,
        },
      },
    });
  } catch (error) {
    return degrade(res, 'inventory list', error);
  }
});

router.post('/inventory/adjust', requireScope('inventory:write'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await externalApiWriteService.adjustInventory(prisma, {
      companyId: req.merchantCredential.companyId,
      body: req.body,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'inventory adjust', error);
  }
});

// ─── Orders ─────────────────────────────────────────────────────────────────
router.get('/orders', requireScope('orders:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const where = { companyId: req.merchantCredential.companyId };
    if (req.query.status) where.status = String(req.query.status).toUpperCase();
    if (req.query.paymentStatus) where.paymentStatus = String(req.query.paymentStatus).toUpperCase();
    if (req.query.from || req.query.to) {
      where.createdAt = {};
      if (req.query.from) where.createdAt.gte = new Date(String(req.query.from));
      if (req.query.to) where.createdAt.lte = new Date(String(req.query.to));
    }

    return await executePaginatedList({
      req,
      res,
      findMany: (args) => prisma.order.findMany(args),
      count: (args) => prisma.order.count(args),
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      sortKey: 'createdAt',
      sortDir: 'desc',
      transformRow: formatExternalOrderListRow,
      select: {
        id: true, orderNumber: true, status: true, customStatusCode: true, paymentStatus: true, paymentMethod: true,
        subtotal: true, shipping: true, discount: true, total: true, currency: true,
        customerName: true, customerPhone: true, city: true, governorate: true,
        confirmedAt: true, createdAt: true, metadata: true,
        orderItems: { select: { quantity: true } },
        shipments: {
          select: { collectedAt: true, collectedAmount: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
        statusHistory: {
          where: { status: { in: ['DELIVERED', 'delivered', 'Delivered'] } },
          select: { status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        returnRequests: {
          select: {
            rejectionReason: true,
            reasonId: true,
            adminNotes: true,
            customerNotes: true,
            returnReason: { select: { reason: true } },
          },
          take: 1,
        },
      },
    });
  } catch (error) {
    if (String(error?.name || '').includes('PrismaClientValidationError')) {
      return res.status(400).json({ success: false, code: 'INVALID_FILTER', message: 'قيمة فلتر غير صالحة' });
    }
    return degrade(res, 'orders list', error);
  }
});

router.post('/orders', requireScope('orders:write'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await externalApiWriteService.createOrder(prisma, {
      companyId: req.merchantCredential.companyId,
      actorKeyId: req.merchantCredential.id,
      body: req.body,
    });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return degrade(res, 'order create', error);
  }
});

const handleOrderUpdate = async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await externalApiWriteService.updateOrder(prisma, {
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
      body: req.body,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'order update', error);
  }
};
router.put('/orders/:id', requireScope('orders:write'), handleOrderUpdate);
router.patch('/orders/:id/status', requireScope('orders:write'), handleOrderUpdate);

router.get('/orders/:id', requireScope('orders:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const order = await prisma.order.findFirst({
      where: {
        companyId: req.merchantCredential.companyId,
        OR: [
          { id: req.params.id },
          { orderNumber: req.params.id },
        ],
      },
      select: {
        id: true, orderNumber: true, status: true, customStatusCode: true, paymentStatus: true,
        paymentMethod: true, subtotal: true, tax: true, shipping: true, discount: true, total: true,
        currency: true, customerName: true, customerPhone: true, customerEmail: true, city: true,
        governorate: true, notes: true, confirmedAt: true, createdAt: true, updatedAt: true,
        metadata: true,
        orderItems: {
          select: { id: true, productId: true, quantity: true, price: true, productName: true },
        },
        shipments: {
          select: { collectedAt: true, collectedAmount: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
        statusHistory: {
          where: { status: { in: ['DELIVERED', 'delivered', 'Delivered'] } },
          select: { status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        returnRequests: {
          select: {
            rejectionReason: true,
            reasonId: true,
            adminNotes: true,
            customerNotes: true,
            returnReason: { select: { reason: true } },
          },
          take: 1,
        },
      },
    });
    if (!order) {
      return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'الطلب غير موجود' });
    }
    const detail = formatExternalOrderDetail(order);
    const wantMeta = String(req.query.includeMetafields || '').toLowerCase() === 'true';
    const hasMetaScope = Array.isArray(req.merchantCredential.scopes) && req.merchantCredential.scopes.includes('metafields:read');
    if (wantMeta && hasMetaScope) {
      detail.metafields = await metafieldService.listMetafields(prisma, {
        companyId: req.merchantCredential.companyId,
        ownerType: 'ORDER',
        ownerId: order.id,
      });
    }
    return res.json({ success: true, data: detail });
  } catch (error) {
    return degrade(res, 'order get', error);
  }
});

// ─── Customers ──────────────────────────────────────────────────────────────
router.get('/customers', requireScope('customers:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const where = { companyId: req.merchantCredential.companyId };
    if (req.query.search) {
      const q = String(req.query.search).trim();
      where.OR = [
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (req.query.status) where.status = String(req.query.status).toUpperCase();

    return await executePaginatedList({
      req,
      res,
      findMany: (args) => prisma.customer.findMany(args),
      count: (args) => prisma.customer.count(args),
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      sortKey: 'createdAt',
      sortDir: 'desc',
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        status: true, createdAt: true,
      },
    });
  } catch (error) {
    return degrade(res, 'customers list', error);
  }
});

router.post('/customers', requireScope('customers:write'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await externalApiWriteService.createCustomer(prisma, {
      companyId: req.merchantCredential.companyId,
      body: req.body,
    });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return degrade(res, 'customer create', error);
  }
});

router.patch('/customers/:id', requireScope('customers:write'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await externalApiWriteService.updateCustomer(prisma, {
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
      body: req.body,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'customer update', error);
  }
});

// ─── Coupons ────────────────────────────────────────────────────────────────
router.get('/coupons', requireScope('coupons:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const where = { companyId: req.merchantCredential.companyId };
    if (req.query.active === 'true') where.isActive = true;

    return await executePaginatedList({
      req,
      res,
      findMany: (args) => prisma.coupon.findMany(args),
      count: (args) => prisma.coupon.count(args),
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      sortKey: 'createdAt',
      sortDir: 'desc',
      select: {
        id: true, code: true, name: true, type: true, value: true, minOrderAmount: true,
        usageLimit: true, usageCount: true, isActive: true, validFrom: true, validTo: true,
      },
    });
  } catch (error) {
    return degrade(res, 'coupons list', error);
  }
});

// ─── Programmatic Webhooks Subscription API (webhooks:read / webhooks:write) ─
router.get('/webhooks/topics', requireScope(['webhooks:read', 'webhooks:write']), (_req, res) => {
  return res.json({ success: true, data: orderWebhookService.WEBHOOK_TOPICS });
});

router.get('/webhooks', requireScope('webhooks:read'), async (req, res) => {
  try {
    const data = await orderWebhookService.listWebhookConfigs(req.merchantCredential.companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'webhooks list', error);
  }
});

router.get('/webhooks/:id/logs', requireScope('webhooks:read'), async (req, res) => {
  try {
    const data = await orderWebhookService.listWebhookLogs({
      companyId: req.merchantCredential.companyId,
      webhookId: req.params.id,
      limit: req.query.limit,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'webhook logs', error);
  }
});

router.post('/webhooks', requireScope('webhooks:write'), async (req, res) => {
  try {
    const { url, secret, name, events, isActive, includeFields, filters } = req.body || {};
    const data = await orderWebhookService.createWebhookConfig({
      companyId: req.merchantCredential.companyId,
      url,
      secret,
      name,
      events,
      isActive,
      includeFields,
      filters,
    });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return degrade(res, 'webhook create', error);
  }
});

const handleWebhookApiUpdate = async (req, res) => {
  try {
    const { url, secret, name, events, isActive, includeFields, filters } = req.body || {};
    const data = await orderWebhookService.updateWebhookConfig({
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
      url,
      secret,
      name,
      events,
      isActive,
      includeFields,
      filters,
    });
    if (!data) {
      return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'الويب هوك غير موجود' });
    }
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'webhook update', error);
  }
};
router.put('/webhooks/:id', requireScope('webhooks:write'), handleWebhookApiUpdate);
router.patch('/webhooks/:id', requireScope('webhooks:write'), handleWebhookApiUpdate);

router.post('/webhooks/:id/rotate-secret', requireScope('webhooks:write'), async (req, res) => {
  try {
    const data = await orderWebhookService.rotateWebhookSecret({
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
    });
    if (!data) {
      return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'الويب هوك غير موجود' });
    }
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'webhook rotate secret', error);
  }
});

router.delete('/webhooks/:id', requireScope('webhooks:write'), async (req, res) => {
  try {
    const deleted = await orderWebhookService.deleteWebhookConfig({
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
    });
    if (!deleted) {
      return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'الويب هوك غير موجود' });
    }
    return res.json({ success: true, deleted: true });
  } catch (error) {
    return degrade(res, 'webhook delete', error);
  }
});

// ─── Metafields (custom typed data on Products / Orders / Customers) ─────────
router.get('/metafields', requireScope('metafields:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await metafieldService.listMetafields(prisma, {
      companyId: req.merchantCredential.companyId,
      ownerType: req.query.ownerType || req.query.ownerResource || null,
      ownerId: req.query.ownerId || null,
      namespace: req.query.namespace || null,
      key: req.query.key || null,
      limit: req.query.limit,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'metafields list', error);
  }
});

router.post('/metafields', requireScope('metafields:write'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await metafieldService.upsertMetafield(prisma, {
      companyId: req.merchantCredential.companyId,
      body: req.body,
    });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return degrade(res, 'metafield upsert', error);
  }
});

const handleMetafieldUpdate = async (req, res) => {
  try {
    const prisma = await getPrisma();
    const data = await metafieldService.updateMetafield(prisma, {
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
      body: req.body,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'metafield update', error);
  }
};
router.put('/metafields/:id', requireScope('metafields:write'), handleMetafieldUpdate);
router.patch('/metafields/:id', requireScope('metafields:write'), handleMetafieldUpdate);

router.delete('/metafields/:id', requireScope('metafields:write'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const deleted = await metafieldService.deleteMetafield(prisma, {
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
    });
    if (!deleted) {
      return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'الحقل المخصص غير موجود' });
    }
    return res.json({ success: true, deleted: true });
  } catch (error) {
    return degrade(res, 'metafield delete', error);
  }
});

// ─── Analytics summary ──────────────────────────────────────────────────────
router.get('/analytics/summary', requireScope('analytics:read'), async (req, res) => {
  try {
    const prisma = await getPrisma();
    const companyId = req.merchantCredential.companyId;
    const since = new Date(Date.now() - (Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365)) * 86400000);

    const [ordersCount, revenue, productsCount, customersCount, recentOrders] = await Promise.all([
      prisma.order.count({ where: { companyId, createdAt: { gte: since } } }),
      prisma.order.aggregate({
        where: { companyId, createdAt: { gte: since }, status: { notIn: ['CANCELLED', 'RETURNED', 'REFUNDED'] } },
        _sum: { total: true },
      }),
      prisma.product.count({ where: { companyId, deletedAt: null, isActive: true } }),
      prisma.customer.count({ where: { companyId } }),
      prisma.order.findMany({
        where: { companyId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, orderNumber: true, total: true, status: true, createdAt: true },
      }),
    ]);

    return res.json({
      success: true,
      data: {
        windowDays: Math.round((Date.now() - since.getTime()) / 86400000),
        orders: ordersCount,
        revenue: revenue._sum.total || 0,
        activeProducts: productsCount,
        customers: customersCount,
        recentOrders,
      },
    });
  } catch (error) {
    return degrade(res, 'analytics summary', error);
  }
});

// ─── AI Agents ─────────────────────────────────────────────────────────────
const externalAgentChatService = require('../services/externalAgentChatService');
const agentPartnerService = require('../services/agentPartnerService');

const requireApprovedAgentPartner = async (req, res, next) => {
  try {
    const partner = await agentPartnerService.getPartnerByCompany(req.merchantCredential.companyId);
    if (!agentPartnerService.isApprovedAgentPartner(partner)) {
      return res.status(403).json({
        success: false,
        code: 'NOT_AN_AGENT_PARTNER',
        message: 'هذه الواجهة متاحة لشركاء الإيجنت المعتمدين فقط',
      });
    }
    req.agentPartner = partner;
    return next();
  } catch (error) {
    return degrade(res, 'partner access check', error);
  }
};

// ─── Partner Agent Submissions (agents:write) ───────────────────────────────
router.get('/partner/agents', requireScope('agents:write'), requireApprovedAgentPartner, async (req, res) => {
  try {
    const list = await agentPartnerService.listSubmissions({
      companyId: req.merchantCredential.companyId,
      status: req.query.status || null,
    });
    return res.json({ success: true, data: list.map(agentPartnerService.publicSubmission) });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ success: false, code: 'PARTNER_AGENT_ERROR', message: error.message });
  }
});

router.get('/partner/agents/:id', requireScope('agents:write'), requireApprovedAgentPartner, async (req, res) => {
  try {
    const submission = await agentPartnerService.getSubmission(req.params.id);
    if (!submission || submission.companyId !== String(req.merchantCredential.companyId)) {
      return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'التقديم غير موجود' });
    }
    return res.json({ success: true, data: submission });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ success: false, code: 'PARTNER_AGENT_ERROR', message: error.message });
  }
});

router.post('/partner/agents/validate', requireScope('agents:write'), requireApprovedAgentPartner, async (req, res) => {
  try {
    const validation = await agentPartnerService.validateContract(req.body?.contract || req.body || {});
    return res.json({ success: true, validation });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ success: false, code: 'CONTRACT_VALIDATION_FAILED', message: error.message });
  }
});

router.post('/partner/agents', requireScope('agents:write'), requireApprovedAgentPartner, async (req, res) => {
  try {
    const contract = req.body?.contract || req.body;
    const result = await agentPartnerService.createSubmission({
      companyId: req.merchantCredential.companyId,
      contract,
    });
    if (!result.ok) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_AGENT_CONTRACT',
        message: 'عقد الإيجنت يحتوي على أخطاء تحقق',
        validation: result.validation,
      });
    }
    return res.status(201).json({
      success: true,
      validation: result.validation,
      data: agentPartnerService.publicSubmission(result.submission),
    });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ success: false, code: 'PARTNER_AGENT_ERROR', message: error.message });
  }
});

router.put('/partner/agents/:id', requireScope('agents:write'), requireApprovedAgentPartner, async (req, res) => {
  try {
    const contract = req.body?.contract || req.body;
    const result = await agentPartnerService.updateSubmission({
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
      contract,
    });
    if (!result.ok) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_AGENT_CONTRACT',
        message: 'عقد الإيجنت يحتوي على أخطاء تحقق',
        validation: result.validation,
      });
    }
    return res.json({
      success: true,
      validation: result.validation,
      data: agentPartnerService.publicSubmission(result.submission),
    });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ success: false, code: 'PARTNER_AGENT_ERROR', message: error.message });
  }
});

router.post('/partner/agents/:id/submit', requireScope('agents:write'), requireApprovedAgentPartner, async (req, res) => {
  try {
    const result = await agentPartnerService.submitForReview({
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
    });
    if (!result.ok) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_AGENT_CONTRACT',
        message: 'عقد الإيجنت غير مكتمل للمراجعة',
        validation: result.validation || null,
      });
    }
    return res.json({ success: true, data: result.submission });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ success: false, code: 'PARTNER_AGENT_ERROR', message: error.message });
  }
});

router.delete('/partner/agents/:id', requireScope('agents:write'), requireApprovedAgentPartner, async (req, res) => {
  try {
    await agentPartnerService.deleteSubmission({
      companyId: req.merchantCredential.companyId,
      id: req.params.id,
    });
    return res.json({ success: true });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ success: false, code: 'PARTNER_AGENT_ERROR', message: error.message });
  }
});

/**
 * GET /api/v1/public/ext/agents
 * List available company AI agents and the active copilot agent.
 */
router.get('/agents', requireScope(['agents:read', 'agents:chat']), async (req, res) => {
  try {
    const data = await externalAgentChatService.listCompanyAgents(req.merchantCredential.companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'agents list', error);
  }
});

/**
 * POST /api/v1/public/ext/agents/chat
 * Send a message directly to the company's AI agent with persistent session memory.
 */
router.post('/agents/chat', requireScope('agents:chat'), async (req, res) => {
  try {
    const { message, agentId, agentSlug, sessionId, threadId, context, memoryContext, images, attachments } = req.body || {};
    const result = await externalAgentChatService.sendAgentMessage({
      companyId: req.merchantCredential.companyId,
      credential: req.merchantCredential,
      message,
      agentId: agentId || agentSlug,
      sessionId: sessionId || threadId,
      context: context || memoryContext,
      attachments,
      images,
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    if (error.code === 'MESSAGE_REQUIRED' || error.statusCode === 400) {
      return res.status(400).json({ success: false, code: 'MESSAGE_REQUIRED', message: error.message });
    }
    return degrade(res, 'agent chat', error);
  }
});

/**
 * GET /api/v1/public/ext/agents/chat/history
 * Retrieve message history for a conversation session.
 */
router.get('/agents/chat/history', requireScope(['agents:read', 'agents:chat']), async (req, res) => {
  try {
    const sessionId = req.query.sessionId || req.query.threadId;
    if (!sessionId) {
      return res.status(400).json({ success: false, code: 'SESSION_ID_REQUIRED', message: 'معرف الجلسة sessionId مطلوب' });
    }
    const data = await externalAgentChatService.getSessionHistory({
      companyId: req.merchantCredential.companyId,
      sessionId,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return degrade(res, 'agent session history', error);
  }
});

module.exports = router;
