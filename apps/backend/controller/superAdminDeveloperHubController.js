'use strict';

/**
 * @module superAdminDeveloperHubController
 * @description Platform-wide Developer Hub observability and governance
 * for Super Admins: API/MCP keys, personal employee keys, OAuth 2.0 apps &
 * PKCE installations, outbound order webhooks, Metafields & API usage/audit logs.
 *
 * Strictly read-safe across tenants inside tenantContext.bypass, never returns
 * raw key hashes, webhook secrets, or OAuth tokens/secrets.
 */

const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');
const tenantContext = require('../services/tenantContext');
const developerApiService = require('../services/developerApiService');
const orderWebhookService = require('../services/orderWebhookService');
const oauthBillingService = require('../services/oauthBillingService');

const parsePagination = (query = {}) => {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 40, 1), 100);
  const offset = Math.max(parseInt(query.offset, 10) || 0, 0);
  return { limit, offset };
};

const safeCount = async (fn, fallback = 0) => {
  try {
    const val = await fn();
    return Number.isFinite(Number(val)) ? Number(val) : fallback;
  } catch {
    return fallback;
  }
};

const safeList = async (fn, fallback = []) => {
  try {
    const val = await fn();
    return Array.isArray(val) ? val : fallback;
  } catch {
    return fallback;
  }
};

const getActorMeta = (req) => ({
  userId: req.user?.id || req.user?.userId || null,
  email: req.user?.email || null,
  role: req.user?.role || null,
});

const fetchCompanyMap = async (prisma, companyIds = []) => {
  const ids = [...new Set(companyIds.map((id) => String(id || '').trim()).filter(Boolean))];
  if (ids.length === 0 || typeof prisma?.company?.findMany !== 'function') return new Map();
  const rows = await prisma.company.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, slug: true },
  });
  return new Map(rows.map((c) => [c.id, c]));
};

const computeCredentialStatus = (row, now = new Date()) => {
  if (!row.isActive || row.revokedAt) return 'DISABLED';
  if (row.expiresAt && new Date(row.expiresAt) <= now) return 'EXPIRED';
  return 'ACTIVE';
};

/**
 * GET /api/v1/super-admin/developer-hub/overview
 */
const getOverview = async (_req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const now = new Date();
    const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const data = await tenantContext.bypass(async () => {
      const [
        credTotal,
        credActiveApi,
        credActiveMcp,
        credSandbox,
        credDisabled,
        userKeysTotal,
        userKeysActive,
        oauthAppsTotal,
        oauthAppsActive,
        oauthAppsInReview,
        oauthInstActive,
        oauthInstPkce,
        oauthInstTotal,
        webhookTotal,
        webhookActive,
        webhookAutoDisabled,
        webhookFailing,
        webhookLogs24h,
        webhookLogsFailed24h,
        webhookLogsRetryDue,
        usage24hTotal,
        usage24hErrors,
        usageAvgAgg,
        metafieldGroups,
        agentPartnersPending,
        agentPartnersActive,
        themeDevsPending,
        themeDevsActive,
        themePayoutsPending,
        appPayoutsPending,
        sandboxStoresActive,
        companies,
      ] = await Promise.all([
        safeCount(() => prisma.merchantApiCredential.count()),
        safeCount(() =>
          prisma.merchantApiCredential.count({
            where: { isActive: true, credentialType: 'API', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          }),
        ),
        safeCount(() =>
          prisma.merchantApiCredential.count({
            where: { isActive: true, credentialType: 'MCP', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          }),
        ),
        safeCount(() => prisma.merchantApiCredential.count({ where: { environment: 'TEST' } })),
        safeCount(() => prisma.merchantApiCredential.count({ where: { isActive: false } })),
        safeCount(() => prisma.userApiKey.count()),
        safeCount(() =>
          prisma.userApiKey.count({
            where: { isActive: true, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          }),
        ),
        safeCount(() => prisma.developerOAuthApp.count()),
        safeCount(() => prisma.developerOAuthApp.count({ where: { isActive: true } })),
        safeCount(() => prisma.developerOAuthApp.count({ where: { reviewStatus: 'IN_REVIEW' } })),
        safeCount(() => prisma.developerOAuthInstallation.count({ where: { revokedAt: null } })),
        safeCount(() => prisma.developerOAuthInstallation.count({ where: { revokedAt: null, usedPkce: true } })),
        safeCount(() => prisma.developerOAuthInstallation.count()),
        safeCount(() => prisma.orderWebhookConfig.count()),
        safeCount(() => prisma.orderWebhookConfig.count({ where: { isActive: true } })),
        safeCount(() => prisma.orderWebhookConfig.count({ where: { isActive: false, autoDisabledReason: { not: null } } })),
        safeCount(() => prisma.orderWebhookConfig.count({ where: { consecutiveFailures: { gt: 0 } } })),
        safeCount(() => prisma.orderWebhookLog.count({ where: { createdAt: { gte: since24h } } })),
        safeCount(() => prisma.orderWebhookLog.count({ where: { createdAt: { gte: since24h }, isSuccess: false } })),
        safeCount(() => prisma.orderWebhookLog.count({ where: { status: { in: ['RETRY_SCHEDULED', 'RETRY_PROCESSING'] } } })),
        safeCount(() => prisma.apiUsageLog.count({ where: { createdAt: { gte: since24h } } })),
        safeCount(() => prisma.apiUsageLog.count({ where: { createdAt: { gte: since24h }, statusCode: { gte: 400 } } })),
        typeof prisma?.apiUsageLog?.aggregate === 'function'
          ? prisma.apiUsageLog
              .aggregate({ _avg: { durationMs: true }, where: { createdAt: { gte: since24h }, durationMs: { not: null } } })
              .catch(() => null)
          : Promise.resolve(null),
        typeof prisma?.resourceMetafield?.groupBy === 'function'
          ? prisma.resourceMetafield.groupBy({ by: ['ownerType'], _count: { _all: true } }).catch(() => [])
          : Promise.resolve([]),
        safeCount(() => prisma.agentPartner.count({ where: { status: 'PENDING' } })),
        safeCount(() => prisma.agentPartner.count({ where: { status: 'ACTIVE' } })),
        safeCount(() => prisma.themeDeveloper.count({ where: { status: 'PENDING' } })),
        safeCount(() => prisma.themeDeveloper.count({ where: { status: 'ACTIVE' } })),
        safeCount(() => prisma.themeDeveloperPayoutRequest.count({ where: { status: 'PENDING' } })),
        safeCount(() => prisma.developerOAuthPayoutRequest.count({ where: { status: 'PENDING' } })),
        safeCount(() => prisma.developerSandboxStore.count({ where: { status: 'ACTIVE' } })),
        safeList(() =>
          prisma.company.findMany({
            select: { id: true, name: true, slug: true },
            orderBy: { name: 'asc' },
            take: 500,
          }),
        ),
      ]);

      const metafieldCounts = { total: 0, PRODUCT: 0, ORDER: 0, CUSTOMER: 0 };
      for (const grp of Array.isArray(metafieldGroups) ? metafieldGroups : []) {
        const count = Number(grp?._count?._all || 0);
        metafieldCounts.total += count;
        if (grp?.ownerType && grp.ownerType in metafieldCounts) {
          metafieldCounts[grp.ownerType] = count;
        }
      }

      return {
        merchantCredentials: {
          total: credTotal,
          activeApi: credActiveApi,
          activeMcp: credActiveMcp,
          sandbox: credSandbox,
          disabled: credDisabled,
        },
        userApiKeys: {
          total: userKeysTotal,
          active: userKeysActive,
        },
        oauthApps: {
          total: oauthAppsTotal,
          active: oauthAppsActive,
          inReview: oauthAppsInReview,
          installationsTotal: oauthInstTotal,
          installationsActive: oauthInstActive,
          installationsPkce: oauthInstPkce,
        },
        webhooks: {
          total: webhookTotal,
          active: webhookActive,
          autoDisabled: webhookAutoDisabled,
          failing: webhookFailing,
          logs24h: webhookLogs24h,
          logsFailed24h: webhookLogsFailed24h,
          pendingRetries: webhookLogsRetryDue,
        },
        apiUsage24h: {
          totalRequests: usage24hTotal,
          errorRequests: usage24hErrors,
          avgDurationMs: Math.round(Number(usageAvgAgg?._avg?.durationMs || 0)),
        },
        metafields: metafieldCounts,
        ecosystem: {
          agentPartnersPending,
          agentPartnersActive,
          themeDevelopersPending: themeDevsPending,
          themeDevelopersActive: themeDevsActive,
          themePayoutsPending,
          appPayoutsPending,
          sandboxStoresActive,
        },
        companies,
      };
    });

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] getOverview error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل ملخص بوابة المطورين' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/credentials
 */
const listMerchantCredentials = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const { companyId, type, environment, status, search } = req.query;
    const { limit, offset } = parsePagination(req.query);
    const now = new Date();

    const where = {};
    if (companyId) where.companyId = String(companyId).trim();
    if (type === 'API' || type === 'MCP') where.credentialType = type;
    if (environment === 'LIVE' || environment === 'TEST') where.environment = environment;

    if (status === 'ACTIVE') {
      where.isActive = true;
      where.OR = [{ expiresAt: null }, { expiresAt: { gt: now } }];
    } else if (status === 'DISABLED') {
      where.isActive = false;
    } else if (status === 'EXPIRED') {
      where.isActive = true;
      where.expiresAt = { lte: now };
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { keyPrefix: { contains: q, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const result = await tenantContext.bypass(async () => {
      const [rows, total] = await Promise.all([
        prisma.merchantApiCredential.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
          select: {
            id: true,
            companyId: true,
            name: true,
            keyPrefix: true,
            credentialType: true,
            environment: true,
            scopes: true,
            rateLimitPerMin: true,
            isActive: true,
            lastUsedAt: true,
            expiresAt: true,
            createdByUserId: true,
            createdAt: true,
            updatedAt: true,
            company: { select: { id: true, name: true, slug: true } },
            _count: { select: { usageLogs: true } },
          },
        }),
        prisma.merchantApiCredential.count({ where }),
      ]);

      return {
        items: rows.map((row) => ({
          id: row.id,
          companyId: row.companyId,
          companyName: row.company?.name || row.companyId,
          companySlug: row.company?.slug || null,
          name: row.name,
          keyPrefix: row.keyPrefix,
          maskedKey: developerApiService.maskKey(row.keyPrefix),
          credentialType: row.credentialType,
          environment: row.environment || 'LIVE',
          scopes: row.scopes || [],
          rateLimitPerMin: row.rateLimitPerMin,
          isActive: row.isActive,
          status: computeCredentialStatus(row, now),
          lastUsedAt: row.lastUsedAt,
          expiresAt: row.expiresAt,
          usageCount: row._count?.usageLogs || 0,
          createdAt: row.createdAt,
        })),
        total,
        limit,
        offset,
      };
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listMerchantCredentials error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل مفاتيح التجار' });
  }
};

/**
 * PATCH /api/v1/super-admin/developer-hub/credentials/:id
 */
const updateMerchantCredential = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ success: false, message: 'معرف المفتاح مطلوب' });

    const { isActive, rateLimitPerMin } = req.body || {};
    if (typeof isActive !== 'boolean' && rateLimitPerMin === undefined) {
      return res.status(400).json({ success: false, message: 'لا توجد تعديلات صالحة لتنفيذها' });
    }

    const updated = await tenantContext.bypass(async () => {
      const existing = await prisma.merchantApiCredential.findUnique({
        where: { id },
        select: { id: true, companyId: true },
      });
      if (!existing) return null;

      const patch = {};
      if (typeof isActive === 'boolean') patch.isActive = isActive;
      if (rateLimitPerMin !== undefined) patch.rateLimitPerMin = rateLimitPerMin;

      return developerApiService.updateCredential(existing.companyId, existing.id, patch, getActorMeta(req));
    });

    if (!updated) {
      return res.status(404).json({ success: false, message: 'المفتاح غير موجود' });
    }

    return res.status(200).json({
      success: true,
      message: typeof isActive === 'boolean'
        ? (isActive ? 'تم تفعيل مفتاح التاجر بنجاح' : 'تم إيقاف مفتاح التاجر بنجاح')
        : 'تم تحديث حد الطلبات للمفتاح بنجاح',
      data: updated,
    });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] updateMerchantCredential error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحديث حالة المفتاح' });
  }
};

/**
 * POST /api/v1/super-admin/developer-hub/credentials
 * Emergency credential creation on behalf of a merchant company (secret shown once).
 */
const createMerchantCredential = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const {
      companyId,
      name,
      credentialType = 'API',
      environment = 'LIVE',
      scopes,
      rateLimitPerMin,
      expiresInDays,
    } = req.body || {};

    const cleanCompanyId = String(companyId || '').trim();
    const cleanName = String(name || '').trim();
    if (!cleanCompanyId || !cleanName) {
      return res.status(400).json({ success: false, message: 'معرف الشركة واسم المفتاح مطلوبان' });
    }

    const result = await tenantContext.bypass(async () => {
      const company = await prisma.company.findUnique({
        where: { id: cleanCompanyId },
        select: { id: true, name: true, slug: true },
      });
      if (!company) return null;

      const created = await developerApiService.createCredential({
        companyId: company.id,
        userId: req.user?.id || null,
        actor: getActorMeta(req),
        name: cleanName,
        credentialType: credentialType === 'MCP' ? 'MCP' : 'API',
        environment: String(environment || '').toUpperCase() === 'TEST' ? 'TEST' : 'LIVE',
        scopes: Array.isArray(scopes) ? scopes : [],
        rateLimitPerMin,
        expiresInDays,
      });

      return { ...created, company };
    });

    if (!result) {
      return res.status(404).json({ success: false, message: 'الشركة غير موجودة' });
    }

    return res.status(201).json({
      success: true,
      message: 'تم إنشاء المفتاح بنجاح — انسخ المفتاح الآن فلن يظهر مرة أخرى',
      data: {
        credential: {
          ...result.credential,
          companyName: result.company.name,
          companySlug: result.company.slug || null,
        },
        key: result.rawKey,
      },
    });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] createMerchantCredential error:', error);
    return res.status(error?.statusCode || 500).json({
      success: false,
      message: error?.statusCode ? error.message : 'تعذر إنشاء مفتاح التاجر',
    });
  }
};

/**
 * POST /api/v1/super-admin/developer-hub/credentials/:id/rotate
 * Rotate a merchant credential (supports optional graceHours transition window).
 */
const rotateMerchantCredential = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ success: false, message: 'معرف المفتاح مطلوب' });

    const graceHoursRaw = req.body?.graceHours;
    const graceHours = graceHoursRaw === undefined ? 24 : Number(graceHoursRaw);

    const rotated = await tenantContext.bypass(async () => {
      const existing = await prisma.merchantApiCredential.findUnique({
        where: { id },
        select: { id: true, companyId: true },
      });
      if (!existing) return null;

      return developerApiService.rotateCredential(existing.companyId, existing.id, {
        graceHours: Number.isFinite(graceHours) ? graceHours : 24,
        actor: getActorMeta(req),
      });
    });

    if (!rotated) {
      return res.status(404).json({ success: false, message: 'المفتاح غير موجود' });
    }

    return res.status(200).json({
      success: true,
      message: 'تم تدوير المفتاح بنجاح — انسخ المفتاح الجديد الآن',
      data: {
        credential: rotated.credential,
        key: rotated.rawKey,
        mode: rotated.mode,
        graceHours: rotated.graceHours,
      },
    });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] rotateMerchantCredential error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تدوير المفتاح' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/user-keys
 */
const listUserApiKeys = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const { companyId, status, search } = req.query;
    const { limit, offset } = parsePagination(req.query);
    const now = new Date();

    const where = {};
    if (companyId) where.companyId = String(companyId).trim();
    if (status === 'ACTIVE') {
      where.isActive = true;
      where.revokedAt = null;
      where.OR = [{ expiresAt: null }, { expiresAt: { gt: now } }];
    } else if (status === 'DISABLED') {
      where.OR = [{ isActive: false }, { revokedAt: { not: null } }];
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.AND = [
        ...(where.AND || []),
        { OR: [{ name: { contains: q, mode: 'insensitive' } }, { keyPrefix: { contains: q, mode: 'insensitive' } }] },
      ];
    }

    const result = await tenantContext.bypass(async () => {
      const [rows, total] = await Promise.all([
        prisma.userApiKey.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
          select: {
            id: true,
            userId: true,
            companyId: true,
            name: true,
            keyPrefix: true,
            permissionMode: true,
            scopes: true,
            rateLimitPerMin: true,
            allowedIps: true,
            isActive: true,
            expiresAt: true,
            revokedAt: true,
            revokedReason: true,
            lastUsedAt: true,
            lastUsedIp: true,
            requestCount: true,
            createdAt: true,
          },
        }),
        prisma.userApiKey.count({ where }),
      ]);

      const companyMap = await fetchCompanyMap(prisma, rows.map((r) => r.companyId));
      const userIds = [...new Set(rows.map((r) => r.userId).filter(Boolean))];
      const users = userIds.length > 0 && typeof prisma?.user?.findMany === 'function'
        ? await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, email: true, firstName: true, lastName: true },
          })
        : [];
      const userMap = new Map(users.map((u) => [u.id, u]));

      return {
        items: rows.map((row) => {
          const u = userMap.get(row.userId);
          const comp = companyMap.get(row.companyId);
          return {
            id: row.id,
            userId: row.userId,
            userName: u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email : row.userId,
            userEmail: u?.email || null,
            companyId: row.companyId,
            companyName: comp?.name || row.companyId,
            name: row.name,
            keyPrefix: row.keyPrefix,
            maskedKey: developerApiService.maskKey(row.keyPrefix),
            permissionMode: row.permissionMode,
            scopes: row.scopes || [],
            rateLimitPerMin: row.rateLimitPerMin,
            allowedIps: row.allowedIps || [],
            isActive: row.isActive,
            status: computeCredentialStatus(row, now),
            expiresAt: row.expiresAt,
            revokedAt: row.revokedAt,
            revokedReason: row.revokedReason,
            lastUsedAt: row.lastUsedAt,
            lastUsedIp: row.lastUsedIp,
            requestCount: row.requestCount || 0,
            createdAt: row.createdAt,
          };
        }),
        total,
        limit,
        offset,
      };
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listUserApiKeys error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل مفاتيح الموظفين' });
  }
};

/**
 * PATCH /api/v1/super-admin/developer-hub/user-keys/:id
 */
const updateUserApiKey = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const id = String(req.params.id || '').trim();
    const { isActive, reason } = req.body || {};
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'الحقل isActive مطلوب (boolean)' });
    }

    const updated = await tenantContext.bypass(async () => {
      const existing = await prisma.userApiKey.findUnique({ where: { id }, select: { id: true } });
      if (!existing) return null;
      return prisma.userApiKey.update({
        where: { id },
        data: isActive
          ? { isActive: true, revokedAt: null, revokedByUserId: null, revokedReason: null }
          : {
              isActive: false,
              revokedAt: new Date(),
              revokedByUserId: req.user?.id || null,
              revokedReason: String(reason || 'Suspended by Super Admin').trim().slice(0, 200),
            },
        select: { id: true, isActive: true, revokedAt: true, revokedReason: true },
      });
    });

    if (!updated) return res.status(404).json({ success: false, message: 'مفتاح الموظف غير موجود' });

    return res.status(200).json({
      success: true,
      message: isActive ? 'تم تفعيل مفتاح الموظف بنجاح' : 'تم إيقاف مفتاح الموظف بنجاح',
      data: updated,
    });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] updateUserApiKey error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحديث مفتاح الموظف' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/oauth-apps
 */
const listOAuthApps = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const { search, status, reviewStatus, companyId } = req.query;
    const { limit, offset } = parsePagination(req.query);

    const where = {};
    if (companyId) where.ownerCompanyId = String(companyId).trim();
    if (status === 'ACTIVE') where.isActive = true;
    else if (status === 'DISABLED') where.isActive = false;
    if (reviewStatus && ['PRIVATE', 'IN_REVIEW', 'APPROVED', 'REJECTED'].includes(String(reviewStatus).toUpperCase())) {
      where.reviewStatus = String(reviewStatus).toUpperCase();
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { clientId: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    const result = await tenantContext.bypass(async () => {
      const [apps, total] = await Promise.all([
        prisma.developerOAuthApp.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
          select: {
            id: true,
            ownerCompanyId: true,
            ownerUserId: true,
            name: true,
            description: true,
            clientId: true,
            clientSecretPrefix: true,
            redirectUris: true,
            scopes: true,
            webhookUrl: true,
            distributionType: true,
            reviewStatus: true,
            reviewNotes: true,
            reviewedBy: true,
            reviewedAt: true,
            submittedAt: true,
            pricingModel: true,
            price: true,
            trialDays: true,
            currency: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        prisma.developerOAuthApp.count({ where }),
      ]);

      const appIds = apps.map((a) => a.id);
      const installations = appIds.length > 0
        ? await safeList(() =>
            prisma.developerOAuthInstallation.findMany({
              where: { appId: { in: appIds } },
              select: { appId: true, revokedAt: true, usedPkce: true },
            }),
          )
        : [];

      const statsByApp = new Map();
      for (const inst of installations) {
        const s = statsByApp.get(inst.appId) || { total: 0, active: 0, pkce: 0 };
        s.total += 1;
        if (!inst.revokedAt) {
          s.active += 1;
          if (inst.usedPkce) s.pkce += 1;
        }
        statsByApp.set(inst.appId, s);
      }

      const companyMap = await fetchCompanyMap(prisma, apps.map((a) => a.ownerCompanyId));

      return {
        items: apps.map((app) => {
          const stats = statsByApp.get(app.id) || { total: 0, active: 0, pkce: 0 };
          const ownerCompany = app.ownerCompanyId ? companyMap.get(app.ownerCompanyId) : null;
          return {
            id: app.id,
            name: app.name,
            description: app.description || '',
            clientId: app.clientId,
            maskedSecret: developerApiService.maskKey(app.clientSecretPrefix),
            ownerCompanyId: app.ownerCompanyId,
            ownerCompanyName: ownerCompany?.name || (app.ownerCompanyId || 'Platform'),
            redirectUris: app.redirectUris || [],
            scopes: app.scopes || [],
            webhookUrl: app.webhookUrl || null,
            distributionType: app.distributionType || 'PRIVATE',
            reviewStatus: app.reviewStatus || 'PRIVATE',
            reviewNotes: app.reviewNotes || null,
            reviewedBy: app.reviewedBy || null,
            reviewedAt: app.reviewedAt || null,
            submittedAt: app.submittedAt || null,
            pricingModel: app.pricingModel || 'FREE',
            price: Number(app.price || 0),
            trialDays: Number(app.trialDays || 0),
            currency: app.currency || 'EGP',
            isActive: app.isActive,
            installationsTotal: stats.total,
            installationsActive: stats.active,
            installationsPkce: stats.pkce,
            createdAt: app.createdAt,
            updatedAt: app.updatedAt,
          };
        }),
        total,
        limit,
        offset,
      };
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listOAuthApps error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل تطبيقات OAuth' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/oauth-apps/:appId/installations
 */
const listOAuthAppInstallations = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const appId = String(req.params.appId || '').trim();
    const result = await tenantContext.bypass(async () => {
      const app = await prisma.developerOAuthApp.findUnique({
        where: { id: appId },
        select: { id: true, name: true, clientId: true },
      });
      if (!app) return null;

      const rows = await prisma.developerOAuthInstallation.findMany({
        where: { appId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          appId: true,
          clientId: true,
          companyId: true,
          installedByUserId: true,
          scopes: true,
          usedPkce: true,
          accessTokenPrefix: true,
          expiresAt: true,
          revokedAt: true,
          createdAt: true,
        },
      });
      const companyMap = await fetchCompanyMap(prisma, rows.map((r) => r.companyId));
      return {
        app,
        installations: rows.map((r) => ({
          id: r.id,
          companyId: r.companyId,
          companyName: companyMap.get(r.companyId)?.name || r.companyId,
          installedByUserId: r.installedByUserId,
          scopes: r.scopes || [],
          usedPkce: Boolean(r.usedPkce),
          maskedToken: developerApiService.maskKey(r.accessTokenPrefix),
          expiresAt: r.expiresAt,
          revokedAt: r.revokedAt,
          isActive: !r.revokedAt,
          createdAt: r.createdAt,
        })),
      };
    });

    if (!result) return res.status(404).json({ success: false, message: 'التطبيق غير موجود' });
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listOAuthAppInstallations error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل تنصيبات التطبيق' });
  }
};

/**
 * PATCH /api/v1/super-admin/developer-hub/oauth-apps/:appId
 */
const updateOAuthApp = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const appId = String(req.params.appId || '').trim();
    const { isActive, revokeInstallations } = req.body || {};
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'الحقل isActive مطلوب (boolean)' });
    }

    const updated = await tenantContext.bypass(async () => {
      const existing = await prisma.developerOAuthApp.findUnique({ where: { id: appId }, select: { id: true } });
      if (!existing) return null;
      const app = await prisma.developerOAuthApp.update({
        where: { id: appId },
        data: { isActive },
        select: { id: true, name: true, clientId: true, isActive: true },
      });
      let revokedCount = 0;
      if (!isActive && revokeInstallations) {
        const rev = await prisma.developerOAuthInstallation.updateMany({
          where: { appId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        revokedCount = rev.count || 0;
      }
      return { app, revokedCount };
    });

    if (!updated) return res.status(404).json({ success: false, message: 'تطبيق OAuth غير موجود' });

    return res.status(200).json({
      success: true,
      message: isActive ? 'تم تفعيل تطبيق OAuth بنجاح' : 'تم تعليق تطبيق OAuth بنجاح',
      data: updated,
    });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] updateOAuthApp error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحديث تطبيق OAuth' });
  }
};

/**
 * POST /api/v1/super-admin/developer-hub/oauth-apps/:appId/review
 */
const reviewOAuthApp = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const appId = String(req.params.appId || '').trim();
    const decision = String(req.body?.decision || '').toUpperCase();
    const reviewNotes = req.body?.reviewNotes ? String(req.body.reviewNotes).trim().slice(0, 500) : null;

    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'قرار المراجعة يجب أن يكون APPROVED أو REJECTED' });
    }
    if (decision === 'REJECTED' && !reviewNotes) {
      return res.status(400).json({ success: false, message: 'يرجى كتابة سبب الرفض ليظهر للمطور' });
    }

    const updated = await tenantContext.bypass(async () => {
      const existing = await prisma.developerOAuthApp.findUnique({ where: { id: appId }, select: { id: true } });
      if (!existing) return null;
      return prisma.developerOAuthApp.update({
        where: { id: appId },
        data: {
          distributionType: 'PUBLIC',
          reviewStatus: decision,
          reviewNotes,
          reviewedBy: req.user?.email || req.user?.id || 'SUPER_ADMIN',
          reviewedAt: new Date(),
        },
        select: {
          id: true,
          name: true,
          distributionType: true,
          reviewStatus: true,
          reviewNotes: true,
          reviewedBy: true,
          reviewedAt: true,
        },
      });
    });

    if (!updated) return res.status(404).json({ success: false, message: 'تطبيق OAuth غير موجود' });

    return res.status(200).json({
      success: true,
      message: decision === 'APPROVED' ? 'تم اعتماد ونشر التطبيق بنجاح' : 'تم رفض التطبيق مع إرفاق الملاحظات',
      data: updated,
    });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] reviewOAuthApp error:', error);
    return res.status(500).json({ success: false, message: 'تعذر إتمام مراجعة التطبيق' });
  }
};

/**
 * DELETE /api/v1/super-admin/developer-hub/oauth-installations/:installationId
 */
const revokeOAuthInstallation = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const installationId = String(req.params.installationId || '').trim();
    const result = await tenantContext.bypass(async () =>
      await prisma.developerOAuthInstallation.updateMany({
        where: { id: installationId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    );
    if (!result || result.count === 0) {
      return res.status(404).json({ success: false, message: 'التنصيب غير موجود أو مُلغى بالفعل' });
    }
    return res.status(200).json({ success: true, message: 'تم سحب صلاحية تنصيب التطبيق بنجاح' });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] revokeOAuthInstallation error:', error);
    return res.status(500).json({ success: false, message: 'تعذر سحب التنصيب' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/webhooks
 */
const listWebhooks = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const { companyId, status, search } = req.query;
    const { limit, offset } = parsePagination(req.query);

    const where = {};
    if (companyId) where.companyId = String(companyId).trim();
    if (status === 'ACTIVE') where.isActive = true;
    else if (status === 'DISABLED') where.isActive = false;
    else if (status === 'AUTO_DISABLED') {
      where.isActive = false;
      where.autoDisabledReason = { not: null };
    } else if (status === 'FAILING') {
      where.consecutiveFailures = { gt: 0 };
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { url: { contains: q, mode: 'insensitive' } },
        { events: { contains: q, mode: 'insensitive' } },
      ];
    }

    const result = await tenantContext.bypass(async () => {
      const [rows, total] = await Promise.all([
        prisma.orderWebhookConfig.findMany({
          where,
          orderBy: [{ consecutiveFailures: 'desc' }, { updatedAt: 'desc' }],
          take: limit,
          skip: offset,
          select: {
            id: true,
            companyId: true,
            name: true,
            url: true,
            isActive: true,
            events: true,
            includeFields: true,
            filters: true,
            consecutiveFailures: true,
            autoDisabledReason: true,
            lastTriggeredAt: true,
            lastStatusCode: true,
            lastError: true,
            failureCount: true,
            successCount: true,
            createdAt: true,
            updatedAt: true,
            company: { select: { id: true, name: true, slug: true } },
          },
        }),
        prisma.orderWebhookConfig.count({ where }),
      ]);

      return {
        items: rows.map((row) => ({
          id: row.id,
          companyId: row.companyId,
          companyName: row.company?.name || row.companyId,
          companySlug: row.company?.slug || null,
          name: row.name || 'Webhook Endpoint',
          url: row.url,
          hasSecret: true,
          isActive: row.isActive,
          events: String(row.events || '')
            .split(',')
            .map((e) => e.trim())
            .filter(Boolean),
          includeFields: row.includeFields || null,
          hasFilters: Boolean(row.filters && Object.keys(row.filters).length > 0),
          consecutiveFailures: row.consecutiveFailures || 0,
          autoDisabledReason: row.autoDisabledReason || null,
          lastTriggeredAt: row.lastTriggeredAt,
          lastStatusCode: row.lastStatusCode,
          lastError: row.lastError || null,
          failureCount: row.failureCount || 0,
          successCount: row.successCount || 0,
          createdAt: row.createdAt,
        })),
        total,
        limit,
        offset,
      };
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listWebhooks error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل اشتراكات الويب هوك' });
  }
};

/**
 * PATCH /api/v1/super-admin/developer-hub/webhooks/:webhookId
 */
const updateWebhook = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const webhookId = String(req.params.webhookId || '').trim();
    const { isActive, resetFailures } = req.body || {};

    if (typeof isActive !== 'boolean' && resetFailures !== true) {
      return res.status(400).json({ success: false, message: 'يرجى تحديد التعديل المطلوب (isActive أو resetFailures)' });
    }

    const updated = await tenantContext.bypass(async () => {
      const existing = await prisma.orderWebhookConfig.findUnique({ where: { id: webhookId }, select: { id: true } });
      if (!existing) return null;
      const data = {};
      if (typeof isActive === 'boolean') data.isActive = isActive;
      if (isActive === true || resetFailures === true) {
        data.consecutiveFailures = 0;
        data.autoDisabledReason = null;
        if (resetFailures === true) data.lastError = null;
      }
      return prisma.orderWebhookConfig.update({
        where: { id: webhookId },
        data,
        select: {
          id: true,
          companyId: true,
          name: true,
          isActive: true,
          consecutiveFailures: true,
          autoDisabledReason: true,
          lastError: true,
        },
      });
    });

    if (!updated) return res.status(404).json({ success: false, message: 'الويب هوك غير موجود' });

    return res.status(200).json({
      success: true,
      message: updated.isActive ? 'تم تفعيل الويب هوك وإعادة ضبط عداد الأعطال' : 'تم إيقاف الويب هوك بنجاح',
      data: updated,
    });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] updateWebhook error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحديث الويب هوك' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/webhook-logs
 */
const listWebhookLogs = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const { companyId, webhookId, status, event } = req.query;
    const { limit, offset } = parsePagination(req.query);

    const where = {};
    if (companyId) where.companyId = String(companyId).trim();
    if (webhookId) where.webhookId = String(webhookId).trim();
    if (status && ['DELIVERED', 'RETRY_SCHEDULED', 'RETRY_PROCESSING', 'FAILED'].includes(String(status))) {
      where.status = String(status);
    }
    if (event && String(event).trim()) {
      where.event = { contains: String(event).trim(), mode: 'insensitive' };
    }

    const result = await tenantContext.bypass(async () => {
      const [rows, total] = await Promise.all([
        prisma.orderWebhookLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
          select: {
            id: true,
            webhookId: true,
            companyId: true,
            event: true,
            orderId: true,
            orderNumber: true,
            responseStatus: true,
            durationMs: true,
            isSuccess: true,
            attemptCount: true,
            nextRetryAt: true,
            status: true,
            error: true,
            createdAt: true,
            webhook: { select: { id: true, name: true, url: true } },
          },
        }),
        prisma.orderWebhookLog.count({ where }),
      ]);
      const companyMap = await fetchCompanyMap(prisma, rows.map((r) => r.companyId));
      return {
        items: rows.map((row) => ({
          id: row.id,
          webhookId: row.webhookId,
          webhookName: row.webhook?.name || 'Webhook Endpoint',
          webhookUrl: row.webhook?.url || null,
          companyId: row.companyId,
          companyName: companyMap.get(row.companyId)?.name || row.companyId,
          event: row.event,
          orderId: row.orderId,
          orderNumber: row.orderNumber,
          responseStatus: row.responseStatus,
          durationMs: row.durationMs,
          isSuccess: row.isSuccess,
          attemptCount: row.attemptCount,
          nextRetryAt: row.nextRetryAt,
          status: row.status,
          error: row.error ? String(row.error).slice(0, 300) : null,
          createdAt: row.createdAt,
        })),
        total,
        limit,
        offset,
      };
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listWebhookLogs error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل سجل إرسال الويب هوك' });
  }
};

/**
 * Shared filter builders + formatters for usage & audit logs
 */
const buildAuditWhere = ({ companyId, action, search } = {}) => {
  const where = {};
  if (companyId) where.companyId = String(companyId).trim();
  if (action && String(action).trim()) where.action = String(action).trim().toUpperCase();
  if (search && String(search).trim()) {
    const q = String(search).trim();
    where.OR = [
      { actorEmail: { contains: q, mode: 'insensitive' } },
      { keyName: { contains: q, mode: 'insensitive' } },
      { keyPrefix: { contains: q, mode: 'insensitive' } },
    ];
  }
  return where;
};

const buildUsageWhere = ({ companyId, source, statusGroup, search } = {}) => {
  const where = {};
  if (companyId) where.companyId = String(companyId).trim();
  if (source === 'API' || source === 'MCP') where.source = source;
  if (statusGroup === '2xx') where.statusCode = { gte: 200, lt: 300 };
  else if (statusGroup === '4xx') where.statusCode = { gte: 400, lt: 500 };
  else if (statusGroup === '5xx') where.statusCode = { gte: 500 };
  if (search && String(search).trim()) {
    const q = String(search).trim();
    where.OR = [
      { path: { contains: q, mode: 'insensitive' } },
      { tool: { contains: q, mode: 'insensitive' } },
      { ip: { contains: q, mode: 'insensitive' } },
    ];
  }
  return where;
};

const formatAuditItems = async (prisma, rows) => {
  const companyMap = await fetchCompanyMap(prisma, rows.map((r) => r.companyId));
  return rows.map((row) => ({
    id: row.id,
    credentialId: row.credentialId,
    companyId: row.companyId,
    companyName: companyMap.get(row.companyId)?.name || row.companyId,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    action: row.action,
    keyName: row.keyName,
    maskedKey: row.keyPrefix ? developerApiService.maskKey(row.keyPrefix) : null,
    metadata: row.metadata || null,
    createdAt: row.createdAt,
  }));
};

const formatUsageItems = async (prisma, rows) => {
  const companyMap = await fetchCompanyMap(prisma, rows.map((r) => r.companyId));
  return rows.map((row) => ({
    id: row.id,
    credentialId: row.credentialId,
    credentialName: row.credential?.name || 'Deleted Key',
    maskedKey: row.credential?.keyPrefix ? developerApiService.maskKey(row.credential.keyPrefix) : null,
    environment: row.credential?.environment || 'LIVE',
    companyId: row.companyId,
    companyName: companyMap.get(row.companyId)?.name || row.companyId,
    source: row.source,
    method: row.method,
    path: row.path,
    tool: row.tool,
    statusCode: row.statusCode,
    durationMs: row.durationMs,
    ip: row.ip,
    createdAt: row.createdAt,
  }));
};

const toSafeCsvCell = (raw) => {
  let s = raw === null || raw === undefined ? '' : String(raw);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

const buildCsv = (headers, rows) => {
  const lines = [headers.map(toSafeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(toSafeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
};

/**
 * POST /api/v1/super-admin/developer-hub/webhook-logs/:logId/retry
 */
const retryWebhookDelivery = async (req, res) => {
  try {
    const logId = String(req.params.logId || '').trim();
    const result = await tenantContext.bypass(async () =>
      await orderWebhookService.retryWebhookDeliveryByLogId(logId),
    );
    return res.status(200).json({
      success: Boolean(result.isSuccess),
      message: result.isSuccess
        ? 'تمت إعادة إرسال الويب هوك واستلام رد ناجح'
        : `أُعيدت المحاولة وفشل التسليم (${result.errorMessage || result.responseStatus || 'Error'})`,
      data: result,
    });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] retryWebhookDelivery error:', error);
    return res.status(error?.statusCode || 500).json({
      success: false,
      code: error?.code || 'RETRY_FAILED',
      message: error?.statusCode ? error.message : 'تعذر إعادة إرسال الويب هوك',
    });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/metafields
 */
const listMetafields = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const { companyId, ownerType, namespace, search } = req.query;
    const { limit, offset } = parsePagination(req.query);

    const where = {};
    if (companyId) where.companyId = String(companyId).trim();
    if (ownerType && ['PRODUCT', 'ORDER', 'CUSTOMER'].includes(String(ownerType).toUpperCase())) {
      where.ownerType = String(ownerType).toUpperCase();
    }
    if (namespace && String(namespace).trim()) {
      where.namespace = String(namespace).trim().toLowerCase();
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { key: { contains: q, mode: 'insensitive' } },
        { namespace: { contains: q, mode: 'insensitive' } },
        { ownerId: { contains: q, mode: 'insensitive' } },
        { value: { contains: q, mode: 'insensitive' } },
      ];
    }

    const result = await tenantContext.bypass(async () => {
      const [rows, total] = await Promise.all([
        safeList(() =>
          prisma.resourceMetafield.findMany({
            where,
            orderBy: { updatedAt: 'desc' },
            take: limit,
            skip: offset,
          }),
        ),
        safeCount(() => prisma.resourceMetafield.count({ where })),
      ]);
      const companyMap = await fetchCompanyMap(prisma, rows.map((r) => r.companyId));
      return {
        items: rows.map((row) => {
          const valStr = String(row.value ?? '');
          return {
            id: row.id,
            companyId: row.companyId,
            companyName: companyMap.get(row.companyId)?.name || row.companyId,
            ownerType: row.ownerType,
            ownerId: row.ownerId,
            namespace: row.namespace,
            key: row.key,
            type: row.type,
            valuePreview: valStr.length > 240 ? `${valStr.slice(0, 240)}…` : valStr,
            valueLength: valStr.length,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
          };
        }),
        total,
        limit,
        offset,
      };
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listMetafields error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل حقول Metafields' });
  }
};

/**
 * DELETE /api/v1/super-admin/developer-hub/metafields/:id
 */
const deleteMetafield = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ success: false, message: 'معرف الحقل مطلوب' });

    const del = await tenantContext.bypass(async () =>
      await prisma.resourceMetafield.deleteMany({ where: { id } }),
    );
    if (!del || del.count === 0) {
      return res.status(404).json({ success: false, message: 'الحقل المخصص غير موجود' });
    }
    return res.status(200).json({ success: true, message: 'تم حذف الحقل المخصص بنجاح' });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] deleteMetafield error:', error);
    return res.status(500).json({ success: false, message: 'تعذر حذف الحقل المخصص' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/usage-logs
 * Supports kind=usage (ApiUsageLog) or kind=audit (MerchantApiCredentialAudit)
 */
const listUsageAndAuditLogs = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const { kind = 'usage', companyId, source, statusGroup, action, search } = req.query;
    const { limit, offset } = parsePagination(req.query);

    if (kind === 'audit') {
      const where = buildAuditWhere({ companyId, action, search });
      const result = await tenantContext.bypass(async () => {
        const [rows, total] = await Promise.all([
          prisma.merchantApiCredentialAudit.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          prisma.merchantApiCredentialAudit.count({ where }),
        ]);
        const items = await formatAuditItems(prisma, rows);
        return { kind: 'audit', items, total, limit, offset };
      });
      return res.status(200).json({ success: true, data: result });
    }

    const where = buildUsageWhere({ companyId, source, statusGroup, search });
    const result = await tenantContext.bypass(async () => {
      const [rows, total] = await Promise.all([
        prisma.apiUsageLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
          select: {
            id: true,
            credentialId: true,
            companyId: true,
            source: true,
            method: true,
            path: true,
            tool: true,
            statusCode: true,
            durationMs: true,
            ip: true,
            createdAt: true,
            credential: { select: { id: true, name: true, keyPrefix: true, environment: true } },
          },
        }),
        prisma.apiUsageLog.count({ where }),
      ]);
      const items = await formatUsageItems(prisma, rows);
      return { kind: 'usage', items, total, limit, offset };
    });

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listUsageAndAuditLogs error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل سجلات الاستخدام والتدقيق' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/usage-logs/export
 */
const exportUsageAndAuditCsv = async (req, res) => {
  try {
    const prisma = await getSharedPrismaClientAsync();
    const { kind = 'usage', companyId, source, statusGroup, action, search } = req.query;
    const maxRows = Math.min(Math.max(parseInt(req.query.limit, 10) || 1000, 1), 2000);

    if (kind === 'audit') {
      const where = buildAuditWhere({ companyId, action, search });
      const items = await tenantContext.bypass(async () => {
        const rows = await prisma.merchantApiCredentialAudit.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: maxRows,
        });
        return formatAuditItems(prisma, rows);
      });
      const csv = buildCsv(
        ['ID', 'CompanyID', 'CompanyName', 'Action', 'KeyName', 'MaskedKey', 'ActorEmail', 'ActorRole', 'CreatedAt'],
        items.map((r) => [
          r.id,
          r.companyId,
          r.companyName,
          r.action,
          r.keyName || '',
          r.maskedKey || '',
          r.actorEmail || '',
          r.actorRole || '',
          r.createdAt ? new Date(r.createdAt).toISOString() : '',
        ]),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="developer-audit-logs.csv"');
      return res.status(200).send(csv);
    }

    const where = buildUsageWhere({ companyId, source, statusGroup, search });
    const items = await tenantContext.bypass(async () => {
      const rows = await prisma.apiUsageLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: maxRows,
        select: {
          id: true,
          credentialId: true,
          companyId: true,
          source: true,
          method: true,
          path: true,
          tool: true,
          statusCode: true,
          durationMs: true,
          ip: true,
          createdAt: true,
          credential: { select: { id: true, name: true, keyPrefix: true, environment: true } },
        },
      });
      return formatUsageItems(prisma, rows);
    });
    const csv = buildCsv(
      ['ID', 'CompanyID', 'CompanyName', 'CredentialName', 'MaskedKey', 'Source', 'Method', 'PathOrTool', 'StatusCode', 'DurationMs', 'IP', 'CreatedAt'],
      items.map((r) => [
        r.id,
        r.companyId,
        r.companyName,
        r.credentialName,
        r.maskedKey || '',
        r.source,
        r.method || '',
        r.source === 'MCP' ? (r.tool || '') : (r.path || ''),
        r.statusCode ?? '',
        r.durationMs ?? '',
        r.ip || '',
        r.createdAt ? new Date(r.createdAt).toISOString() : '',
      ]),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="developer-usage-logs.csv"');
    return res.status(200).send(csv);
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] exportUsageAndAuditCsv error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تصدير السجلات بصيغة CSV' });
  }
};

/**
 * GET /api/v1/super-admin/developer-hub/app-payouts
 */
const listAppPayouts = async (req, res) => {
  try {
    const { limit, offset } = parsePagination(req.query);
    const data = await oauthBillingService.listSuperAdminAppPayouts({
      status: req.query.status,
      limit,
      offset,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('❌ [SUPER-ADMIN-DEV-HUB] listAppPayouts error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل طلبات سحب أرباح التطبيقات' });
  }
};

/**
 * POST /api/v1/super-admin/developer-hub/app-payouts/:id/decide
 */
const decideAppPayout = async (req, res) => {
  try {
    const updated = await oauthBillingService.decideSuperAdminAppPayout(
      req.params.id,
      req.user?.id || null,
      req.body || {},
    );
    if (!updated) {
      return res.status(404).json({ success: false, message: 'طلب السحب غير موجود' });
    }
    return res.status(200).json({
      success: true,
      message: 'تم تحديث حالة طلب سحب أرباح التطبيقات بنجاح',
      data: updated,
    });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    console.error('❌ [SUPER-ADMIN-DEV-HUB] decideAppPayout error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحديث طلب السحب' });
  }
};

module.exports = {
  getOverview,
  listMerchantCredentials,
  createMerchantCredential,
  updateMerchantCredential,
  rotateMerchantCredential,
  listUserApiKeys,
  updateUserApiKey,
  listOAuthApps,
  listOAuthAppInstallations,
  updateOAuthApp,
  reviewOAuthApp,
  listAppPayouts,
  decideAppPayout,
  revokeOAuthInstallation,
  listWebhooks,
  updateWebhook,
  listWebhookLogs,
  retryWebhookDelivery,
  listMetafields,
  deleteMetafield,
  listUsageAndAuditLogs,
  exportUsageAndAuditCsv,
};
