'use strict';

/**
 * agencyVaultService.js
 * خزنة الاعتمادات المشفّرة للوكالة (Agency Credentials Vault).
 *
 * القواعد الأمنية الصارمة:
 * 1. كل سر (Access Token / كلمة مرور) يُشفّر فورًا بـ AES-256-GCM عبر fieldEncryption قبل التخزين.
 * 2. أي استعلام للعرض أو الوكلاء (list / create / revoke) لا يقرأ ولا يُعيد النص الصريح أبدًا — مقنّع (masked) فقط. الاستثناء الوحيد revealPassword: كلمة سر لمالك الشركة أو مديرها بنفسه.
 * 3. فك التشفير يتم داخليًا على السيرفر فقط عبر resolveSecretForInternalUse / resolveAllActiveVaultMetaTokens
 *    مع تسجيل كل استخدام تلقائيًا في سجل نشاط الوكالة (agencyActivityLogService).
 * 4. الاعتمادات المنتهية (expiresAt <= now) تتحول تلقائيًا إلى EXPIRED قبل أي قراءة أو استخدام.
 * 5. عند فشل الاعتماد مع منصة خارجية (مثل Meta OAuth/190)، يتم تسجيل الخطأ وتحديث الحالة إلى EXPIRED/FAILED مع تنبيه في سجل النشاط.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { encryptField, decryptField } = require('../utils/fieldEncryption');
const { logAgencyActivity } = require('./agencyActivityLogService');

/** A token works inside the platform and is never shown; a password is only kept for people and never used. */
const VALID_CREDENTIAL_TYPES = new Set(['META_ACCESS_TOKEN', 'PASSWORD']);

const CREDENTIAL_TYPE_LABELS = {
  META_ACCESS_TOKEN: 'توكن Meta Ads (Access Token)',
  PASSWORD: 'كلمة سر',
};

let schemaEnsured = false;
let schemaEnsurePromise = null;

function resetSchemaStateForTests() {
  schemaEnsured = false;
  schemaEnsurePromise = null;
}

function cleanStr(val, max = 200) {
  if (val === null || val === undefined) return '';
  return String(val).trim().slice(0, max);
}

function normalizeCredentialType(raw) {
  const upper = cleanStr(raw, 40).toUpperCase().replace(/[\s-]+/g, '_');
  if (VALID_CREDENTIAL_TYPES.has(upper)) return upper;
  if (upper === 'META' || upper === 'META_TOKEN' || upper === 'FACEBOOK_TOKEN' || upper === 'ACCESS_TOKEN') {
    return 'META_ACCESS_TOKEN';
  }
  if (upper === 'LOGIN' || upper === 'WEBSITE_LOGIN' || upper === 'ACCOUNT' || upper === 'ACCOUNT_LOGIN') {
    return 'PASSWORD';
  }
  return upper || 'OTHER';
}

/** Only a long token shows its two ends: four letters are a large part of a password. */
function maskSecret(raw) {
  const s = String(raw || '').trim();
  return s.length >= 20 && !/\s/.test(s) ? `${s.slice(0, 3)}••••${s.slice(-4)}` : '••••';
}

function isMetaAuthExpiredError(err) {
  const raw =
    typeof err === 'string'
      ? err
      : err?.error?.message || err?.message || (err ? JSON.stringify(err) : '');
  const code = Number(err?.code ?? err?.error?.code ?? err?.response?.data?.error?.code ?? 0);
  if (code === 190 || code === 102) return true;
  const text = String(raw || '').toLowerCase();
  return (
    text.includes('error validating access token') ||
    text.includes('invalid oauth access token') ||
    text.includes('session has expired') ||
    text.includes('token has expired') ||
    text.includes('code":190') ||
    text.includes('code": 190')
  );
}

function toIso(val) {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toPublicEntry(row) {
  if (!row) return null;
  return {
    id: row.id,
    companyId: row.companyId,
    clientId: row.clientId || null,
    clientName: row.clientName || null,
    scope: row.clientId ? 'CLIENT' : 'AGENCY',
    label: row.label,
    credentialType: row.credentialType,
    credentialTypeLabel: CREDENTIAL_TYPE_LABELS[row.credentialType] || row.credentialType,
    username: row.username || null,
    targetUrl: row.targetUrl || null,
    secretMasked: row.secretMasked || '••••',
    status: row.status,
    expiresAt: toIso(row.expiresAt),
    usageCount: Number(row.usageCount || 0),
    lastUsedAt: toIso(row.lastUsedAt),
    lastUsedBy: row.lastUsedBy || null,
    lastUsedPurpose: row.lastUsedPurpose || null,
    lastError: row.lastError || null,
    lastErrorAt: toIso(row.lastErrorAt),
    createdBy: row.createdBy || null,
    createdByName: row.createdByName || null,
    revokedAt: toIso(row.revokedAt),
    revokedBy: row.revokedBy || null,
    revokedReason: row.revokedReason || null,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

function toPublicRequest(row) {
  if (!row) return null;
  return {
    id: row.id,
    companyId: row.companyId,
    clientId: row.clientId || null,
    clientName: row.clientName || null,
    scope: row.clientId ? 'CLIENT' : 'AGENCY',
    label: row.label,
    credentialType: row.credentialType,
    credentialTypeLabel: CREDENTIAL_TYPE_LABELS[row.credentialType] || row.credentialType,
    reason: row.reason || null,
    requestedByAgent: row.requestedByAgent || null,
    requestedByUserId: row.requestedByUserId || null,
    status: row.status,
    fulfilledCredentialId: row.fulfilledCredentialId || null,
    fulfilledAt: toIso(row.fulfilledAt),
    secureInputUrl: `/agency?tab=settings&vaultRequest=${encodeURIComponent(row.id)}`,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

/** Nothing can use or show any other type, so a value saved under it would be lost. */
function assertUsableType(raw) {
  if (!VALID_CREDENTIAL_TYPES.has(normalizeCredentialType(raw))) {
    throw httpError(400, 'الخزنة بتحفظ توكنات Meta وكلمات السر بس', 'CREDENTIAL_TYPE_NOT_SUPPORTED');
  }
}

/** The stored value in clear, or null: decryptField hands back what it was given when it fails. */
function openSecret(stored) {
  const secret = decryptField(stored);
  return typeof secret === 'string' && secret && secret !== stored ? secret : null;
}

function httpError(statusCode, message, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

async function ensureSchema(prisma = getSharedPrismaClient()) {
  if (schemaEnsured) return;
  if (!prisma || typeof prisma.$executeRawUnsafe !== 'function') return;
  if (schemaEnsurePromise) return schemaEnsurePromise;

  schemaEnsurePromise = (async () => {
    try {
      const statements = [
        `CREATE TABLE IF NOT EXISTS "agency_vault_credentials" (
          "id" TEXT PRIMARY KEY,
          "companyId" TEXT NOT NULL,
          "clientId" TEXT,
          "clientName" TEXT,
          "label" TEXT NOT NULL,
          "credentialType" TEXT NOT NULL DEFAULT 'META_ACCESS_TOKEN',
          "username" TEXT,
          "targetUrl" TEXT,
          "secretEncrypted" TEXT NOT NULL,
          "secretMasked" TEXT NOT NULL,
          "secretLast4" TEXT,
          "status" TEXT NOT NULL DEFAULT 'ACTIVE',
          "expiresAt" TIMESTAMP(3),
          "usageCount" INT NOT NULL DEFAULT 0,
          "lastUsedAt" TIMESTAMP(3),
          "lastUsedBy" TEXT,
          "lastUsedPurpose" TEXT,
          "lastError" TEXT,
          "lastErrorAt" TIMESTAMP(3),
          "createdBy" TEXT,
          "createdByName" TEXT,
          "revokedAt" TIMESTAMP(3),
          "revokedBy" TEXT,
          "revokedReason" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );`,
        `CREATE INDEX IF NOT EXISTS "agency_vault_credentials_company_status_idx"
          ON "agency_vault_credentials"("companyId", "status", "createdAt");`,
        `CREATE INDEX IF NOT EXISTS "agency_vault_credentials_lookup_idx"
          ON "agency_vault_credentials"("companyId", "clientId", "credentialType", "status");`,
        `CREATE TABLE IF NOT EXISTS "agency_vault_requests" (
          "id" TEXT PRIMARY KEY,
          "companyId" TEXT NOT NULL,
          "clientId" TEXT,
          "clientName" TEXT,
          "label" TEXT NOT NULL,
          "credentialType" TEXT NOT NULL DEFAULT 'META_ACCESS_TOKEN',
          "reason" TEXT,
          "requestedByAgent" TEXT,
          "requestedByUserId" TEXT,
          "status" TEXT NOT NULL DEFAULT 'PENDING',
          "fulfilledCredentialId" TEXT,
          "fulfilledAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );`,
        `CREATE INDEX IF NOT EXISTS "agency_vault_requests_company_status_idx"
          ON "agency_vault_requests"("companyId", "status", "createdAt");`,
      ];

      for (const sql of statements) {
        try {
          await prisma.$executeRawUnsafe(sql);
        } catch (_) {}
      }
      schemaEnsured = true;
    } catch (err) {
      console.warn('⚠️ [AGENCY-VAULT] ensureSchema note:', err.message);
    } finally {
      schemaEnsurePromise = null;
    }
  })();

  return schemaEnsurePromise;
}

/**
 * ينتهي تلقائيًا أي اعتماد نشط تجاوز expiresAt ويسجّل الحدث في سجل النشاط.
 */
async function expireStaleCredentials(companyId, { prisma = getSharedPrismaClient() } = {}) {
  if (!companyId || !prisma || typeof prisma.$queryRawUnsafe !== 'function') return [];
  await ensureSchema(prisma);
  const expiredRows = await prisma.$queryRawUnsafe(
    `UPDATE "agency_vault_credentials"
     SET "status" = 'EXPIRED', "updatedAt" = CURRENT_TIMESTAMP
     WHERE "companyId" = $1
       AND "status" = 'ACTIVE'
       AND "expiresAt" IS NOT NULL
       AND "expiresAt" <= CURRENT_TIMESTAMP
     RETURNING "id", "label", "clientId", "clientName", "credentialType"`,
    companyId,
  );
  if (Array.isArray(expiredRows) && expiredRows.length > 0) {
    for (const row of expiredRows) {
      await logAgencyActivity({
        prisma,
        companyId,
        action: 'VAULT_CREDENTIAL_EXPIRED',
        clientId: row.clientId || null,
        clientName: row.clientName || null,
        description: `انتهت صلاحية الاعتماد "${row.label}" وتم إبطاله تلقائيًا`,
        metadata: {
          credentialId: row.id,
          credentialType: row.credentialType,
          reason: 'expires_at_reached',
        },
        severity: 'MEDIUM',
      }).catch(() => {});
    }
  }
  return Array.isArray(expiredRows) ? expiredRows : [];
}

async function listVaultEntries(
  companyId,
  {
    clientId = null,
    credentialType = null,
    includeRevoked = true,
    prisma = getSharedPrismaClient(),
  } = {},
) {
  if (!companyId || !prisma || typeof prisma.$queryRawUnsafe !== 'function') return [];
  await ensureSchema(prisma);
  await expireStaleCredentials(companyId, { prisma });

  const params = [companyId];
  const where = [`"companyId" = $1`];

  if (clientId) {
    params.push(String(clientId));
    where.push(`("clientId" = $${params.length} OR "clientId" IS NULL)`);
  }
  if (credentialType) {
    params.push(normalizeCredentialType(credentialType));
    where.push(`"credentialType" = $${params.length}`);
  }
  if (!includeRevoked) {
    where.push(`"status" != 'REVOKED'`);
  }

  // لا نختار عمود secretEncrypted إطلاقًا في استعلامات العرض
  const rows = await prisma.$queryRawUnsafe(
    `SELECT
       "id", "companyId", "clientId", "clientName", "label", "credentialType",
       "username", "targetUrl", "secretMasked", "status", "expiresAt",
       "usageCount", "lastUsedAt", "lastUsedBy", "lastUsedPurpose",
       "lastError", "lastErrorAt", "createdBy", "createdByName",
       "revokedAt", "revokedBy", "revokedReason", "createdAt", "updatedAt"
     FROM "agency_vault_credentials"
     WHERE ${where.join(' AND ')}
     ORDER BY
       CASE "status" WHEN 'ACTIVE' THEN 0 WHEN 'FAILED' THEN 1 WHEN 'EXPIRED' THEN 2 ELSE 3 END,
       "createdAt" DESC
     LIMIT 200`,
    ...params,
  );

  return (Array.isArray(rows) ? rows : []).map(toPublicEntry);
}

async function createVaultEntry(
  companyId,
  {
    label,
    credentialType = 'META_ACCESS_TOKEN',
    secret,
    clientId = null,
    clientName = null,
    username = null,
    targetUrl = null,
    expiresAt = null,
    requestId = null,
    actorUserId = null,
    actorName = null,
    prisma = getSharedPrismaClient(),
  } = {},
) {
  if (!companyId) throw httpError(400, 'معرف الشركة مطلوب', 'MISSING_COMPANY_ID');
  const cleanLabel = cleanStr(label, 120);
  if (!cleanLabel) throw httpError(400, 'الاسم المرجعي للاعتماد مطلوب', 'LABEL_REQUIRED');

  // A password is kept exactly as typed; a pasted token may bring spaces with it.
  const isPassword = normalizeCredentialType(credentialType) === 'PASSWORD';
  const rawSecret = typeof secret !== 'string' ? '' : isPassword ? secret : secret.trim();
  if (rawSecret.length < 4) {
    throw httpError(400, 'قيمة التوكن أو كلمة السر قصيرة جدًا (4 أحرف على الأقل)', 'SECRET_TOO_SHORT');
  }
  if (rawSecret.length > 4096) {
    throw httpError(400, 'قيمة الاعتماد تتجاوز الحد المسموح', 'SECRET_TOO_LONG');
  }
  assertUsableType(credentialType);

  let parsedExpiresAt = null;
  if (expiresAt) {
    const d = new Date(expiresAt);
    if (Number.isNaN(d.getTime())) {
      throw httpError(400, 'تاريخ انتهاء الصلاحية غير صالح', 'INVALID_EXPIRES_AT');
    }
    if (d.getTime() <= Date.now()) {
      throw httpError(400, 'تاريخ انتهاء الصلاحية يجب أن يكون في المستقبل', 'EXPIRES_AT_IN_PAST');
    }
    parsedExpiresAt = d;
  }

  await ensureSchema(prisma);

  const normalizedType = normalizeCredentialType(credentialType);
  const cleanClientId = cleanStr(clientId, 80) || null;
  const cleanClientName = cleanStr(clientName, 160) || null;
  const cleanUsername = cleanStr(username, 160) || null;
  const cleanTargetUrl = cleanStr(targetUrl, 300) || null;
  // encryptField hands the value back as it is when it cannot encrypt.
  const secretEncrypted = encryptField(rawSecret);
  if (secretEncrypted === rawSecret) {
    throw httpError(500, 'تعذر تشفير القيمة، فلم يتم حفظها', 'VAULT_ENCRYPTION_FAILED');
  }
  const secretMasked = isPassword ? '••••' : maskSecret(rawSecret);
  const secretLast4 = secretMasked === '••••' ? null : rawSecret.slice(-4);
  const id = `vault_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  const rows = await prisma.$queryRawUnsafe(
    `INSERT INTO "agency_vault_credentials" (
       "id", "companyId", "clientId", "clientName", "label", "credentialType",
       "username", "targetUrl", "secretEncrypted", "secretMasked", "secretLast4",
       "status", "expiresAt", "createdBy", "createdByName", "createdAt", "updatedAt"
     ) VALUES (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10, $11,
       'ACTIVE', $12, $13, $14, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
     )
     RETURNING
       "id", "companyId", "clientId", "clientName", "label", "credentialType",
       "username", "targetUrl", "secretMasked", "status", "expiresAt",
       "usageCount", "lastUsedAt", "lastUsedBy", "lastUsedPurpose",
       "lastError", "lastErrorAt", "createdBy", "createdByName",
       "revokedAt", "revokedBy", "revokedReason", "createdAt", "updatedAt"`,
    id,
    companyId,
    cleanClientId,
    cleanClientName,
    cleanLabel,
    normalizedType,
    cleanUsername,
    cleanTargetUrl,
    secretEncrypted,
    secretMasked,
    secretLast4,
    parsedExpiresAt,
    actorUserId ? String(actorUserId) : null,
    cleanStr(actorName, 120) || null,
  );

  const created = Array.isArray(rows) ? rows[0] : rows;

  const cleanReqId = cleanStr(requestId, 80);
  if (cleanReqId) {
    await prisma
      .$executeRawUnsafe(
        `UPDATE "agency_vault_requests"
         SET "status" = 'FULFILLED',
             "fulfilledCredentialId" = $1,
             "fulfilledAt" = CURRENT_TIMESTAMP,
             "updatedAt" = CURRENT_TIMESTAMP
         WHERE "id" = $2 AND "companyId" = $3 AND "status" = 'PENDING'`,
        id,
        cleanReqId,
        companyId,
      )
      .catch(() => {});
  }

  await logAgencyActivity({
    prisma,
    companyId,
    userId: actorUserId,
    userName: actorName,
    action: 'VAULT_CREDENTIAL_CREATED',
    clientId: cleanClientId,
    clientName: cleanClientName,
    description: `حفظ اعتماد مشفّر في الخزنة: "${cleanLabel}" (${CREDENTIAL_TYPE_LABELS[normalizedType] || normalizedType})${cleanClientName ? ` — للعميل ${cleanClientName}` : ' — للوكالة كلها'}`,
    metadata: {
      credentialId: id,
      credentialType: normalizedType,
      secretMasked,
      requestId: cleanReqId || null,
      expiresAt: parsedExpiresAt ? parsedExpiresAt.toISOString() : null,
    },
    severity: 'MEDIUM',
  }).catch(() => {});

  return toPublicEntry(created);
}

async function revokeVaultEntry(
  companyId,
  credentialId,
  { actorUserId = null, actorName = null, reason = null, prisma = getSharedPrismaClient() } = {},
) {
  if (!companyId || !credentialId) {
    throw httpError(400, 'معرف الاعتماد مطلوب', 'MISSING_CREDENTIAL_ID');
  }
  await ensureSchema(prisma);
  const cleanReason = cleanStr(reason, 240) || 'إبطال يدوي من مدير الوكالة';

  const rows = await prisma.$queryRawUnsafe(
    `UPDATE "agency_vault_credentials"
     SET "status" = 'REVOKED',
         "secretEncrypted" = '',
         "revokedAt" = CURRENT_TIMESTAMP,
         "revokedBy" = $1,
         "revokedReason" = $2,
         "updatedAt" = CURRENT_TIMESTAMP
     WHERE "id" = $3 AND "companyId" = $4
     RETURNING
       "id", "companyId", "clientId", "clientName", "label", "credentialType",
       "username", "targetUrl", "secretMasked", "status", "expiresAt",
       "usageCount", "lastUsedAt", "lastUsedBy", "lastUsedPurpose",
       "lastError", "lastErrorAt", "createdBy", "createdByName",
       "revokedAt", "revokedBy", "revokedReason", "createdAt", "updatedAt"`,
    cleanStr(actorName || actorUserId, 120) || 'المدير',
    cleanReason,
    String(credentialId),
    companyId,
  );

  const updated = Array.isArray(rows) ? rows[0] : null;
  if (!updated) {
    throw httpError(404, 'الاعتماد غير موجود في خزنة الوكالة', 'VAULT_CREDENTIAL_NOT_FOUND');
  }

  await logAgencyActivity({
    prisma,
    companyId,
    userId: actorUserId,
    userName: actorName,
    action: 'VAULT_CREDENTIAL_REVOKED',
    clientId: updated.clientId || null,
    clientName: updated.clientName || null,
    description: `إبطال الاعتماد "${updated.label}" من خزنة الوكالة`,
    metadata: {
      credentialId: updated.id,
      credentialType: updated.credentialType,
      reason: cleanReason,
    },
    severity: 'HIGH',
  }).catch(() => {});

  return toPublicEntry(updated);
}

const WRONG_TRIES = 5;
const WRONG_TRIES_WINDOW_MS = 15 * 60 * 1000;
const beingChecked = new Set();

/**
 * The person types the password of their own account before a saved one is shown: a computer left signed in
 * is not enough. Wrong tries go in the activity log, which also counts them for every server process.
 */
async function confirmAccountPassword(companyId, { accountPassword, actorUserId, actorName = null, prisma }) {
  if (typeof accountPassword !== 'string' || !accountPassword) {
    throw httpError(400, 'اكتب باسورد حسابك', 'ACCOUNT_PASSWORD_REQUIRED');
  }
  const tooMany = () => httpError(429, 'محاولات كتير غلط. استنى ربع ساعة وجرّب تاني.', 'TOO_MANY_TRIES');
  // One try at a time, so that many sent together cannot slip past the count.
  if (beingChecked.has(actorUserId)) throw tooMany();
  beingChecked.add(actorUserId);
  try {
    const wrong = await prisma.activityLog.count({
      where: {
        userId: actorUserId,
        action: 'VAULT_PASSWORD_REFUSED',
        createdAt: { gte: new Date(Date.now() - WRONG_TRIES_WINDOW_MS) },
      },
    });
    if (wrong >= WRONG_TRIES) throw tooMany();

    const user = await prisma.user.findUnique({ where: { id: actorUserId }, select: { password: true } });
    if (user?.password && (await bcrypt.compare(accountPassword, user.password))) return;

    await logAgencyActivity({
      prisma,
      companyId,
      userId: actorUserId,
      userName: actorName,
      action: 'VAULT_PASSWORD_REFUSED',
      description: `${actorName || 'المدير'} كتب باسورد حساب غلط وهو بيحاول يُظهر كلمة سر من الخزنة`,
      severity: 'HIGH',
    });
    throw httpError(
      400,
      'باسورد حسابك غلط. لو بتدخل بجوجل، اعمل باسورد الأول من «نسيت كلمة المرور» في صفحة الدخول.',
      'WRONG_ACCOUNT_PASSWORD',
    );
  } finally {
    beingChecked.delete(actorUserId);
  }
}

/**
 * Shows a saved password to the owner or admin. The caller checks who is asking.
 * It is written in the activity log first: what cannot be recorded is not shown.
 */
async function revealPassword(
  companyId,
  credentialId,
  { accountPassword, actorUserId = null, actorName = null, prisma = getSharedPrismaClient() } = {},
) {
  await confirmAccountPassword(companyId, { accountPassword, actorUserId, actorName, prisma });
  const rows = await prisma.$queryRawUnsafe(
    `SELECT "id", "clientId", "clientName", "label", "secretEncrypted"
     FROM "agency_vault_credentials"
     WHERE "id" = $1 AND "companyId" = $2 AND "credentialType" = 'PASSWORD' AND "status" != 'REVOKED'
     LIMIT 1`,
    String(credentialId || ''),
    companyId,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  const password = openSecret(row?.secretEncrypted);
  if (!password) throw httpError(404, 'كلمة السر غير موجودة في الخزنة', 'VAULT_PASSWORD_NOT_FOUND');

  const logged = await logAgencyActivity({
    prisma,
    companyId,
    userId: actorUserId,
    userName: actorName,
    action: 'VAULT_PASSWORD_REVEALED',
    clientId: row.clientId || null,
    clientName: row.clientName || null,
    description: `${actorName || 'المدير'} أظهر كلمة السر "${row.label}"`,
    metadata: { credentialId: row.id },
    severity: 'HIGH',
  });
  if (!logged) throw httpError(503, 'تعذر تسجيل الإظهار، جرّب تاني', 'VAULT_REVEAL_NOT_LOGGED');
  return password;
}

async function createVaultRequest(
  companyId,
  {
    label,
    credentialType = 'META_ACCESS_TOKEN',
    clientId = null,
    clientName = null,
    reason = null,
    agentName = null,
    userId = null,
    prisma = getSharedPrismaClient(),
  } = {},
) {
  if (!companyId) throw httpError(400, 'معرف الشركة مطلوب', 'MISSING_COMPANY_ID');
  const cleanLabel = cleanStr(label, 120);
  if (!cleanLabel) throw httpError(400, 'عنوان الاعتماد المطلوب إجباري', 'LABEL_REQUIRED');
  assertUsableType(credentialType);

  await ensureSchema(prisma);
  const normalizedType = normalizeCredentialType(credentialType);
  const id = `vreq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const cleanClientId = cleanStr(clientId, 80) || null;
  const cleanClientName = cleanStr(clientName, 160) || null;
  const cleanReason = cleanStr(reason, 300) || null;
  const cleanAgent = cleanStr(agentName, 120) || 'وكيل الوكالة';

  const rows = await prisma.$queryRawUnsafe(
    `INSERT INTO "agency_vault_requests" (
       "id", "companyId", "clientId", "clientName", "label", "credentialType",
       "reason", "requestedByAgent", "requestedByUserId", "status", "createdAt", "updatedAt"
     ) VALUES (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, 'PENDING', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
     )
     RETURNING *`,
    id,
    companyId,
    cleanClientId,
    cleanClientName,
    cleanLabel,
    normalizedType,
    cleanReason,
    cleanAgent,
    userId ? String(userId) : null,
  );

  const created = Array.isArray(rows) ? rows[0] : rows;

  await logAgencyActivity({
    prisma,
    companyId,
    userId,
    userName: cleanAgent,
    action: 'VAULT_REQUEST_CREATED',
    clientId: cleanClientId,
    clientName: cleanClientName,
    description: `طلب اعتماد آمن من الخزنة: "${cleanLabel}"${cleanClientName ? ` للعميل ${cleanClientName}` : ''}`,
    metadata: {
      requestId: id,
      credentialType: normalizedType,
      requestedByAgent: cleanAgent,
    },
    severity: 'LOW',
  }).catch(() => {});

  return toPublicRequest(created);
}

async function listVaultRequests(
  companyId,
  { status = 'PENDING', prisma = getSharedPrismaClient() } = {},
) {
  if (!companyId || !prisma || typeof prisma.$queryRawUnsafe !== 'function') return [];
  await ensureSchema(prisma);

  const params = [companyId];
  const where = [`"companyId" = $1`];
  if (status && status !== 'ALL') {
    params.push(String(status).toUpperCase());
    where.push(`"status" = $${params.length}`);
  }

  const rows = await prisma.$queryRawUnsafe(
    `SELECT *
     FROM "agency_vault_requests"
     WHERE ${where.join(' AND ')}
     ORDER BY "createdAt" DESC
     LIMIT 100`,
    ...params,
  );
  return (Array.isArray(rows) ? rows : []).map(toPublicRequest);
}

async function cancelVaultRequest(
  companyId,
  requestId,
  { prisma = getSharedPrismaClient() } = {},
) {
  if (!companyId || !requestId) {
    throw httpError(400, 'معرف الطلب مطلوب', 'MISSING_REQUEST_ID');
  }
  await ensureSchema(prisma);
  const rows = await prisma.$queryRawUnsafe(
    `UPDATE "agency_vault_requests"
     SET "status" = 'CANCELLED', "updatedAt" = CURRENT_TIMESTAMP
     WHERE "id" = $1 AND "companyId" = $2
     RETURNING *`,
    String(requestId),
    companyId,
  );
  const updated = Array.isArray(rows) ? rows[0] : null;
  if (!updated) {
    throw httpError(404, 'طلب الاعتماد غير موجود', 'VAULT_REQUEST_NOT_FOUND');
  }
  return toPublicRequest(updated);
}

/**
 * استدعاء داخلي على السيرفر فقط (Server-Internal Only) لحقن الاعتماد المشفّر في الأدوات.
 * لا يُصدَّر لأي Endpoint أو رد وكيل.
 */
async function resolveSecretForInternalUse(
  companyId,
  {
    credentialType = 'META_ACCESS_TOKEN',
    clientId = null,
    credentialId = null,
    allowAgencyFallback = true,
    purpose = 'internal_tool',
    actorUserId = null,
    actorName = null,
    prisma = getSharedPrismaClient(),
  } = {},
) {
  if (!companyId || !prisma || typeof prisma.$queryRawUnsafe !== 'function') return null;
  await ensureSchema(prisma);
  await expireStaleCredentials(companyId, { prisma });

  let row = null;
  if (credentialId) {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "id", "companyId", "clientId", "clientName", "label", "credentialType",
              "username", "targetUrl", "secretEncrypted", "secretMasked",
              "lastUsedAt", "lastUsedPurpose"
       FROM "agency_vault_credentials"
       WHERE "id" = $1 AND "companyId" = $2 AND "status" = 'ACTIVE'
         AND ("expiresAt" IS NULL OR "expiresAt" > CURRENT_TIMESTAMP)
       LIMIT 1`,
      String(credentialId),
      companyId,
    );
    row = Array.isArray(rows) ? rows[0] : null;
  } else {
    const normType = normalizeCredentialType(credentialType);
    if (clientId) {
      const rows = await prisma.$queryRawUnsafe(
        `SELECT "id", "companyId", "clientId", "clientName", "label", "credentialType",
                "username", "targetUrl", "secretEncrypted", "secretMasked",
              "lastUsedAt", "lastUsedPurpose"
         FROM "agency_vault_credentials"
         WHERE "companyId" = $1 AND "credentialType" = $2 AND "status" = 'ACTIVE'
           AND "clientId" = $3
           AND ("expiresAt" IS NULL OR "expiresAt" > CURRENT_TIMESTAMP)
         ORDER BY "createdAt" DESC
         LIMIT 1`,
        companyId,
        normType,
        String(clientId),
      );
      row = Array.isArray(rows) ? rows[0] : null;
    }
    if (!row && (allowAgencyFallback || !clientId)) {
      const rows = await prisma.$queryRawUnsafe(
        `SELECT "id", "companyId", "clientId", "clientName", "label", "credentialType",
                "username", "targetUrl", "secretEncrypted", "secretMasked",
              "lastUsedAt", "lastUsedPurpose"
         FROM "agency_vault_credentials"
         WHERE "companyId" = $1 AND "credentialType" = $2 AND "status" = 'ACTIVE'
           AND "clientId" IS NULL
           AND ("expiresAt" IS NULL OR "expiresAt" > CURRENT_TIMESTAMP)
         ORDER BY "createdAt" DESC
         LIMIT 1`,
        companyId,
        normType,
      );
      row = Array.isArray(rows) ? rows[0] : null;
    }
  }

  const secret = openSecret(row?.secretEncrypted);
  if (!secret) return null;

  const usedBy = cleanStr(actorName || actorUserId, 120) || 'النظام (حقن تلقائي)';
  const cleanPurpose = cleanStr(purpose, 120) || 'internal_tool';

  await prisma
    .$executeRawUnsafe(
      `UPDATE "agency_vault_credentials"
       SET "usageCount" = COALESCE("usageCount", 0) + 1,
           "lastUsedAt" = CURRENT_TIMESTAMP,
           "lastUsedBy" = $1,
           "lastUsedPurpose" = $2,
           "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = $3 AND "companyId" = $4`,
      usedBy,
      cleanPurpose,
      row.id,
      companyId,
    )
    .catch(() => {});

  // Every ads request reads the token; one line an hour per purpose keeps the activity log readable.
  const loggedLately =
    row.lastUsedPurpose === cleanPurpose && Date.now() - new Date(row.lastUsedAt).getTime() < 60 * 60 * 1000;
  if (!loggedLately) await logAgencyActivity({
    prisma,
    companyId,
    userId: actorUserId,
    userName: usedBy,
    action: 'VAULT_CREDENTIAL_USED',
    clientId: row.clientId || clientId || null,
    clientName: row.clientName || null,
    description: `استخدام تلقائي للاعتماد "${row.label}" (${cleanPurpose})`,
    metadata: {
      credentialId: row.id,
      credentialType: row.credentialType,
      secretMasked: row.secretMasked,
      purpose: cleanPurpose,
    },
    severity: 'LOW',
  }).catch(() => {});

  return {
    id: row.id,
    label: row.label,
    credentialType: row.credentialType,
    clientId: row.clientId || null,
    clientName: row.clientName || null,
    username: row.username || null,
    targetUrl: row.targetUrl || null,
    secret,
    secretMasked: row.secretMasked,
  };
}

/**
 * استرجاع كل توكنات Meta النشطة في الخزنة لاكتشاف الحسابات الإعلانية داخليًا على السيرفر.
 * The agency's own tokens only: a client's token would list that client's accounts as the agency's.
 */
async function resolveAllActiveVaultMetaTokens(
  companyId,
  { prisma = getSharedPrismaClient() } = {},
) {
  if (!companyId || !prisma || typeof prisma.$queryRawUnsafe !== 'function') return [];
  await ensureSchema(prisma);
  await expireStaleCredentials(companyId, { prisma });

  const rows = await prisma.$queryRawUnsafe(
    `SELECT "id", "label", "clientId", "clientName", "secretEncrypted", "secretMasked"
     FROM "agency_vault_credentials"
     WHERE "companyId" = $1
       AND "credentialType" = 'META_ACCESS_TOKEN'
       AND "clientId" IS NULL
       AND "status" = 'ACTIVE'
       AND ("expiresAt" IS NULL OR "expiresAt" > CURRENT_TIMESTAMP)
     ORDER BY "createdAt" DESC
     LIMIT 25`,
    companyId,
  );

  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const secret = openSecret(row.secretEncrypted);
    if (!secret) continue;
    out.push({
      id: row.id,
      label: row.label,
      clientId: row.clientId || null,
      clientName: row.clientName || null,
      secret,
      secretMasked: row.secretMasked,
    });
  }
  return out;
}

/** Whether this token is one of the vault's, so that no caller keeps a copy of it elsewhere. */
async function holdsMetaToken(companyId, token, { prisma = getSharedPrismaClient() } = {}) {
  if (!token) return false;
  return (await resolveAllActiveVaultMetaTokens(companyId, { prisma })).some((entry) => entry.secret === token);
}

/**
 * Stops using a token that Meta no longer accepts. Any other refusal (a wrong budget, a busy service)
 * says nothing about the token, so it stays active.
 */
async function markVaultCredentialFailure(
  companyId,
  credentialId,
  {
    errorMessage = 'انتهت صلاحية التوكن',
    isAuthExpired = false,
    actorUserId = null,
    actorName = null,
    prisma = getSharedPrismaClient(),
  } = {},
) {
  if (!isAuthExpired || !companyId || !credentialId || !prisma || typeof prisma.$queryRawUnsafe !== 'function') {
    return null;
  }
  await ensureSchema(prisma);
  const nextStatus = 'EXPIRED';
  const cleanErr = cleanStr(String(errorMessage || '').replace(/EAA[A-Za-z0-9]+/g, '…'), 300) || 'انتهت صلاحية التوكن';

  const rows = await prisma.$queryRawUnsafe(
    `UPDATE "agency_vault_credentials"
     SET "status" = $1,
         "lastError" = $2,
         "lastErrorAt" = CURRENT_TIMESTAMP,
         "updatedAt" = CURRENT_TIMESTAMP
     WHERE "id" = $3 AND "companyId" = $4 AND "status" != 'REVOKED'
     RETURNING
       "id", "companyId", "clientId", "clientName", "label", "credentialType",
       "username", "targetUrl", "secretMasked", "status", "expiresAt",
       "usageCount", "lastUsedAt", "lastUsedBy", "lastUsedPurpose",
       "lastError", "lastErrorAt", "createdBy", "createdByName",
       "revokedAt", "revokedBy", "revokedReason", "createdAt", "updatedAt"`,
    nextStatus,
    cleanErr,
    String(credentialId),
    companyId,
  );

  const updated = Array.isArray(rows) ? rows[0] : null;
  if (!updated) return null;

  await logAgencyActivity({
    prisma,
    companyId,
    userId: actorUserId,
    userName: actorName || 'النظام',
    action: 'VAULT_CREDENTIAL_EXPIRED',
    clientId: updated.clientId || null,
    clientName: updated.clientName || null,
    description: `انتهت صلاحية الاعتماد "${updated.label}" وتم إبطاله تلقائيًا: ${cleanErr}`,
    metadata: {
      credentialId: updated.id,
      credentialType: updated.credentialType,
      status: nextStatus,
      error: cleanErr,
    },
    severity: 'HIGH',
  }).catch(() => {});

  return toPublicEntry(updated);
}

module.exports = {
  VALID_CREDENTIAL_TYPES,
  CREDENTIAL_TYPE_LABELS,
  normalizeCredentialType,
  maskSecret,
  isMetaAuthExpiredError,
  ensureSchema,
  expireStaleCredentials,
  listVaultEntries,
  createVaultEntry,
  revokeVaultEntry,
  revealPassword,
  createVaultRequest,
  listVaultRequests,
  cancelVaultRequest,
  resolveSecretForInternalUse,
  resolveAllActiveVaultMetaTokens,
  holdsMetaToken,
  markVaultCredentialFailure,
  resetSchemaStateForTests,
};
