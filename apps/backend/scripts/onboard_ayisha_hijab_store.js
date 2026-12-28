/**
 * Onboards the "عائشة" store (www.ayishahijab.com, currently on Easy Orders).
 *
 * Creates what signup creates (company, owner, apps, subscription), then the
 * Hayah theme with the client's branding, 3 categories, 13 products with their
 * colour/size variants and quantity offers, shipping and policy pages.
 *
 *   node scripts/onboard_ayisha_hijab_store.js --check                  read-only: is she already a tenant?
 *   node scripts/onboard_ayisha_hijab_store.js --email=<owner email>    create / resume
 *   node scripts/onboard_ayisha_hijab_store.js --company-id=<id>        fill a tenant that already signed up
 *   ... --refresh-storefront                                           rewrite theme + branding on a re-run
 *   node scripts/onboard_ayisha_hijab_store.js --remove-shop-filters    only drop the filters block from her shop page
 *
 * Re-running only adds what is missing. The owner gets a random password nobody
 * knows; they set their own through /auth/forgot-password.
 */
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.production'), quiet: true });
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('../prisma/generated/postgresql_v2');
const tenantContext = require('../services/tenantContext');
const { DEFAULT_SPECIALTIES } = require('../services/businessSpecialtyService');
const billingService = require('../services/billingService');
const { initializeDefaultApps } = require('../utils/initializeCompanyDefaults');
const { generateUniqueCompanyPublicCode } = require('../utils/companyPublicCode');
const { storefrontThemeCatalogService } = require('../services/storefrontThemeCatalogService');
const { recordRevision } = require('../services/storefrontSettingsRevisionService');
const DATA = require('./data/ayisha_hijab_store.json');

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.POSTGRES_URL || process.env.DATABASE_URL } },
  log: ['error'],
});

const arg = (name) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3).trim() : '';
};
const CHECK = process.argv.includes('--check');
const REFRESH = process.argv.includes('--refresh-storefront');
const REMOVE_SHOP_FILTERS = process.argv.includes('--remove-shop-filters');
const EMAIL = arg('email').toLowerCase();
const COMPANY_ID = arg('company-id');

const THEME_ID = 'hayah-modest-eg';
const SPECIALTY = 'ecommerce-retail';
const { company: C, hero: HERO } = DATA;
const LOCAL_PHONE = `0${C.whatsapp.slice(2)}`;
const WA_LINK = `https://wa.me/${C.whatsapp}`;

const GOVERNORATES = [
  'القاهرة', 'الجيزة', 'الإسكندرية', 'الدقهلية', 'البحر الأحمر', 'البحيرة', 'الفيوم', 'الغربية', 'الإسماعيلية',
  'المنوفية', 'المنيا', 'القليوبية', 'الوادي الجديد', 'السويس', 'أسوان', 'أسيوط', 'بني سويف', 'بورسعيد', 'دمياط',
  'الشرقية', 'جنوب سيناء', 'كفر الشيخ', 'مطروح', 'الأقصر', 'قنا', 'شمال سيناء', 'سوهاج',
  // The product page form lists these separately; without them their shipping is 0.
  '6 أكتوبر', 'الشيخ زايد', 'القاهرة الجديدة', 'حلوان', '15 مايو', 'الجيزة (الصعيد)',
];

// Merged over the app's defaults, which promise (and grant) free shipping over 750 EGP
// and show Visa badges and invented visitor/sold counters.
const CONVERSION_SETTINGS = {
  modules: {
    freeShippingBar: false, lowStockNotice: false, trustedBadges: false, saleCountdown: false, fakeVisitorCounter: false,
    fakeSalePopup: false, soldCounter: false, purchaseFomo: false, inactiveTab: false, exitIntentPopup: false,
  },
  thresholds: { freeShippingAmount: 0 },
  estimatedDelivery: { minDays: 3, maxDays: 7, label: 'التوصيل المتوقع' },
};

const done = {};
const count = (key) => { done[key] = (done[key] || 0) + 1; };

async function findExisting() {
  return prisma.company.findMany({
    where: {
      OR: [
        { slug: C.slug },
        { customDomain: { contains: 'ayishahijab', mode: 'insensitive' } },
        { website: { contains: 'ayishahijab', mode: 'insensitive' } },
        { phone: { contains: C.whatsapp.slice(-10) } },
        ...(EMAIL ? [{ email: EMAIL }] : []),
      ],
    },
    select: { id: true, slug: true, createdAt: true },
  });
}

async function ensureCompany() {
  const matches = await findExisting();
  if (CHECK) {
    console.log(matches.length ? 'Already a tenant:' : 'No matching tenant.', matches);
    return null;
  }
  if (COMPANY_ID) return prisma.company.findUniqueOrThrow({ where: { id: COMPANY_ID } });
  if (matches.length === 1 && matches[0].slug === C.slug) {
    return prisma.company.findUniqueOrThrow({ where: { id: matches[0].id } });
  }
  if (matches.length) {
    throw new Error(`Matching tenant(s) found, pass --company-id: ${JSON.stringify(matches)}`);
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(EMAIL)) throw new Error('--email=<owner email> is required for a new company');
  if (await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } })) {
    throw new Error('A user with this email already belongs to another company');
  }

  const specialty = await prisma.businessSpecialty.findFirst({ where: { slug: SPECIALTY }, select: { id: true } });
  const publicCode = await generateUniqueCompanyPublicCode(C.name, { prisma });
  const password = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
  const company = await prisma.$transaction(async (tx) => {
    const created = await tx.company.create({
      data: {
        name: C.name,
        slug: C.slug,
        publicCode,
        email: EMAIL,
        phone: LOCAL_PHONE,
        website: `https://${C.domain}`,
        logo: C.logo,
        currency: 'EGP',
        isActive: true,
        ...(specialty ? { businessSpecialtyId: specialty.id } : {}),
        settings: JSON.stringify({ whatsappNumber: C.whatsapp }),
      },
    });
    const user = await tx.user.create({
      data: { email: EMAIL, password, firstName: C.name, lastName: 'حجاب', phone: LOCAL_PHONE, role: 'OWNER', companyId: created.id, isActive: true },
    });
    await tx.userCompany.create({
      data: { userId: user.id, companyId: created.id, role: 'OWNER', isActive: true, isDefault: true },
    });
    return created;
  });
  count('company');
  return company;
}

async function ensureApps(company) {
  const existing = await prisma.companyApp.count({ where: { companyId: company.id } });
  if (existing === 0) {
    const row = await prisma.businessSpecialty.findFirst({ where: { slug: SPECIALTY }, select: { appSlugs: true } });
    const slugs = row?.appSlugs || DEFAULT_SPECIALTIES.find((s) => s.slug === SPECIALTY)?.appSlugs || [];
    const result = await initializeDefaultApps(company.id, { specialtyAppSlugs: slugs, specialtySlug: SPECIALTY, source: 'onboarding-script' });
    if (!result.success) throw new Error('Installing the default apps failed');
    done.apps = result.installedCount;
    await prisma.companyApp.updateMany({
      where: { companyId: company.id, app: { slug: 'conversion-suite' } },
      data: { settings: CONVERSION_SETTINGS },
    });
  }
  if (!(await prisma.platformSubscription.findUnique({ where: { companyId: company.id }, select: { id: true } }))) {
    await billingService.createSubscription(company.id);
    count('subscription');
  }
}

async function ensureCategories(company) {
  const ids = {};
  for (const cat of DATA.categories) {
    let row = await prisma.category.findFirst({ where: { companyId: company.id, OR: [{ slug: cat.slug }, { name: cat.name }] } });
    if (!row) {
      row = await prisma.category.create({ data: { ...cat, companyId: company.id, isActive: true } });
      count('categories');
    }
    ids[cat.name] = row.id;
  }
  return ids;
}

const quantityOffers = (price) => DATA.volumeOffers.map(({ qty, discount, freeShipping }) => ({
  id: `ays-${qty}`,
  quantity: qty,
  unitPrice: (price * qty - discount) / qty, // unrounded, so the total stays a whole pound
  buyText: qty === 2 ? 'قطعتين' : `${qty} قطع`,
  helperText: `خصم ${discount} جنيه${freeShipping ? ' + شحن مجاني' : ''}`,
  hideUnitPrice: true,
  enableFreeShipping: freeShipping,
  isDefault: false,
  isActive: true,
  sortOrder: qty,
}));

function productMetadata(p) {
  const variantSettings = { styles: {}, attributeImages: {} };
  for (const option of p.options) {
    if (option.type !== 'color') {
      variantSettings.styles[option.name] = 'buttons';
      continue;
    }
    // Every colour in this catalog has its own photo.
    variantSettings.styles[option.name] = 'thumbnails';
    variantSettings.attributeImages[option.name] = Object.fromEntries(option.values.map((v) => [v.name, v.image]));
  }
  return {
    variantSettings,
    attributes: p.options.map((o) => ({
      id: o.type, name: o.name, slug: o.name, values: o.values.map((v) => v.name), visible: true, forVariations: true, requiredForOrder: true,
    })),
    quantityOffers: quantityOffers(p.price),
  };
}

async function ensureProducts(company, categoryIds) {
  for (const p of DATA.products) {
    const exists = await prisma.product.findFirst({
      where: { companyId: company.id, OR: [{ sku: p.sku }, { easyOrdersId: p.easyOrdersId }] },
      select: { id: true },
    });
    if (exists) continue;
    const colorImage = Object.fromEntries((p.options.find((o) => o.type === 'color')?.values || []).map((v) => [v.name, v.image]));
    await prisma.product.create({
      data: {
        companyId: company.id,
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        description: p.description,
        price: p.price,
        comparePrice: p.comparePrice,
        categoryId: categoryIds[p.category] || null,
        images: JSON.stringify(p.images),
        mainImage: p.images[0],
        // Easy Orders did not track stock for this store, so neither do we.
        trackInventory: false,
        isActive: true,
        isFeatured: p.featured,
        metadata: JSON.stringify(productMetadata(p)),
        easyOrdersId: p.easyOrdersId,
        easyOrdersUrl: `https://${C.domain}/products/${p.slug}`,
        source: 'easy-orders',
        productVariants: {
          create: p.variants.map((v, i) => {
            const image = colorImage[v.attrs.color] || null;
            const attributeValues = {};
            if (v.attrs.color) attributeValues['اللون'] = v.attrs.color;
            if (v.attrs.size) attributeValues['المقاس'] = v.attrs.size;
            return {
              name: Object.values(attributeValues).join(' - '),
              type: 'combination',
              sku: `${p.sku}-${i + 1}`,
              price: v.price,
              comparePrice: v.comparePrice,
              images: image ? JSON.stringify([image]) : null,
              trackInventory: false,
              sortOrder: i,
              metadata: JSON.stringify({ attributeValues, ...(image ? { image } : {}) }),
            };
          }),
        },
      },
    });
    count('products');
  }
}

async function ensureShippingAndPages(company) {
  if (!(await prisma.shippingZone.count({ where: { companyId: company.id } }))) {
    await prisma.shippingZone.create({
      data: {
        companyId: company.id,
        name: 'كل المحافظات',
        governorates: JSON.stringify(GOVERNORATES),
        price: C.shippingCost,
        deliveryTime: '3-7 أيام',
        shippingMethods: {
          create: { type: 'flat_rate', title: 'شحن لكل المحافظات', isEnabled: true, settings: JSON.stringify({ price: C.shippingCost }) },
        },
      },
    });
    count('shippingZone');
  }
  for (const [order, page] of DATA.pages.entries()) {
    const where = { companyId_slug: { companyId: company.id, slug: page.slug } };
    if (await prisma.storePage.findUnique({ where, select: { id: true } })) continue;
    await prisma.storePage.create({
      data: { companyId: company.id, slug: page.slug, title: page.title.trim(), content: page.content, pageType: page.type, order, showInFooter: true },
    });
    count('pages');
  }
}

function buildDesignTokens(categoryIds) {
  const shopBy = (name) => `/shop?category=${categoryIds[name]}`;
  const [edna, abaya, esdal] = DATA.categories;
  const imageOf = (name) => DATA.categories.find((c) => c.name === name).image;
  const collections = [
    { title: edna.name, subtitle: 'قطعتين منفصلتين بكريب سعودي', image: imageOf(edna.name), link: shopBy(edna.name) },
    { title: abaya.name, subtitle: 'مقاسات من 50 لحد 140 كجم', image: imageOf(abaya.name), link: shopBy(abaya.name) },
    { title: esdal.name, subtitle: 'مقاس موحد مريح للصلاة والخروج', image: imageOf(esdal.name), link: shopBy(esdal.name) },
  ];
  const promo = {
    type: 'promo-strip',
    settings: {
      badge: 'خصومات عائشة',
      message: 'وفّري لحد 1000 جنيه، وشحن مجاني من أول 3 قطع من نفس الموديل',
      saleLabel: 'معاينة عند الاستلام',
      shippingLabel: 'شحن لكل المحافظات',
      returnLabel: 'ضمان سنة ضد الوبر وتغيير اللون',
      ctaText: HERO.cta,
      ctaLink: '/shop',
    },
  };
  const info = (badge, title, subtitle, body, details, cta) => ({
    sections: [{
      type: 'info-content',
      settings: { badge, title, subtitle, body, ...(details ? { detailsTitle: 'أهم النقاط', details } : {}), ...(cta ? { ctaText: cta[0], ctaLink: cta[1] } : {}) },
    }],
  });
  const sizeRows = DATA.products
    .filter((p) => !p.slug.startsWith('edna-aisha'))
    .map((p) => `${p.name}|${p.options.find((o) => o.type === 'size').values.map((v) => v.name).join('، ')}`)
    .join('\n');

  return {
    storeName: C.name,
    description: C.metaDescription,
    colors: {
      primary: '30 18% 12%', primaryForeground: '40 60% 97%',
      accent: '38 33% 45%', accentForeground: '0 0% 100%', ring: '38 33% 45%',
    },
    typography: { headingFont: '"IBM Plex Sans Arabic", sans-serif', bodyFont: '"IBM Plex Sans Arabic", sans-serif' },
    seo: { titleTemplate: `%s | ${C.name}`, description: C.metaDescription, faviconUrl: C.favicon },
    header: {
      brandName: C.name,
      logoUrl: C.logo,
      variant: 'default',
      announcementText: 'ضمان سنة كاملة ضد الوبر أو تغيير اللون',
      navigation: [
        { label: 'الرئيسية', to: '/' },
        ...DATA.categories.map((c) => ({ label: c.name, to: shopBy(c.name) })),
        { label: 'المقاسات', to: '/size-guide' },
        { label: 'تواصل معنا', to: '/contact' },
      ],
      actions: [{ label: HERO.cta, to: '/shop', style: 'primary' }],
    },
    socialLinks: { facebook: C.social.facebook, instagram: C.social.instagram, whatsapp: WA_LINK },
    // Cash on delivery only, so no card logos.
    global: { footer: { showPaymentBadges: false } },
    footer: {
      variant: 'default',
      description: C.footerAbout,
      copyrightText: `© ${new Date().getFullYear()} ${C.name}. جميع الحقوق محفوظة.`,
      socialLinks: { facebook: C.social.facebook, instagram: C.social.instagram, whatsapp: WA_LINK, tiktok: '' },
      contactRows: [{ label: 'واتساب', value: LOCAL_PHONE, href: WA_LINK }],
      navigation: [
        { title: 'الأقسام', links: DATA.categories.map((c) => ({ label: c.name, to: shopBy(c.name) })) },
        {
          title: 'المساعدة',
          links: [
            { label: 'المقاسات', to: '/size-guide' },
            { label: 'سياسة الشحن', to: '/pages/shipping-policy' },
            { label: 'الاستبدال والاسترجاع', to: '/pages/refund-policy' },
            { label: 'تواصل معنا', to: '/contact' },
          ],
        },
      ],
      legalLinks: [
        { label: 'الخصوصية', to: '/pages/privacy-policy' },
        { label: 'شروط الاستخدام', to: '/pages/terms-and-conditions' },
      ],
    },
    pages: {
      home: {
        pageGoal: 'conversion',
        compositionPolicy: { pageGoal: 'conversion', preserveManualOrder: true },
        sections: [
          promo,
          {
            type: 'hero-banner',
            variant: 'modest-cascade',
            settings: {
              eyebrow: 'معاينة عند الاستلام',
              title: 'خصومات عائشة بدأت\nوفّري لحد 1000 جنيه',
              subtitle: 'تصاميم محتشمة بخامات مختارة، وكل ما زادت قطعك زاد خصمك.',
              ctaText: HERO.cta,
              ctaLink: shopBy(edna.name),
              secondaryCtaText: 'كل المنتجات',
              secondaryCtaLink: '/shop',
              backgroundImage: HERO.image,
              panelImage: HERO.mobileImage,
              highlights: [
                { label: 'الخامة', value: 'كريب سعودي' },
                { label: 'المقاسات', value: 'لحد 140 كجم' },
                { label: 'الشحن', value: 'كل المحافظات' },
              ],
              floatingCards: DATA.categories.map((c, i) => ({
                badge: c.name,
                title: collections[i].subtitle,
                value: `من ${Math.min(...DATA.products.filter((p) => p.category === c.name).map((p) => p.price))} ج.م`,
                description: '',
                tone: 'light',
              })),
              panelEyebrow: 'تشكيلة عائشة',
              panelTitle: 'احتشام بذوق راقي',
              panelSubtitle: 'أقمشة وتفاصيل مختارة بعناية.',
              panelMetricLabel: 'شحن مجاني',
              panelMetricValue: 'من 3 قطع',
            },
          },
          { type: 'featured-collections', variant: 'editorial-categories', settings: { title: 'تشكيلة عائشة', subtitle: 'اختاري القسم اللي يناسبك.', limit: 3, ctaText: 'كل المنتجات', ctaLink: '/shop', collections } },
          { type: 'product-grid', variant: 'minimal-card', settings: { title: 'منتجات عائشة', limit: 8, ctaText: 'عرض الكل', ctaLink: '/shop' } },
          {
            type: 'features-bar',
            variant: 'trust-strip',
            settings: {
              title: 'كل ما تزودي القطع، توفّري أكتر',
              subtitle: 'اختاري العدد من صفحة المنتج، بأي ألوان من نفس الموديل.',
              items: DATA.volumeOffers.filter((o) => o.qty !== 5).map((o) => ({
                icon: 'target',
                title: `${o.qty === 2 ? 'قطعتين' : `${o.qty} قطع`}: خصم ${o.discount} جنيه`,
                description: o.freeShipping ? 'مع شحن مجاني' : 'الشحن 70 جنيه',
              })),
            },
          },
        ],
      },
      shop: {
        layoutHint: 'commerce-3col',
        pageGoal: 'discovery',
        compositionPolicy: { pageGoal: 'discovery', preserveManualOrder: true },
        sections: [
          { type: 'shop-command-bar', variant: 'minimal-toolbar', settings: { title: 'كل المنتجات', subtitle: '', searchPlaceholder: 'ابحثي عن عباية أو إدناء أو إسدال', allCategoriesLabel: 'الكل', resultsLabel: 'منتج', clearButtonText: 'مسح الفلاتر', stickyLabel: C.name, chipLimit: 6 } },
          { type: 'product-grid', variant: 'minimal-card', settings: { title: 'كل المنتجات', limit: 24, clearButtonText: 'عرض الكل' } },
        ],
      },
      collections: { sections: [{ type: 'featured-collections', variant: 'editorial-categories', settings: { title: 'تشكيلة عائشة', subtitle: 'اختاري القسم اللي يناسبك.', limit: 3, ctaText: 'كل المنتجات', ctaLink: '/shop', collections } }] },
      sale: { sections: [promo, { type: 'product-grid', variant: 'minimal-card', settings: { title: 'العروض', limit: 24, saleOnly: true } }] },
      pdp: {
        layoutHint: 'product-detail',
        compositionPolicy: { preserveManualOrder: true },
        sections: [
          { type: 'product-gallery', variant: 'stacked' },
          {
            type: 'product-info',
            variant: 'accordion',
            settings: {
              addToCartText: 'أضيفي للسلة',
              buyNowText: 'اطلبي الآن',
              descriptionTitle: 'تفاصيل المنتج',
              shippingTitle: 'الشحن والاستبدال',
              shippingText: 'شحن لكل المحافظات بـ 70 جنيه، ومجاني من 3 قطع من نفس الموديل. تقدري تعايني المنتج عند الاستلام، والاستبدال والاسترجاع حسب سياسة المتجر.',
              guaranteesTitle: 'ليه عائشة؟',
              guaranteeStyle: 'grid',
              guaranteesSubtitle: 'معاينة قبل الدفع، وضمان سنة.',
              guaranteeItems: JSON.stringify([
                { title: 'ضمان سنة', description: 'ضد الوبر أو تغيير اللون.' },
                { title: 'معاينة عند الاستلام', description: 'شوفي المنتج قبل ما تدفعي.' },
                { title: 'دفع عند الاستلام', description: 'لكل المحافظات.' },
              ]),
              sizeGuideText: 'دليل المقاسات',
              sizeGuideLink: '/size-guide',
            },
          },
          { type: 'quantity-offers', variant: 'selection-rail', settings: { title: 'كل ما تزودي القطع، توفّري أكتر', subtitle: 'اختاري عدد القطع، وبعدين لون ومقاس كل قطعة.', placement: 'companion' } },
          { type: 'related-products', variant: 'list', settings: { title: 'منتجات تانية هتعجبك', subtitle: 'شوفي باقي تشكيلة عائشة.', limit: 4 } },
          { type: 'reviews', variant: 'editorial', settings: { title: 'آراء العميلات', showMediaFeed: false, reviewLimit: 4, listTitle: 'آراء العميلات', emptyText: 'لسه مفيش تقييمات على المنتج ده.' } },
        ],
      },
      cart: {
        layoutHint: 'sidebar-right',
        sections: [
          { type: 'cart-items', variant: 'compact', settings: { title: 'سلة الطلب', subtitle: '', continueShoppingText: 'كمّلي تسوّق', emptyTitle: 'السلة فاضية', emptyText: '', productLabel: 'المنتج', removeLabel: 'إزالة' } },
          { type: 'order-summary', variant: 'highlighted', settings: { title: 'ملخص الطلب', subtitle: '', shippingHelpText: 'الشحن 70 جنيه لكل المحافظات.', couponPlaceholder: 'كود الخصم', couponButtonText: 'تطبيق', checkoutButtonText: 'إتمام الطلب', showTrustRow: false, showFreeShippingProgress: false } },
        ],
      },
      checkout: {
        layoutHint: 'sidebar-right',
        sections: [
          { type: 'cart-items', variant: 'compact', settings: { title: 'مراجعة الطلب', subtitle: '' } },
          { type: 'checkout-form', variant: 'split', settings: { contactTitle: 'بيانات التواصل', contactDescription: '', shippingTitle: 'عنوان التوصيل', shippingDescription: '', notesTitle: 'ملاحظات', notesDescription: '', fullNamePlaceholder: 'الاسم بالكامل', notesPlaceholder: 'أي ملاحظة على المقاس أو العنوان' } },
          { type: 'payment', variant: 'cards', settings: { title: 'طريقة الدفع', subtitle: '' } },
          { type: 'order-summary', variant: 'highlighted', settings: { title: 'ملخص الطلب', checkoutButtonText: 'تأكيد الطلب', secureCheckoutText: 'بياناتك محمية', returnsText: 'معاينة عند الاستلام' } },
        ],
      },
      'thank-you': {
        layoutHint: 'stack',
        sections: [{
          type: 'order-confirmation',
          variant: 'standard',
          settings: {
            title: 'شكرًا، طلبك اتسجل',
            description: 'هنتواصل معاكي لتأكيد الطلب قبل الشحن.',
            continueShoppingText: 'كمّلي تسوّق',
            supportText: 'محتاجة تعدّلي حاجة في الطلب؟ كلمينا على واتساب.',
            showTimeline: true,
            showRecommended: true,
            showTrackOrder: true,
            showReorder: false,
            recommendedTitle: 'منتجات تانية هتعجبك',
            recommendedSubtitle: 'شوفي باقي تشكيلة عائشة.',
          },
        }],
      },
      'size-guide': info('المقاسات', 'اختاري مقاسك بالوزن', '', 'مش متأكدة من مقاسك؟ كلمينا على واتساب.', sizeRows, [HERO.cta, '/shop']),
      shipping: info('الشحن', 'الشحن والتوصيل', '', 'بنشحن لكل محافظات مصر بـ 70 جنيه، والشحن مجاني من 3 قطع من نفس الموديل.', '', ['سياسة الشحن كاملة', '/pages/shipping-policy']),
      returns: info('الاستبدال', 'الاستبدال والاسترجاع', '', 'الاستبدال والاسترجاع متاح لكل المنتجات بشرط إن المنتج يكون بحالته الأصلية وفي غلافه الأصلي.', 'الموافقة على الطلب|خلال 3 أيام عمل\nوصول المندوب|خلال 3-5 أيام عمل بعد الموافقة\nطريقة الطلب|واتساب أو صفحة تواصل معنا', ['السياسة كاملة', '/pages/refund-policy']),
      contact: info('تواصل معنا', 'تواصل معنا', '', 'كلمينا على واتساب لأي سؤال عن المقاسات أو الطلبات.', `واتساب|${LOCAL_PHONE}`, ['كلمينا على واتساب', WA_LINK]),
      privacy: info('الخصوصية', 'سياسة الخصوصية', '', 'بنستخدم بياناتك لتأكيد طلبك وتوصيله.', '', ['السياسة كاملة', '/pages/privacy-policy']),
      terms: info('الشروط', 'شروط الاستخدام', '', 'باستخدامك للمتجر بتوافقي على شروط الاستخدام.', '', ['الشروط كاملة', '/pages/terms-and-conditions']),
    },
  };
}

async function ensureStorefront(company, categoryIds) {
  const current = await prisma.storefrontSettings.findUnique({ where: { companyId: company.id }, select: { designTokens: true } });
  if (current?.designTokens?.themeId && !REFRESH) return;
  await storefrontThemeCatalogService.applyThemeForCompany(THEME_ID, { companyId: company.id, resetPages: true });
  const { designTokens } = await prisma.storefrontSettings.findUniqueOrThrow({ where: { companyId: company.id }, select: { designTokens: true } });
  const custom = buildDesignTokens(categoryIds);
  await prisma.storefrontSettings.update({
    where: { companyId: company.id },
    data: {
      designTokens: { ...designTokens, ...custom, colors: { ...designTokens.colors, ...custom.colors } },
      defaultLanguage: 'ar',
      // Saved but off: the client's current site still reports to this pixel.
      facebookPixelId: C.facebookPixelId,
      facebookPixelEnabled: false,
    },
  });
  const footer = { aboutStore: C.footerAbout, phone: LOCAL_PHONE, showEmail: false, showAddress: false, copyrightText: custom.footer.copyrightText };
  await prisma.footerSettings.upsert({ where: { companyId: company.id }, update: footer, create: { companyId: company.id, ...footer } });
  await prisma.checkoutFormSettings.upsert({ where: { companyId: company.id }, update: {}, create: { companyId: company.id, showGuestEmail: false } });
  if (COMPANY_ID && !company.logo) await prisma.company.update({ where: { id: company.id }, data: { logo: C.logo } });
  count('storefront');
}

// The command bar on the same page already has search, sort and categories, and the
// block's price ranges stop at 100 EGP while her cheapest product is 500.
async function removeShopFilters() {
  const { id: companyId } = await prisma.company.findUniqueOrThrow({ where: { slug: C.slug }, select: { id: true } });
  await tenantContext.run(companyId, async () => {
    const { designTokens, updatedAt } = await prisma.storefrontSettings.findUniqueOrThrow({
      where: { companyId }, select: { designTokens: true, updatedAt: true },
    });
    const { shop } = designTokens.pages;
    const sections = shop.sections.filter((s) => (s.type || s) !== 'filters-sidebar');
    if (sections.length === shop.sections.length) return console.log('No filters block on the shop page.');

    const next = { ...designTokens, pages: { ...designTokens.pages, shop: { ...shop, sections } } };
    const revision = (tokens, note) => recordRevision({
      companyId, client: prisma, note, snapshot: { themeId: tokens.themeId, designTokens: tokens },
    });
    await revision(designTokens, 'قبل إزالة فلاتر صفحة المتجر');
    // updatedAt: never overwrite an edit saved from the dashboard in between.
    const { count: saved } = await prisma.storefrontSettings.updateMany({ where: { companyId, updatedAt }, data: { designTokens: next } });
    if (saved !== 1) throw new Error('The storefront settings changed meanwhile, run again');
    await revision(next, 'إزالة فلاتر صفحة المتجر');
    console.log('Shop page sections now:', sections.map((s) => s.type || s));
  });
}

async function main() {
  if (REMOVE_SHOP_FILTERS) return removeShopFilters();
  const company = await tenantContext.run(null, ensureCompany);
  if (!company) return;
  await tenantContext.run(company.id, async () => {
    await ensureApps(company);
    const categoryIds = await ensureCategories(company);
    await ensureProducts(company, categoryIds);
    await ensureShippingAndPages(company);
    await ensureStorefront(company, categoryIds);
    const where = { companyId: company.id };
    console.log('Added now:', done);
    console.log('Total:', {
      categories: await prisma.category.count({ where }),
      products: await prisma.product.count({ where }),
      variants: await prisma.productVariant.count({ where: { product: where } }),
      apps: await prisma.companyApp.count({ where }),
      pages: await prisma.storePage.count({ where }),
    });
    console.log(`Company ${company.id} -> https://${company.slug}.maxp.online`);
  });
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Onboarding failed:', error.message);
    process.exit(1);
  });
