/**
 * facebookSystemUserTokenService.js
 * مصدر الحقيقة الوحيد لتوكنات System User الدائمة من Meta Business Manager.
 *
 * التخزين: جدول facebook_system_user_tokens (توكن مشفّر AES-256-GCM عبر fieldEncryption)
 * النطاقان: TENANT (شركة واحدة عبر companyId) أو CENTRAL (مستوى المنصة، سوبر أدمن فقط)
 * الخانات (appKey):
 *  - primary    : التطبيق الأساسي (Active)
 *  - growth     : التطبيق البديل (Fallback App)
 *  - standalone : توكن مستقل يعمل بدون أي تطبيقات Meta مهيّأة (App-less / Token-Only)
 *
 * الأولوية:
 *  1) توكن الشركة (TENANT) يسبق المركزي (CENTRAL) — نفس نمط ai_keys
 *  2) داخل نفس النطاق:
 *     - عند وجود تطبيقات Meta نشطة ومهيّأة: التطبيق النشط → التطبيق البديل → standalone → أي توكن نشط
 *     - عند غياب التطبيقات (Zero-App): standalone → أي توكن نشط (يعمل مباشرة بدون appId/appSecret)
 *
 * وضعا الاستخدام (mode):
 *  - PRIMARY  : التوكن يحل محل توكن OAuth/الصفحة دائمًا (طالما يملك الصلاحية المطلوبة)
 *  - FALLBACK : التوكن يكمل النقص أو يعمل عند غياب توكن OAuth (الافتراضي — صفر مخاطرة على الموجود)
 *
 * ⚠️ عزل التعديلات: كل دوال الاستعلام ترجع null عند أي خطأ ولا تكسر أبدًا مسار الرسائل أو الإعلانات القائم.
 */

const crypto = require('crypto');
const axios = require('axios');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { encryptField, decryptField } = require('../utils/fieldEncryption');
const { getMetaGraphApiVersion } = require('../config/metaApi');
const {
  getFacebookOAuthConfig,
  getFacebookAppKeyConfig,
  isGrowthActive,
  isPlaceholderFacebookCredential,
} = require('../config/facebookAppConfig');
const { resolveSecretFromRef } = require('./metaAppRegistryService');

const CACHE_TTL_MS = 30_000;
const GRAPH_TIMEOUT_MS = 10_000;
const PAGE_TOKEN_TTL_MS = 60 * 60 * 1000;
const VALID_APP_KEYS = new Set(['primary', 'growth', 'standalone']);
const ADS_REQUIRED_SCOPES = ['ads_management', 'ads_read'];

let schemaEnsured = false;
let schemaEnsurePromise = null;

// كاش خفيف: cacheKey ('CENTRAL' | companyId) → { value: Array<ResolvedEntry>, expiresAt }
const resolutionCache = new Map();

// كاش سياق التطبيقات: { value, expiresAt }
let appsContextCache = null;

// كاش توكنات الصفحات المسكوبة من توكن السيستم يوزر: pageId → { token, expiresAt }
const pageTokenMintCache = new Map();

function cacheKeyForScope(scope, companyId) {
  return scope === 'CENTRAL' ? 'CENTRAL' : String(companyId);
}

function invalidateSystemUserTokenCache(companyId) {
  if (companyId) {
    resolutionCache.delete(String(companyId));
  } else {
    resolutionCache.clear();
  }
  appsContextCache = null;
  pageTokenMintCache.clear();
}

/**
 * إنشاء الجدول بشكل idempotent (نفس نمط metaAppRegistryService.ensureSchema)
 */
async function ensureSchema() {
  if (schemaEnsured) return;
  if (schemaEnsurePromise) return schemaEnsurePromise;

  schemaEnsurePromise = (async () => {
    try {
      const prisma = getSharedPrismaClient();
      if (!prisma?.$executeRawUnsafe) return;

      const ddlStatements = [
        `CREATE TABLE IF NOT EXISTS "facebook_system_user_tokens" (
          "id" TEXT PRIMARY KEY,
          "companyId" TEXT,
          "scope" TEXT NOT NULL DEFAULT 'TENANT',
          "label" TEXT,
          "tokenEncrypted" TEXT NOT NULL,
          "tokenLast4" TEXT,
          "businessId" TEXT,
          "appId" TEXT,
          "appKey" TEXT,
          "scopes" TEXT,
          "mode" TEXT NOT NULL DEFAULT 'FALLBACK',
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "priority" INT NOT NULL DEFAULT 100,
          "createdBy" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );`,
        `CREATE INDEX IF NOT EXISTS "facebook_system_user_tokens_company_idx"
           ON "facebook_system_user_tokens"("companyId", "isActive", "priority");`,
        `CREATE INDEX IF NOT EXISTS "facebook_system_user_tokens_scope_idx"
           ON "facebook_system_user_tokens"("scope", "isActive", "priority");`,
      ];

      for (const sql of ddlStatements) {
        try {
          await prisma.$executeRawUnsafe(sql);
        } catch (_) {
          /* idempotent — تجاهل تعارضات الأعمدة/الفهارس الموجودة */
        }
      }
      schemaEnsured = true;
    } catch (err) {
      console.warn('⚠️ [FB-SYSTEM-USER] ensureSchema note:', err.message);
    } finally {
      schemaEnsurePromise = null;
    }
  })();

  return schemaEnsurePromise;
}

function normalizeMode(mode) {
  return String(mode || '').trim().toUpperCase() === 'PRIMARY' ? 'PRIMARY' : 'FALLBACK';
}

function normalizeScope(scope) {
  return String(scope || '').trim().toUpperCase() === 'CENTRAL' ? 'CENTRAL' : 'TENANT';
}

function normalizeAppKey(appKey, fallback = null) {
  const normalized = String(appKey || '').trim().toLowerCase();
  if (VALID_APP_KEYS.has(normalized)) return normalized;
  return fallback;
}

function effectiveSlotKey(appKey) {
  return normalizeAppKey(appKey, 'standalone');
}

function parseScopesJson(raw) {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function maskRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    scope: row.scope,
    companyId: row.companyId,
    label: row.label,
    tokenLast4: row.tokenLast4,
    businessId: row.businessId,
    appId: row.appId,
    appKey: normalizeAppKey(row.appKey, 'standalone'),
    scopes: parseScopesJson(row.scopes),
    mode: normalizeMode(row.mode),
    isActive: row.isActive,
    priority: row.priority ?? 100,
    updatedAt: row.updatedAt,
  };
}

function maskResolvedToken(entry) {
  if (!entry) return null;
  return {
    id: entry.id || null,
    scope: entry.scope,
    mode: entry.mode,
    appKey: effectiveSlotKey(entry.appKey),
    appId: entry.appId || null,
    label: entry.label || null,
    tokenLast4: entry.tokenLast4 || null,
    scopes: entry.scopes || null,
  };
}

/**
 * قراءة حالة تطبيقي Meta (Primary + Growth) بدون أي تعديل على قاعدة البيانات أو افتراض وجود تطبيقات.
 * يميز بدقة بين:
 *  - تطبيقان جاهزان للـ OAuth (Primary + Growth)
 *  - تطبيق واحد فقط
 *  - صفر تطبيقات (App-less / Token-Only Mode)
 */
async function getSystemUserAppsContext() {
  if (appsContextCache && appsContextCache.expiresAt > Date.now()) {
    return appsContextCache.value;
  }

  let apps = [];
  try {
    const prisma = getSharedPrismaClient();
    const primaryOAuth = getFacebookOAuthConfig();

    if (typeof prisma?.facebookApp?.findMany === 'function') {
      const dbApps = await prisma.facebookApp.findMany({
        orderBy: { createdAt: 'asc' },
      });
      if (Array.isArray(dbApps) && dbApps.length > 0) {
        apps = dbApps.map((dbApp) => {
          const key = String(dbApp.key || 'primary').trim().toLowerCase();
          const secretRef =
            dbApp.appSecretRef ||
            (key === 'growth' ? 'FB_GROWTH_APP_SECRET' : 'FACEBOOK_APP_SECRET');
          const resolvedSecret =
            resolveSecretFromRef(secretRef) ||
            (key === 'primary'
              ? primaryOAuth.appSecret
              : key === 'growth'
                ? getFacebookAppKeyConfig('growth').appSecret
                : '');
          const hasAppId = Boolean(
            dbApp.appId && !isPlaceholderFacebookCredential(dbApp.appId),
          );
          const hasSecretConfigured = Boolean(
            resolvedSecret && !isPlaceholderFacebookCredential(resolvedSecret),
          );
          const isActive = Boolean(dbApp.isActive);
          return {
            key,
            appId: hasAppId ? String(dbApp.appId).trim() : null,
            isActive,
            isDefaultForSignup: Boolean(dbApp.isDefaultForSignup),
            hasSecretConfigured,
            isUsableForOAuth: isActive && hasAppId && hasSecretConfigured,
          };
        });
      }
    }

    if (apps.length === 0) {
      const primaryAppId = primaryOAuth.appId;
      const primaryHasId = Boolean(
        primaryAppId && !isPlaceholderFacebookCredential(primaryAppId),
      );
      const primaryHasSecret = Boolean(
        primaryOAuth.appSecret &&
          !isPlaceholderFacebookCredential(primaryOAuth.appSecret),
      );
      apps.push({
        key: 'primary',
        appId: primaryHasId ? primaryAppId : null,
        isActive: primaryHasId && primaryHasSecret,
        isDefaultForSignup: primaryHasId && primaryHasSecret,
        hasSecretConfigured: primaryHasSecret,
        isUsableForOAuth: primaryHasId && primaryHasSecret,
      });

      const growthRawId = (
        process.env.FACEBOOK_GROWTH_APP_ID ||
        process.env.FB_GROWTH_APP_ID ||
        ''
      ).trim();
      const growthRawSecret = (
        process.env.FACEBOOK_GROWTH_APP_SECRET ||
        process.env.FB_GROWTH_APP_SECRET ||
        ''
      ).trim();
      const growthEnabled = isGrowthActive();
      const growthHasId = Boolean(
        growthRawId && !isPlaceholderFacebookCredential(growthRawId),
      );
      const growthHasSecret = Boolean(
        growthRawSecret && !isPlaceholderFacebookCredential(growthRawSecret),
      );
      apps.push({
        key: 'growth',
        appId: growthHasId ? growthRawId : null,
        isActive: growthEnabled && growthHasId && growthHasSecret,
        isDefaultForSignup: false,
        hasSecretConfigured: growthHasSecret,
        isUsableForOAuth: growthEnabled && growthHasId && growthHasSecret,
      });
    }
  } catch (err) {
    console.warn('⚠️ [FB-SYSTEM-USER] appsContext fallback:', err.message);
    apps = [];
  }

  const usableApps = apps.filter((a) => a.isUsableForOAuth);
  const defaultUsable =
    usableApps.find((a) => a.isDefaultForSignup) ||
    usableApps.find((a) => a.key === 'primary') ||
    usableApps[0] ||
    null;
  const fallbackUsable =
    usableApps.find((a) => a.key !== defaultUsable?.key) || null;

  const value = {
    hasConfiguredApps: usableApps.length > 0,
    activeAppKey: defaultUsable?.key || null,
    fallbackAppKey: fallbackUsable?.key || null,
    apps,
  };

  appsContextCache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  return value;
}

/**
 * التحقق من التوكن مباشرة مقابل Graph API — /me هوية السيستم يوزر + /me/permissions الصلاحيات + /app
 * يعمل بالكامل بدون أي حاجة لـ appId أو appSecret محلي.
 */
async function validateSystemUserTokenWithGraph(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'MISSING_TOKEN' };
  }

  try {
    const meRes = await axios.get(
      `https://graph.facebook.com/${getMetaGraphApiVersion()}/me`,
      {
        params: { access_token: token, fields: 'id,name' },
        timeout: GRAPH_TIMEOUT_MS,
      },
    );

    let permissions = null;
    try {
      const permsRes = await axios.get(
        `https://graph.facebook.com/${getMetaGraphApiVersion()}/me/permissions`,
        { params: { access_token: token }, timeout: GRAPH_TIMEOUT_MS },
      );
      const raw = permsRes?.data?.data;
      if (Array.isArray(raw)) {
        permissions = raw
          .filter((p) => !p.status || p.status === 'granted')
          .map((p) => p.permission)
          .filter(Boolean);
      }
    } catch (_) {
      /* بعض التوكنات لا تكشف /me/permissions — ليست شرطًا للصلاحية */
    }

    let app = null;
    try {
      const appRes = await axios.get(
        `https://graph.facebook.com/${getMetaGraphApiVersion()}/app`,
        { params: { access_token: token, fields: 'id,name' }, timeout: GRAPH_TIMEOUT_MS },
      );
      if (appRes?.data?.id) app = { id: String(appRes.data.id), name: appRes.data.name || null };
    } catch (_) {
      /* اختياري — لا يعطّل التحقق */
    }

    return { valid: true, identity: meRes.data, permissions, app };
  } catch (error) {
    const graphError = error?.response?.data?.error || {};
    return {
      valid: false,
      reason: graphError.code === 190 ? 'INVALID_TOKEN' : 'GRAPH_ERROR',
      error: {
        code: graphError.code || null,
        message: graphError.message || error.message || 'Facebook API error',
      },
    };
  }
}

/**
 * جلب كل الصفوف النشطة لنطاق معين (TENANT لشركة أو CENTRAL) بترتيب priority ASC
 */
async function fetchActiveRows(scope, companyId) {
  await ensureSchema();
  const prisma = getSharedPrismaClient();
  if (!prisma?.$queryRawUnsafe) return [];

  if (scope === 'TENANT') {
    if (!companyId) return [];
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "facebook_system_user_tokens"
        WHERE "companyId" = $1 AND "scope" = 'TENANT' AND "isActive" = true
        ORDER BY "priority" ASC, "updatedAt" DESC`,
      String(companyId),
    );
    return Array.isArray(rows) ? rows : [];
  }

  const rows = await prisma.$queryRawUnsafe(
    `SELECT * FROM "facebook_system_user_tokens"
      WHERE "companyId" IS NULL AND "scope" = 'CENTRAL' AND "isActive" = true
      ORDER BY "priority" ASC, "updatedAt" DESC`,
  );
  return Array.isArray(rows) ? rows : [];
}

async function resolveScopeEntriesFromCache(scope, companyId) {
  const cacheKey = cacheKeyForScope(scope, companyId);
  const cached = resolutionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const entries = [];
  try {
    const rows = await fetchActiveRows(scope, companyId);
    for (const row of rows) {
      if (!row?.tokenEncrypted) continue;
      const token = decryptField(row.tokenEncrypted);
      if (!token) continue;
      entries.push({
        id: row.id,
        token,
        scope: row.scope,
        companyId: row.companyId,
        label: row.label || null,
        tokenLast4: row.tokenLast4 || null,
        mode: normalizeMode(row.mode),
        scopes: parseScopesJson(row.scopes),
        businessId: row.businessId,
        appKey: normalizeAppKey(row.appKey, 'standalone'),
        appId: row.appId || null,
        priority: row.priority ?? 100,
        updatedAt: row.updatedAt,
      });
    }
  } catch (err) {
    console.warn('⚠️ [FB-SYSTEM-USER] resolve failed gracefully:', err.message);
    return [];
  }

  resolutionCache.set(cacheKey, { value: entries, expiresAt: Date.now() + CACHE_TTL_MS });
  return entries;
}

/**
 * فحص هل التوكن يملك أيًا من الصلاحيات المطلوبة (أو لم تُكشف الصلاحيات وقت الحفظ).
 */
function hasAnyRequiredScope(effective, requiredScopes = null) {
  if (!Array.isArray(requiredScopes) || requiredScopes.length === 0) return true;
  if (!Array.isArray(effective?.scopes) || effective.scopes.length === 0) return true;
  return requiredScopes.some((s) => effective.scopes.includes(s));
}

function buildAppKeyPreferenceOrder(appsContext, explicitAppKey = null) {
  const order = [];
  const pushUnique = (k) => {
    const normalized = normalizeAppKey(k);
    if (normalized && !order.includes(normalized)) order.push(normalized);
  };

  if (explicitAppKey) {
    pushUnique(explicitAppKey);
  }

  if (appsContext?.hasConfiguredApps) {
    pushUnique(appsContext.activeAppKey);
    pushUnique(appsContext.fallbackAppKey);
    pushUnique('standalone');
  } else {
    // وضع بدون تطبيقات: standalone أولًا ثم أي توكن نشط (primary / growth)
    pushUnique('standalone');
    pushUnique('primary');
    pushUnique('growth');
  }

  return order;
}

function pickPreferredEntry(entries, { appKey = null, requiredScopes = null, appsContext = null } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) return null;

  const filtered =
    Array.isArray(requiredScopes) && requiredScopes.length > 0
      ? entries.filter((entry) => hasAnyRequiredScope(entry, requiredScopes))
      : entries;

  if (filtered.length === 0) return null;
  if (filtered.length === 1) return filtered[0];

  const preferenceOrder = buildAppKeyPreferenceOrder(appsContext, appKey);
  const rankOf = (entry) => {
    const slot = effectiveSlotKey(entry.appKey);
    const idx = preferenceOrder.indexOf(slot);
    return idx === -1 ? preferenceOrder.length : idx;
  };

  let best = filtered[0];
  let bestRank = rankOf(best);
  for (let i = 1; i < filtered.length; i += 1) {
    const candidate = filtered[i];
    const candidateRank = rankOf(candidate);
    if (candidateRank < bestRank) {
      best = candidate;
      bestRank = candidateRank;
    }
  }
  return best;
}

/**
 * التوكن الفعّال لشركة: توكن الشركة (TENANT) أولًا ثم المركزي (CENTRAL) مع failover ذكي بين التطبيقين وstandalone.
 * يرجع null عند غياب الاثنين أو أي خطأ.
 */
async function resolveEffectiveSystemUserToken(companyId, options = {}) {
  const normalizedAppKey = normalizeAppKey(options?.appKey);
  const requiredScopes = options?.requiredScopes || null;
  const appsContext = await getSystemUserAppsContext().catch(() => null);

  if (!companyId) {
    const centralEntries = await resolveScopeEntriesFromCache('CENTRAL', null);
    return pickPreferredEntry(centralEntries, {
      appKey: normalizedAppKey,
      requiredScopes,
      appsContext,
    });
  }

  const tenantEntries = await resolveScopeEntriesFromCache('TENANT', companyId);
  const tenantPick = pickPreferredEntry(tenantEntries, {
    appKey: normalizedAppKey,
    requiredScopes,
    appsContext,
  });
  if (tenantPick) return tenantPick;

  const centralEntries = await resolveScopeEntriesFromCache('CENTRAL', null);
  return pickPreferredEntry(centralEntries, {
    appKey: normalizedAppKey,
    requiredScopes,
    appsContext,
  });
}

/**
 * سكب page access token من توكن السيستم يوزر — عمليات الصفحات (/posts، الرسائل، النشر)
 * تتطلب توكن صفحة وليس توكن سيستم يوزر مباشرة (خطأ Graph 190/2069032).
 */
async function mintPageTokenFromSystemUserToken(systemUserToken, pageId) {
  if (!systemUserToken || !pageId) return null;

  const cached = pageTokenMintCache.get(String(pageId));
  if (cached && cached.expiresAt > Date.now()) return cached.token;

  try {
    const res = await axios.get(
      `https://graph.facebook.com/${getMetaGraphApiVersion()}/${pageId}`,
      {
        params: { fields: 'access_token', access_token: systemUserToken },
        timeout: GRAPH_TIMEOUT_MS,
      },
    );
    const pageToken = res.data?.access_token;
    if (pageToken) {
      pageTokenMintCache.set(String(pageId), {
        token: pageToken,
        expiresAt: Date.now() + PAGE_TOKEN_TTL_MS,
      });
      return pageToken;
    }
  } catch (_) {
    /* الصفحة غير مخصصة أو خطأ شبكة — تراجع صامت للمسار القائم */
  }
  return null;
}

/**
 * قرار الاستخدام لصفحة محددة — النقطة الوحيدة التي تستشيرها getPageToken والنشر:
 *  - PRIMARY  → توكن صفحة مسكوب من السيستم يوزر يحل محل توكن الصفحة دائمًا
 *  - FALLBACK → فقط عند غياب توكن الصفحة
 */
async function resolveSystemUserPageToken(page, options = {}) {
  try {
    if (!page?.companyId || !page?.pageId) return null;
    const requiredScopes = options.requiredScopes || null;
    const pageAppKey = normalizeAppKey(page.fbAppKey || page.facebookAppKey);
    const effective = await resolveEffectiveSystemUserToken(page.companyId, {
      appKey: pageAppKey,
      requiredScopes,
    });
    if (!effective) return null;
    const hasCap = hasAnyRequiredScope(effective, requiredScopes);
    if (!hasCap) return null;

    const complementaryFill =
      Array.isArray(requiredScopes) &&
      requiredScopes.length > 0 &&
      Array.isArray(effective.scopes) &&
      effective.scopes.length > 0;
    const shouldUse = effective.mode === 'PRIMARY' || !page.pageAccessToken || complementaryFill;
    if (!shouldUse) return null;
    return await mintPageTokenFromSystemUserToken(effective.token, page.pageId);
  } catch (_) {
    return null;
  }
}

/**
 * قرار الاستخدام للتوكن المباشر (معمارية تكاملية حسب الصلاحية — Capability-Aware + Multi-App Failover):
 *  - PRIMARY  → توكن السيستم يوزر يحل محل التوكن الحالي إذا كان يملك الصلاحية المطلوبة
 *  - FALLBACK (التكاملي الافتراضي):
 *      1) لو فيه dedicatedToken (مثل facebookAdsAccessToken / facebookPixelAccessToken) → يُستخدم أولًا
 *      2) لو مفيش dedicatedToken وفيه توكن سيستم يوزر يملك الصلاحية المطلوبة → يكمّل النقص تلقائيًا
 *      3) وإلا → weakFallbackToken أو existingToken
 */
async function resolveSystemUserDirectToken(companyId, existingToken = null, options = {}) {
  const clean = (val) => (typeof val === 'string' && val.trim() ? val.trim() : null);
  const dedicated = clean(options.dedicatedToken !== undefined ? options.dedicatedToken : existingToken);
  const weakFallback = clean(options.weakFallbackToken);
  const fallback = dedicated || weakFallback;
  const requiredScopes = options.requiredScopes || null;
  const preferredAppKey = normalizeAppKey(options.appKey);

  try {
    if (!companyId) return fallback;
    const effective = await resolveEffectiveSystemUserToken(companyId, {
      appKey: preferredAppKey,
      requiredScopes,
    });
    if (!effective?.token) return fallback;

    const hasCap = hasAnyRequiredScope(effective, requiredScopes);
    if (effective.mode === 'PRIMARY') {
      return hasCap ? effective.token : fallback;
    }

    if (dedicated) return dedicated;
    if (hasCap) return effective.token;
    return weakFallback;
  } catch (_) {
    return fallback;
  }
}

async function resolvePageAccessTokenWithSystemUser(page, options = {}) {
  if (!page) return null;
  const minted = await resolveSystemUserPageToken(page, options).catch(() => null);
  return minted || page.pageAccessToken || null;
}

/**
 * حفظ توكن جديد (مع تعطيل الصف النشط السابق لنفس النطاق ونفس الخانة appKey فقط)
 * بحيث يمكن وجود توكن للتطبيق الأساسي وتوكن بديل للتطبيق الثاني أو standalone معًا.
 */
async function saveSystemUserToken({
  companyId = null,
  scope = 'TENANT',
  token,
  businessId = null,
  appId = null,
  appKey = null,
  mode = 'FALLBACK',
  label = null,
  createdBy = null,
  priority = 100,
  validate = true,
}) {
  const normalizedScope = normalizeScope(scope);
  const normalizedMode = normalizeMode(mode);

  if (!token || typeof token !== 'string' || token.trim().length < 20) {
    throw new Error('INVALID_TOKEN_FORMAT');
  }
  const cleanToken = token.trim();
  if (normalizedScope === 'TENANT' && !companyId) {
    throw new Error('TENANT_SCOPE_REQUIRES_COMPANY');
  }
  if (normalizedScope === 'CENTRAL' && companyId) {
    throw new Error('CENTRAL_SCOPE_MUST_BE_PLATFORM_WIDE');
  }

  let validation = null;
  if (validate) {
    validation = await validateSystemUserTokenWithGraph(cleanToken);
    if (!validation.valid) {
      const err = new Error(validation.reason === 'INVALID_TOKEN' ? 'INVALID_TOKEN' : 'GRAPH_VALIDATION_FAILED');
      err.detail = validation.error || null;
      throw err;
    }
  }

  const detectedAppId = appId || validation?.app?.id || null;
  let resolvedAppKey = normalizeAppKey(appKey);
  if (!resolvedAppKey && detectedAppId) {
    const appsContext = await getSystemUserAppsContext().catch(() => null);
    const matched = appsContext?.apps?.find(
      (a) => a.appId && String(a.appId) === String(detectedAppId),
    );
    if (matched?.key && VALID_APP_KEYS.has(matched.key)) {
      resolvedAppKey = matched.key;
    }
  }
  if (!resolvedAppKey) {
    resolvedAppKey = 'standalone';
  }

  await ensureSchema();
  const prisma = getSharedPrismaClient();
  const id = crypto.randomUUID();
  const scopesJson = validation?.permissions ? JSON.stringify(validation.permissions) : null;
  const effectiveCompanyId = normalizedScope === 'TENANT' ? String(companyId) : null;

  // عطّل الصفوف النشطة السابقة لنفس النطاق ونفس الخانة (appKey) فقط —
  // يسمح بوجود توكن للتطبيق الأساسي + توكن بديل للتطبيق الثاني + توكن مستقل بدون تطبيقات.
  if (normalizedScope === 'TENANT') {
    if (resolvedAppKey === 'standalone') {
      await prisma.$executeRawUnsafe(
        `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "companyId" = $1 AND "scope" = 'TENANT' AND "isActive" = true
            AND ("appKey" IS NULL OR LOWER("appKey") = 'standalone')`,
        effectiveCompanyId,
      );
    } else {
      await prisma.$executeRawUnsafe(
        `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "companyId" = $1 AND "scope" = 'TENANT' AND "isActive" = true
            AND LOWER("appKey") = $2`,
        effectiveCompanyId,
        resolvedAppKey,
      );
    }
  } else if (resolvedAppKey === 'standalone') {
    await prisma.$executeRawUnsafe(
      `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "companyId" IS NULL AND "scope" = 'CENTRAL' AND "isActive" = true
          AND ("appKey" IS NULL OR LOWER("appKey") = 'standalone')`,
    );
  } else {
    await prisma.$executeRawUnsafe(
      `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "companyId" IS NULL AND "scope" = 'CENTRAL' AND "isActive" = true
          AND LOWER("appKey") = $1`,
      resolvedAppKey,
    );
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO "facebook_system_user_tokens"
      ("id", "companyId", "scope", "label", "tokenEncrypted", "tokenLast4", "businessId",
       "appId", "appKey", "scopes", "mode", "isActive", "priority", "createdBy")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, $12, $13)`,
    id,
    effectiveCompanyId,
    normalizedScope,
    label || null,
    encryptField(cleanToken),
    cleanToken.slice(-4),
    businessId || null,
    detectedAppId,
    resolvedAppKey,
    scopesJson,
    normalizedMode,
    Number.isFinite(Number(priority)) ? Number(priority) : 100,
    createdBy || null,
  );

  invalidateSystemUserTokenCache(effectiveCompanyId);

  return {
    id,
    scope: normalizedScope,
    companyId: effectiveCompanyId,
    mode: normalizedMode,
    appKey: resolvedAppKey,
    appId: detectedAppId,
    identity: validation?.identity || null,
    permissions: validation?.permissions || null,
  };
}

/**
 * إلغاء التوكن النشط لنطاق معين (أو لخانة appKey / صف محدد بالـ id)
 */
async function clearSystemUserToken({ companyId = null, scope = 'TENANT', appKey = null, id = null } = {}) {
  const normalizedScope = normalizeScope(scope);
  if (normalizedScope === 'TENANT' && !companyId) {
    throw new Error('TENANT_SCOPE_REQUIRES_COMPANY');
  }

  const normalizedAppKey = normalizeAppKey(appKey);
  const cleanId = typeof id === 'string' && id.trim() ? id.trim() : null;

  await ensureSchema();
  const prisma = getSharedPrismaClient();
  let cleared = 0;

  if (normalizedScope === 'TENANT') {
    if (cleanId) {
      cleared =
        (await prisma.$executeRawUnsafe(
          `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "id" = $1 AND "companyId" = $2 AND "scope" = 'TENANT' AND "isActive" = true`,
          cleanId,
          String(companyId),
        )) || 0;
    } else if (normalizedAppKey === 'standalone') {
      cleared =
        (await prisma.$executeRawUnsafe(
          `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "companyId" = $1 AND "scope" = 'TENANT' AND "isActive" = true
              AND ("appKey" IS NULL OR LOWER("appKey") = 'standalone')`,
          String(companyId),
        )) || 0;
    } else if (normalizedAppKey) {
      cleared =
        (await prisma.$executeRawUnsafe(
          `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "companyId" = $1 AND "scope" = 'TENANT' AND "isActive" = true
              AND LOWER("appKey") = $2`,
          String(companyId),
          normalizedAppKey,
        )) || 0;
    } else {
      cleared =
        (await prisma.$executeRawUnsafe(
          `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "companyId" = $1 AND "scope" = 'TENANT' AND "isActive" = true`,
          String(companyId),
        )) || 0;
    }
  } else if (cleanId) {
    cleared =
      (await prisma.$executeRawUnsafe(
        `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "id" = $1 AND "companyId" IS NULL AND "scope" = 'CENTRAL' AND "isActive" = true`,
        cleanId,
      )) || 0;
  } else if (normalizedAppKey === 'standalone') {
    cleared =
      (await prisma.$executeRawUnsafe(
        `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "companyId" IS NULL AND "scope" = 'CENTRAL' AND "isActive" = true
            AND ("appKey" IS NULL OR LOWER("appKey") = 'standalone')`,
      )) || 0;
  } else if (normalizedAppKey) {
    cleared =
      (await prisma.$executeRawUnsafe(
        `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "companyId" IS NULL AND "scope" = 'CENTRAL' AND "isActive" = true
            AND LOWER("appKey") = $1`,
        normalizedAppKey,
      )) || 0;
  } else {
    cleared =
      (await prisma.$executeRawUnsafe(
        `UPDATE "facebook_system_user_tokens" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "companyId" IS NULL AND "scope" = 'CENTRAL' AND "isActive" = true`,
      )) || 0;
  }

  invalidateSystemUserTokenCache(normalizedScope === 'CENTRAL' ? null : companyId);
  return { cleared };
}

/**
 * حالة الإعداد لشركة (بدون كشف التوكن) — للواجهة
 * متوافق عكسيًا مع { tenant, central, effective } ويضيف tenantTokens + centralTokens + effectiveToken + appsContext.
 */
async function getSystemUserTokenStatus(companyId) {
  const [tenantRows, centralRows, appsContext] = await Promise.all([
    companyId ? fetchActiveRows('TENANT', companyId).catch(() => []) : Promise.resolve([]),
    fetchActiveRows('CENTRAL', null).catch(() => []),
    getSystemUserAppsContext().catch(() => ({
      hasConfiguredApps: false,
      activeAppKey: null,
      fallbackAppKey: null,
      apps: [],
    })),
  ]);

  const tenantTokens = tenantRows.map(maskRow).filter(Boolean);
  const centralTokens = centralRows.map(maskRow).filter(Boolean);

  const tenant = pickPreferredEntry(tenantTokens, { appsContext }) || null;
  const central = pickPreferredEntry(centralTokens, { appsContext }) || null;

  let effective = null;
  let effectiveToken = null;
  if (tenant) {
    effective = { source: 'TENANT', mode: tenant.mode };
    effectiveToken = tenant;
  } else if (central) {
    effective = { source: 'CENTRAL', mode: central.mode };
    effectiveToken = central;
  }

  const effectiveId = effectiveToken?.id || null;
  const markEffective = (list) =>
    list.map((item) => ({
      ...item,
      isEffective: Boolean(effectiveId && item.id === effectiveId),
    }));

  return {
    tenant,
    central,
    effective,
    effectiveToken,
    tenantTokens: markEffective(tenantTokens),
    centralTokens: markEffective(centralTokens),
    appsContext,
  };
}

/**
 * الصفحات المتاحة للتوكن الفعّال — GET /me/accounts للصفحات المخصصة للسيستم يوزر
 */
async function listPagesForSystemUserToken(companyId, { appKey = null } = {}) {
  const effective = await resolveEffectiveSystemUserToken(companyId, { appKey });
  if (!effective) {
    return { token: null, pages: [], reason: 'NO_ACTIVE_SYSTEM_USER_TOKEN' };
  }

  try {
    const res = await axios.get(
      `https://graph.facebook.com/${getMetaGraphApiVersion()}/me/accounts`,
      {
        params: { access_token: effective.token, fields: 'id,name,category', limit: 100 },
        timeout: GRAPH_TIMEOUT_MS,
      },
    );
    const pages = Array.isArray(res.data?.data)
      ? res.data.data.map((p) => ({ id: p.id, name: p.name, category: p.category || null }))
      : [];
    return {
      token: maskResolvedToken(effective),
      pages,
      reason: pages.length === 0 ? 'NO_PAGES_ASSIGNED' : null,
    };
  } catch (error) {
    const graphError = error?.response?.data?.error || {};
    return {
      token: maskResolvedToken(effective),
      pages: [],
      reason: 'GRAPH_ERROR',
      error: { code: graphError.code || null, message: graphError.message || error.message },
    };
  }
}

function normalizeAdAccountId(adAccountId) {
  if (adAccountId === undefined || adAccountId === null) return null;
  const trimmed = String(adAccountId).trim();
  if (!trimmed) return null;
  return trimmed.startsWith('act_') ? trimmed.slice(4) : trimmed;
}

/**
 * جلب الحسابات الإعلانية المتاحة لتوكن السيستم يوزر مباشرة من Graph API (بدون أي Meta App محلي)
 */
async function listAdAccountsForSystemUserToken(companyId, { appKey = null } = {}) {
  const effective =
    (await resolveEffectiveSystemUserToken(companyId, {
      appKey,
      requiredScopes: ADS_REQUIRED_SCOPES,
    })) || (await resolveEffectiveSystemUserToken(companyId, { appKey }));

  if (!effective) {
    return { token: null, adAccounts: [], reason: 'NO_ACTIVE_SYSTEM_USER_TOKEN' };
  }

  try {
    const res = await axios.get(
      `https://graph.facebook.com/${getMetaGraphApiVersion()}/me/adaccounts`,
      {
        params: {
          access_token: effective.token,
          fields: 'account_id,name,currency,timezone_name,account_status,disable_reason',
          limit: 100,
        },
        timeout: GRAPH_TIMEOUT_MS,
      },
    );

    const adAccounts = (Array.isArray(res.data?.data) ? res.data.data : [])
      .map((acc) => {
        const accountId = normalizeAdAccountId(acc.account_id || acc.id);
        if (!accountId) return null;
        return {
          accountId,
          name: acc.name || `Ad Account ${accountId}`,
          currency: acc.currency || 'USD',
          timezone: acc.timezone_name || null,
          accountStatus: acc.account_status != null ? String(acc.account_status) : null,
          disableReason: acc.disable_reason != null ? String(acc.disable_reason) : null,
        };
      })
      .filter(Boolean);

    return {
      token: maskResolvedToken(effective),
      adAccounts,
      reason: adAccounts.length === 0 ? 'NO_AD_ACCOUNTS_ASSIGNED' : null,
    };
  } catch (error) {
    const graphError = error?.response?.data?.error || {};
    return {
      token: maskResolvedToken(effective),
      adAccounts: [],
      reason: 'GRAPH_ERROR',
      error: { code: graphError.code || null, message: graphError.message || error.message },
    };
  }
}

/**
 * مزامنة الحسابات الإعلانية من توكن السيستم يوزر إلى facebook_ad_accounts
 * مع إبقاء التوكن المشفّر في facebook_system_user_tokens فقط (مصدر الحقيقة الوحيد، صفر تكرار كنص خام).
 */
async function syncAdAccountsForSystemUserToken(companyId, { appKey = null, userId = null } = {}) {
  if (!companyId) {
    return { syncedCount: 0, adAccounts: [], token: null, reason: 'COMPANY_ID_REQUIRED' };
  }

  const discovery = await listAdAccountsForSystemUserToken(companyId, { appKey });
  if (!discovery.token || discovery.reason === 'GRAPH_ERROR') {
    return {
      syncedCount: 0,
      adAccounts: [],
      token: discovery.token,
      reason: discovery.reason,
      error: discovery.error || null,
    };
  }

  const prisma = getSharedPrismaClient();
  if (!prisma?.facebookAdAccount?.upsert) {
    return {
      syncedCount: 0,
      adAccounts: discovery.adAccounts,
      token: discovery.token,
      reason: 'DATABASE_UNAVAILABLE',
    };
  }

  const existingAccounts =
    typeof prisma.facebookAdAccount.findMany === 'function'
      ? await prisma.facebookAdAccount.findMany({
          where: { companyId },
          include: {
            connectionSource: { select: { id: true, status: true } },
          },
        })
      : [];

  const existingByNormalizedId = new Map(
    (existingAccounts || []).map((acc) => [normalizeAdAccountId(acc.accountId), acc]),
  );

  const hasExistingActiveAccount = (existingAccounts || []).some((acc) => acc.isActive);
  const resolvedSlot = effectiveSlotKey(discovery.token.appKey);
  const syncedAt = new Date().toISOString();
  const syncedAccounts = [];

  for (const remote of discovery.adAccounts) {
    const existing = existingByNormalizedId.get(remote.accountId) || null;
    let prevSettings = {};
    if (existing?.settings) {
      try {
        prevSettings =
          typeof existing.settings === 'string'
            ? JSON.parse(existing.settings)
            : existing.settings;
      } catch (_) {
        prevSettings = {};
      }
    }

    const hasLiveOAuthSource = Boolean(
      existing?.connectionSourceId &&
        existing?.connectionSource?.status === 'connected',
    );

    const nextSettings = {
      ...prevSettings,
      accountStatus: remote.accountStatus,
      disableReason: remote.disableReason,
      ...(hasLiveOAuthSource
        ? {}
        : {
            syncSource: 'system_user',
            systemUserAppKey: resolvedSlot,
            systemUserScope: discovery.token.scope,
            systemUserTokenId: discovery.token.id || null,
            lastSyncedAt: syncedAt,
          }),
    };

    const shouldActivateNew =
      !hasExistingActiveAccount && discovery.adAccounts.length === 1;

    const saved = await prisma.facebookAdAccount.upsert({
      where: {
        companyId_accountId: {
          companyId,
          accountId: remote.accountId,
        },
      },
      update: {
        name: remote.name,
        currency: remote.currency,
        timezone: remote.timezone,
        settings: JSON.stringify(nextSettings),
        ...(hasLiveOAuthSource
          ? {}
          : {
              accessToken: null,
              connectionSourceId: null,
              facebookAppKey: resolvedSlot,
              fbAppKey: resolvedSlot,
            }),
      },
      create: {
        id: crypto.randomUUID(),
        companyId,
        accountId: remote.accountId,
        name: remote.name,
        currency: remote.currency,
        timezone: remote.timezone,
        accessToken: null,
        connectionSourceId: null,
        facebookAppKey: resolvedSlot,
        fbAppKey: resolvedSlot,
        settings: JSON.stringify(nextSettings),
        isActive: shouldActivateNew,
      },
    });

    syncedAccounts.push({
      id: saved?.id || null,
      accountId: remote.accountId,
      name: remote.name,
      currency: remote.currency,
      timezone: remote.timezone,
      accountStatus: remote.accountStatus,
      isActive: Boolean(saved?.isActive),
    });
  }

  try {
    const { adAccountsMemoryCache } = require('../controller/facebookAds/_shared/constants');
    if (adAccountsMemoryCache?.delete) adAccountsMemoryCache.delete(companyId);
  } catch (_) {}

  try {
    const { recordFacebookAuditEvent } = require('../utils/facebookAuditLog');
    await recordFacebookAuditEvent({
      companyId,
      userId: userId || null,
      action: 'FACEBOOK_ADS_SYSTEM_USER_SYNCED',
      description: `تمت مزامنة ${syncedAccounts.length} حساب إعلاني عبر توكن السيستم يوزر (${resolvedSlot})`,
      targetType: 'FACEBOOK_SYSTEM_USER',
      targetId: discovery.token.id || resolvedSlot,
      targetName: discovery.token.label || `System User (${resolvedSlot})`,
      severity: 'MEDIUM',
      metadata: {
        scope: 'ads',
        appKey: resolvedSlot,
        tokenScope: discovery.token.scope,
        syncedAdAccountsCount: syncedAccounts.length,
      },
    });
  } catch (_) {}

  return {
    syncedCount: syncedAccounts.length,
    adAccounts: syncedAccounts,
    token: discovery.token,
    reason: syncedAccounts.length === 0 ? 'NO_AD_ACCOUNTS_ASSIGNED' : null,
  };
}

module.exports = {
  ensureSchema,
  saveSystemUserToken,
  clearSystemUserToken,
  getSystemUserTokenStatus,
  getSystemUserAppsContext,
  resolveEffectiveSystemUserToken,
  resolveSystemUserPageToken,
  resolveSystemUserDirectToken,
  resolvePageAccessTokenWithSystemUser,
  hasAnyRequiredScope,
  mintPageTokenFromSystemUserToken,
  listPagesForSystemUserToken,
  listAdAccountsForSystemUserToken,
  syncAdAccountsForSystemUserToken,
  validateSystemUserTokenWithGraph,
  invalidateSystemUserTokenCache,
  normalizeAppKey,
};
