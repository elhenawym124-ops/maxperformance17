/**
 * Brings the "عائشة" store closer to her current site (ayishahijab.com): brown/cream identity, full-photo
 * hero, one row of products per category, her real reviews, and a shorter product page.
 *
 * node scripts/ayisha_storefront_look.js           (dry run: prints what would change)
 * node scripts/ayisha_storefront_look.js --apply   (saves, with a revision before and after)
 */
const fs = require('fs');
const path = require('path');

const DATA = require('./data/ayisha_hijab_store.json');
const { localizeDesignTokens, translateText } = require('./ayisha_english_content');

const COLORS = {
  background: '38 50% 97%', foreground: '25 23% 15%',
  primary: '34 52% 32%', primaryForeground: '38 50% 97%',
  accent: '6 59% 39%', accentForeground: '0 0% 100%',
  secondary: '38 48% 91%', secondaryForeground: '34 52% 28%',
  muted: '38 40% 92%', mutedForeground: '28 18% 34%',
  card: '0 0% 100%', cardForeground: '25 23% 15%',
  border: '36 30% 84%', ring: '34 52% 32%',
};
// Colours in the order her site shows them. The plain "إدناء عائشة" product opens on a promo banner, so it stays out.
const HOME_ROWS = [
  { title: 'إدناء عائشة', products: ['edna-aisha-2', 'edna-aisha-4', 'edna-aisha-6', 'edna-aisha-5', 'edna-aisha-3', 'edna-aisha-black1'] },
  { title: 'عبايات', products: ['abayaaqueen', 'aisha-soltana', 'aisha-abaya-alamera'] },
  { title: 'إسدالات', products: ['aisha-khadija', 'aisha-fizon', 'aisha-esdal'] },
];
const TOP_BAR = 'شحن لكل المحافظات · معاينة عند الاستلام';
const STRIP = ['خصومات تصل لحد 1000 جنيه', 'شحن مجاني من 3 قطع من نفس الموديل', 'معاينة عند الاستلام', 'ضمان سنة ضد الوبر وتغيير اللون'];

const css = () => fs.readFileSync(path.join(__dirname, 'data', 'ayisha_look.css'), 'utf8');
const cards = (section) => ({ ...section, variant: 'retail-direct-grid' });

/** Pure: the saved design in, the new design out. Running it on its own output changes nothing. */
function applyLook(tokens, missing = new Set()) {
  const { home, pdp, shop, sale, collections } = tokens.pages;
  const linkOf = (label) => tokens.header.navigation.find((n) => n.label === label)?.to || '/shop';
  const find = (page, type) => page.sections.find((s) => s.type === type);
  const hero = find(home, 'hero-banner').settings;
  const tiles = { ...find(home, 'featured-collections'), variant: 'impact-image-links' };
  const gridCards = (page) => ({ ...page, sections: page.sections.map((s) => (s.type === 'product-grid' ? cards(s) : s)) });

  return localizeDesignTokens({
    ...tokens,
    colors: COLORS,
    shape: { ...tokens.shape, borderRadius: '0px', buttonRadius: '0px' },
    productCard: { ...tokens.productCard, borderRadius: '0px', buttonRadius: '0px', badgeRadius: '0px', boxShadow: 'none', hoverShadow: 'none' },
    customCss: css(),
    global: {
      ...tokens.global,
      header: { ...tokens.global?.header, announcement: { enabled: true, text: TOP_BAR, i18n: { en: { text: translateText(TOP_BAR, missing) } }, bg: '#7b5727', fg: '#ffffff' } },
    },
    floatingContact: {
      enabled: true,
      position: 'end',
      whatsapp: { enabled: true, phoneNumber: '201027747675', message: 'السلام عليكم، عندي سؤال عن منتج في المتجر' },
    },
    pages: {
      ...tokens.pages,
      home: {
        ...home,
        sections: [
          {
            type: 'hero-banner',
            variant: 'dawn-image-banner',
            settings: {
              title: 'خصومات عائشة بدأت، وفّري لحد 1000 جنيه',
              subtitle: 'تصاميم محتشمة بخامات مختارة، وكل ما زادت قطعك زاد خصمك.',
              ctaText: 'تسوقي الآن',
              ctaLink: hero.ctaLink,
              backgroundImage: hero.backgroundImage,
            },
          },
          // Repeated: the marquee only doubles its items, which leaves a gap on wide screens.
          { type: 'marquee', settings: { items: [...STRIP, ...STRIP].map((text) => ({ text })), speed: 45, gap: 56, bgColor: '#9e3329', textColor: '#fbf8f3' } },
          ...HOME_ROWS.map(({ title, products }) => cards({
            type: 'product-grid',
            settings: { title, includeProductIds: products, limit: products.length, ctaText: 'عرض الكل', ctaLink: linkOf(title) },
          })),
          { type: 'heading', settings: { text: tiles.settings.title, level: 'h2', align: 'center' } },
          tiles,
          {
            type: 'review-circle',
            variant: 'cards',
            settings: {
              eyebrow: '',
              title: 'قالوا إيه عن عائشة؟',
              intro: ' ',
              reviews: DATA.reviews.map(({ name, rating, text }) => ({ name, rating, quote: text })),
            },
          },
          {
            type: 'features-bar',
            variant: 'trust-strip',
            settings: {
              items: [
                { icon: 'truck', title: 'شحن لكل المحافظات', description: '70 جنيه، ومجاني من 3 قطع من نفس الموديل' },
                { icon: 'shield-check', title: 'ضمان سنة', description: 'ضد الوبر وتغيير اللون' },
                { icon: 'refresh', title: 'استبدال واسترجاع', description: 'للمنتجات بحالتها الأصلية' },
                { icon: 'headset', title: 'معاينة عند الاستلام', description: 'شوفي المنتج قبل ما تدفعي' },
              ],
            },
          },
        ],
      },
      shop: gridCards(shop),
      sale: gridCards(sale),
      collections: { ...collections, sections: collections.sections.map((s) => (s.type === 'featured-collections' ? { ...s, variant: 'impact-image-links' } : s)) },
      pdp: {
        ...pdp,
        sections: pdp.sections.map((s) => {
          if (s.type === 'product-gallery') return { ...s, variant: 'standard' };
          if (s.type === 'related-products') return { ...s, variant: 'compact' };
          if (s.type === 'quantity-offers') return { ...s, settings: { ...s.settings, placement: 'inline-buybox', replaceSelectors: true, addOfferLabel: 'أضيفي للسلة' } };
          return s;
        }),
      },
    },
  }, missing);
}

async function main() {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.production'), quiet: true });
  require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
  const { PrismaClient } = require('../prisma/generated/postgresql_v2');
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.POSTGRES_URL || process.env.DATABASE_URL } }, log: ['error'] });
  const tenantContext = require('../services/tenantContext');
  const { recordRevision } = require('../services/storefrontSettingsRevisionService');
  const { id: companyId } = await prisma.company.findUniqueOrThrow({ where: { slug: DATA.company.slug }, select: { id: true } });
  await tenantContext.run(companyId, async () => {
    const { designTokens, updatedAt } = await prisma.storefrontSettings.findUniqueOrThrow({
      where: { companyId }, select: { designTokens: true, updatedAt: true },
    });
    const missing = new Set();
    const next = applyLook(designTokens, missing);
    console.log('Texts with no English:', [...missing]);
    console.log('Home before:', designTokens.pages.home.sections.map((s) => s.type));
    console.log('Home after:', next.pages.home.sections.map((s) => s.type));
    if (!process.argv.includes('--apply')) return console.log('Dry run, nothing saved.');

    const revision = (tokens, note) => recordRevision({
      companyId, client: prisma, note, snapshot: { themeId: tokens.themeId, designTokens: tokens },
    });
    await revision(designTokens, 'قبل الشكل الجديد');
    // updatedAt: never overwrite an edit saved from the dashboard in between.
    const { count: saved } = await prisma.storefrontSettings.updateMany({ where: { companyId, updatedAt }, data: { designTokens: next } });
    if (saved !== 1) throw new Error('The storefront settings changed meanwhile, run again');
    await revision(next, 'الشكل الجديد (أقرب لموقع عائشة)');
    console.log('Saved.');
  });
}

module.exports = { applyLook };

if (require.main === module) {
  main().then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
}
