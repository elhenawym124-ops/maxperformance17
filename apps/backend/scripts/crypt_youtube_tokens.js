#!/usr/bin/env node

/**
 * Encrypts YouTube OAuth tokens at rest (idempotent).
 *
 * Usage:
 *   node scripts/crypt_youtube_tokens.js            # encrypt plaintext rows
 *   node scripts/crypt_youtube_tokens.js --dry-run  # report only
 */

const {
  getSharedPrismaClientAsync,
  closeSharedDatabase,
} = require('../services/sharedDatabase');
const { encryptField, decryptField } = require('../utils/fieldEncryption');

const PREFIX = 'enc:v1:';
const isEncrypted = (value) => typeof value === 'string' && value.startsWith(PREFIX);

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const prisma = await getSharedPrismaClientAsync();

  const accounts = await prisma.youTubeAccount.findMany({
    select: { id: true, companyId: true, channelId: true, accessToken: true, refreshToken: true },
  });

  let scanned = 0;
  let updated = 0;
  let skipped = 0;

  for (const account of accounts) {
    scanned += 1;

    const data = {};
    if (account.accessToken && !isEncrypted(account.accessToken)) {
      data.accessToken = encryptField(account.accessToken);
    }
    if (account.refreshToken && !isEncrypted(account.refreshToken)) {
      data.refreshToken = encryptField(account.refreshToken);
    }

    if (Object.keys(data).length === 0) {
      skipped += 1;
      continue;
    }

    if (dryRun) {
      console.log(`[dry-run] would encrypt ${account.id} (channel ${account.channelId}) -> ${Object.keys(data).join(', ')}`);
      updated += 1;
      continue;
    }

    await prisma.youTubeAccount.update({ where: { id: account.id }, data });
    updated += 1;
  }

  console.log(`[crypt-youtube-tokens] scanned=${scanned} encrypted=${updated} already_encrypted=${skipped} dryRun=${dryRun}`);

  // Fail loudly if a written value cannot be read back with the current key.
  if (!dryRun && updated > 0) {
    const sample = await prisma.youTubeAccount.findFirst({
      select: { id: true, accessToken: true },
      where: { accessToken: { startsWith: PREFIX } },
    });
    if (sample) {
      const plain = decryptField(sample.accessToken);
      if (!plain || plain.startsWith(PREFIX)) {
        throw new Error('decrypt verification failed — DATA_ENCRYPTION_KEY/JWT_SECRET mismatch');
      }
      console.log('[crypt-youtube-tokens] decrypt verification OK');
    }
  }

  await closeSharedDatabase();
}

main().catch(async (error) => {
  console.error('[crypt-youtube-tokens] failed:', error.message);
  try {
    await closeSharedDatabase();
  } catch (_) {}
  process.exit(1);
});
