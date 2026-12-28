/**
 * Adds the English content behind the "عائشة" store's language switch.
 *
 *   node scripts/ayisha_english_content.js            read-only: what would change, what has no English
 *   node scripts/ayisha_english_content.js --apply    write it
 *
 * Only adds `i18n.en` next to the live Arabic texts and fills empty `nameEn`, so the
 * Arabic store and any edit the owner made stay as they are. Safe to re-run.
 * The policy pages keep their English in `publishedContent.i18n.en`, written from ayisha_policies_en.json.
 */
const TEXTS = require('./data/ayisha_hijab_en.json');
const POLICIES = require('./data/ayisha_policies_en.json');

const SLUG = 'ayishahijab';
const ARABIC = /[\u0600-\u06FF]/;
// The storefront swaps `brandName` for the registered store name inside every text, so an English
// brand name would turn "Aisha offers" back into "عائشة offers".
const SKIPPED_KEYS = new Set(['i18n', 'brandName']);
const PATTERNS = [
  [/^مقاس (\d+): من (\d+) لـ (\d+) كجم$/, 'Size $1: $2 to $3 kg'],
  [/^مقاس موحد حتى (\d+) كجم$/, 'One size, up to $1 kg'],
  [/^من (\d+) ج\.م$/, 'From EGP $1'],
  [/^قطعتين: خصم (\d+) جنيه$/, '2 pieces: EGP $1 off'],
  [/^(\d+) قطع: خصم (\d+) جنيه$/, '$1 pieces: EGP $2 off'],
];

function translateText(text, missing) {
  if (!ARABIC.test(text)) return undefined;
  const key = text.trim();
  if (TEXTS[key]) return TEXTS[key];
  if (key.startsWith('[')) {
    const list = JSON.parse(key);
    return JSON.stringify(list.map((item) => ({ ...item, ...englishOf(item, missing) })));
  }
  const pattern = PATTERNS.find(([regex]) => regex.test(key));
  if (pattern) return key.replace(pattern[0], pattern[1]);
  const parts = key.split(/(\n| \| |\||، )/);
  if (parts.length > 1) return parts.map((part) => (part === '، ' ? ', ' : translateText(part, missing) ?? part)).join('');
  missing.add(key);
  return undefined;
}

/** The translated strings only, in the shape of `value`; null keeps an array slot in place. */
function englishOf(value, missing) {
  if (typeof value === 'string') return translateText(value, missing);
  if (Array.isArray(value)) {
    const list = value.map((item) => englishOf(item, missing) ?? null);
    return list.some((item) => item !== null) ? list : undefined;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([key]) => !SKIPPED_KEYS.has(key))
      .map(([key, item]) => [key, englishOf(item, missing)])
      .filter(([, item]) => item !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return undefined;
}

function withEnglish(block, missing) {
  const en = englishOf(block, missing);
  return en ? { ...block, i18n: { ...block.i18n, en: { ...en, ...block.i18n?.en } } } : block;
}

function localizeDesignTokens(tokens, missing) {
  const pages = Object.fromEntries(Object.entries(tokens.pages || {}).map(([key, page]) => [key, {
    ...page,
    sections: (page.sections || []).map((section) => (
      section?.settings ? { ...section, settings: withEnglish(section.settings, missing) } : section
    )),
  }]));
  return { ...tokens, header: withEnglish(tokens.header, missing), footer: withEnglish(tokens.footer, missing), pages };
}

/** Product descriptions are HTML: translate the text between the tags and keep the markup. */
const translateHtml = (html, missing) => html.replace(/[^<>]+(?=<|$)/g, (text) => translateText(text, missing) ?? text);

function withEnglishPage(page) {
  const { title, content } = POLICIES[page.slug];
  return { ...page.publishedContent, i18n: { ...page.publishedContent?.i18n, en: { title, content: content.join('') } } };
}

async function main() {
  const path = require('path');
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.production'), quiet: true });
  require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
  const { PrismaClient } = require('../prisma/generated/postgresql_v2');
  const tenantContext = require('../services/tenantContext');
  const { recordRevision } = require('../services/storefrontSettingsRevisionService');
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.POSTGRES_URL || process.env.DATABASE_URL } }, log: ['error'] });
  const apply = process.argv.includes('--apply');
  const missing = new Set();
  try {
    const company = await tenantContext.run(null, () => prisma.company.findUniqueOrThrow({ where: { slug: SLUG }, select: { id: true } }));
    await tenantContext.run(company.id, async () => {
      const where = { companyId: company.id };
      const { designTokens, updatedAt } = await prisma.storefrontSettings.findUniqueOrThrow({ where, select: { designTokens: true, updatedAt: true } });
      const products = await prisma.product.findMany({ where, select: { id: true, name: true, nameEn: true, description: true, metadata: true } });
      const productRows = products.map((product) => {
        const metadata = JSON.parse(product.metadata || '{}');
        const description = metadata.i18n?.en?.description || translateHtml(product.description || '', missing);
        return {
          id: product.id,
          nameEn: product.nameEn || translateText(product.name, missing) || null,
          metadata: JSON.stringify({ ...metadata, i18n: { ...metadata.i18n, en: { ...metadata.i18n?.en, description } } }),
        };
      });
      const storePages = await prisma.storePage.findMany({ where, select: { id: true, slug: true, publishedContent: true, updatedAt: true } });
      storePages.filter((page) => !POLICIES[page.slug]).forEach((page) => missing.add(`/pages/${page.slug}`));
      const pageRows = storePages.filter((page) => POLICIES[page.slug]);
      const englishTokens = localizeDesignTokens(designTokens, missing);
      console.log(`Products: ${products.length}. Pages: ${pageRows.length}/${storePages.length}. Texts with no English:`, [...missing]);
      if (!apply) return console.log('Read-only run, nothing written. Add --apply to write.');

      const revision = (tokens, note) => recordRevision({
        ...where, client: prisma, note, snapshot: { themeId: tokens.themeId, designTokens: tokens },
      });
      await revision(designTokens, 'قبل إضافة النصوص الإنجليزية');
      await prisma.$transaction(async (tx) => {
        // updatedAt: never overwrite an edit saved from the dashboard in between.
        const { count } = await tx.storefrontSettings.updateMany({ where: { ...where, updatedAt }, data: { designTokens: englishTokens } });
        if (count !== 1) throw new Error('The storefront settings changed meanwhile, run again');
        for (const { id, ...data } of productRows) await tx.product.update({ where: { id }, data });
        // Keeps updatedAt: the page shows it as the date the policy itself last changed.
        for (const page of pageRows) {
          await tx.storePage.update({ where: { id: page.id }, data: { publishedContent: withEnglishPage(page), updatedAt: page.updatedAt } });
        }
      }, { timeout: 60000 });
      await revision(englishTokens, 'إضافة النصوص الإنجليزية');
      return console.log('Written.');
    });
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('English content failed:', error.message);
      process.exit(1);
    });
}

module.exports = { localizeDesignTokens, translateText, translateHtml, withEnglishPage };
