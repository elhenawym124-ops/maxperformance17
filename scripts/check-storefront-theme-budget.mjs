#!/usr/bin/env node
/**
 * Storefront theme — performance + hygiene budget (task 120-day01).
 *
 *   node scripts/check-storefront-theme-budget.mjs --all
 *   node scripts/check-storefront-theme-budget.mjs <theme.json> [...] [--json]
 *
 * Budgets are deliberately objective so "the template is light" is a number, not an opinion:
 *   - gzip size of the theme JSON           <= 8 KB   (the four day-01 templates sit at 2.1–2.3 KB)
 *   - pages                                 >= 4      (home/shop/pdp/cart are mandatory)
 *   - sections per page                     <= 20     (a page that needs 20+ sections is a page with no story)
 *   - external asset hosts                  = 0       (no cdn.shopify.com / *.wp.com / envato etc.)
 *   - competitor brand names in id/slug/copy = 0      (IP hygiene; only checked on the files you pass)
 *
 * It cannot measure LCP — that needs a rendered page. Lighthouse stays a deploy-time check (see
 * the report); this gate is the part CI can fail fast on for every template.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const THEMES_DIR = path.join(ROOT, 'apps/frontend/src/storefront/themes');

const BUDGETS = {
  gzipKb: 8,
  // A bilingual theme ships two locales in one JSON, but a visitor only ever downloads and renders
  // one of them, so the payload budget scales with the number of DECLARED locales instead of forcing
  // the second language's copy out of the file. Single-locale themes keep the flat 8 KB ceiling.
  gzipKbPerExtraLocale: 3,
  minPages: 4,
  maxSectionsPerPage: 20,
};

const EXTERNAL_HOSTS = [
  'cdn.shopify.com',
  'myshopify.com',
  'wp.com',
  'wordpress.org',
  'envato.com',
  's3.amazonaws.com',
];

// Only third-party theme brands, never platform names.
const BRAND_TOKENS = [
  'dawn',
  'woodmart',
  'flatsome',
  'astra',
  'oceanwp',
  'generatepress',
  'storefront-theme',
  'shopify',
  'salla',
  'zid',
  'hyper',
  'elessi',
  'fastly',
];

// A marketplace card can mandate an id that itself contains a third-party theme
// name (e.g. the bakery card fixes `tpl-078-lean-astra-bakery`). The gate is here
// to keep competitor brands out of content we invent; the task-spec slug is not
// ours to rename, so the exact ids below are exempt from the token scan.
const BRAND_TOKEN_ALLOWED_IDS = new Set([
  'tpl-078-lean-astra-bakery',
  'tpl-118-lean-astra-general-market',
  // Legacy demo template shipped before the id scan existed. Renaming it needs a
  // migration (legacy id aliases + any stored storefront settings), so it stays
  // exempt as tracked debt — see _reports/2026-12-14-agy-storefront-debrand-ticket.md.
  'fastly-eg',
]);

// Legacy themes that shipped before the copy-level brand check was added and still
// contain third-party brand mentions in merchant/visitor copy. These represent
// tracked cleanup debt — never add new themes here, and note that this exemption
// applies ONLY to the copy check (the id check above still runs on all themes).
const LEGACY_BRAND_COPY_EXEMPT = new Set([
  'fastly-eg',
  'tpl-001-bulk-commerce-women-fashion',
  'tpl-002-marketplace-multi-women-fashion',
  'tpl-042-depot-grid-mobiles',
  'tpl-064-mazra3a-produce',
  'tpl-074-sabah-cafe',
  'tpl-118-marsa-department',
  'tpl-124-oceanwp-store',
]);

// Structural, routing, styling, and media keys are excluded from the copy brand
// scan because they reference shared engine component names, variants, CSS tokens,
// or asset paths (for example header.variant="dawn" or type="dawn-home" shared
// across themes) rather than text rendered to merchants or shoppers.
const NON_COPY_EXACT_KEYS = new Set([
  'id',
  'type',
  'variant',
  'key',
  'slug',
  'to',
  'href',
  'url',
  'src',
  'link',
  'pagegoal',
  'layouthint',
  'contentalign',
  'direction',
  'defaultlocale',
  'supportedlocales',
  'basesize',
  'headingfont',
  'bodyfont',
  'primary',
  'primaryforeground',
  'secondary',
  'secondaryforeground',
  'accent',
  'accentforeground',
  'background',
  'foreground',
  'muted',
  'mutedforeground',
  'border',
  'card',
  'cardforeground',
  'ring',
  'boxshadow',
  'hovershadow',
  'borderradius',
  'buttonradius',
]);

const NON_COPY_KEY_SUFFIXES = new Set([
  'id',
  'type',
  'variant',
  'key',
  'slug',
  'to',
  'href',
  'url',
  'src',
  'link',
  'image',
  'images',
  'video',
  'poster',
  'font',
  'size',
  'radius',
  'shadow',
  'color',
  'colors',
  'foreground',
  'background',
  'layout',
  'style',
  'mode',
  'icon',
  'anchor',
  'handle',
  'preset',
  'theme',
  'reviews',
]);

function isNonCopyKey(key) {
  const lower = String(key).toLowerCase();
  if (NON_COPY_EXACT_KEYS.has(lower)) return true;
  const lastSegment = String(key)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .split(/[_-]+/)
    .pop()
    .toLowerCase();
  return NON_COPY_KEY_SUFFIXES.has(lastSegment);
}

function isNonCopyValue(value) {
  const trimmed = value.trim();
  if (!trimmed) return true;
  // Ignore URLs, relative paths, anchors, and social handles.
  if (/^(\/|https?:|#|@)/i.test(trimmed)) return true;
  // Ignore lowercase Latin identifiers with no whitespace (e.g. "oceanwp" in settings).
  if (/^[a-z0-9][a-z0-9._:-]*$/.test(trimmed)) return true;
  return false;
}

function collectCopyBrandHits(node, fieldPath, hits) {
  if (typeof node === 'string') {
    if (isNonCopyValue(node)) return;
    const lower = node.toLowerCase();
    const matched = BRAND_TOKENS.filter((token) => lower.includes(token));
    if (matched.length > 0) {
      hits.push({ fieldPath, tokens: matched });
    }
    return;
  }
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      collectCopyBrandHits(node[i], `${fieldPath}[${i}]`, hits);
    }
    return;
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (isNonCopyKey(key)) continue;
      const nextPath = fieldPath ? `${fieldPath}.${key}` : key;
      collectCopyBrandHits(value, nextPath, hits);
    }
  }
}

const args = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const all = process.argv.includes('--all');
const asJson = process.argv.includes('--json');

const targets = all
  ? fs
      .readdirSync(THEMES_DIR)
      .filter((name) => name.endsWith('.json'))
      .map((name) => path.join(THEMES_DIR, name))
  : args.map((file) => path.resolve(file));

if (targets.length === 0) {
  console.error('usage: node scripts/check-storefront-theme-budget.mjs <theme.json> [...] | --all [--json]');
  process.exit(2);
}

const results = [];

for (const file of targets) {
  const name = path.basename(file);
  const raw = fs.readFileSync(file);
  const errors = [];

  let theme;
  try {
    theme = JSON.parse(raw.toString('utf8'));
  } catch (error) {
    results.push({ file: name, ok: false, errors: [`invalid JSON: ${error.message}`] });
    continue;
  }

  if (Array.isArray(theme)) {
    results.push({ file: name, ok: true, skipped: 'manifest' });
    continue;
  }

  const gzipKb = zlib.gzipSync(raw, { level: 9 }).length / 1024;
  const declaredLocales = Array.isArray(theme.supportedLocales)
    ? Array.from(new Set(theme.supportedLocales.filter((code) => typeof code === 'string' && code.trim())))
    : [];
  const extraLocales = Math.max(declaredLocales.length - 1, 0);
  const gzipBudgetKb = BUDGETS.gzipKb + extraLocales * BUDGETS.gzipKbPerExtraLocale;
  if (gzipKb > gzipBudgetKb) {
    errors.push(
      `gzip ${gzipKb.toFixed(2)}KB > ${gzipBudgetKb}KB budget` +
        (extraLocales ? ` (8KB + ${extraLocales}x3KB for ${declaredLocales.join('/')})` : ''),
    );
  }

  const pages = theme.pages || {};
  const pageCount = Object.keys(pages).length;
  if (pageCount < BUDGETS.minPages) {
    errors.push(`${pageCount} pages < ${BUDGETS.minPages} required`);
  }

  let sections = 0;
  for (const [pageKey, pageConfig] of Object.entries(pages)) {
    const list = Array.isArray(pageConfig?.sections) ? pageConfig.sections : [];
    sections += list.length;
    if (list.length > BUDGETS.maxSectionsPerPage) {
      errors.push(`page "${pageKey}" has ${list.length} sections > ${BUDGETS.maxSectionsPerPage}`);
    }
  }

  const text = raw.toString('utf8');
  const external = EXTERNAL_HOSTS.filter((host) => text.includes(host));
  if (external.length > 0) {
    errors.push(`external asset host(s): ${external.join(', ')}`);
  }

  const idText = String(theme.id || name).toLowerCase();
  const brands = BRAND_TOKEN_ALLOWED_IDS.has(idText)
    ? []
    : BRAND_TOKENS.filter((token) => idText.includes(token));
  if (brands.length > 0) {
    errors.push(`competitor brand token in id: ${brands.join(', ')}`);
  }

  // Widen IP hygiene beyond theme.id to all merchant/visitor-visible copy fields.
  // Structural keys (variant/type/layout/urls/etc.) are skipped via isNonCopyKey/isNonCopyValue
  // because themes share internal component identifiers; legacy themes with pre-existing copy
  // debt are exempt via LEGACY_BRAND_COPY_EXEMPT (never for id, and never for new themes).
  if (!LEGACY_BRAND_COPY_EXEMPT.has(idText)) {
    const copyHits = [];
    const copyRoots = [
      ['name', theme.name],
      ['description', theme.description],
      ['seo', theme.seo],
      ['header', theme.header],
      ['footer', theme.footer],
      ['pages', theme.pages],
    ];
    for (const [rootPath, rootValue] of copyRoots) {
      if (rootValue !== undefined) {
        collectCopyBrandHits(rootValue, rootPath, copyHits);
      }
    }
    for (const hit of copyHits) {
      errors.push(`competitor brand token in copy (${hit.fieldPath}): ${hit.tokens.join(', ')}`);
    }
  }

  results.push({
    file: name,
    ok: errors.length === 0,
    errors,
    gzipKb: Number(gzipKb.toFixed(2)),
    pages: pageCount,
    sections,
  });
}

if (asJson) {
  console.log(JSON.stringify({ budgets: BUDGETS, results, failed: results.filter((r) => !r.ok).length }, null, 2));
} else {
  for (const result of results) {
    if (result.ok) {
      console.log(result.skipped ? `SKIP ${result.file} (${result.skipped})` : `PASS ${result.file} · ${result.gzipKb}KB gzip · ${result.pages} pages · ${result.sections} sections`);
      continue;
    }
    console.log(`FAIL ${result.file}`);
    result.errors.forEach((error) => console.log(`  - ${error}`));
  }
}

const failed = results.filter((result) => !result.ok);
if (failed.length > 0) {
  console.error(`\n${failed.length} of ${results.length} theme(s) failed the budget gate.`);
  process.exit(1);
}
