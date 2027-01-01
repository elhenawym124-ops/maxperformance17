#!/usr/bin/env node
/**
 * Re-encrypt legacy marketplaceChannelConnection rows with the current key.
 *
 * Dry run (default): prints ONLY counts {total, current, legacy, unreadable}.
 * Apply (--apply): re-encrypts legacy rows with the current key using updateMany
 * guarded by the previous encryptedConfig value, then recounts.
 *
 * Reads the legacy key from env LEGACY_MARKETPLACE_HUB_KEY (never a literal).
 * Current key: sha256(JWT_SECRET || ENCRYPTION_KEY), same as marketplaceHubOpsService.
 * No credentials, ids or names are ever printed.
 *
 * Usage:
 *   LEGACY_MARKETPLACE_HUB_KEY=... node scripts/marketplace/reencrypt_legacy_connections.js [--apply]
 */

const crypto = require('crypto');
const path = require('path');

require('dotenv').config({
  path: path.join(__dirname, '..', '..', '.env'),
  quiet: true,
});

const { PrismaClient } = require('@prisma/client');

const APPLY = process.argv.includes('--apply');

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function deriveKey(secret) {
  return crypto.createHash('sha256').update(secret).digest();
}

function tryDecrypt(payload, key) {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;
  const [ivHex, tagHex, encHex] = parts;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]).toString('utf8');
    JSON.parse(plain);
    return plain;
  } catch {
    return null;
  }
}

function encryptWithKey(plain, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

async function loadRows(prisma) {
  return prisma.marketplaceChannelConnection.findMany({
    where: { encryptedConfig: { not: null } },
    select: { id: true, encryptedConfig: true },
  });
}

function classifyRows(rows, currentKey, legacyKey) {
  const counts = { total: rows.length, current: 0, legacy: 0, unreadable: 0 };
  const legacyRows = [];

  for (const row of rows) {
    const payload = row.encryptedConfig;
    const currentPlain = tryDecrypt(payload, currentKey);
    if (currentPlain !== null) {
      counts.current += 1;
      continue;
    }
    const legacyPlain = tryDecrypt(payload, legacyKey);
    if (legacyPlain !== null) {
      counts.legacy += 1;
      legacyRows.push({ id: row.id, payload, plain: legacyPlain });
      continue;
    }
    counts.unreadable += 1;
  }

  return { counts, legacyRows };
}

async function main() {
  const secretSeed = process.env.JWT_SECRET || process.env.ENCRYPTION_KEY;
  if (!secretSeed) fail('JWT_SECRET or ENCRYPTION_KEY is required');
  const legacySecret = process.env.LEGACY_MARKETPLACE_HUB_KEY;
  if (!legacySecret) fail('LEGACY_MARKETPLACE_HUB_KEY is required');

  const currentKey = deriveKey(secretSeed);
  const legacyKey = deriveKey(legacySecret);

  const prisma = new PrismaClient({ log: [] });

  try {
    const rows = await loadRows(prisma);
    const initial = classifyRows(rows, currentKey, legacyKey);

    if (APPLY && initial.legacyRows.length > 0) {
      for (const row of initial.legacyRows) {
        const nextPayload = encryptWithKey(row.plain, currentKey);
        try {
          await prisma.marketplaceChannelConnection.updateMany({
            where: { id: row.id, encryptedConfig: row.payload },
            data: { encryptedConfig: nextPayload },
          });
        } catch {
          fail('Apply failed while updating a legacy row');
        }
      }
      const refreshed = await loadRows(prisma);
      const finalCounts = classifyRows(refreshed, currentKey, legacyKey).counts;
      process.stdout.write(`${JSON.stringify(finalCounts)}\n`);
      return;
    }

    process.stdout.write(`${JSON.stringify(initial.counts)}\n`);
  } catch {
    fail('Failed while processing marketplaceChannelConnection rows');
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

main().catch((err) => {
  fail(`Failed: ${err && (err.code || err.name) ? err.code || err.name : 'unknown error'}`);
});
