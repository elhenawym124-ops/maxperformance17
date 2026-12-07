/**
 * @module developerRoutes
 * @description Merchant Developer Hub — credential management for the
 * currently authenticated company (JWT). All operations are company-scoped
 * via req.user; tenant identifiers from the body are never trusted.
 */
const express = require('express');
const router = express.Router();

const verifyToken = require('../utils/verifyToken');
const developerApiService = require('../services/developerApiService');
const companyCapabilitiesService = require('../services/companyCapabilitiesService');
const metafieldService = require('../services/metafieldService');
const devSandboxController = require('../controller/devSandboxController');

const resolveCompanyId = (req) =>
  req.user?.effectiveCompanyId || req.user?.companyId || null;

const requireCompany = (req, res, next) => {
  if (!resolveCompanyId(req)) {
    return res.status(400).json({ success: false, message: 'سياق الشركة غير محدد' });
  }
  return next();
};

const requireDeveloperAccess = verifyToken.requireRole(
  ['OWNER', 'COMPANY_ADMIN'],
  'settings.manage',
);

const forbidScopedUserKeyMutation = (req, res, next) => {
  if (req.user?.permissionMode === 'SCOPED') {
    return res.status(403).json({
      success: false,
      code: 'SCOPED_KEY_FORBIDDEN',
      message: 'لا يمكن لمفتاح مقيّد الصلاحيات إنشاء أو تعديل مفاتيح المطورين',
    });
  }
  return next();
};

const getActorMeta = (req) => ({
  userId: req.user?.id || req.user?.userId || null,
  email: req.user?.email || null,
  role: req.user?.role || null,
});

router.use(verifyToken.authenticateToken, verifyToken.requireCompanyAccess, requireCompany, requireDeveloperAccess);

// GET /api/v1/developer/scopes — available scopes filtered by the company's active apps.
// agents:write is only offered to approved agent partners.
router.get('/scopes', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const filtered = await companyCapabilitiesService.filterDeveloperScopesForCompany(
      companyId,
      developerApiService.SCOPE_DEFINITIONS,
    );
    const partner = await require('../services/agentPartnerService').getPartnerByCompany(companyId);
    const visible = (list) =>
      require('../services/agentPartnerService').isApprovedAgentPartner(partner)
        ? list
        : list.filter((s) => s.key !== 'agents:write');
    return res.json({
      success: true,
      scopes: visible(filtered.scopes),
      unavailableScopes: visible(filtered.unavailableScopes || []),
      activeApps: filtered.activeApps,
    });
  } catch (error) {
    console.warn('[developer] filtered scopes failed, falling back:', error?.message);
    return res.json({ success: true, scopes: developerApiService.DEFAULT_SCOPE_KEYS.map(
      (key) => developerApiService.SCOPE_DEFINITIONS.find((s) => s.key === key),
    ).filter(Boolean) });
  }
});

// GET /api/v1/developer/credentials?type=API|MCP
router.get('/credentials', async (req, res) => {
  try {
    const credentialType =
      req.query.type === 'MCP' ? 'MCP' : req.query.type === 'API' ? 'API' : undefined;
    const credentials = await developerApiService.listCredentials(resolveCompanyId(req), {
      credentialType,
    });
    return res.json({ success: true, credentials });
  } catch (error) {
    console.error('[developer] list credentials failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تحميل المفاتيح حالياً' });
  }
});

// POST /api/v1/developer/credentials
// Body: { name, credentialType: 'API'|'MCP', scopes?, rateLimitPerMin?, expiresInDays? }
router.post('/credentials', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const { name, credentialType, environment, scopes, rateLimitPerMin, expiresInDays } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'اسم المفتاح مطلوب' });
    }
    const type = credentialType === 'MCP' ? 'MCP' : 'API';

    const { credential, rawKey } = await developerApiService.createCredential({
      companyId: resolveCompanyId(req),
      userId: req.user?.id || null,
      actor: getActorMeta(req),
      name,
      credentialType: type,
      environment: environment === 'TEST' ? 'TEST' : 'LIVE',
      scopes: Array.isArray(scopes) ? scopes : [],
      rateLimitPerMin,
      expiresInDays,
    });

    // rawKey is returned exactly once — it is never stored in plaintext.
    return res.status(201).json({ success: true, credential, key: rawKey });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        code: error.code || 'BAD_REQUEST',
        message: error.message,
      });
    }
    if (/name is required|companyId is required/.test(String(error?.message))) {
      return res.status(400).json({ success: false, message: 'بيانات غير مكتملة' });
    }
    console.error('[developer] create credential failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر إنشاء المفتاح حالياً' });
  }
});

// PATCH /api/v1/developer/credentials/:id
router.patch('/credentials/:id', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const updated = await developerApiService.updateCredential(
      resolveCompanyId(req),
      req.params.id,
      req.body || {},
      getActorMeta(req),
    );
    if (!updated) {
      return res.status(404).json({ success: false, message: 'المفتاح غير موجود' });
    }
    return res.json({ success: true, credential: updated });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        code: error.code || 'BAD_REQUEST',
        message: error.message,
      });
    }
    console.error('[developer] update credential failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تحديث المفتاح حالياً' });
  }
});

// POST /api/v1/developer/credentials/:id/rotate
// Body: { graceHours?: number } — 0 = immediate key rotation, >0 = create replacement & expire old key
router.post('/credentials/:id/rotate', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const graceHours = Number(req.body?.graceHours || 0);
    const rotated = await developerApiService.rotateCredential(
      resolveCompanyId(req),
      req.params.id,
      {
        graceHours: Number.isFinite(graceHours) ? graceHours : 0,
        actor: getActorMeta(req),
      },
    );
    if (!rotated) {
      return res.status(404).json({ success: false, message: 'المفتاح غير موجود' });
    }
    return res.json({
      success: true,
      credential: rotated.credential,
      key: rotated.rawKey,
      graceHours: rotated.graceHours,
      mode: rotated.mode,
      previousCredentialId: rotated.previousCredentialId || null,
    });
  } catch (error) {
    console.error('[developer] rotate credential failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تدوير المفتاح حالياً' });
  }
});

// DELETE /api/v1/developer/credentials/:id
router.delete('/credentials/:id', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const removed = await developerApiService.deleteCredential(
      resolveCompanyId(req),
      req.params.id,
      getActorMeta(req),
    );
    if (!removed) {
      return res.status(404).json({ success: false, message: 'المفتاح غير موجود' });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error('[developer] delete credential failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر حذف المفتاح حالياً' });
  }
});

// GET /api/v1/developer/audit-logs?limit=50&credentialId=...
router.get('/audit-logs', async (req, res) => {
  try {
    const logs = await developerApiService.listCredentialAudits(resolveCompanyId(req), {
      limit: req.query.limit,
      credentialId: req.query.credentialId || null,
    });
    return res.json({ success: true, logs });
  } catch (error) {
    console.error('[developer] audit-logs failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تحميل سجل الأحداث حالياً' });
  }
});

// GET /api/v1/developer/partner-overview — Unified ecosystem view across Merchant API + Agent Partner + Theme Studio
router.get('/partner-overview', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const email = req.user?.email ? String(req.user.email).toLowerCase() : null;
    const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
    const prisma = await getSharedPrismaClientAsync();
    const agentPartnerService = require('../services/agentPartnerService');

    const [credentials, partner, themeDev] = await Promise.all([
      developerApiService.listCredentials(companyId),
      agentPartnerService.getPartnerByCompany(companyId).catch(() => null),
      email && typeof prisma?.themeDeveloper?.findFirst === 'function'
        ? prisma.themeDeveloper.findFirst({
            where: { email },
            select: { id: true, studioName: true, slug: true, status: true },
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    return res.json({
      success: true,
      overview: {
        merchantApi: {
          credentialsCount: credentials.length,
          liveKeys: credentials.filter((c) => c.environment !== 'TEST').length,
          testKeys: credentials.filter((c) => c.environment === 'TEST').length,
          portalPath: '/settings/developer',
        },
        agentPartner: {
          registered: Boolean(partner),
          status: partner?.status || null,
          revenueSharePct: partner?.revenueSharePct ?? agentPartnerService.DEFAULT_REVENUE_SHARE_PCT,
          portalPath: '/partner',
        },
        themeDeveloper: {
          registered: Boolean(themeDev),
          status: themeDev?.status || null,
          studioName: themeDev?.studioName || null,
          slug: themeDev?.slug || null,
          portalPath: '/developer',
        },
      },
    });
  } catch (error) {
    console.error('[developer] partner-overview failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تحميل ملخص الشريك حالياً' });
  }
});

// ── Merchant Metafields Self-Service (JWT + Company Scoped) ──────────────────
router.get('/metafields/owners', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
    const prisma = await getSharedPrismaClientAsync();
    const ownerType = metafieldService.normalizeOwnerType(req.query.ownerType || 'PRODUCT');
    const q = String(req.query.q || '').trim();
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 50);

    let items = [];
    if (ownerType === 'PRODUCT') {
      const rows = await prisma.product.findMany({
        where: {
          companyId,
          deletedAt: null,
          ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { sku: { contains: q, mode: 'insensitive' } }] } : {}),
        },
        select: { id: true, name: true, sku: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      items = rows.map((r) => ({ id: r.id, label: r.name, subtitle: r.sku || r.id }));
    } else if (ownerType === 'ORDER') {
      const rows = await prisma.order.findMany({
        where: {
          companyId,
          ...(q ? { OR: [{ orderNumber: { contains: q, mode: 'insensitive' } }, { customerName: { contains: q, mode: 'insensitive' } }] } : {}),
        },
        select: { id: true, orderNumber: true, customerName: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      items = rows.map((r) => ({
        id: r.id,
        label: r.orderNumber ? `#${r.orderNumber}` : r.id,
        subtitle: r.customerName || r.id,
      }));
    } else {
      const rows = await prisma.customer.findMany({
        where: {
          companyId,
          ...(q ? { OR: [{ firstName: { contains: q, mode: 'insensitive' } }, { phone: { contains: q, mode: 'insensitive' } }] } : {}),
        },
        select: { id: true, firstName: true, lastName: true, phone: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      items = rows.map((r) => ({
        id: r.id,
        label: `${r.firstName || ''} ${r.lastName || ''}`.trim() || r.phone || r.id,
        subtitle: r.phone || r.id,
      }));
    }

    return res.json({ success: true, ownerType, items });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
    }
    console.error('[developer] metafield owners failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تحميل الموارد' });
  }
});

router.get('/metafields', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
    const prisma = await getSharedPrismaClientAsync();
    const metafields = await metafieldService.listMetafields(prisma, {
      companyId,
      ownerType: req.query.ownerType || null,
      ownerId: req.query.ownerId || null,
      namespace: req.query.namespace || null,
      key: req.query.key || null,
      limit: req.query.limit,
    });
    return res.json({ success: true, metafields });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
    }
    console.error('[developer] list metafields failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تحميل الحقول المخصصة' });
  }
});

router.post('/metafields', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
    const prisma = await getSharedPrismaClientAsync();
    const metafield = await metafieldService.upsertMetafield(prisma, {
      companyId,
      body: req.body || {},
    });
    return res.status(201).json({ success: true, metafield });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
    }
    console.error('[developer] upsert metafield failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر حفظ الحقل المخصص' });
  }
});

router.put('/metafields/:id', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
    const prisma = await getSharedPrismaClientAsync();
    const metafield = await metafieldService.updateMetafield(prisma, {
      companyId,
      id: req.params.id,
      body: req.body || {},
    });
    return res.json({ success: true, metafield });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
    }
    console.error('[developer] update metafield failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تحديث الحقل المخصص' });
  }
});

router.delete('/metafields/:id', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
    const prisma = await getSharedPrismaClientAsync();
    const deleted = await metafieldService.deleteMetafield(prisma, {
      companyId,
      id: req.params.id,
    });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'الحقل المخصص غير موجود' });
    }
    return res.json({ success: true });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
    }
    console.error('[developer] delete metafield failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر حذف الحقل المخصص' });
  }
});

// Sandbox Development Stores (shared handler)
router.get('/sandbox-stores', devSandboxController.listSandboxStores);
router.post('/sandbox-stores', forbidScopedUserKeyMutation, devSandboxController.createSandboxStore);
router.post('/sandbox-stores/:id/seed', forbidScopedUserKeyMutation, devSandboxController.seedSandboxStore);
router.delete('/sandbox-stores/:id', forbidScopedUserKeyMutation, devSandboxController.archiveSandboxStore);

// GET /api/v1/developer/usage?days=30
router.get('/usage', async (req, res) => {
  try {
    const summary = await developerApiService.getUsageSummary(resolveCompanyId(req), req.query.days);
    return res.json({ success: true, usage: summary });
  } catch (error) {
    console.error('[developer] usage summary failed:', error?.message || error);
    return res.status(503).json({ success: false, message: 'تعذر تحميل الإحصائيات حالياً' });
  }
});

module.exports = router;
