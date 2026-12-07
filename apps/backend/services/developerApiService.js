/**
 * @module developerApiService
 * @description Merchant Developer Hub — API/MCP credential lifecycle,
 * verification, rate limiting and usage auditing.
 *
 * Keys are shown ONCE at creation, stored only as SHA-256 hashes, and are
 * always scoped to a single company (tenant isolation is derived from the
 * credential itself — never from request input).
 */
const crypto = require('crypto');

// ─── Key formats ────────────────────────────────────────────────────────────
// mxp_live_<48 hex>  → REST API key usable on /api/v1/ext/*
// mxp_mcp_<48 hex>   → MCP token usable by MCP clients (Cursor/Claude/…)
const API_KEY_PREFIX = 'mxp_live_';
const TEST_API_KEY_PREFIX = 'mxp_test_';
const MCP_KEY_PREFIX = 'mxp_mcp_';
const OAUTH_ACCESS_PREFIX = 'mxp_oat_';
const VISIBLE_PREFIX_LENGTH = 16; // e.g. "mxp_live_a1b2c3d4" or "mxp_test_a1b2c3d4"
const USAGE_RETENTION_DAYS = Math.min(
  Math.max(parseInt(process.env.API_USAGE_RETENTION_DAYS || '90', 10) || 90, 7),
  365,
);
const PRUNE_INTERVAL_MS = 12 * 60 * 60 * 1000; // throttle automatic retention pruning
let _lastPruneAt = 0;
let _auditTableEnsured = false;

// ─── Scopes ─────────────────────────────────────────────────────────────────
const SCOPE_DEFINITIONS = [
  { key: 'products:read', group: 'products', label_ar: 'قراءة المنتجات', label_en: 'Read products' },
  { key: 'products:write', group: 'products', label_ar: 'إنشاء وتعديل المنتجات', label_en: 'Create & update products' },
  { key: 'inventory:read', group: 'inventory', label_ar: 'قراءة المخزون', label_en: 'Read inventory' },
  { key: 'inventory:write', group: 'inventory', label_ar: 'تحديث أرصدة المخزون', label_en: 'Adjust inventory levels' },
  { key: 'orders:read', group: 'orders', label_ar: 'قراءة الطلبات', label_en: 'Read orders' },
  { key: 'orders:write', group: 'orders', label_ar: 'إنشاء وتحديث الطلبات', label_en: 'Create & update orders' },
  { key: 'customers:read', group: 'customers', label_ar: 'قراءة العملاء', label_en: 'Read customers' },
  { key: 'customers:write', group: 'customers', label_ar: 'إنشاء وتعديل العملاء', label_en: 'Create & update customers' },
  { key: 'coupons:read', group: 'coupons', label_ar: 'قراءة الكوبونات', label_en: 'Read coupons' },
  { key: 'analytics:read', group: 'analytics', label_ar: 'قراءة التحليلات', label_en: 'Read analytics' },
  { key: 'webhooks:read', group: 'webhooks', label_ar: 'قراءة اشتراكات الويب هوك', label_en: 'Read webhook subscriptions' },
  { key: 'webhooks:write', group: 'webhooks', label_ar: 'إدارة اشتراكات الويب هوك', label_en: 'Manage webhook subscriptions' },
  { key: 'metafields:read', group: 'metafields', label_ar: 'قراءة الحقول المخصصة Metafields', label_en: 'Read resource metafields' },
  { key: 'metafields:write', group: 'metafields', label_ar: 'إدارة الحقول المخصصة Metafields', label_en: 'Manage resource metafields' },
  { key: 'video:read', group: 'video', label_ar: 'قراءة مهام الفيديو', label_en: 'Read video tasks' },
  { key: 'video:create', group: 'video', label_ar: 'إنشاء فيديوهات Veo', label_en: 'Create Veo videos' },
  { key: 'agents:read', group: 'agents', label_ar: 'قراءة وكلاء الشركة', label_en: 'Read company agents' },
  { key: 'agents:chat', group: 'agents', label_ar: 'المحادثة مع وكلاء الشركة', label_en: 'Chat with company agents' },
  // Partner-only scope: submitting agent contracts for marketplace review.
  // createCredential refuses it unless the company is an approved agent partner.
  { key: 'agents:write', group: 'agents', label_ar: 'بناء وإرسال إيجنتات للمراجعة (شركاء)', label_en: 'Build and submit agents for review (partners)' },
];

const ALL_SCOPE_KEYS = SCOPE_DEFINITIONS.map((s) => s.key);

// Default scopes for a new credential: read-only + agents. Video creation stays opt-in
// (it consumes Veo credits) and must be granted explicitly by the merchant.
const DEFAULT_SCOPE_KEYS = [
  'products:read',
  'inventory:read',
  'orders:read',
  'customers:read',
  'coupons:read',
  'analytics:read',
  'agents:read',
  'agents:chat',
];

const normalizeScopes = (scopes) => {
  if (!Array.isArray(scopes)) return [];
  const cleaned = scopes
    .map((s) => String(s || '').trim())
    .filter((s) => ALL_SCOPE_KEYS.includes(s));
  return [...new Set(cleaned)];
};

// ─── Prisma ─────────────────────────────────────────────────────────────────
let _prismaPromise = null;
const getPrisma = async () => {
  if (!_prismaPromise) {
    _prismaPromise = (async () => {
      const { getSharedPrismaClientAsync } = require('./sharedDatabase');
      return getSharedPrismaClientAsync();
    })();
  }
  return _prismaPromise;
};

// ─── Redis (multi-instance rate limiting) + in-memory fallback ──────────────
let _redis = null;
let _redisTried = false;
const getRedis = () => {
  if (_redisTried) return _redis;
  _redisTried = true;
  try {
    const redisConfig = require('../config/redis');
    if (!redisConfig) return null;
    const Redis = require('ioredis');
    _redis = new Redis(redisConfig);
    _redis.on('error', (err) => {
      // Degrade to in-memory limiter on Redis outage — never crash requests.
      console.warn('[developer-api] redis error:', err?.message || err);
    });
  } catch (error) {
    console.warn('[developer-api] redis unavailable, using in-memory limiter:', error?.message);
    _redis = null;
  }
  return _redis;
};

const memoryWindows = new Map(); // credentialId -> { minuteBucket, count }
const MEMORY_GC_EVERY = 500;
let _memoryOps = 0;
const gcMemoryWindows = (nowBucket) => {
  _memoryOps += 1;
  if (_memoryOps % MEMORY_GC_EVERY !== 0) return;
  for (const [id, win] of memoryWindows.entries()) {
    if (win.minuteBucket !== nowBucket) memoryWindows.delete(id);
  }
};

// ─── Helpers ────────────────────────────────────────────────────────────────
const nowBucket = () => Math.floor(Date.now() / 60000);

const generateRawKey = (credentialType, environment = 'LIVE') => {
  if (credentialType === 'MCP') return `${MCP_KEY_PREFIX}${crypto.randomBytes(24).toString('hex')}`;
  const prefix = String(environment || '').toUpperCase() === 'TEST' ? TEST_API_KEY_PREFIX : API_KEY_PREFIX;
  return `${prefix}${crypto.randomBytes(24).toString('hex')}`;
};

const hashKey = (rawKey) => crypto.createHash('sha256').update(String(rawKey || '')).digest('hex');

const maskKey = (keyPrefix) => `${keyPrefix}••••••••`;

const detectTypeFromKey = (rawKey) => {
  const value = String(rawKey || '');
  if (value.startsWith(MCP_KEY_PREFIX)) return 'MCP';
  if (value.startsWith(API_KEY_PREFIX) || value.startsWith(TEST_API_KEY_PREFIX)) return 'API';
  return null;
};

const detectEnvironmentFromKey = (rawKey) =>
  String(rawKey || '').startsWith(TEST_API_KEY_PREFIX) ? 'TEST' : 'LIVE';

const serializeCredential = (credential) => ({
  id: credential.id,
  name: credential.name,
  keyPrefix: credential.keyPrefix,
  maskedKey: maskKey(credential.keyPrefix),
  credentialType: credential.credentialType,
  environment: credential.environment || (String(credential.keyPrefix || '').startsWith(TEST_API_KEY_PREFIX) ? 'TEST' : 'LIVE'),
  scopes: credential.scopes || [],
  rateLimitPerMin: credential.rateLimitPerMin,
  isActive: credential.isActive,
  lastUsedAt: credential.lastUsedAt,
  expiresAt: credential.expiresAt,
  createdByUserId: credential.createdByUserId,
  createdAt: credential.createdAt,
  updatedAt: credential.updatedAt,
});

// ─── Lifecycle Audit Logging ────────────────────────────────────────────────
async function ensureAuditTable(prisma) {
  if (_auditTableEnsured || typeof prisma?.$executeRawUnsafe !== 'function') return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "merchant_api_credential_audits" (
        "id" TEXT PRIMARY KEY,
        "credentialId" TEXT,
        "companyId" TEXT NOT NULL,
        "actorUserId" TEXT,
        "actorEmail" TEXT,
        "actorRole" TEXT,
        "action" TEXT NOT NULL,
        "keyName" TEXT,
        "keyPrefix" TEXT,
        "metadata" JSONB,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "merchant_api_credential_audits_companyId_createdAt_idx" ON "merchant_api_credential_audits"("companyId", "createdAt")`,
    );
    _auditTableEnsured = true;
  } catch (err) {
    console.warn('[developer-api] audit table check failed:', err?.message || err);
  }
}

async function recordCredentialAudit({
  credentialId = null,
  companyId,
  actor = null,
  action,
  keyName = null,
  keyPrefix = null,
  metadata = null,
}) {
  if (!companyId || !action) return;
  try {
    const prisma = await getPrisma();
    const row = {
      id: `audit_${crypto.randomBytes(10).toString('hex')}`,
      credentialId: credentialId || null,
      companyId: String(companyId),
      actorUserId: actor?.userId ? String(actor.userId) : null,
      actorEmail: actor?.email ? String(actor.email).slice(0, 160) : null,
      actorRole: actor?.role ? String(actor.role).slice(0, 60) : null,
      action: String(action).toUpperCase().slice(0, 40),
      keyName: keyName ? String(keyName).slice(0, 120) : null,
      keyPrefix: keyPrefix ? String(keyPrefix).slice(0, 32) : null,
      metadata: metadata || null,
    };

    if (typeof prisma?.merchantApiCredentialAudit?.create === 'function') {
      await prisma.merchantApiCredentialAudit.create({ data: row });
      return;
    }

    if (typeof prisma?.$executeRawUnsafe === 'function') {
      await ensureAuditTable(prisma);
      await prisma.$executeRawUnsafe(
        `INSERT INTO "merchant_api_credential_audits"
         ("id", "credentialId", "companyId", "actorUserId", "actorEmail", "actorRole", "action", "keyName", "keyPrefix", "metadata", "createdAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, NOW())`,
        row.id,
        row.credentialId,
        row.companyId,
        row.actorUserId,
        row.actorEmail,
        row.actorRole,
        row.action,
        row.keyName,
        row.keyPrefix,
        row.metadata ? JSON.stringify(row.metadata) : null,
      );
    }
  } catch (error) {
    console.warn('[developer-api] credential audit failed:', error?.message || error);
  }
}

async function listCredentialAudits(companyId, { limit = 50, credentialId = null } = {}) {
  const prisma = await getPrisma();
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

  if (typeof prisma?.merchantApiCredentialAudit?.findMany === 'function') {
    const where = { companyId };
    if (credentialId) where.credentialId = String(credentialId);
    return prisma.merchantApiCredentialAudit.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });
  }

  if (typeof prisma?.$queryRawUnsafe === 'function') {
    await ensureAuditTable(prisma);
    if (credentialId) {
      return prisma.$queryRawUnsafe(
        `SELECT * FROM "merchant_api_credential_audits"
         WHERE "companyId" = $1 AND "credentialId" = $2
         ORDER BY "createdAt" DESC LIMIT $3`,
        companyId,
        String(credentialId),
        safeLimit,
      );
    }
    return prisma.$queryRawUnsafe(
      `SELECT * FROM "merchant_api_credential_audits"
       WHERE "companyId" = $1
       ORDER BY "createdAt" DESC LIMIT $2`,
      companyId,
      safeLimit,
    );
  }

  return [];
}

// ─── CRUD ───────────────────────────────────────────────────────────────────

/**
 * agents:write is partner-gated — never grantable (on create or update) to a
 * company that is not an approved agent partner.
 */
async function assertCanGrantAgentWrite(companyId, scopes) {
  if (!Array.isArray(scopes) || !scopes.includes('agents:write')) return;
  const agentPartnerService = require('./agentPartnerService');
  const partner = await agentPartnerService.getPartnerByCompany(companyId);
  if (!partner || partner.status !== 'ACTIVE') {
    throw Object.assign(
      new Error('agents:write requires an approved agent partner account'),
      { statusCode: 403, code: 'NOT_AN_AGENT_PARTNER' },
    );
  }
}

async function createCredential({
  companyId,
  userId = null,
  actor = null,
  name,
  credentialType = 'API',
  environment = 'LIVE',
  scopes = [],
  rateLimitPerMin = 60,
  expiresInDays = null,
}) {
  if (!companyId) throw new Error('companyId is required');
  if (!name || !String(name).trim()) throw new Error('name is required');

  const type = credentialType === 'MCP' ? 'MCP' : 'API';
  const env = type === 'API' && String(environment || '').toUpperCase() === 'TEST' ? 'TEST' : 'LIVE';
  const cleanedScopes = normalizeScopes(
    scopes.length ? scopes : DEFAULT_SCOPE_KEYS,
  );
  await assertCanGrantAgentWrite(companyId, cleanedScopes);
  const rawKey = generateRawKey(type, env);
  const prisma = await getPrisma();

  let created;
  try {
    created = await prisma.merchantApiCredential.create({
      data: {
        companyId,
        name: String(name).trim().slice(0, 120),
        keyPrefix: rawKey.slice(0, VISIBLE_PREFIX_LENGTH),
        keyHash: hashKey(rawKey),
        credentialType: type,
        environment: env,
        scopes: cleanedScopes,
        rateLimitPerMin: Math.min(Math.max(parseInt(rateLimitPerMin, 10) || 60, 10), 600),
        createdByUserId: actor?.userId || userId || null,
        expiresAt: expiresInDays
          ? new Date(Date.now() + Math.max(parseInt(expiresInDays, 10) || 0, 1) * 86400000)
          : null,
      },
    });
  } catch (err) {
    // Fallback if Prisma schema/DB column migration hasn't run yet
    if (String(err?.message || '').includes('environment')) {
      created = await prisma.merchantApiCredential.create({
        data: {
          companyId,
          name: String(name).trim().slice(0, 120),
          keyPrefix: rawKey.slice(0, VISIBLE_PREFIX_LENGTH),
          keyHash: hashKey(rawKey),
          credentialType: type,
          scopes: cleanedScopes,
          rateLimitPerMin: Math.min(Math.max(parseInt(rateLimitPerMin, 10) || 60, 10), 600),
          createdByUserId: actor?.userId || userId || null,
          expiresAt: expiresInDays
            ? new Date(Date.now() + Math.max(parseInt(expiresInDays, 10) || 0, 1) * 86400000)
            : null,
        },
      });
    } else {
      throw err;
    }
  }

  await recordCredentialAudit({
    credentialId: created.id,
    companyId,
    actor: actor || (userId ? { userId } : null),
    action: 'CREATED',
    keyName: created.name,
    keyPrefix: created.keyPrefix,
    metadata: {
      credentialType: type,
      scopes: cleanedScopes,
      rateLimitPerMin: created.rateLimitPerMin,
      expiresAt: created.expiresAt,
    },
  });

  return { credential: serializeCredential(created), rawKey };
}

async function listCredentials(companyId, { credentialType } = {}) {
  const prisma = await getPrisma();
  const where = { companyId };
  if (credentialType === 'API' || credentialType === 'MCP') {
    where.credentialType = credentialType;
  }
  const rows = await prisma.merchantApiCredential.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(serializeCredential);
}

async function updateCredential(companyId, id, patch = {}, actor = null) {
  const prisma = await getPrisma();
  const existing = await prisma.merchantApiCredential.findFirst({
    where: { id, companyId },
    select: { id: true, name: true, keyPrefix: true, isActive: true, scopes: true, rateLimitPerMin: true },
  });
  if (!existing) return null;

  const data = {};
  if (typeof patch.name === 'string' && patch.name.trim()) {
    data.name = patch.name.trim().slice(0, 120);
  }
  if (typeof patch.isActive === 'boolean') data.isActive = patch.isActive;
  if (Array.isArray(patch.scopes)) {
    const cleanedScopes = normalizeScopes(patch.scopes);
    await assertCanGrantAgentWrite(companyId, cleanedScopes);
    data.scopes = cleanedScopes;
  }
  if (patch.rateLimitPerMin !== undefined) {
    data.rateLimitPerMin = Math.min(Math.max(parseInt(patch.rateLimitPerMin, 10) || 60, 10), 600);
  }
  if (patch.expiresInDays !== undefined) {
    const days = parseInt(patch.expiresInDays, 10);
    data.expiresAt = days > 0 ? new Date(Date.now() + days * 86400000) : null;
  }

  const updated = await prisma.merchantApiCredential.update({ where: { id }, data });

  let action = 'UPDATED';
  if (typeof patch.isActive === 'boolean' && patch.isActive !== existing.isActive) {
    action = patch.isActive ? 'ENABLED' : 'DISABLED';
  }
  await recordCredentialAudit({
    credentialId: updated.id,
    companyId,
    actor,
    action,
    keyName: updated.name,
    keyPrefix: updated.keyPrefix,
    metadata: {
      changedFields: Object.keys(data),
      isActive: updated.isActive,
    },
  });

  return serializeCredential(updated);
}

/**
 * Rotate a credential either immediately (replacing its hash & prefix in place)
 * or with a grace window (creating a replacement key and scheduling expiry on the old key).
 */
async function rotateCredential(companyId, id, { graceHours = 0, actor = null } = {}) {
  const prisma = await getPrisma();
  const existing = await prisma.merchantApiCredential.findFirst({
    where: { id, companyId },
  });
  if (!existing) return null;

  const safeGraceHours = Math.min(Math.max(parseInt(graceHours, 10) || 0, 0), 168);
  const env = existing.environment || detectEnvironmentFromKey(existing.keyPrefix);
  const rawKey = generateRawKey(existing.credentialType, env);
  const newPrefix = rawKey.slice(0, VISIBLE_PREFIX_LENGTH);

  if (safeGraceHours > 0) {
    const graceExpiry = new Date(Date.now() + safeGraceHours * 3600000);
    const oldExpiry = existing.expiresAt && new Date(existing.expiresAt) < graceExpiry
      ? existing.expiresAt
      : graceExpiry;

    const created = await prisma.merchantApiCredential.create({
      data: {
        companyId,
        name: existing.name,
        keyPrefix: newPrefix,
        keyHash: hashKey(rawKey),
        credentialType: existing.credentialType,
        scopes: existing.scopes || [],
        rateLimitPerMin: existing.rateLimitPerMin || 60,
        createdByUserId: actor?.userId || existing.createdByUserId || null,
        expiresAt: existing.expiresAt || null,
      },
    });

    await prisma.merchantApiCredential.update({
      where: { id: existing.id },
      data: { expiresAt: oldExpiry },
    });

    await recordCredentialAudit({
      credentialId: created.id,
      companyId,
      actor,
      action: 'ROTATED',
      keyName: created.name,
      keyPrefix: created.keyPrefix,
      metadata: {
        mode: 'grace',
        graceHours: safeGraceHours,
        previousCredentialId: existing.id,
        previousKeyPrefix: existing.keyPrefix,
        oldKeyExpiresAt: oldExpiry,
      },
    });

    return {
      credential: serializeCredential(created),
      rawKey,
      graceHours: safeGraceHours,
      mode: 'grace',
      previousCredentialId: existing.id,
    };
  }

  const updated = await prisma.merchantApiCredential.update({
    where: { id: existing.id },
    data: {
      keyPrefix: newPrefix,
      keyHash: hashKey(rawKey),
      isActive: true,
    },
  });

  await recordCredentialAudit({
    credentialId: updated.id,
    companyId,
    actor,
    action: 'ROTATED',
    keyName: updated.name,
    keyPrefix: updated.keyPrefix,
    metadata: {
      mode: 'immediate',
      graceHours: 0,
      previousKeyPrefix: existing.keyPrefix,
    },
  });

  return {
    credential: serializeCredential(updated),
    rawKey,
    graceHours: 0,
    mode: 'immediate',
    previousCredentialId: existing.id,
  };
}

async function deleteCredential(companyId, id, actor = null) {
  const prisma = await getPrisma();
  const existing = await prisma.merchantApiCredential.findFirst({
    where: { id, companyId },
    select: { id: true, name: true, keyPrefix: true, credentialType: true },
  });
  if (!existing) return false;

  const result = await prisma.merchantApiCredential.deleteMany({ where: { id, companyId } });
  if (result.count > 0) {
    await recordCredentialAudit({
      credentialId: existing.id,
      companyId,
      actor,
      action: 'DELETED',
      keyName: existing.name,
      keyPrefix: existing.keyPrefix,
      metadata: { credentialType: existing.credentialType },
    });
  }
  return result.count > 0;
}

// ─── Verification ───────────────────────────────────────────────────────────
/**
 * Verify a raw API/MCP key. Returns { ok, reason, credential } where reason is
 * one of: invalid | inactive | expired.
 */
async function verifyCredential(rawKey, { requiredType = null } = {}) {
  const detectedType = detectTypeFromKey(rawKey);
  if (!detectedType) return { ok: false, reason: 'invalid', credential: null };
  if (requiredType && detectedType !== requiredType) {
    return { ok: false, reason: 'invalid', credential: null };
  }

  const prisma = await getPrisma();
  const record = await prisma.merchantApiCredential.findUnique({
    where: { keyHash: hashKey(rawKey) },
  });
  if (!record || record.credentialType !== detectedType) {
    return { ok: false, reason: 'invalid', credential: null };
  }
  if (!record.isActive) return { ok: false, reason: 'inactive', credential: record };
  if (record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
    return { ok: false, reason: 'expired', credential: record };
  }
  return { ok: true, reason: null, credential: record };
}

// ─── Rate limiting ──────────────────────────────────────────────────────────
async function consumeRateLimit(credential) {
  const limit = credential.rateLimitPerMin || 60;
  const bucket = nowBucket();
  const redis = getRedis();

  if (redis) {
    try {
      const redisKey = `developer:rl:${credential.id}:${bucket}`;
      const count = await redis.incr(redisKey);
      if (count === 1) await redis.expire(redisKey, 120);
      return {
        allowed: count <= limit,
        limit,
        remaining: Math.max(limit - count, 0),
        resetSeconds: 60 - (Math.floor(Date.now() / 1000) % 60),
      };
    } catch {
      // fall through to memory
    }
  }

  gcMemoryWindows(bucket);
  let win = memoryWindows.get(credential.id);
  if (!win || win.minuteBucket !== bucket) {
    win = { minuteBucket: bucket, count: 0 };
    memoryWindows.set(credential.id, win);
  }
  win.count += 1;
  return {
    allowed: win.count <= limit,
    limit,
    remaining: Math.max(limit - win.count, 0),
    resetSeconds: 60 - (Math.floor(Date.now() / 1000) % 60),
  };
}

// ─── Usage logging (fire-and-forget) ────────────────────────────────────────
const LAST_USED_THROTTLE_MS = 60000;

function logUsage({
  credentialId,
  companyId,
  source = 'API',
  method = null,
  path = null,
  tool = null,
  statusCode = null,
  durationMs = null,
  ip = null,
  credentialLastUsedAt = null,
}) {
  getPrisma()
    .then(async (prisma) => {
      await prisma.apiUsageLog.create({
        data: {
          credentialId,
          companyId,
          source,
          method: method ? String(method).slice(0, 10) : null,
          path: path ? String(path).slice(0, 300) : null,
          tool: tool ? String(tool).slice(0, 120) : null,
          statusCode: Number.isFinite(statusCode) ? statusCode : null,
          durationMs: Number.isFinite(durationMs) ? durationMs : null,
          ip: ip ? String(ip).slice(0, 64) : null,
        },
      });
      const lastUsedMs = credentialLastUsedAt ? new Date(credentialLastUsedAt).getTime() : 0;
      if (Date.now() - lastUsedMs > LAST_USED_THROTTLE_MS) {
        await prisma.merchantApiCredential.updateMany({
          where: { id: credentialId },
          data: { lastUsedAt: new Date() },
        });
      }
      if (Date.now() - _lastPruneAt > PRUNE_INTERVAL_MS) {
        _lastPruneAt = Date.now();
        await pruneExpiredUsageLogs().catch(() => 0);
      }
    })
    .catch((error) => {
      console.warn('[developer-api] usage log failed:', error?.message || error);
    });
}

async function pruneExpiredUsageLogs(retentionDays = USAGE_RETENTION_DAYS) {
  const safeDays = Math.min(Math.max(parseInt(retentionDays, 10) || USAGE_RETENTION_DAYS, 7), 365);
  const cutoff = new Date(Date.now() - safeDays * 86400000);
  const prisma = await getPrisma();
  if (typeof prisma?.apiUsageLog?.deleteMany !== 'function') return 0;
  const result = await prisma.apiUsageLog.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return result?.count || 0;
}

/**
 * Verify + rate-limit + audit in one call. Used by internal bridges
 * (ai-service MCP path) where the raw key arrives on the Authorization header.
 */
async function verifyAndConsume(rawKey, meta = {}) {
  const { ok, reason, credential } = await verifyCredential(rawKey);
  if (!ok) return { ok: false, reason, credential: null };

  const rl = await consumeRateLimit(credential);
  if (!rl.allowed) {
    return {
      ok: false,
      reason: 'rate_limited',
      credential: { ...serializeCredential(credential), companyId: credential.companyId },
      rateLimit: rl,
    };
  }

  logUsage({
    credentialId: credential.id,
    companyId: credential.companyId,
    source: credential.credentialType === 'MCP' ? 'MCP' : 'API',
    method: meta.method || null,
    path: meta.path || null,
    tool: meta.tool || null,
    statusCode: meta.statusCode ?? 200,
    durationMs: meta.durationMs || null,
    ip: meta.ip || null,
    credentialLastUsedAt: credential.lastUsedAt,
  });

  return {
    ok: true,
    reason: null,
    credential: { ...serializeCredential(credential), companyId: credential.companyId },
    rateLimit: rl,
  };
}

const hasScope = (scopes, required) => {
  if (!required) return true;
  const list = scopes || [];
  return list.includes(required) || list.includes('*');
};

// ─── Usage summary (DB aggregation — no 5,000-row cap) ──────────────────────
async function getUsageSummary(companyId, days = 30) {
  const safeDays = Math.min(Math.max(parseInt(days, 10) || 30, 1), 90);
  const since = new Date(Date.now() - safeDays * 86400000);
  const prisma = await getPrisma();

  const credentials = await prisma.merchantApiCredential.findMany({
    where: { companyId },
    select: { id: true, name: true, keyPrefix: true, credentialType: true },
  });
  const credentialIndex = new Map(credentials.map((c) => [c.id, c]));

  // Primary path: direct PostgreSQL aggregation so counts are accurate past 5,000 rows
  if (typeof prisma?.$queryRawUnsafe === 'function') {
    const [totalsRows, dailyRows, credRows, endpointRows] = await Promise.all([
      prisma.$queryRawUnsafe(
        `SELECT
           COUNT(*)::int AS "requests",
           COUNT(*) FILTER (WHERE COALESCE("statusCode", 200) < 400)::int AS "ok",
           COUNT(*) FILTER (WHERE COALESCE("statusCode", 200) >= 400)::int AS "errors"
         FROM "api_usage_logs"
         WHERE "companyId" = $1 AND "createdAt" >= $2`,
        companyId,
        since,
      ),
      prisma.$queryRawUnsafe(
        `SELECT
           TO_CHAR("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "date",
           COUNT(*)::int AS "count"
         FROM "api_usage_logs"
         WHERE "companyId" = $1 AND "createdAt" >= $2
         GROUP BY 1
         ORDER BY 1 ASC`,
        companyId,
        since,
      ),
      prisma.$queryRawUnsafe(
        `SELECT "credentialId", COUNT(*)::int AS "count"
         FROM "api_usage_logs"
         WHERE "companyId" = $1 AND "createdAt" >= $2
         GROUP BY "credentialId"
         ORDER BY "count" DESC
         LIMIT 20`,
        companyId,
        since,
      ),
      prisma.$queryRawUnsafe(
        `SELECT
           CASE
             WHEN "tool" IS NOT NULL AND "tool" <> '' THEN ('tool:' || "tool")
             ELSE COALESCE(NULLIF("path", ''), 'unknown')
           END AS "label",
           COUNT(*)::int AS "count"
         FROM "api_usage_logs"
         WHERE "companyId" = $1 AND "createdAt" >= $2
         GROUP BY 1
         ORDER BY "count" DESC
         LIMIT 15`,
        companyId,
        since,
      ),
    ]);

    const t = (totalsRows && totalsRows[0]) || {};
    return {
      windowDays: safeDays,
      retentionDays: USAGE_RETENTION_DAYS,
      aggregatedInDb: true,
      totals: {
        requests: Number(t.requests) || 0,
        ok: Number(t.ok) || 0,
        errors: Number(t.errors) || 0,
      },
      daily: (dailyRows || []).map((r) => ({ date: String(r.date), count: Number(r.count) || 0 })),
      byCredential: (credRows || []).map((r) => {
        const meta = credentialIndex.get(r.credentialId);
        return {
          credentialId: r.credentialId,
          count: Number(r.count) || 0,
          name: meta?.name || 'Deleted key',
          maskedKey: meta ? maskKey(meta.keyPrefix) : null,
          credentialType: meta?.credentialType || null,
        };
      }),
      topEndpoints: (endpointRows || []).map((r) => ({
        label: String(r.label || 'unknown'),
        count: Number(r.count) || 0,
      })),
    };
  }

  // Fallback for lightweight unit-test mocks without $queryRawUnsafe
  const rows = await prisma.apiUsageLog.findMany({
    where: { companyId, createdAt: { gte: since } },
    select: {
      credentialId: true,
      source: true,
      tool: true,
      path: true,
      statusCode: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  const daily = new Map();
  const byCredential = new Map();
  const topEndpoints = new Map();
  let okCount = 0;
  let errorCount = 0;

  for (const row of rows) {
    const day = row.createdAt.toISOString().slice(0, 10);
    daily.set(day, (daily.get(day) || 0) + 1);
    byCredential.set(row.credentialId, (byCredential.get(row.credentialId) || 0) + 1);
    const label = row.tool ? `tool:${row.tool}` : row.path || 'unknown';
    topEndpoints.set(label, (topEndpoints.get(label) || 0) + 1);
    if ((row.statusCode || 200) >= 400) errorCount += 1;
    else okCount += 1;
  }

  return {
    windowDays: safeDays,
    retentionDays: USAGE_RETENTION_DAYS,
    aggregatedInDb: false,
    totals: { requests: rows.length, ok: okCount, errors: errorCount },
    daily: [...daily.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    byCredential: [...byCredential.entries()]
      .map(([credentialId, count]) => {
        const meta = credentialIndex.get(credentialId);
        return {
          credentialId,
          count,
          name: meta?.name || 'Deleted key',
          maskedKey: meta ? maskKey(meta.keyPrefix) : null,
          credentialType: meta?.credentialType || null,
        };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    topEndpoints: [...topEndpoints.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15),
  };
}

module.exports = {
  API_KEY_PREFIX,
  TEST_API_KEY_PREFIX,
  MCP_KEY_PREFIX,
  OAUTH_ACCESS_PREFIX,
  USAGE_RETENTION_DAYS,
  SCOPE_DEFINITIONS,
  ALL_SCOPE_KEYS,
  DEFAULT_SCOPE_KEYS,
  detectTypeFromKey,
  detectEnvironmentFromKey,
  createCredential,
  listCredentials,
  updateCredential,
  rotateCredential,
  deleteCredential,
  listCredentialAudits,
  verifyCredential,
  consumeRateLimit,
  verifyAndConsume,
  hasScope,
  logUsage,
  pruneExpiredUsageLogs,
  getUsageSummary,
  maskKey,
  serializeCredential,
};
