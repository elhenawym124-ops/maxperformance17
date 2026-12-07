'use strict';

/**
 * @module oauthAppService
 * @description Shopify-parity Third-Party OAuth 2.0 App Registration,
 * Authorization Code + Merchant Consent flow, Token Exchange/Refresh, and
 * Installation Management.
 */

const crypto = require('crypto');
const developerApiService = require('./developerApiService');
const oauthBillingService = require('./oauthBillingService');

const CLIENT_ID_PREFIX = 'mxp_app_';
const CLIENT_SECRET_PREFIX = 'mxp_sec_';
const AUTH_CODE_PREFIX = 'mxp_code_';
const ACCESS_TOKEN_PREFIX = 'mxp_oat_';
const REFRESH_TOKEN_PREFIX = 'mxp_oar_';
const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const ACCESS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

let _oauthTablesEnsured = false;

const getPrisma = async () => {
  const { getSharedPrismaClientAsync } = require('./sharedDatabase');
  return getSharedPrismaClientAsync();
};

const sha256 = (val) => crypto.createHash('sha256').update(String(val || '')).digest('hex');

const httpError = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

async function ensureOAuthTables(prisma) {
  if (_oauthTablesEnsured || typeof prisma?.$executeRawUnsafe !== 'function') return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "developer_oauth_apps" (
        "id" TEXT PRIMARY KEY,
        "ownerCompanyId" TEXT,
        "ownerUserId" TEXT,
        "name" TEXT NOT NULL,
        "description" TEXT NOT NULL DEFAULT '',
        "clientId" TEXT NOT NULL UNIQUE,
        "clientSecretHash" TEXT NOT NULL,
        "clientSecretPrefix" TEXT NOT NULL,
        "redirectUris" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
        "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
        "webhookUrl" TEXT,
        "distributionType" TEXT NOT NULL DEFAULT 'PRIVATE',
        "reviewStatus" TEXT NOT NULL DEFAULT 'PRIVATE',
        "reviewNotes" TEXT,
        "reviewedBy" TEXT,
        "reviewedAt" TIMESTAMP(3),
        "submittedAt" TIMESTAMP(3),
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "distributionType" TEXT NOT NULL DEFAULT 'PRIVATE'`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "reviewStatus" TEXT NOT NULL DEFAULT 'PRIVATE'`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "reviewNotes" TEXT`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "reviewedBy" TEXT`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3)`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "submittedAt" TIMESTAMP(3)`);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "developer_oauth_codes" (
        "codeHash" TEXT PRIMARY KEY,
        "clientId" TEXT NOT NULL,
        "companyId" TEXT NOT NULL,
        "userId" TEXT,
        "redirectUri" TEXT NOT NULL,
        "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
        "codeChallenge" TEXT,
        "codeChallengeMethod" TEXT,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "consumedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_codes" ADD COLUMN IF NOT EXISTS "codeChallenge" TEXT`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_codes" ADD COLUMN IF NOT EXISTS "codeChallengeMethod" TEXT`);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "developer_oauth_installations" (
        "id" TEXT PRIMARY KEY,
        "appId" TEXT NOT NULL,
        "clientId" TEXT NOT NULL,
        "companyId" TEXT NOT NULL,
        "installedByUserId" TEXT,
        "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
        "usedPkce" BOOLEAN NOT NULL DEFAULT false,
        "accessTokenHash" TEXT NOT NULL UNIQUE,
        "refreshTokenHash" TEXT NOT NULL UNIQUE,
        "accessTokenPrefix" TEXT NOT NULL,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "revokedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_installations" ADD COLUMN IF NOT EXISTS "usedPkce" BOOLEAN NOT NULL DEFAULT false`);
    await oauthBillingService.ensureBillingTables(prisma);
    _oauthTablesEnsured = true;
  } catch (err) {
    console.warn('[OAUTH-APP] table ensure skipped:', err?.message);
  }
}

function sanitizeRedirectUris(uris) {
  if (!Array.isArray(uris)) return [];
  const valid = [];
  for (const raw of uris) {
    const clean = String(raw || '').trim();
    if (/^https?:\/\/.+/i.test(clean)) {
      valid.push(clean.slice(0, 400));
    }
  }
  return [...new Set(valid)].slice(0, 10);
}

function sanitizeOAuthScopes(scopes) {
  const validKeys = new Set(developerApiService.ALL_SCOPE_KEYS);
  const input = Array.isArray(scopes)
    ? scopes
    : String(scopes || '')
        .split(/[\s,]+/)
        .map((s) => s.trim());
  const cleaned = input.filter((s) => validKeys.has(s));
  return [...new Set(cleaned.length > 0 ? cleaned : developerApiService.DEFAULT_SCOPE_KEYS)];
}

function serializeApp(app, { clientSecretOnce = null } = {}) {
  if (!app) return null;
  return {
    id: app.id,
    ownerCompanyId: app.ownerCompanyId,
    name: app.name,
    description: app.description || '',
    clientId: app.clientId,
    clientSecretPrefix: app.clientSecretPrefix,
    maskedClientSecret: `${app.clientSecretPrefix}••••••••`,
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
    isActive: app.isActive !== false,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
    ...(clientSecretOnce ? { clientSecret: clientSecretOnce, clientSecretOnce } : {}),
  };
}

async function createApp({
  ownerCompanyId,
  ownerUserId = null,
  name,
  description = '',
  redirectUris = [],
  scopes = [],
  webhookUrl = null,
  pricingModel = 'FREE',
  price = 0,
  trialDays = 0,
}) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw httpError(400, 'APP_NAME_REQUIRED', 'اسم التطبيق مطلوب');
  const cleanUris = sanitizeRedirectUris(redirectUris);
  if (cleanUris.length === 0) {
    throw httpError(400, 'REDIRECT_URI_REQUIRED', 'يجب إدخال رابط إعادة توجيه صالح (http/https redirectUri)');
  }
  const cleanScopes = sanitizeOAuthScopes(scopes).filter((s) => s !== 'agents:write');
  const pricing = oauthBillingService.normalizeAppPricing({ pricingModel, price, trialDays });

  const clientId = `${CLIENT_ID_PREFIX}${crypto.randomBytes(12).toString('hex')}`;
  const rawSecret = `${CLIENT_SECRET_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);

  const created = await prisma.developerOAuthApp.create({
    data: {
      ownerCompanyId: ownerCompanyId ? String(ownerCompanyId) : null,
      ownerUserId: ownerUserId ? String(ownerUserId) : null,
      name: cleanName.slice(0, 120),
      description: String(description || '').slice(0, 500),
      clientId,
      clientSecretHash: sha256(rawSecret),
      clientSecretPrefix: rawSecret.slice(0, 16),
      redirectUris: cleanUris,
      scopes: cleanScopes,
      webhookUrl: webhookUrl && /^https?:\/\//i.test(String(webhookUrl)) ? String(webhookUrl).trim() : null,
      pricingModel: pricing.pricingModel,
      price: pricing.price,
      trialDays: pricing.trialDays,
      currency: pricing.currency,
      isActive: true,
    },
  });

  return serializeApp(created, { clientSecretOnce: rawSecret });
}

async function updateAppPricing(ownerCompanyId, appId, pricingPayload = {}) {
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const existing = await prisma.developerOAuthApp.findFirst({
    where: { id: String(appId), ownerCompanyId: String(ownerCompanyId) },
  });
  if (!existing) return null;

  const pricing = oauthBillingService.normalizeAppPricing(pricingPayload);
  const updated = await prisma.developerOAuthApp.update({
    where: { id: existing.id },
    data: {
      pricingModel: pricing.pricingModel,
      price: pricing.price,
      trialDays: pricing.trialDays,
      currency: pricing.currency,
    },
  });
  return serializeApp(updated);
}

async function getConsentBillingInfo(app, merchantCompanyId) {
  const prisma = await getPrisma();
  return oauthBillingService.buildConsentBillingInfo(prisma, app, merchantCompanyId);
}

async function listApps(ownerCompanyId) {
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const rows = await prisma.developerOAuthApp.findMany({
    where: { ownerCompanyId: String(ownerCompanyId) },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((r) => serializeApp(r));
}

async function rotateAppSecret(ownerCompanyId, appId) {
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const existing = await prisma.developerOAuthApp.findFirst({
    where: { id: String(appId), ownerCompanyId: String(ownerCompanyId) },
  });
  if (!existing) return null;

  const rawSecret = `${CLIENT_SECRET_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  const updated = await prisma.developerOAuthApp.update({
    where: { id: existing.id },
    data: {
      clientSecretHash: sha256(rawSecret),
      clientSecretPrefix: rawSecret.slice(0, 16),
    },
  });
  return serializeApp(updated, { clientSecretOnce: rawSecret });
}

async function deleteApp(ownerCompanyId, appId) {
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const res = await prisma.developerOAuthApp.deleteMany({
    where: { id: String(appId), ownerCompanyId: String(ownerCompanyId) },
  });
  return res.count > 0;
}

async function getAppByClientId(clientId, redirectUri = null) {
  if (!clientId) return null;
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const app = await prisma.developerOAuthApp.findUnique({
    where: { clientId: String(clientId) },
  });
  if (!app || !app.isActive) return null;
  if (redirectUri && !(app.redirectUris || []).includes(String(redirectUri).trim())) {
    throw httpError(400, 'INVALID_REDIRECT_URI', 'رابط إعادة التوجيه redirect_uri غير مسجل لهذا التطبيق');
  }
  return app;
}

function normalizePkceParams(codeChallenge, codeChallengeMethod) {
  const challenge = codeChallenge ? String(codeChallenge).trim() : '';
  if (!challenge) return { codeChallenge: null, codeChallengeMethod: null };
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(challenge)) {
    throw httpError(400, 'INVALID_PKCE_CHALLENGE', 'قيمة code_challenge غير صالحة (RFC 7636)');
  }
  const method = codeChallengeMethod ? String(codeChallengeMethod).trim() : 'S256';
  if (!['S256', 'plain'].includes(method)) {
    throw httpError(400, 'INVALID_PKCE_METHOD', 'قيمة code_challenge_method المدعومة هي S256 أو plain فقط');
  }
  return { codeChallenge: challenge, codeChallengeMethod: method };
}

function verifyPkceVerifier({ codeChallenge, codeChallengeMethod, codeVerifier }) {
  const verifier = codeVerifier ? String(codeVerifier).trim() : '';
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const computed = codeChallengeMethod === 'plain'
    ? verifier
    : crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(String(codeChallenge || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function createAuthorizationCode({
  clientId,
  companyId,
  userId = null,
  redirectUri,
  scope = '',
  codeChallenge = null,
  codeChallengeMethod = null,
}) {
  if (!companyId) throw httpError(400, 'COMPANY_REQUIRED', 'معرف الشركة مطلوب');
  const app = await getAppByClientId(clientId, redirectUri);
  if (!app) throw httpError(404, 'APP_NOT_FOUND', 'التطبيق غير موجود أو غير نشط');

  if (
    app.distributionType === 'PUBLIC' &&
    app.reviewStatus !== 'APPROVED' &&
    String(app.ownerCompanyId || '') !== String(companyId)
  ) {
    throw httpError(
      403,
      'APP_PENDING_REVIEW',
      'التطبيق العام لم يُعتمد بعد للنشر في متجر التطبيقات؛ يمكن تثبيته فقط على متجر المطوّر للاختبار',
    );
  }

  const pkce = normalizePkceParams(codeChallenge, codeChallengeMethod);

  const requested = scope
    ? String(scope).split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
    : (app.scopes || []);
  const grantedScopes = requested.filter((s) => (app.scopes || []).includes(s));
  if (grantedScopes.length === 0) {
    throw httpError(400, 'INVALID_SCOPE', 'لا توجد صلاحيات صالحة مطلوبة');
  }

  const rawCode = `${AUTH_CODE_PREFIX}${crypto.randomBytes(20).toString('hex')}`;
  const prisma = await getPrisma();
  await prisma.developerOAuthCode.create({
    data: {
      codeHash: sha256(rawCode),
      clientId: app.clientId,
      companyId: String(companyId),
      userId: userId ? String(userId) : null,
      redirectUri: String(redirectUri).trim(),
      scopes: grantedScopes,
      codeChallenge: pkce.codeChallenge,
      codeChallengeMethod: pkce.codeChallengeMethod,
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
    },
  });

  return {
    code: rawCode,
    expiresIn: Math.floor(CODE_TTL_MS / 1000),
    scopes: grantedScopes,
    pkceEnabled: Boolean(pkce.codeChallenge),
    app: { id: app.id, name: app.name, clientId: app.clientId },
  };
}

async function exchangeCodeForToken({ clientId, clientSecret = null, code, redirectUri, codeVerifier = null }) {
  if (!clientId || !code || !redirectUri) {
    throw httpError(400, 'INVALID_REQUEST', 'client_id و code و redirect_uri مطلوبة');
  }
  const app = await getAppByClientId(clientId, redirectUri);
  if (!app) {
    throw httpError(401, 'INVALID_CLIENT', 'بيانات اعتماد التطبيق غير صحيحة');
  }
  if (clientSecret && app.clientSecretHash !== sha256(clientSecret)) {
    throw httpError(401, 'INVALID_CLIENT', 'بيانات اعتماد التطبيق غير صحيحة');
  }

  const prisma = await getPrisma();
  const codeHash = sha256(code);
  const codeRow = await prisma.developerOAuthCode.findUnique({ where: { codeHash } });
  if (!codeRow || codeRow.clientId !== app.clientId || codeRow.redirectUri !== String(redirectUri).trim()) {
    throw httpError(400, 'INVALID_GRANT', 'رمز التفويض غير صالح');
  }
  if (codeRow.consumedAt || new Date(codeRow.expiresAt).getTime() < Date.now()) {
    throw httpError(400, 'EXPIRED_OR_USED_CODE', 'انتهت صلاحية رمز التفويض أو تم استخدامه مسبقاً');
  }

  const hasPkce = Boolean(codeRow.codeChallenge);
  if (hasPkce) {
    if (!verifyPkceVerifier({
      codeChallenge: codeRow.codeChallenge,
      codeChallengeMethod: codeRow.codeChallengeMethod || 'S256',
      codeVerifier,
    })) {
      throw httpError(400, 'INVALID_GRANT', 'تحقق PKCE code_verifier فاشل أو مفقود');
    }
  } else if (!clientSecret) {
    throw httpError(401, 'INVALID_CLIENT', 'client_secret مطلوب لهذا التطبيق');
  }

  const charge = await oauthBillingService.chargeMerchantOnInstall(prisma, {
    app,
    installationId: null,
    merchantCompanyId: codeRow.companyId,
    createdByUserId: codeRow.userId,
  });

  await prisma.developerOAuthCode.update({
    where: { codeHash },
    data: { consumedAt: new Date() },
  });

  const accessToken = `${ACCESS_TOKEN_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  const refreshToken = `${REFRESH_TOKEN_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  const expiresAt = new Date(Date.now() + ACCESS_TTL_MS);

  const installation = await prisma.developerOAuthInstallation.create({
    data: {
      appId: app.id,
      clientId: app.clientId,
      companyId: codeRow.companyId,
      installedByUserId: codeRow.userId,
      scopes: codeRow.scopes || [],
      usedPkce: hasPkce && !clientSecret,
      accessTokenHash: sha256(accessToken),
      refreshTokenHash: sha256(refreshToken),
      accessTokenPrefix: accessToken.slice(0, 16),
      expiresAt,
    },
  });

  if (charge?.id && typeof prisma?.developerOAuthAppCharge?.update === 'function') {
    await prisma.developerOAuthAppCharge.update({
      where: { id: charge.id },
      data: { installationId: installation.id },
    });
  }

  return {
    token_type: 'Bearer',
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: Math.floor(ACCESS_TTL_MS / 1000),
    scope: (installation.scopes || []).join(' '),
    company_id: installation.companyId,
    installation_id: installation.id,
  };
}

async function refreshAccessToken({ clientId, clientSecret = null, refreshToken }) {
  if (!clientId || !refreshToken) {
    throw httpError(400, 'INVALID_REQUEST', 'client_id و refresh_token مطلوبة');
  }
  const app = await getAppByClientId(clientId);
  if (!app) {
    throw httpError(401, 'INVALID_CLIENT', 'بيانات اعتماد التطبيق غير صحيحة');
  }
  if (clientSecret && app.clientSecretHash !== sha256(clientSecret)) {
    throw httpError(401, 'INVALID_CLIENT', 'بيانات اعتماد التطبيق غير صحيحة');
  }

  const prisma = await getPrisma();
  const installation = await prisma.developerOAuthInstallation.findUnique({
    where: { refreshTokenHash: sha256(refreshToken) },
  });
  if (!installation || installation.clientId !== app.clientId || installation.revokedAt) {
    throw httpError(401, 'INVALID_REFRESH_TOKEN', 'refresh_token غير صالح أو تم إلغاؤه');
  }
  if (!clientSecret && !installation.usedPkce) {
    throw httpError(401, 'INVALID_CLIENT', 'client_secret مطلوب لهذا التطبيق');
  }
  if (Date.now() - new Date(installation.updatedAt).getTime() > REFRESH_TTL_MS) {
    throw httpError(401, 'REFRESH_TOKEN_EXPIRED', 'انتهت صلاحية refresh_token');
  }

  const accessToken = `${ACCESS_TOKEN_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  const nextRefreshToken = `${REFRESH_TOKEN_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  await prisma.developerOAuthInstallation.update({
    where: { id: installation.id },
    data: {
      accessTokenHash: sha256(accessToken),
      refreshTokenHash: sha256(nextRefreshToken),
      accessTokenPrefix: accessToken.slice(0, 16),
      expiresAt: new Date(Date.now() + ACCESS_TTL_MS),
    },
  });

  return {
    token_type: 'Bearer',
    access_token: accessToken,
    refresh_token: nextRefreshToken,
    expires_in: Math.floor(ACCESS_TTL_MS / 1000),
    scope: (installation.scopes || []).join(' '),
    company_id: installation.companyId,
  };
}

async function verifyOAuthAccessToken(rawToken) {
  if (!rawToken || !String(rawToken).startsWith(ACCESS_TOKEN_PREFIX)) {
    return { ok: false, reason: 'invalid', credential: null };
  }
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  if (typeof prisma?.developerOAuthInstallation?.findUnique !== 'function') {
    return { ok: false, reason: 'invalid', credential: null };
  }

  const inst = await prisma.developerOAuthInstallation.findUnique({
    where: { accessTokenHash: sha256(rawToken) },
  });
  if (!inst) return { ok: false, reason: 'invalid', credential: null };
  if (inst.revokedAt) return { ok: false, reason: 'inactive', credential: null };
  if (inst.expiresAt && new Date(inst.expiresAt).getTime() < Date.now()) {
    return { ok: false, reason: 'expired', credential: null };
  }

  return {
    ok: true,
    reason: null,
    credential: {
      id: inst.id,
      name: `OAuth App (${inst.clientId})`,
      keyPrefix: inst.accessTokenPrefix,
      credentialType: 'API',
      environment: 'LIVE',
      authType: 'OAUTH',
      appId: inst.appId,
      clientId: inst.clientId,
      companyId: inst.companyId,
      scopes: inst.scopes || [],
      rateLimitPerMin: 120,
      isActive: true,
      lastUsedAt: inst.updatedAt,
    },
  };
}

async function listInstalledApps(companyId) {
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const installations = await prisma.developerOAuthInstallation.findMany({
    where: { companyId: String(companyId), revokedAt: null },
    orderBy: { createdAt: 'desc' },
  });
  if (installations.length === 0) return [];
  const clientIds = [...new Set(installations.map((i) => i.clientId))];
  const apps = await prisma.developerOAuthApp.findMany({
    where: { clientId: { in: clientIds } },
    select: { clientId: true, name: true, description: true },
  });
  const appMap = new Map(apps.map((a) => [a.clientId, a]));
  return installations.map((i) => ({
    id: i.id,
    clientId: i.clientId,
    appName: appMap.get(i.clientId)?.name || i.clientId,
    description: appMap.get(i.clientId)?.description || '',
    scopes: i.scopes || [],
    expiresAt: i.expiresAt,
    createdAt: i.createdAt,
  }));
}

async function submitAppForReview(ownerCompanyId, appId, { description = null } = {}) {
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const existing = await prisma.developerOAuthApp.findFirst({
    where: { id: String(appId), ownerCompanyId: String(ownerCompanyId) },
  });
  if (!existing) return null;

  const finalDescription = description !== null && String(description).trim()
    ? String(description).trim().slice(0, 500)
    : existing.description;
  if (!finalDescription || String(finalDescription).trim().length < 5) {
    throw httpError(400, 'DESCRIPTION_REQUIRED', 'يرجى إضافة وصف واضح للتطبيق قبل تقديمه للمراجعة');
  }

  const updated = await prisma.developerOAuthApp.update({
    where: { id: existing.id },
    data: {
      description: finalDescription,
      distributionType: 'PUBLIC',
      reviewStatus: 'IN_REVIEW',
      reviewNotes: null,
      submittedAt: new Date(),
    },
  });
  return serializeApp(updated);
}

async function listPublicDirectoryApps() {
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const rows = await prisma.developerOAuthApp.findMany({
    where: {
      isActive: true,
      distributionType: 'PUBLIC',
      reviewStatus: 'APPROVED',
    },
    orderBy: [{ reviewedAt: 'desc' }, { createdAt: 'desc' }],
    take: 100,
    select: {
      id: true,
      name: true,
      description: true,
      clientId: true,
      redirectUris: true,
      scopes: true,
      distributionType: true,
      reviewStatus: true,
      reviewedAt: true,
      createdAt: true,
      pricingModel: true,
      price: true,
      trialDays: true,
      currency: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description || '',
    clientId: r.clientId,
    redirectUri: Array.isArray(r.redirectUris) && r.redirectUris[0] ? r.redirectUris[0] : null,
    scopes: r.scopes || [],
    distributionType: r.distributionType,
    reviewStatus: r.reviewStatus,
    reviewedAt: r.reviewedAt,
    pricingModel: r.pricingModel || 'FREE',
    price: Number(r.price || 0),
    trialDays: Number(r.trialDays || 0),
    currency: r.currency || 'EGP',
  }));
}

async function revokeInstallation(companyId, installationId) {
  const prisma = await getPrisma();
  await ensureOAuthTables(prisma);
  const res = await prisma.developerOAuthInstallation.updateMany({
    where: { id: String(installationId), companyId: String(companyId), revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (res.count > 0) {
    await oauthBillingService.cancelChargesForInstallation(prisma, installationId, companyId);
  }
  return res.count > 0;
}

module.exports = {
  CLIENT_ID_PREFIX,
  CLIENT_SECRET_PREFIX,
  ACCESS_TOKEN_PREFIX,
  createApp,
  updateAppPricing,
  getConsentBillingInfo,
  listApps,
  rotateAppSecret,
  submitAppForReview,
  listPublicDirectoryApps,
  deleteApp,
  getAppByClientId,
  createAuthorizationCode,
  exchangeCodeForToken,
  refreshAccessToken,
  verifyOAuthAccessToken,
  listInstalledApps,
  revokeInstallation,
};
