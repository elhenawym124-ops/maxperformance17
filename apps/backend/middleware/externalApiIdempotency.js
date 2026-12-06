'use strict';

/**
 * @module externalApiIdempotency
 * @description Optional Stripe/Shopify-style `Idempotency-Key` middleware for
 * `/api/v1/public/ext/*` write mutations (`POST`, `PUT`, `PATCH`, `DELETE`).
 *
 * Backward compatible: requests without `Idempotency-Key` / `X-Idempotency-Key`
 * pass straight through untouched. When provided on a LIVE key, replays cached
 * 2xx JSON responses for identical payload hashes within 24h and returns 409
 * `IDEMPOTENCY_CONFLICT` when reused with a different request payload.
 */

const crypto = require('crypto');
const { getSharedPrismaClientAsync } = require('../services/sharedDatabase');

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_KEY_LENGTH = 255;

let _idempotencyTableEnsured = false;

function stableStringify(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

const sha256 = (val) => crypto.createHash('sha256').update(String(val || ''), 'utf8').digest('hex');

async function ensureIdempotencyTable(prisma) {
  if (_idempotencyTableEnsured || typeof prisma?.$executeRawUnsafe !== 'function') return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "external_api_idempotency_keys" (
        "id" TEXT PRIMARY KEY,
        "companyId" TEXT NOT NULL,
        "keyHash" TEXT NOT NULL,
        "requestHash" TEXT NOT NULL,
        "statusCode" INTEGER NOT NULL,
        "responseBody" JSONB NOT NULL,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "external_api_idempotency_keys_companyId_keyHash_key"
      ON "external_api_idempotency_keys"("companyId", "keyHash")
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "external_api_idempotency_keys_expiresAt_idx"
      ON "external_api_idempotency_keys"("expiresAt")
    `);
    _idempotencyTableEnsured = true;
  } catch (err) {
    console.warn('[EXT-IDEMPOTENCY] Table ensure skipped:', err?.message || err);
  }
}

async function findRecord(prisma, companyId, keyHash) {
  if (prisma?.externalApiIdempotencyKey?.findUnique) {
    try {
      const row = await prisma.externalApiIdempotencyKey.findUnique({
        where: { companyId_keyHash: { companyId, keyHash } },
      });
      if (!row) return null;
      if (row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()) return null;
      return row;
    } catch (_) {
      // Fall back to raw SQL if generated Prisma client doesn't know this model yet
    }
  }
  if (typeof prisma?.$queryRawUnsafe === 'function') {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "id", "companyId", "keyHash", "requestHash", "statusCode", "responseBody", "expiresAt"
       FROM "external_api_idempotency_keys"
       WHERE "companyId" = $1 AND "keyHash" = $2 AND "expiresAt" > NOW()
       LIMIT 1`,
      companyId,
      keyHash,
    );
    return rows?.[0] || null;
  }
  return null;
}

async function saveRecord(prisma, { companyId, keyHash, requestHash, statusCode, responseBody }) {
  const expiresAt = new Date(Date.now() + IDEMPOTENCY_TTL_MS);
  if (prisma?.externalApiIdempotencyKey?.upsert) {
    try {
      await prisma.externalApiIdempotencyKey.upsert({
        where: { companyId_keyHash: { companyId, keyHash } },
        create: {
          companyId,
          keyHash,
          requestHash,
          statusCode,
          responseBody,
          expiresAt,
        },
        update: {
          requestHash,
          statusCode,
          responseBody,
          expiresAt,
        },
      });
      return;
    } catch (_) {
      // Fallback to raw SQL below
    }
  }
  if (typeof prisma?.$executeRawUnsafe === 'function') {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "external_api_idempotency_keys"
       ("id", "companyId", "keyHash", "requestHash", "statusCode", "responseBody", "expiresAt", "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, NOW())
       ON CONFLICT ("companyId", "keyHash") DO UPDATE
       SET "requestHash" = EXCLUDED."requestHash",
           "statusCode" = EXCLUDED."statusCode",
           "responseBody" = EXCLUDED."responseBody",
           "expiresAt" = EXCLUDED."expiresAt"`,
      crypto.randomUUID(),
      companyId,
      keyHash,
      requestHash,
      statusCode,
      JSON.stringify(responseBody),
      expiresAt,
    );
  }
}

async function externalApiIdempotency(req, res, next) {
  if (!WRITE_METHODS.has(String(req.method || '').toUpperCase())) return next();
  if (!req.merchantCredential?.companyId) return next();
  if (String(req.merchantCredential.environment || '').toUpperCase() === 'TEST') return next();

  const rawKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'];
  if (!rawKey) return next();

  const cleanKey = String(rawKey).trim();
  if (!cleanKey) return next();
  if (cleanKey.length > MAX_KEY_LENGTH) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_IDEMPOTENCY_KEY',
      message: `مفتاح Idempotency-Key يجب ألا يتجاوز ${MAX_KEY_LENGTH} حرفاً`,
    });
  }

  const companyId = String(req.merchantCredential.companyId);
  const routePath = String(req.path || req.url || '').split('?')[0];
  const keyHash = sha256(`${req.method.toUpperCase()}:${routePath}:${cleanKey}`);
  const requestHash = sha256(stableStringify(req.body ?? {}));

  let prisma;
  try {
    prisma = await getSharedPrismaClientAsync();
    await ensureIdempotencyTable(prisma);
    const existing = await findRecord(prisma, companyId, keyHash);
    if (existing) {
      if (existing.requestHash !== requestHash) {
        return res.status(409).json({
          success: false,
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'تم استخدام مفتاح Idempotency-Key مسبقاً مع بيانات طلب مختلفة',
        });
      }
      res.setHeader('X-Idempotency-Replayed', 'true');
      const cachedBody = typeof existing.responseBody === 'string'
        ? JSON.parse(existing.responseBody)
        : existing.responseBody;
      return res.status(existing.statusCode || 200).json(cachedBody);
    }
  } catch (err) {
    // Graceful degrade: never block write traffic if idempotency lookup is temporarily unavailable
    console.warn('[EXT-IDEMPOTENCY] Lookup failed (pass-through):', err?.message || err);
    return next();
  }

  const origJson = res.json.bind(res);
  res.json = (payload) => {
    const code = res.statusCode || 200;
    if (code >= 200 && code < 300 && payload && !payload.sandbox) {
      Promise.resolve(
        saveRecord(prisma, {
          companyId,
          keyHash,
          requestHash,
          statusCode: code,
          responseBody: payload,
        }),
      ).catch((saveErr) => {
        console.warn('[EXT-IDEMPOTENCY] Save failed:', saveErr?.message || saveErr);
      });
    }
    return origJson(payload);
  };

  return next();
}

module.exports = { externalApiIdempotency, stableStringify };
