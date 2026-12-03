#!/usr/bin/env node
'use strict';

/**
 * Validate a single storefront theme JSON with the backend theme validator.
 *
 *   node scripts/validate-theme-release.js apps/frontend/src/storefront/themes/tpl-065-qassab-noir.json
 */

const fs = require('fs');
const path = require('path');
const { validateThemePayload } = require('../apps/backend/services/themeMarketplace/themeValidator');

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/validate-theme-release.js <theme.json>');
  process.exit(2);
}

let raw;
try {
  raw = fs.readFileSync(path.resolve(file), 'utf8');
} catch (error) {
  console.error('cannot read file:', error.message);
  process.exit(2);
}

let theme;
try {
  theme = JSON.parse(raw);
} catch (error) {
  console.error('invalid JSON:', error.message);
  process.exit(1);
}

const report = validateThemePayload(theme);
console.log(JSON.stringify(report, null, 2));
process.exit(report.valid ? 0 : 1);
