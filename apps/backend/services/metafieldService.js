'use strict';

/**
 * @module metafieldService
 * @description Shopify-parity typed Metafields storage scoped per tenant (`companyId`)
 * across `PRODUCT`, `ORDER`, and `CUSTOMER` resources.
 */

const crypto = require('crypto');

const OWNER_TYPE_ALIASES = {
  product: 'PRODUCT',
  products: 'PRODUCT',
  PRODUCT: 'PRODUCT',
  order: 'ORDER',
  orders: 'ORDER',
  ORDER: 'ORDER',
  customer: 'CUSTOMER',
  customers: 'CUSTOMER',
  CUSTOMER: 'CUSTOMER',
};

const METAFIELD_TYPES = new Set([
  'single_line_text_field',
  'multi_line_text_field',
  'number_integer',
  'number_decimal',
  'boolean',
  'json',
]);

const MAX_VALUE_CHARS = 65536;
let _metafieldsTableEnsured = false;

const apiError = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

async function ensureMetafieldsTable(prisma) {
  if (_metafieldsTableEnsured || typeof prisma?.$executeRawUnsafe !== 'function') return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "resource_metafields" (
        "id" TEXT PRIMARY KEY,
        "companyId" TEXT NOT NULL,
        "ownerType" TEXT NOT NULL,
        "ownerId" TEXT NOT NULL,
        "namespace" TEXT NOT NULL DEFAULT 'custom',
        "key" TEXT NOT NULL,
        "type" TEXT NOT NULL DEFAULT 'single_line_text_field',
        "value" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "resource_metafields_companyId_ownerType_ownerId_namespace_key_key"
      ON "resource_metafields"("companyId", "ownerType", "ownerId", "namespace", "key")
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "resource_metafields_companyId_ownerType_ownerId_idx"
      ON "resource_metafields"("companyId", "ownerType", "ownerId")
    `);
    _metafieldsTableEnsured = true;
  } catch (err) {
    console.warn('[METAFIELDS] Table ensure skipped:', err?.message || err);
  }
}

function normalizeOwnerType(raw) {
  const clean = String(raw || '').trim();
  const mapped = OWNER_TYPE_ALIASES[clean] || OWNER_TYPE_ALIASES[clean.toLowerCase()];
  if (!mapped) {
    throw apiError(422, 'INVALID_OWNER_TYPE', 'ownerType المدعوم هو: PRODUCT أو ORDER أو CUSTOMER');
  }
  return mapped;
}

function normalizeIdentifier(raw, fieldName, fallback = null) {
  const val = String(raw || fallback || '').trim().toLowerCase();
  if (!/^[a-z0-9_.-]{2,64}$/.test(val)) {
    throw apiError(422, 'VALIDATION_ERROR', `الحقل ${fieldName} يجب أن يتكون من 2 إلى 64 حرفاً (a-z, 0-9, _, -, .)`);
  }
  return val;
}

function validateAndSerializeValue(type, rawValue) {
  const cleanType = METAFIELD_TYPES.has(String(type || '')) ? String(type) : null;
  if (!cleanType) {
    throw apiError(422, 'INVALID_METAFIELD_TYPE', `نوع الحقل غير مدعوم. الأنواع المتاحة: ${[...METAFIELD_TYPES].join(', ')}`);
  }
  if (rawValue === undefined || rawValue === null) {
    throw apiError(422, 'VALIDATION_ERROR', 'قيمة value مطلوبة');
  }

  let serialized;
  if (cleanType === 'json') {
    try {
      const parsed = typeof rawValue === 'string' ? JSON.parse(rawValue) : rawValue;
      serialized = JSON.stringify(parsed);
    } catch {
      throw apiError(422, 'VALIDATION_ERROR', 'قيمة الحقل من نوع json يجب أن تكون JSON صالحاً');
    }
  } else if (cleanType === 'number_integer') {
    const n = Number(rawValue);
    if (!Number.isInteger(n)) {
      throw apiError(422, 'VALIDATION_ERROR', 'قيمة number_integer يجب أن تكون رقماً صحيحاً');
    }
    serialized = String(n);
  } else if (cleanType === 'number_decimal') {
    const n = Number(rawValue);
    if (!Number.isFinite(n)) {
      throw apiError(422, 'VALIDATION_ERROR', 'قيمة number_decimal يجب أن تكون رقماً صالحاً');
    }
    serialized = String(n);
  } else if (cleanType === 'boolean') {
    if (typeof rawValue === 'boolean') {
      serialized = rawValue ? 'true' : 'false';
    } else if (['true', 'false', '1', '0'].includes(String(rawValue).toLowerCase())) {
      serialized = ['true', '1'].includes(String(rawValue).toLowerCase()) ? 'true' : 'false';
    } else {
      throw apiError(422, 'VALIDATION_ERROR', 'قيمة boolean يجب أن تكون true أو false');
    }
  } else {
    serialized = String(rawValue);
  }

  if (serialized.length > MAX_VALUE_CHARS) {
    throw apiError(422, 'VALIDATION_ERROR', `حجم قيمة الحقل يتجاوز الحد الأقصى (${MAX_VALUE_CHARS} حرف)`);
  }
  return { type: cleanType, serialized };
}

function parseTypedValue(type, rawStr) {
  if (type === 'json') {
    try { return JSON.parse(rawStr); } catch { return rawStr; }
  }
  if (type === 'number_integer') return parseInt(rawStr, 10);
  if (type === 'number_decimal') return Number(rawStr);
  if (type === 'boolean') return rawStr === 'true';
  return rawStr;
}

function serializeMetafield(row) {
  if (!row) return null;
  return {
    id: row.id,
    ownerType: row.ownerType,
    ownerId: row.ownerId,
    namespace: row.namespace,
    key: row.key,
    type: row.type,
    value: row.value,
    parsedValue: parseTypedValue(row.type, row.value),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function assertOwnerExists(prisma, companyId, ownerType, ownerId) {
  const cleanOwnerId = String(ownerId || '').trim();
  if (!cleanOwnerId) throw apiError(422, 'VALIDATION_ERROR', 'معرّف المورد ownerId مطلوب');

  let found = null;
  if (ownerType === 'PRODUCT') {
    found = await prisma.product?.findFirst({
      where: { id: cleanOwnerId, companyId, deletedAt: null },
      select: { id: true },
    });
  } else if (ownerType === 'ORDER') {
    found = await prisma.order?.findFirst({
      where: { id: cleanOwnerId, companyId },
      select: { id: true },
    });
  } else if (ownerType === 'CUSTOMER') {
    found = await prisma.customer?.findFirst({
      where: { id: cleanOwnerId, companyId },
      select: { id: true },
    });
  }
  if (!found) {
    throw apiError(404, 'OWNER_NOT_FOUND', 'المورد المحدد غير موجود ضمن متجر الشركة');
  }
  return cleanOwnerId;
}

async function listMetafields(prisma, { companyId, ownerType = null, ownerId = null, namespace = null, key = null, limit = 50 }) {
  await ensureMetafieldsTable(prisma);
  const where = { companyId: String(companyId) };
  if (ownerType) where.ownerType = normalizeOwnerType(ownerType);
  if (ownerId) where.ownerId = String(ownerId).trim();
  if (namespace) where.namespace = normalizeIdentifier(namespace, 'namespace');
  if (key) where.key = normalizeIdentifier(key, 'key');

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 250);
  if (prisma?.resourceMetafield?.findMany) {
    const rows = await prisma.resourceMetafield.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: safeLimit,
    });
    return rows.map(serializeMetafield);
  }
  const rows = await prisma.$queryRawUnsafe(
    `SELECT * FROM "resource_metafields" WHERE "companyId" = $1 ORDER BY "createdAt" DESC LIMIT $2`,
    String(companyId),
    safeLimit,
  );
  return (rows || []).map(serializeMetafield);
}

async function upsertMetafield(prisma, { companyId, body = {} }) {
  await ensureMetafieldsTable(prisma);
  const ownerType = normalizeOwnerType(body.ownerType || body.ownerResource);
  const ownerId = await assertOwnerExists(prisma, String(companyId), ownerType, body.ownerId);
  const namespace = normalizeIdentifier(body.namespace, 'namespace', 'custom');
  const key = normalizeIdentifier(body.key, 'key');
  const { type, serialized } = validateAndSerializeValue(body.type || 'single_line_text_field', body.value);

  if (prisma?.resourceMetafield?.upsert) {
    const row = await prisma.resourceMetafield.upsert({
      where: {
        companyId_ownerType_ownerId_namespace_key: {
          companyId: String(companyId),
          ownerType,
          ownerId,
          namespace,
          key,
        },
      },
      create: {
        companyId: String(companyId),
        ownerType,
        ownerId,
        namespace,
        key,
        type,
        value: serialized,
      },
      update: {
        type,
        value: serialized,
      },
    });
    return serializeMetafield(row);
  }

  const newId = `mf_${crypto.randomBytes(8).toString('hex')}`;
  await prisma.$executeRawUnsafe(
    `INSERT INTO "resource_metafields"
     ("id", "companyId", "ownerType", "ownerId", "namespace", "key", "type", "value", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
     ON CONFLICT ("companyId", "ownerType", "ownerId", "namespace", "key")
     DO UPDATE SET "type" = EXCLUDED."type", "value" = EXCLUDED."value", "updatedAt" = NOW()`,
    newId,
    String(companyId),
    ownerType,
    ownerId,
    namespace,
    key,
    type,
    serialized,
  );
  const rows = await prisma.$queryRawUnsafe(
    `SELECT * FROM "resource_metafields" WHERE "companyId" = $1 AND "ownerType" = $2 AND "ownerId" = $3 AND "namespace" = $4 AND "key" = $5 LIMIT 1`,
    String(companyId),
    ownerType,
    ownerId,
    namespace,
    key,
  );
  return serializeMetafield(rows?.[0]);
}

async function updateMetafield(prisma, { companyId, id, body = {} }) {
  await ensureMetafieldsTable(prisma);
  if (!prisma?.resourceMetafield?.findFirst) {
    throw apiError(503, 'DATA_UNAVAILABLE', 'نموذج Metafield غير متاح مؤقتاً');
  }
  const existing = await prisma.resourceMetafield.findFirst({
    where: { id: String(id), companyId: String(companyId) },
  });
  if (!existing) throw apiError(404, 'NOT_FOUND', 'الحقل المخصص غير موجود');

  const nextType = body.type || existing.type;
  const nextRawVal = body.value !== undefined ? body.value : existing.value;
  const { type, serialized } = validateAndSerializeValue(nextType, nextRawVal);

  const updated = await prisma.resourceMetafield.update({
    where: { id: existing.id },
    data: { type, value: serialized },
  });
  return serializeMetafield(updated);
}

async function deleteMetafield(prisma, { companyId, id }) {
  await ensureMetafieldsTable(prisma);
  if (prisma?.resourceMetafield?.deleteMany) {
    const res = await prisma.resourceMetafield.deleteMany({
      where: { id: String(id), companyId: String(companyId) },
    });
    return res.count > 0;
  }
  const count = await prisma.$executeRawUnsafe(
    `DELETE FROM "resource_metafields" WHERE "id" = $1 AND "companyId" = $2`,
    String(id),
    String(companyId),
  );
  return Number(count) > 0;
}

module.exports = {
  OWNER_TYPE_ALIASES,
  METAFIELD_TYPES,
  normalizeOwnerType,
  listMetafields,
  upsertMetafield,
  updateMetafield,
  deleteMetafield,
};
