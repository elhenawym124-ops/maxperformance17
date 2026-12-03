#!/usr/bin/env node
'use strict';

/**
 * Seed a theme release from an existing theme JSON.
 *
 *   node scripts/seed-theme-release.js apps/frontend/src/storefront/themes/tpl-065-qassab-noir.json --version=1.0.0
 *   node scripts/seed-theme-release.js ... --version=1.0.0 --write   # upsert + publish via Prisma
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validateThemePayload } = require('../apps/backend/services/themeMarketplace/themeValidator');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--')) || null;
const versionArg = args.find((a) => a.startsWith('--version='));
const version = versionArg ? versionArg.split('=')[1] : '1.0.0';
const write = args.includes('--write');

if (!file) {
  console.error('usage: node scripts/seed-theme-release.js <theme.json> [--version=1.0.0] [--write]');
  process.exit(2);
}

const theme = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
const report = validateThemePayload(theme);
const checksum = crypto.createHash('sha256').update(JSON.stringify(theme)).digest('hex');

if (!report.valid) {
  console.error('validation failed:', JSON.stringify(report.errors, null, 2));
  process.exit(1);
}

const record = {
  appId: theme.id,
  slug: theme.id,
  version,
  themeJson: theme,
  previewImage: `/assets/themes/${theme.id}/preview.png`,
  assetBaseUrl: `/assets/themes/${theme.id}/`,
  checksum,
  gateReport: report,
  changelog: `Seed release ${version} for ${theme.id}`,
  publishedAt: new Date().toISOString(),
};

if (write) {
  const { themeReleaseService } = require('../apps/backend/services/themeMarketplace/themeReleaseService');
  themeReleaseService
    .createDraft({ ...record, themeJson: theme, version })
    .then((draft) => themeReleaseService.publish(draft.id))
    .then((published) => {
      console.log('published release:', published.id, published.slug, published.version);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
} else {
  console.log('DRY-RUN release record:');
  console.log(
    JSON.stringify(
      { slug: record.slug, version: record.version, status: 'PUBLISHED', checksum, valid: report.valid, score: report.score },
      null,
      2
    )
  );
}
