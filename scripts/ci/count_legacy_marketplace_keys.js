// Read-only: how many marketplace connections still need the old hub key. Prints counts only (public logs).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = process.cwd();
require('dotenv').config({ path: path.join(root, '.env'), quiet: true });
const { PrismaClient } = require('@prisma/client');

const sha = (value) => crypto.createHash('sha256').update(value).digest();

function opens(payload, key) {
  try {
    const [iv, tag, data] = payload.split(':').map((part) => Buffer.from(part, 'hex'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
    return true;
  } catch {
    return false;
  }
}

async function main(prisma) {
  const secret = process.env.JWT_SECRET || process.env.ENCRYPTION_KEY;
  const source = fs.readFileSync(path.join(root, 'services', 'marketplaceHubOpsService.js'), 'utf8');
  const legacy = (source.match(/LEGACY_MARKETPLACE_HUB_KEY = '([^']+)'/) || [])[1];
  if (!secret || !legacy) throw new Error('KEY_NOT_FOUND');

  const rows = await prisma.marketplaceChannelConnection.findMany({
    where: { encryptedConfig: { not: null } },
    select: { encryptedConfig: true },
  });
  const counts = { total: rows.length, current: 0, legacy: 0, unreadable: 0 };
  for (const { encryptedConfig } of rows) {
    if (opens(encryptedConfig, sha(secret))) counts.current += 1;
    else if (opens(encryptedConfig, sha(legacy))) counts.legacy += 1;
    else counts.unreadable += 1;
  }
  console.log(`MARKETPLACE_KEYS ${JSON.stringify(counts)}`);
}

const prisma = new PrismaClient({ log: [] });
main(prisma)
  .catch((error) => {
    console.error('COUNT_FAILED', error.code || (error.message === 'KEY_NOT_FOUND' ? error.message : error.name));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
