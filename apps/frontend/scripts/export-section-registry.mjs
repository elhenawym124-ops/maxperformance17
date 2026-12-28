#!/usr/bin/env node
/**
 * Exports a single-source-of-truth section registry JSON from
 * `apps/frontend/src/storefront/sections/manifest.ts` and
 * `apps/frontend/src/storefront/engine/sectionComponentMap.ts`
 * so backend `themeValidator.js` and frontend `themeValidation.ts` stay 100% in sync.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(FRONTEND_DIR, '..', '..');

const MANIFEST_PATH = path.join(FRONTEND_DIR, 'src/storefront/sections/manifest.ts');
const COMPONENT_MAP_PATH = path.join(FRONTEND_DIR, 'src/storefront/engine/sectionComponentMap.ts');
const COMPONENT_REGISTRY_PATH = path.join(FRONTEND_DIR, 'src/storefront/engine/ComponentRegistry.ts');
const OUTPUT_PATH = path.join(
  REPO_ROOT,
  'apps/backend/services/themeMarketplace/generated/section-registry.json',
);
const CATALOG_OUTPUT_PATH = path.join(
  REPO_ROOT,
  'apps/backend/services/themeMarketplace/generated/section-catalog.json',
);

const manifestMod = await import(pathToFileURL(MANIFEST_PATH).href);
const componentMapMod = await import(pathToFileURL(COMPONENT_MAP_PATH).href);

const manifest = manifestMod.STOREFRONT_SECTION_MANIFEST || {};
const variantAliases = manifestMod.STOREFRONT_SECTION_VARIANT_ALIASES || {};
const componentMap = componentMapMod.STOREFRONT_SECTION_COMPONENT_MAP || {};

// Also parse explicit keys in baseComponentRegistry inside ComponentRegistry.ts
// so theme-specific sections registered there are never missed by the backend gate.
const registrySource = fs.readFileSync(COMPONENT_REGISTRY_PATH, 'utf8');
const baseBlockMatch = registrySource.match(/const baseComponentRegistry[\s\S]*?=\s*\{([\s\S]*?)\n\};/);
const registryKeys = new Set();
if (baseBlockMatch) {
  const keyRe = /^\s*(?:'([a-z0-9-]+)'|"([a-z0-9-]+)"|([a-zA-Z0-9_-]+))\s*(?::|,)/gm;
  let m;
  while ((m = keyRe.exec(baseBlockMatch[1])) !== null) {
    const key = m[1] || m[2] || m[3];
    if (key && key !== 'placeholder' && key !== 'componentInstance') {
      registryKeys.add(key);
    }
  }
}

const sectionTypesSet = new Set([
  'container',
  'loop',
  ...Object.keys(manifest),
  ...Object.keys(componentMap),
  ...registryKeys,
]);

const allowedPages = {};
const allowedVariants = {};

for (const [sectionId, entry] of Object.entries(manifest)) {
  if (Array.isArray(entry?.pages) && entry.pages.length > 0) {
    allowedPages[sectionId] = [...entry.pages];
  }
  if (Array.isArray(entry?.variants) && entry.variants.length > 0) {
    allowedVariants[sectionId] = Array.from(
      new Set(
        entry.variants
          .map((v) => String(v?.value || '').trim().toLowerCase())
          .filter(Boolean),
      ),
    );
  }
}

const normalizedAliases = {};
for (const [sectionId, aliasMap] of Object.entries(variantAliases)) {
  if (aliasMap && typeof aliasMap === 'object' && Object.keys(aliasMap).length > 0) {
    normalizedAliases[sectionId] = Object.fromEntries(
      Object.entries(aliasMap).map(([k, v]) => [
        String(k).trim().toLowerCase(),
        String(v).trim().toLowerCase(),
      ]),
    );
  }
}

const payload = {
  generatedFrom: [
    'apps/frontend/src/storefront/sections/manifest.ts',
    'apps/frontend/src/storefront/engine/sectionComponentMap.ts',
    'apps/frontend/src/storefront/engine/ComponentRegistry.ts',
  ],
  sectionTypes: Array.from(sectionTypesSet).sort(),
  allowedPages: Object.fromEntries(Object.entries(allowedPages).sort(([a], [b]) => a.localeCompare(b))),
  allowedVariants: Object.fromEntries(Object.entries(allowedVariants).sort(([a], [b]) => a.localeCompare(b))),
  variantAliases: Object.fromEntries(Object.entries(normalizedAliases).sort(([a], [b]) => a.localeCompare(b))),
};

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
console.log(
  `Generated ${path.relative(REPO_ROOT, OUTPUT_PATH)} (${payload.sectionTypes.length} sections, ${Object.keys(payload.allowedPages).length} page-scoped, ${Object.keys(payload.allowedVariants).length} variant-scoped)`,
);

// Section catalogue used by the server-side store designer agent:
// only real, editable sections (not legacy) that expose settings fields.
const sectionCatalog = {};
for (const sectionId of Object.keys(manifest).sort((a, b) => a.localeCompare(b))) {
  const entry = manifest[sectionId];
  if (!entry || entry.legacy || !Array.isArray(entry.fields) || entry.fields.length === 0) {
    continue;
  }
  sectionCatalog[sectionId] = {
    label: String(entry.label || sectionId),
    note: typeof entry.note === 'string' ? entry.note : '',
    pages: Array.isArray(entry.pages) ? [...entry.pages] : [],
    variants: Array.isArray(entry.variants)
      ? entry.variants.map((variant) => ({
          value: String(variant?.value ?? ''),
          label: String(variant?.label ?? variant?.value ?? ''),
        }))
      : [],
    fields: entry.fields.map((field) => ({
      key: field.key,
      label: field.label || field.key,
      type: field.type,
      options: Array.isArray(field.options)
        ? field.options.map((option) => ({
            label: option.label,
            value: option.value,
          }))
        : [],
    })),
  };
}

fs.mkdirSync(path.dirname(CATALOG_OUTPUT_PATH), { recursive: true });
fs.writeFileSync(CATALOG_OUTPUT_PATH, `${JSON.stringify(sectionCatalog, null, 2)}\n`, 'utf8');
console.log(
  `Generated ${path.relative(REPO_ROOT, CATALOG_OUTPUT_PATH)} (${Object.keys(sectionCatalog).length} editable sections)`,
);
