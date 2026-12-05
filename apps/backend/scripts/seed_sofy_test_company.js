/**
 * Canonical MaxP test tenant: sofy@gmail.com
 *
 * - Keeps the existing company/user (created by the account owner) and enriches it.
 * - Installs **every active marketplace app** with permanent test validity.
 * - Seeds realistic commerce + operations data so the tenant looks like a real
 *   Egyptian fashion & lifestyle company.
 *
 * Idempotent: safe to run repeatedly.
 *
 * Usage (on the production server, from /var/www/backend2):
 *   node scripts/seed_sofy_test_company.js            # seed / refresh
 *   node scripts/seed_sofy_test_company.js --verify   # read-only report
 */
const path = require('path');
const { PrismaClient } = require('../prisma/generated/postgresql_v2');
const bcrypt = require('bcryptjs');
let buildInstalledMarketplaceAppSettings = null;
try {
  ({ buildInstalledMarketplaceAppSettings } = require('../utils/marketplaceAppSettings'));
} catch {
  buildInstalledMarketplaceAppSettings = (_slug, _raw, extra) => extra;
}
let AccountingService = null;
try {
  AccountingService = require('../services/accountingService');
} catch {
  AccountingService = null;
}
require('dotenv').config({ path: path.join(__dirname, '..', '.env.production'), quiet: true });
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.POSTGRES_URL || process.env.DATABASE_URL } },
  log: ['error'],
});

const EMAIL = 'sofy@gmail.com';
const PASSWORD = 'Sofy3132003@';
const COMPANY_SLUG = 'swfy';
const NOW = new Date();
const DAY = 24 * 60 * 60 * 1000;
const FUTURE = new Date(NOW.getTime() + 10 * 365 * DAY);

const report = [];
const ok = (label, extra = '') => {
  const line = `OK   ${label}${extra ? ` -> ${extra}` : ''}`;
  report.push(line);
  console.log(line);
};
const fail = (label, error) => {
  const line = `FAIL ${label} -> ${String(error && error.message ? error.message : error).split('\n')[0]}`;
  report.push(line);
  console.error(line);
};
const safe = async (label, fn) => {
  try {
    const out = await fn();
    ok(label, out === undefined ? '' : out);
    return out;
  } catch (error) {
    fail(label, error);
    return null;
  }
};

const digits = (value) => String(value || '').replace(/\D+/g, '');
const money = (value) => Math.round(Number(value) * 100) / 100;
const atDaysAgo = (days, hour = 12) => {
  const d = new Date(NOW.getTime() - days * DAY);
  d.setHours(hour, 0, 0, 0);
  return d;
};

// ---------------------------------------------------------------------------
// Brand / company profile
// ---------------------------------------------------------------------------
const COMPANY_PROFILE = {
  website: 'https://sofy-style.com',
  phone: '+201001234567',
  address: '٢٧ شارع مصطفى النحاس، مدينة نصر، القاهرة',
  currency: 'EGP',
  timezone: 'Africa/Cairo',
};

const COMPANY_SETTINGS = {
  isTestAccount: true,
  testAccountOwner: 'sofy@gmail.com',
  brandName: 'Sofy',
  legalName: 'شركة سوفي للتجارة والتوزيع',
  description: 'سوفي — أزياء وعبايات وأحذية وإكسسوارات ومستلزمات منزلية',
  language: 'ar',
  supportEmail: 'support@sofy-style.com',
  whatsappNumber: '+201001234567',
  taxNumber: '٥٤٢-٣٦٧-٨٩١',
  commercialRegister: '٢٠١٩٠٧٨٨٤',
  businessType: 'fashion-lifestyle',
  social: {
    instagram: 'https://instagram.com/sofy.style',
    facebook: 'https://facebook.com/sofystyle',
    tiktok: 'https://tiktok.com/@sofy.style',
  },
};

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------
const CATEGORIES = [
  { name: 'عبايات وأزياء حريمي', nameEn: 'Modest Fashion', slug: 'modest-fashion', image: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&auto=format&fit=crop' },
  { name: 'أحذية', nameEn: 'Shoes', slug: 'shoes', image: 'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?w=800&auto=format&fit=crop' },
  { name: 'شنط وإكسسوارات', nameEn: 'Bags & Accessories', slug: 'bags-accessories', image: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=800&auto=format&fit=crop' },
  { name: 'عطور ومستحضرات تجميل', nameEn: 'Beauty & Fragrance', slug: 'beauty-fragrance', image: 'https://images.unsplash.com/photo-1541643600914-78b084683601?w=800&auto=format&fit=crop' },
  { name: 'مستلزمات المنزل', nameEn: 'Home Essentials', slug: 'home-essentials', image: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?w=800&auto=format&fit=crop' },
];

const PRODUCTS = [
  { name: 'عباية كتان مطرزة', nameEn: 'Embroidered Linen Abaya', sku: 'SOF-ABY-001', cat: 'modest-fashion', price: 895, comparePrice: 1090, cost: 520, stock: 42, desc: 'عباية كتان طبيعي مطرزة يدويًا، مناسبة للاستخدام اليومي والمناسبات.' },
  { name: 'عباية سواريه ساتان', nameEn: 'Satin Evening Abaya', sku: 'SOF-ABY-002', cat: 'modest-fashion', price: 1450, comparePrice: 1790, cost: 820, stock: 20, desc: 'عباية سواريه من الساتان الفاخر بتفاصيل مطرزة، تصميم حصري لموسم ٢٠٢٦.' },
  { name: 'كيمونو رمضان', nameEn: 'Ramadan Kimono', sku: 'SOF-ABY-003', cat: 'modest-fashion', price: 750, comparePrice: 899, cost: 390, stock: 30, desc: 'كيمونو خفيف بخامة الشيفون، مثالي لتجمعات العائلة في رمضان.' },
  { name: 'عباية يومية بسيطة', nameEn: 'Everyday Basic Abaya', sku: 'SOF-ABY-004', cat: 'modest-fashion', price: 490, comparePrice: 590, cost: 220, stock: 65, desc: 'عباية يومية عملية بقصة واسعة وخامة قطنية مريحة.' },
  { name: 'فستان صيفي مكرمية', nameEn: 'Macrame Summer Dress', sku: 'SOF-DRS-001', cat: 'modest-fashion', price: 650, comparePrice: 790, cost: 310, stock: 35, desc: 'فستان صيفي بتفاصيل مكرمية وألوان هادئة.' },
  { name: 'طقم حجاب قطن (٣ قطع)', nameEn: 'Cotton Hijab Set (3 pcs)', sku: 'SOF-HIJ-001', cat: 'modest-fashion', price: 185, comparePrice: 240, cost: 85, stock: 80, desc: 'طقم ٣ قطع حجاب قطن عالي الجودة بألوان أساسية.' },
  { name: 'حذاء لوفر جلد طبيعي', nameEn: 'Leather Loafer', sku: 'SOF-SHO-001', cat: 'shoes', price: 950, comparePrice: 1190, cost: 520, stock: 25, desc: 'لوفر جلد طبيعي بنعل مرن ومريح للاستخدام اليومي.' },
  { name: 'صندل نسائي كعب عالي', nameEn: 'High Heel Sandal', sku: 'SOF-SHO-002', cat: 'shoes', price: 550, comparePrice: 690, cost: 260, stock: 40, desc: 'صندل نسائي بكعب أنيق وخامة جلد صناعي فاخر.' },
  { name: 'سنيكرز نسائي خفيف', nameEn: 'Lightweight Women Sneakers', sku: 'SOF-SHO-003', cat: 'shoes', price: 720, comparePrice: 890, cost: 340, stock: 55, desc: 'سنيكرز خفيف ومريح للمشي والاستخدام اليومي.' },
  { name: 'شنطة يد جلد', nameEn: 'Leather Handbag', sku: 'SOF-BAG-001', cat: 'bags-accessories', price: 1100, comparePrice: 1350, cost: 600, stock: 18, desc: 'شنطة يد جلد طبيعي بتصميم كلاسيكي وحجم عملي.' },
  { name: 'شنطة كتف صغيرة', nameEn: 'Mini Shoulder Bag', sku: 'SOF-BAG-002', cat: 'bags-accessories', price: 680, comparePrice: 850, cost: 330, stock: 26, desc: 'شنطة كتف صغيرة تناسب الخروجات والمناسبات.' },
  { name: 'حزام جلد كلاسيك', nameEn: 'Classic Leather Belt', sku: 'SOF-ACC-001', cat: 'bags-accessories', price: 250, comparePrice: 320, cost: 95, stock: 60, desc: 'حزام جلد كلاسيك بإبزيم معدني بسيط.' },
  { name: 'عطر شرقي فاخر ١٠٠ مل', nameEn: 'Luxury Oriental Perfume 100ml', sku: 'SOF-PRF-001', cat: 'beauty-fragrance', price: 1250, comparePrice: 1500, cost: 610, stock: 22, desc: 'عطر شرقي فاخر بمزيج العود والمسك، ثبات يدوم طويلًا.' },
  { name: 'عطر مسك أبيض ٥٠ مل', nameEn: 'White Musk Perfume 50ml', sku: 'SOF-PRF-002', cat: 'beauty-fragrance', price: 620, comparePrice: 780, cost: 270, stock: 45, desc: 'عطر مسك أبيض ناعم مناسب للاستخدام اليومي.' },
  { name: 'سيروم فيتامين سي', nameEn: 'Vitamin C Serum', sku: 'SOF-SKN-001', cat: 'beauty-fragrance', price: 380, comparePrice: 450, cost: 150, stock: 70, desc: 'سيروم فيتامين سي لتوحيد لون البشرة ونضارتها.' },
  { name: 'كريم مرطب ليلي', nameEn: 'Night Moisturizing Cream', sku: 'SOF-SKN-002', cat: 'beauty-fragrance', price: 240, comparePrice: 300, cost: 90, stock: 90, desc: 'كريم مرطب ليلي بخلاصة الزيوت الطبيعية.' },
  { name: 'طقم أكواب زجاج (٦ قطع)', nameEn: 'Glass Cups Set (6 pcs)', sku: 'SOF-HOM-001', cat: 'home-essentials', price: 320, comparePrice: 390, cost: 140, stock: 50, desc: 'طقم ٦ أكواب زجاج شفاف بتصميم بسيط وعصري.' },
  { name: 'شمعة معطرة فاخرة', nameEn: 'Luxury Scented Candle', sku: 'SOF-HOM-002', cat: 'home-essentials', price: 180, comparePrice: 230, cost: 70, stock: 75, desc: 'شمعة معطرة برائحة الفانيليا والعود تدوم ٤٠ ساعة.' },
  { name: 'سجادة صلاة مبطنة', nameEn: 'Padded Prayer Rug', sku: 'SOF-HOM-003', cat: 'home-essentials', price: 280, comparePrice: 350, cost: 120, stock: 38, desc: 'سجادة صلاة مبطنة ومريحة بتصميم أنيق.' },
  { name: 'بخور عود كمبودي', nameEn: 'Cambodian Oud Bakhoor', sku: 'SOF-HOM-004', cat: 'home-essentials', price: 450, comparePrice: 550, cost: 190, stock: 33, desc: 'بخور عود كمبودي فاخر برائحة غنية وثبات عالي.' },
];

// Distinct, verified Unsplash images per SKU (avoid a catalogue that looks like one photo).
const PRODUCT_IMAGES = {
  'SOF-ABY-001': 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=800&auto=format&fit=crop',
  'SOF-ABY-002': 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=800&auto=format&fit=crop',
  'SOF-ABY-003': 'https://images.unsplash.com/photo-1585487000160-6ebcfceb0d03?w=800&auto=format&fit=crop',
  'SOF-ABY-004': 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?w=800&auto=format&fit=crop',
  'SOF-DRS-001': 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=800&auto=format&fit=crop',
  'SOF-HIJ-001': 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&auto=format&fit=crop',
  'SOF-SHO-001': 'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?w=800&auto=format&fit=crop',
  'SOF-SHO-002': 'https://images.unsplash.com/photo-1560769629-975ec94e6a86?w=800&auto=format&fit=crop',
  'SOF-SHO-003': 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=800&auto=format&fit=crop',
  'SOF-BAG-001': 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=800&auto=format&fit=crop',
  'SOF-BAG-002': 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=800&auto=format&fit=crop',
  'SOF-ACC-001': 'https://images.unsplash.com/photo-1590874103328-eac38a683ce7?w=800&auto=format&fit=crop',
  'SOF-PRF-001': 'https://images.unsplash.com/photo-1541643600914-78b084683601?w=800&auto=format&fit=crop',
  'SOF-PRF-002': 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=800&auto=format&fit=crop',
  'SOF-SKN-001': 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=800&auto=format&fit=crop',
  'SOF-SKN-002': 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800&auto=format&fit=crop',
  'SOF-HOM-001': 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?w=800&auto=format&fit=crop',
  'SOF-HOM-002': 'https://images.unsplash.com/photo-1602874801007-bd458bb1b8b6?w=800&auto=format&fit=crop',
  'SOF-HOM-003': 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?w=800&auto=format&fit=crop',
  'SOF-HOM-004': 'https://images.unsplash.com/photo-1615634260167-c8cdede054de?w=800&auto=format&fit=crop',
};

const CUSTOMERS = [
  { first: 'منى', last: 'عبد الرحمن', phone: '01001234501', city: 'القاهرة', address: '١٢ شارع الجلاء، الدقي', source: 'FACEBOOK' },
  { first: 'أحمد', last: 'سعيد', phone: '01001234502', city: 'الجيزة', address: '٨ شارع الهرم، فيصل', source: 'WHATSAPP' },
  { first: 'سارة', last: 'محمود', phone: '01001234503', city: 'الإسكندرية', address: '٢١ شارع سعد زغلول، محرم بك', source: 'INSTAGRAM' },
  { first: 'محمد', last: 'مصطفى', phone: '01001234504', city: 'المنصورة', address: '٥ شارع الجمهورية، المنصورة', source: 'WEBSITE' },
  { first: 'نور الهدى', last: 'علي', phone: '01001234505', city: 'القاهرة', address: '٣٠ شارع عباس العقاد، مدينة نصر', source: 'TIKTOK' },
  { first: 'ياسمين', last: 'خالد', phone: '01001234506', city: 'طنطا', address: '١٥ شارع البحر، طنطا', source: 'INSTAGRAM' },
  { first: 'هبة', last: 'علي', phone: '01001234507', city: 'القاهرة', address: '٧ شارع النيل، المعادي', source: 'WHATSAPP' },
  { first: 'كريم', last: 'حسن', phone: '01001234508', city: 'بورسعيد', address: '٤ شارع فلسطين، بورسعيد', source: 'FACEBOOK' },
  { first: 'دينا', last: 'إبراهيم', phone: '01001234509', city: 'الجيزة', address: '٢٢ شارع فيصل، الجيزة', source: 'WEBSITE' },
  { first: 'عمرو', last: 'عبد الله', phone: '01001234510', city: 'أسيوط', address: '٩ شارع الجمهورية، أسيوط', source: 'WHATSAPP' },
  { first: 'رنا', last: 'طارق', phone: '01001234511', city: 'القاهرة', address: '١١ شارع التحرير، الدقي', source: 'INSTAGRAM' },
  { first: 'شريف', last: 'فؤاد', phone: '01001234512', city: 'السويس', address: '٦ شارع الجيش، السويس', source: 'FACEBOOK' },
  { first: 'مي', last: 'وليد', phone: '01001234513', city: 'القاهرة', address: '١٨ شارع الميرغني، مصر الجديدة', source: 'TIKTOK' },
  { first: 'حسام', last: 'الدين', phone: '01001234514', city: 'الجيزة', address: '٢٥ شارع الملك فيصل، الجيزة', source: 'WEBSITE' },
  { first: 'إيمان', last: 'صلاح', phone: '01001234515', city: 'المنصورة', address: '١٤ شارع المديرية، المنصورة', source: 'WHATSAPP' },
  { first: 'طارق', last: 'يوسف', phone: '01001234516', city: 'الإسكندرية', address: '٣ شارع النبي دانيال، الإسكندرية', source: 'FACEBOOK' },
  { first: 'بسنت', last: 'عادل', phone: '01001234517', city: 'القاهرة', address: '٢٠ شارع الثورة، مصر الجديدة', source: 'INSTAGRAM' },
  { first: 'زياد', last: 'ناصر', phone: '01001234518', city: 'طنطا', address: '١٠ شارع أحمد ماهر، طنطا', source: 'WEBSITE' },
  { first: 'فاطمة', last: 'الزهراء', phone: '01001234519', city: 'القاهرة', address: '٥ شارع الأزهر، القاهرة', source: 'REFERRAL' },
  { first: 'مروة', last: 'أشرف', phone: '01001234520', city: 'الجيزة', address: '١٦ شارع جامعة الدول، المهندسين', source: 'WHATSAPP' },
  { first: 'علياء', last: 'سمير', phone: '01001234521', city: 'بورسعيد', address: '٢ شارع الجمهورية، بورسعيد', source: 'TIKTOK' },
  { first: 'عمر', last: 'خالد', phone: '01001234522', city: 'أسيوط', address: '١١ شارع النيل، أسيوط', source: 'FACEBOOK' },
  { first: 'سلمى', last: 'مجدي', phone: '01001234523', city: 'القاهرة', address: '٩ شارع مصطفى النحاس، مدينة نصر', source: 'INSTAGRAM' },
  { first: 'إنجي', last: 'رأفت', phone: '01001234524', city: 'الإسكندرية', address: '٢٧ شارع بورسعيد، الإسكندرية', source: 'WEBSITE' },
];

const COUPONS = [
  { code: 'WELCOME10', name: 'خصم ترحيبي ١٠٪', type: 'PERCENTAGE', value: 10, minOrderAmount: 500, maxDiscountAmount: 200, usageLimit: 500 },
  { code: 'SOFY150', name: 'خصم ١٥٠ جنيه', type: 'FIXED_AMOUNT', value: 150, minOrderAmount: 1000, maxDiscountAmount: 150, usageLimit: 200 },
  { code: 'FREESHIP', name: 'شحن مجاني', type: 'FREE_SHIPPING', value: 0, minOrderAmount: 750, maxDiscountAmount: null, usageLimit: 1000 },
  { code: 'VIP20', name: 'خصم عملاء VIP', type: 'PERCENTAGE', value: 20, minOrderAmount: 1500, maxDiscountAmount: 400, usageLimit: 100 },
];

const SUPPLIERS = [
  { name: 'مصنع النور للنسيج', contactPerson: 'م. هاني عبد العال', phone: '01004567891', city: 'المحلة الكبرى', taxNumber: '542367891', paymentTerms: '30 يوم', openingBalance: 0 },
  { name: 'شركة الأصيل للأحذية', contactPerson: 'أ. محمد الأصيل', phone: '01004567892', city: 'القاهرة', taxNumber: '542367892', paymentTerms: '15 يوم', openingBalance: 12500 },
  { name: 'بيت العطور الشرقية', contactPerson: 'أ. سامح فؤاد', phone: '01004567893', city: 'الإسكندرية', taxNumber: '542367893', paymentTerms: '45 يوم', openingBalance: 0 },
  { name: 'مؤسسة دلتا للمستلزمات المنزلية', contactPerson: 'أ. مروان الدلتا', phone: '01004567894', city: 'طنطا', taxNumber: '542367894', paymentTerms: '30 يوم', openingBalance: 6400 },
];

const DEPARTMENTS = [
  { code: 'SLS', name: 'المبيعات', nameEn: 'Sales' },
  { code: 'MKT', name: 'التسويق', nameEn: 'Marketing' },
  { code: 'INV', name: 'المخزون', nameEn: 'Inventory' },
  { code: 'CS', name: 'خدمة العملاء', nameEn: 'Customer Service' },
  { code: 'ACC', name: 'المحاسبة', nameEn: 'Accounting' },
];

const POSITIONS = [
  { code: 'SLS-MGR', title: 'مدير مبيعات', dept: 'SLS', level: 5, minSalary: 20000, maxSalary: 30000 },
  { code: 'SLS-REP', title: 'مندوب مبيعات', dept: 'SLS', level: 2, minSalary: 7000, maxSalary: 12000 },
  { code: 'MKT-SPEC', title: 'أخصائي تسويق رقمي', dept: 'MKT', level: 3, minSalary: 9000, maxSalary: 15000 },
  { code: 'INV-KEEP', title: 'أمين مخزن', dept: 'INV', level: 2, minSalary: 6000, maxSalary: 9000 },
  { code: 'CS-REP', title: 'ممثل خدمة عملاء', dept: 'CS', level: 2, minSalary: 6000, maxSalary: 9000 },
  { code: 'ACC-ACC', title: 'محاسب', dept: 'ACC', level: 3, minSalary: 9000, maxSalary: 14000 },
];

const EMPLOYEES = [
  { number: 'SOF-EMP-001', first: 'سفيان', last: 'أحمد', dept: 'SLS', pos: 'SLS-MGR', role: 'OWNER', hireDaysAgo: 1080, salary: 25000, email: 'sofy@gmail.com', phone: '01001234567' },
  { number: 'SOF-EMP-002', first: 'منى', last: 'عبد الرحمن', dept: 'MKT', pos: 'MKT-SPEC', role: 'MANAGER', hireDaysAgo: 980, salary: 12000, email: 'mona@sofy-style.com', phone: '01004561201' },
  { number: 'SOF-EMP-003', first: 'أحمد', last: 'سعيد', dept: 'INV', pos: 'INV-KEEP', role: 'AGENT', hireDaysAgo: 860, salary: 8000, email: 'ahmed@sofy-style.com', phone: '01004561202' },
  { number: 'SOF-EMP-004', first: 'سارة', last: 'محمود', dept: 'CS', pos: 'CS-REP', role: 'AGENT', hireDaysAgo: 700, salary: 7500, email: 'sara@sofy-style.com', phone: '01004561203' },
  { number: 'SOF-EMP-005', first: 'كريم', last: 'حسن', dept: 'ACC', pos: 'ACC-ACC', role: 'MANAGER', hireDaysAgo: 620, salary: 11000, email: 'karim@sofy-style.com', phone: '01004561204' },
  { number: 'SOF-EMP-006', first: 'ياسمين', last: 'خالد', dept: 'SLS', pos: 'SLS-REP', role: 'AGENT', hireDaysAgo: 520, salary: 9000, email: 'yasmin@sofy-style.com', phone: '01004561205' },
];

const PRODUCT_REVIEWS = [
  { sku: 'SOF-ABY-001', customerName: 'منى عبد الرحمن', rating: 5, title: 'خامة ممتازة وتطريز راقي', comment: 'القماش ناعم ومريح جدًا في اللبس والمقاس مضبوط، وصلت في خلال يومين.' },
  { sku: 'SOF-ABY-002', customerName: 'سارة محمود', rating: 5, title: 'تحفة للمناسبات', comment: 'الساتان شكله فخم جدًا على الطبيعة وتفاصيل التطريز نظيفة.' },
  { sku: 'SOF-PRF-001', customerName: 'نور الهدى علي', rating: 5, title: 'ثبات عالي جدًا', comment: 'ريحته شرقية فخمة وثابت على الملابس لأكثر من يوم.' },
  { sku: 'SOF-BAG-001', customerName: 'ياسمين خالد', rating: 4, title: 'عملية وأنيقة', comment: 'حجمها مناسب للشغل والخروجات والجلد ممتاز.' },
  { sku: 'SOF-SHO-003', customerName: 'رنا طارق', rating: 5, title: 'مريح للمشي الطويل', comment: 'خفيف جدًا على الرجل ومقاسه مظبوط.' },
  { sku: 'SOF-SKN-001', customerName: 'هبة علي', rating: 5, title: 'نتيجة سريعة ونضارة واضحة', comment: 'أول أسبوعين استخدام وفرق في نضارة البشرة.' },
  { sku: 'SOF-HOM-002', customerName: 'مي وليد', rating: 5, title: 'ريحتها هادية وفواحة', comment: 'بتدي جو دافي في البيت وبتقعد فترة طويلة.' },
  { sku: 'SOF-HOM-004', customerName: 'فاطمة الزهراء', rating: 4, title: 'بخور ممتاز', comment: 'رائحة عود أصيلة وثبات كويس جدًا.' },
];

const TASKS = [
  { title: 'تجهيز حملة عرض رمضان', description: 'تجهيز تصاميم وإعلانات حملة رمضان على إنستجرام وفيسبوك.', status: 'IN_PROGRESS', priority: 'HIGH' },
  { title: 'مراجعة مخزون العبايات', description: 'جرد مخزون العبايات وتحديث الكميات قبل الحملة الجديدة.', status: 'PENDING', priority: 'HIGH' },
  { title: 'تحديث أسعار الشحن', description: 'مراجعة أسعار شركات الشحن وتحديث شرائح المحافظات.', status: 'COMPLETED', priority: 'MEDIUM' },
  { title: 'متابعة تقييمات العملاء', description: 'الرد على تقييمات العملاء الأخيرة ومعالجة الملاحظات.', status: 'PENDING', priority: 'MEDIUM' },
  { title: 'تصوير المنتجات الجديدة', description: 'جلسة تصوير لمجموعة العبايات والعطور الجديدة.', status: 'IN_PROGRESS', priority: 'HIGH' },
  { title: 'إقفال حسابات الشهر', description: 'تسوية الخزينة والموردين وإقفال حسابات الشهر الحالي.', status: 'PENDING', priority: 'URGENT' },
];

const FAQS = [
  { question: 'إيه مدة الشحن؟', answer: 'الشحن داخل القاهرة والجيزة من ٢ إلى ٣ أيام عمل، وباقي المحافظات من ٣ إلى ٥ أيام عمل.' },
  { question: 'ينفع أستبدل المقاس؟', answer: 'أيوه، تقدر تستبدل المقاس خلال ١٤ يوم من الاستلام بشرط عدم استخدام المنتج وبقاء التاج.' },
  { question: 'بتقبلوا الدفع عند الاستلام؟', answer: 'أيوه، الدفع عند الاستلام متاح لكل المحافظات، وكمان تقدر تدفع أونلاين بالفيزا أو إنستاباي.' },
  { question: 'إزاي أعرف المقاس المناسب؟', answer: 'كل صفحة منتج فيها جدول مقاسات تفصيلي، وفريق خدمة العملاء جاهز يساعدك على واتساب.' },
];

const POLICIES = [
  { title: 'سياسة الاستبدال والاسترجاع', category: 'RETURN', content: 'يحق للعميل استبدال أو استرجاع المنتج خلال ١٤ يومًا من الاستلام بشرط عدم الاستخدام وسلامة التاج، مع تحمل تكلفة الشحن في حالة الاسترجاع غير الناتج عن عيب بالمنتج.' },
  { title: 'سياسة الشحن والتوصيل', category: 'SHIPPING', content: 'يتم تجهيز الطلبات خلال ٢٤ ساعة من التأكيد. مدة التوصيل من ٢ إلى ٥ أيام عمل حسب المحافظة. الشحن مجاني للطلبات التي تتجاوز ١٠٠٠ جنيه.' },
  { title: 'سياسة الخصوصية', category: 'PRIVACY', content: 'نحافظ على سرية بيانات العملاء ونستخدمها فقط لتنفيذ الطلبات وتحسين الخدمة، ولا يتم مشاركتها مع أي طرف ثالث دون موافقة العميل.' },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function ensureCompany() {
  let company = await prisma.company.findUnique({ where: { email: EMAIL } });
  if (!company) {
    company = await prisma.company.create({
      data: {
        name: 'سوفي',
        slug: COMPANY_SLUG,
        email: EMAIL,
        currency: COMPANY_PROFILE.currency,
        timezone: COMPANY_PROFILE.timezone,
        isActive: true,
        sidebarLayout: 'three-tier',
      },
    });
    ok('company created', company.id);
  }

  let existingSettings = {};
  try {
    existingSettings = company.settings ? JSON.parse(company.settings) : {};
  } catch {
    existingSettings = {};
  }

  const specialty = await prisma.businessSpecialty.findFirst({
    where: { slug: { in: ['ecommerce-retail', 'fashion', 'retail'] } },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, slug: true },
  });

  company = await prisma.company.update({
    where: { id: company.id },
    data: {
      website: COMPANY_PROFILE.website,
      phone: COMPANY_PROFILE.phone,
      address: COMPANY_PROFILE.address,
      currency: COMPANY_PROFILE.currency,
      timezone: COMPANY_PROFILE.timezone,
      isActive: true,
      trialModeEnabled: false,
      trialEndsAt: null,
      ...(specialty ? { businessSpecialtyId: specialty.id } : {}),
      settings: JSON.stringify({ ...existingSettings, ...COMPANY_SETTINGS }),
    },
  });
  ok('company profile updated', `${company.id} | ${company.name}${specialty ? ` | specialty=${specialty.slug}` : ''}`);

  await prisma.platformSubscription.upsert({
    where: { companyId: company.id },
    update: {
      monthlyFee: 0,
      status: 'ACTIVE',
      billingDay: 1,
      nextBillingDate: FUTURE,
      trialEndDate: null,
      failedAttempts: 0,
    },
    create: {
      companyId: company.id,
      monthlyFee: 0,
      status: 'ACTIVE',
      billingDay: 1,
      nextBillingDate: FUTURE,
    },
  });
  ok('platform subscription -> ACTIVE until', FUTURE.toISOString().slice(0, 10));

  let wallet = await prisma.companyWallet.findUnique({ where: { companyId: company.id } });
  if (!wallet) {
    wallet = await prisma.companyWallet.create({
      data: {
        companyId: company.id,
        balance: 50000,
        availableForRemittance: 18500,
        upcomingRemittance: 6400,
        currency: 'EGP',
        totalDeposited: 50000,
        totalSpent: 0,
      },
    });
    await prisma.transaction.create({
      data: {
        walletId: wallet.id,
        amount: 50000,
        type: 'DEPOSIT',
        status: 'COMPLETED',
        description: 'رصيد تشغيلي مبدئي لحساب شركة سوفي',
        referenceId: 'SOF-WALLET-INIT',
      },
    });
    ok('company wallet initialized -> 50,000 EGP');
  } else if (Number(wallet.balance) < 5000) {
    const topUp = 50000 - Number(wallet.balance);
    wallet = await prisma.companyWallet.update({
      where: { id: wallet.id },
      data: {
        balance: { increment: topUp },
        totalDeposited: { increment: topUp },
      },
    });
    await prisma.transaction.create({
      data: {
        walletId: wallet.id,
        amount: topUp,
        type: 'DEPOSIT',
        status: 'COMPLETED',
        description: 'تغذية رصيد محفظة شركة سوفي للاختبارات',
        referenceId: `SOF-WALLET-TOPUP-${Date.now()}`,
      },
    });
    ok('company wallet topped up -> 50,000 EGP');
  }

  return company;
}

async function ensureOwner(company) {
  const hash = await bcrypt.hash(PASSWORD, 12);
  let user = await prisma.user.findUnique({ where: { email: EMAIL } });

  if (user) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        password: hash,
        firstName: user.firstName || 'سفيان',
        lastName: user.lastName || 'أحمد',
        role: 'OWNER',
        companyId: company.id,
        isActive: true,
        isEmailVerified: true,
        emailVerifiedAt: user.emailVerifiedAt || NOW,
        employeeNumber: user.employeeNumber || 'SOF-EMP-001',
        timezone: 'Africa/Cairo',
      },
    });
    ok('owner user updated', user.id);
  } else {
    user = await prisma.user.create({
      data: {
        email: EMAIL,
        password: hash,
        firstName: 'سفيان',
        lastName: 'أحمد',
        role: 'OWNER',
        companyId: company.id,
        isActive: true,
        isEmailVerified: true,
        emailVerifiedAt: NOW,
        employeeNumber: 'SOF-EMP-001',
        timezone: 'Africa/Cairo',
      },
    });
    ok('owner user created', user.id);
  }

  await prisma.userCompany.upsert({
    where: { userId_companyId: { userId: user.id, companyId: company.id } },
    update: { role: 'OWNER', isActive: true, isDefault: true },
    create: { userId: user.id, companyId: company.id, role: 'OWNER', isActive: true, isDefault: true },
  });
  ok('user-company link -> OWNER');

  return user;
}

async function installAllApps(company) {
  const apps = await prisma.marketplaceApp.findMany({
    where: { isActive: true },
    select: { id: true, slug: true, name: true, pricingModel: true },
    orderBy: { name: 'asc' },
  });
  ok('active marketplace apps found', apps.length);

  const existingApps = await prisma.companyApp.findMany({
    where: { companyId: company.id },
    select: { appId: true, settings: true },
  });
  const existingMap = new Map(existingApps.map((row) => [row.appId, row.settings]));

  for (const app of apps) {
    const mergedSettings = buildInstalledMarketplaceAppSettings(
      app.slug,
      existingMap.get(app.id),
      {
        general: { enabled: true },
        billing: { cycle: 'yearly', pricingModel: app.pricingModel },
        installedBy: 'sofy-test-account-seed',
        testAccount: true,
        bypassExpiry: true,
      }
    );
    await prisma.companyApp.upsert({
      where: { companyId_appId: { companyId: company.id, appId: app.id } },
      update: {
        status: 'ACTIVE',
        activePricingModel: app.pricingModel,
        trialEndsAt: null,
        validUntil: FUTURE,
        nextBillingAt: FUTURE,
        installedInTrial: false,
        settings: mergedSettings,
      },
      create: {
        companyId: company.id,
        appId: app.id,
        status: 'ACTIVE',
        activePricingModel: app.pricingModel,
        validUntil: FUTURE,
        nextBillingAt: FUTURE,
        installedInTrial: false,
        settings: mergedSettings,
      },
    });
  }
  ok('company apps installed/refreshed', apps.length);
  return apps;
}

async function seedCatalog(company) {
  const categoryIds = {};
  for (const cat of CATEGORIES) {
    let category = await prisma.category.findFirst({
      where: { companyId: company.id, slug: cat.slug },
      select: { id: true },
    });
    if (!category) {
      category = await prisma.category.create({
        data: {
          companyId: company.id,
          name: cat.name,
          nameEn: cat.nameEn,
          slug: cat.slug,
          image: cat.image,
          isActive: true,
        },
      });
    }
    categoryIds[cat.slug] = category.id;
  }
  ok('categories ready', CATEGORIES.length);

  const productBySku = {};
  for (const product of PRODUCTS) {
    const slug = product.sku.toLowerCase();
    const imgUrl = PRODUCT_IMAGES[product.sku] || null;
    const imagesJson = imgUrl ? JSON.stringify([imgUrl]) : null;
    const saved = await prisma.product.upsert({
      where: { companyId_sku: { companyId: company.id, sku: product.sku } },
      update: {
        name: product.name,
        nameEn: product.nameEn,
        description: product.desc,
        price: product.price,
        comparePrice: product.comparePrice,
        cost: product.cost,
        stock: product.stock,
        categoryId: categoryIds[product.cat] || null,
        isActive: true,
        isFeatured: product.stock > 30,
        slug,
        mainImage: imgUrl,
        images: imagesJson,
      },
      create: {
        companyId: company.id,
        name: product.name,
        nameEn: product.nameEn,
        description: product.desc,
        sku: product.sku,
        price: product.price,
        comparePrice: product.comparePrice,
        cost: product.cost,
        stock: product.stock,
        categoryId: categoryIds[product.cat] || null,
        isActive: true,
        isFeatured: product.stock > 30,
        slug,
        mainImage: imgUrl,
        images: imagesJson,
      },
    });
    productBySku[product.sku] = saved;
  }
  ok('products ready', PRODUCTS.length);

  // Variants for apparel, shoes, and bags so product pages & quick-view look complete.
  const variantDefs = [
    ...['SOF-ABY-001', 'SOF-ABY-002', 'SOF-ABY-003', 'SOF-ABY-004', 'SOF-DRS-001'].map((sku) => ({
      sku,
      type: 'size',
      options: ['M', 'L', 'XL'],
    })),
    ...['SOF-SHO-001', 'SOF-SHO-002', 'SOF-SHO-003'].map((sku) => ({
      sku,
      type: 'size',
      options: ['38', '39', '40'],
    })),
    ...['SOF-BAG-001', 'SOF-BAG-002'].map((sku) => ({
      sku,
      type: 'color',
      options: ['أسود', 'بيج', 'جملي'],
    })),
  ];
  let variantCount = 0;
  for (const def of variantDefs) {
    const prod = productBySku[def.sku];
    if (!prod) continue;
    const perOptionStock = Math.max(5, Math.floor(prod.stock / def.options.length));
    for (let idx = 0; idx < def.options.length; idx += 1) {
      const opt = def.options[idx];
      const vSku = `${def.sku}-${idx + 1}`;
      await prisma.productVariant.upsert({
        where: { productId_sku: { productId: prod.id, sku: vSku } },
        update: {
          name: opt,
          type: def.type,
          price: prod.price,
          comparePrice: prod.comparePrice,
          cost: prod.cost,
          stock: perOptionStock,
          isActive: true,
          sortOrder: idx,
        },
        create: {
          productId: prod.id,
          name: opt,
          type: def.type,
          sku: vSku,
          price: prod.price,
          comparePrice: prod.comparePrice,
          cost: prod.cost,
          stock: perOptionStock,
          isActive: true,
          sortOrder: idx,
        },
      });
      variantCount += 1;
    }
  }
  ok('product variants ready', variantCount);

  for (const rev of PRODUCT_REVIEWS) {
    const prod = productBySku[rev.sku];
    if (!prod) continue;
    const existing = await prisma.productReview.findFirst({
      where: { companyId: company.id, productId: prod.id, customerName: rev.customerName },
      select: { id: true },
    });
    if (!existing) {
      await prisma.productReview.create({
        data: {
          companyId: company.id,
          productId: prod.id,
          customerName: rev.customerName,
          rating: rev.rating,
          title: rev.title,
          comment: rev.comment,
          isVerified: true,
          isApproved: true,
          helpfulCount: 3 + (rev.rating % 4),
        },
      });
    }
  }
  ok('product reviews ready', PRODUCT_REVIEWS.length);

  return { categoryIds, productBySku };
}

async function seedCustomers(company) {
  const customers = [];
  for (let i = 0; i < CUSTOMERS.length; i += 1) {
    const c = CUSTOMERS[i];
    const phoneNormalized = digits(c.phone);
    let customer = await prisma.customer.findFirst({
      where: { companyId: company.id, phoneNormalized },
    });
    if (!customer) {
      customer = await prisma.customer.create({
        data: {
          companyId: company.id,
          firstName: c.first,
          lastName: c.last,
          phone: c.phone,
          phoneNormalized,
          email: `${c.first.replace(/\s+/g, '')}.${c.last.replace(/\s+/g, '')}${i + 1}@gmail.com`,
          status: i < 18 ? 'ACTIVE' : 'LEAD',
          leadStage: i < 18 ? 'CONVERTED' : 'INTERESTED',
          leadPriority: i % 7 === 0 ? 'HOT' : i % 3 === 0 ? 'COLD' : 'WARM',
          leadSource: c.source,
          tags: i < 18 ? 'عميل متكرر' : 'عميل جديد',
          createdAt: atDaysAgo(180 - i * 5, 11),
          firstContactAt: atDaysAgo(180 - i * 5, 11),
          nextFollowUpDate: i >= 18 ? new Date(NOW.getTime() + (i - 17) * DAY) : null,
        },
      });
    }
    customers.push({ ...customer, _city: c.city, _address: c.address, _source: c.source });
  }
  ok('customers ready', customers.length);
  return customers;
}

async function seedOrders(company, customers, ownerUser) {
  const products = await prisma.product.findMany({
    where: { companyId: company.id },
    orderBy: { sku: 'asc' },
  });
  if (!products.length) throw new Error('No products found to seed orders');

  const statuses = [
    'DELIVERED', 'DELIVERED', 'SHIPPED', 'PROCESSING', 'CONFIRMED', 'PENDING',
    'DELIVERED', 'DELIVERED', 'SHIPPED', 'CANCELLED', 'DELIVERED', 'PROCESSING',
    'DELIVERED', 'RETURNED', 'DELIVERED', 'READY_TO_SHIP',
  ];
  const paymentMethods = ['CASH', 'CASH', 'CASH', 'INSTAPAY', 'VODAFONE_CASH', 'CREDIT_CARD'];
  const governorates = ['القاهرة', 'الجيزة', 'الإسكندرية', 'الدقهلية', 'الغربية', 'أسيوط', 'بورسعيد', 'السويس'];

  let created = 0;
  for (let i = 0; i < 56; i += 1) {
    const orderNumber = `SOF-${String(1001 + i).padStart(4, '0')}`;
    const existing = await prisma.order.findUnique({
      where: { companyId_orderNumber: { companyId: company.id, orderNumber } },
      select: { id: true },
    });
    if (existing) continue;

    const customer = customers[i % customers.length];
    const itemCount = 1 + (i % 3);
    const picked = [];
    for (let j = 0; j < itemCount; j += 1) {
      picked.push(products[(i * 3 + j * 5) % products.length]);
    }

    const subtotal = money(picked.reduce((sum, p) => {
      const qty = 1 + ((i + p.sku.length) % 2);
      return sum + Number(p.price) * qty;
    }, 0));
    const shipping = subtotal >= 1000 ? 0 : 50;
    const discount = i % 9 === 0 ? money(Math.min(200, subtotal * 0.1)) : 0;
    const total = money(subtotal + shipping - discount);
    const status = statuses[i % statuses.length];
    const paymentStatus = status === 'DELIVERED'
      ? 'COMPLETED'
      : status === 'CANCELLED' || status === 'RETURNED'
        ? 'REFUNDED'
        : i % 5 === 0
          ? 'PARTIALLY_PAID'
          : 'PENDING';
    const createdAt = atDaysAgo(80 - i, 9 + (i % 9));

    const order = await prisma.order.create({
      data: {
        companyId: company.id,
        orderNumber,
        customerId: customer.id,
        status,
        paymentStatus,
        paymentMethod: paymentMethods[i % paymentMethods.length],
        subtotal,
        shipping,
        discount,
        tax: 0,
        total,
        currency: 'EGP',
        customerName: `${customer.firstName} ${customer.lastName}`,
        customerPhone: customer.phone,
        customerEmail: customer.email,
        city: customer._city,
        governorate: governorates[i % governorates.length],
        customerAddress: customer._address,
        shippingAddress: customer._address,
        notes: i % 6 === 0 ? 'الرجاء التواصل قبل التوصيل.' : null,
        sourceType: 'manual',
        createdBy: ownerUser.id,
        createdByName: `${ownerUser.firstName} ${ownerUser.lastName}`,
        createdAt,
        updatedAt: createdAt,
        deliveredAt: status === 'DELIVERED' ? new Date(createdAt.getTime() + 3 * DAY) : null,
      },
    });

    for (let j = 0; j < picked.length; j += 1) {
      const p = picked[j];
      const qty = 1 + ((i + j) % 2);
      await prisma.orderItem.create({
        data: {
          orderId: order.id,
          productId: p.id,
          quantity: qty,
          price: p.price,
          total: money(Number(p.price) * qty),
          productName: p.name,
          productSku: p.sku,
          productImage: p.mainImage,
        },
      });
    }

    created += 1;
  }
  ok('orders created', created);

  // Refresh customer order stats so the CRM looks lived-in.
  for (const customer of customers) {
    const totalOrders = await prisma.order.count({ where: { companyId: company.id, customerId: customer.id } });
    const delivered = await prisma.order.count({
      where: { companyId: company.id, customerId: customer.id, status: 'DELIVERED' },
    });
    const rate = totalOrders ? Math.round((delivered / totalOrders) * 100) : 0;
    await prisma.customer.update({
      where: { id: customer.id },
      data: {
        totalOrdersCount: totalOrders,
        totalDelivered: delivered,
        deliveryRate: rate,
        successScore: Math.min(100, rate + (totalOrders >= 3 ? 10 : 0)),
        customerRating: rate >= 85 ? 'EXCELLENT' : rate >= 65 ? 'GOOD' : totalOrders ? 'AVERAGE' : 'UNKNOWN',
        status: totalOrders ? 'ACTIVE' : customer.status,
        leadStage: totalOrders ? 'CONVERTED' : customer.leadStage,
      },
    });
  }
  ok('customer order stats refreshed');
}

async function seedMarketing(company) {
  for (const coupon of COUPONS) {
    await prisma.coupon.upsert({
      where: { companyId_code: { companyId: company.id, code: coupon.code } },
      update: {
        name: coupon.name,
        type: coupon.type,
        value: coupon.value,
        minOrderAmount: coupon.minOrderAmount,
        maxDiscountAmount: coupon.maxDiscountAmount,
        usageLimit: coupon.usageLimit,
        validFrom: atDaysAgo(30, 0),
        validTo: new Date(NOW.getTime() + 365 * DAY),
        isActive: true,
      },
      create: {
        companyId: company.id,
        code: coupon.code,
        name: coupon.name,
        description: `كوبون ${coupon.name} — حساب الاختبار الرسمي`,
        type: coupon.type,
        value: coupon.value,
        minOrderAmount: coupon.minOrderAmount,
        maxDiscountAmount: coupon.maxDiscountAmount,
        usageLimit: coupon.usageLimit,
        validFrom: atDaysAgo(30, 0),
        validTo: new Date(NOW.getTime() + 365 * DAY),
        isActive: true,
      },
    });
  }
  ok('coupons ready', COUPONS.length);
}

async function seedOperations(company, ownerUser) {
  // Warehouse
  let warehouse = await prisma.warehouse.findFirst({ where: { companyId: company.id, name: 'المخزن الرئيسي' } });
  if (!warehouse) {
    warehouse = await prisma.warehouse.create({
      data: {
        companyId: company.id,
        name: 'المخزن الرئيسي',
        location: 'المنطقة الصناعية — العبور، القاهرة',
        type: 'main',
        capacity: 5000,
        isActive: true,
      },
    });
  }
  ok('warehouse ready', warehouse.id);

  // Stock per product in the main warehouse (makes the inventory app useful).
  const stockProducts = await prisma.product.findMany({
    where: { companyId: company.id },
    select: { id: true, stock: true, cost: true, sku: true },
  });
  for (const product of stockProducts) {
    const existing = await prisma.inventory.findFirst({
      where: { productId: product.id, warehouseId: warehouse.id },
      select: { id: true },
    });
    const data = {
      quantity: product.stock,
      reserved: 0,
      available: product.stock,
      minStock: 5,
      reorderPoint: 10,
      reorderQuantity: 20,
      cost: product.cost,
    };
    if (existing) {
      await prisma.inventory.update({ where: { id: existing.id }, data });
    } else {
      await prisma.inventory.create({ data: { productId: product.id, warehouseId: warehouse.id, ...data } });
    }
  }
  ok('warehouse stock ready', stockProducts.length);

  // Suppliers
  for (const supplier of SUPPLIERS) {
    const phoneNormalized = digits(supplier.phone);
    const existing = await prisma.supplier.findFirst({ where: { companyId: company.id, phoneNormalized } });
    if (!existing) {
      await prisma.supplier.create({
        data: {
          companyId: company.id,
          name: supplier.name,
          contactPerson: supplier.contactPerson,
          phone: supplier.phone,
          phoneNormalized,
          city: supplier.city,
          country: 'Egypt',
          taxNumber: supplier.taxNumber,
          paymentTerms: supplier.paymentTerms,
          openingBalance: supplier.openingBalance,
          currentBalance: supplier.openingBalance,
          rating: 4,
          isActive: true,
        },
      });
    }
  }
  ok('suppliers ready', SUPPLIERS.length);

  // Departments
  const deptIds = {};
  for (const dept of DEPARTMENTS) {
    const row = await prisma.department.upsert({
      where: { companyId_code: { companyId: company.id, code: dept.code } },
      update: { name: dept.name, nameEn: dept.nameEn, isActive: true },
      create: { companyId: company.id, code: dept.code, name: dept.name, nameEn: dept.nameEn, isActive: true },
    });
    deptIds[dept.code] = row.id;
  }
  ok('departments ready', DEPARTMENTS.length);

  // Positions
  const posIds = {};
  for (const pos of POSITIONS) {
    const row = await prisma.position.upsert({
      where: { companyId_code: { companyId: company.id, code: pos.code } },
      update: {
        title: pos.title,
        departmentId: deptIds[pos.dept] || null,
        level: pos.level,
        minSalary: pos.minSalary,
        maxSalary: pos.maxSalary,
        isActive: true,
      },
      create: {
        companyId: company.id,
        code: pos.code,
        title: pos.title,
        departmentId: deptIds[pos.dept] || null,
        level: pos.level,
        minSalary: pos.minSalary,
        maxSalary: pos.maxSalary,
        isActive: true,
      },
    });
    posIds[pos.code] = row.id;
  }
  ok('positions ready', POSITIONS.length);

  // Employees + User accounts so both /hr and /hr/employees show the full team.
  const staffHash = await bcrypt.hash(PASSWORD, 12);
  const existingOwnerEmp = await prisma.employee.findUnique({ where: { userId: ownerUser.id } });
  const employeeRecords = [];

  for (const emp of EMPLOYEES) {
    const hireDate = atDaysAgo(emp.hireDaysAgo, 9);
    const isOwner = emp.email === EMAIL;
    let staffUser = ownerUser;

    if (!isOwner) {
      staffUser = await prisma.user.upsert({
        where: { email: emp.email },
        update: {
          firstName: emp.first,
          lastName: emp.last,
          phone: emp.phone,
          role: emp.role,
          companyId: company.id,
          isActive: true,
          isEmailVerified: true,
          employeeNumber: emp.number,
          departmentId: deptIds[emp.dept] || null,
          positionId: posIds[emp.pos] || null,
          hireDate,
          baseSalary: emp.salary,
          contractType: 'FULL_TIME',
          timezone: 'Africa/Cairo',
        },
        create: {
          email: emp.email,
          password: staffHash,
          firstName: emp.first,
          lastName: emp.last,
          phone: emp.phone,
          role: emp.role,
          companyId: company.id,
          isActive: true,
          isEmailVerified: true,
          emailVerifiedAt: NOW,
          employeeNumber: emp.number,
          departmentId: deptIds[emp.dept] || null,
          positionId: posIds[emp.pos] || null,
          hireDate,
          baseSalary: emp.salary,
          contractType: 'FULL_TIME',
          timezone: 'Africa/Cairo',
        },
      });
      await prisma.userCompany.upsert({
        where: { userId_companyId: { userId: staffUser.id, companyId: company.id } },
        update: { role: emp.role, isActive: true, isDefault: true },
        create: { userId: staffUser.id, companyId: company.id, role: emp.role, isActive: true, isDefault: true },
      });
    } else {
      staffUser = await prisma.user.update({
        where: { id: ownerUser.id },
        data: {
          employeeNumber: existingOwnerEmp?.employeeNumber || emp.number,
          departmentId: deptIds[emp.dept] || null,
          positionId: posIds[emp.pos] || null,
          hireDate,
          baseSalary: emp.salary,
          contractType: 'FULL_TIME',
        },
      });
    }

    let empRow = null;
    if (isOwner && existingOwnerEmp) {
      empRow = await prisma.employee.update({
        where: { id: existingOwnerEmp.id },
        data: {
          firstName: emp.first,
          lastName: emp.last,
          email: emp.email,
          phone: emp.phone,
          mobile: emp.phone,
          departmentId: deptIds[emp.dept] || null,
          positionId: posIds[emp.pos] || null,
          baseSalary: emp.salary,
          hireDate,
          status: 'ACTIVE',
        },
      });
      if (existingOwnerEmp.employeeNumber !== emp.number) {
        await prisma.employee.deleteMany({
          where: { companyId: company.id, employeeNumber: emp.number, userId: null },
        });
      }
    } else {
      const existingByUser = await prisma.employee.findUnique({ where: { userId: staffUser.id } });
      empRow = await prisma.employee.upsert({
        where: { companyId_employeeNumber: { companyId: company.id, employeeNumber: emp.number } },
        update: {
          userId: existingByUser && existingByUser.employeeNumber !== emp.number ? undefined : staffUser.id,
          firstName: emp.first,
          lastName: emp.last,
          email: emp.email,
          phone: emp.phone,
          mobile: emp.phone,
          departmentId: deptIds[emp.dept] || null,
          positionId: posIds[emp.pos] || null,
          baseSalary: emp.salary,
          hireDate,
          status: 'ACTIVE',
        },
        create: {
          companyId: company.id,
          userId: existingByUser ? null : staffUser.id,
          employeeNumber: emp.number,
          firstName: emp.first,
          lastName: emp.last,
          email: emp.email,
          phone: emp.phone,
          mobile: emp.phone,
          departmentId: deptIds[emp.dept] || null,
          positionId: posIds[emp.pos] || null,
          baseSalary: emp.salary,
          currency: 'EGP',
          hireDate,
          contractType: 'FULL_TIME',
          workLocation: 'المقر الرئيسي — مدينة نصر',
          status: 'ACTIVE',
        },
      });
    }
    employeeRecords.push({ emp: empRow, user: staffUser });
  }
  ok('employees + staff users ready', employeeRecords.length);

  // HR Shift + Attendance + Leave Requests
  let shift = await prisma.shift.findFirst({ where: { companyId: company.id, name: 'الشيفت الصباحي' } });
  if (!shift) {
    shift = await prisma.shift.create({
      data: {
        companyId: company.id,
        name: 'الشيفت الصباحي',
        startTime: '09:00',
        endTime: '17:00',
        breakDuration: 60,
        isActive: true,
      },
    });
  }
  const existingAttCount = await prisma.attendance.count({ where: { companyId: company.id } });
  if (existingAttCount < 10) {
    for (let day = 1; day <= 5; day += 1) {
      const dateOnly = atDaysAgo(day, 0);
      const checkIn = new Date(dateOnly);
      checkIn.setHours(9, day % 2 === 0 ? 5 : 18, 0, 0);
      const checkOut = new Date(dateOnly);
      checkOut.setHours(17, 10, 0, 0);
      for (let i = 0; i < employeeRecords.length; i += 1) {
        const { emp, user } = employeeRecords[i];
        const exists = await prisma.attendance.findFirst({
          where: { companyId: company.id, userId: user.id, date: dateOnly },
          select: { id: true },
        });
        if (!exists) {
          await prisma.attendance.create({
            data: {
              companyId: company.id,
              userId: user.id,
              employeeRelId: emp.id,
              date: dateOnly,
              checkIn,
              checkOut,
              workHours: 8,
              lateMinutes: day % 2 === 0 ? 0 : 12,
              status: day % 2 === 0 ? 'PRESENT' : i === 1 ? 'REMOTE' : 'LATE',
              isApproved: true,
              approvedBy: ownerUser.id,
              workMode: i === 1 ? 'REMOTE' : 'OFFICE',
            },
          });
        }
      }
    }
  }
  ok('hr shift + attendance ready');

  const leaveCount = await prisma.leaveRequest.count({ where: { companyId: company.id } });
  if (leaveCount === 0 && employeeRecords.length >= 3) {
    const leaveDefs = [
      { rec: employeeRecords[1], type: 'ANNUAL', daysAgoStart: 12, days: 2, status: 'APPROVED', reason: 'إجازة سنوية عائلية' },
      { rec: employeeRecords[3], type: 'SICK', daysAgoStart: -3, days: 1, status: 'PENDING', reason: 'متابعة طبية' },
    ];
    for (const lv of leaveDefs) {
      const startDate = atDaysAgo(lv.daysAgoStart, 0);
      const endDate = new Date(startDate.getTime() + (lv.days - 1) * DAY);
      await prisma.leaveRequest.create({
        data: {
          companyId: company.id,
          userId: lv.rec.user.id,
          employeeEmployeeLeavesId: lv.rec.emp.id,
          type: lv.type,
          startDate,
          endDate,
          totalDays: lv.days,
          reason: lv.reason,
          status: lv.status,
          approvedBy: lv.status === 'APPROVED' ? ownerUser.id : null,
          approvedAt: lv.status === 'APPROVED' ? NOW : null,
        },
      });
    }
  }
  ok('hr leave requests ready');

  // Tasks
  for (const task of TASKS) {
    const existing = await prisma.task.findFirst({ where: { companyId: company.id, title: task.title } });
    if (!existing) {
      await prisma.task.create({
        data: {
          companyId: company.id,
          title: task.title,
          description: task.description,
          status: task.status,
          priority: task.priority,
          assignedTo: ownerUser.id,
          createdBy: ownerUser.id,
        },
      });
    }
  }
  ok('tasks ready', TASKS.length);
}

async function seedShipping(company) {
  let shippingCo = await prisma.shippingCompany.findFirst({
    where: { companyId: company.id, slug: 'bosta' },
  });
  if (!shippingCo) {
    shippingCo = await prisma.shippingCompany.create({
      data: {
        companyId: company.id,
        name: 'بوسطة',
        slug: 'bosta',
        phone: '15423',
        email: 'shipping@sofy-style.com',
        website: 'https://bosta.co',
        providerKey: 'BOSTA',
        integrationMode: 'MANUAL',
        isActive: true,
      },
    });
  }
  ok('shipping company ready', shippingCo.id);

  const zones = [
    {
      name: 'القاهرة والجيزة',
      governorates: ['القاهرة', 'الجيزة', 'القاهرة الجديدة', '6 أكتوبر', 'الشيخ زايد'],
      price: 50,
      deliveryTime: '1-2 يوم',
      freeShippingThreshold: 1000,
    },
    {
      name: 'الإسكندرية والدلتا',
      governorates: ['الإسكندرية', 'الدقهلية', 'الغربية', 'القليوبية', 'الشرقية', 'المنوفية'],
      price: 65,
      deliveryTime: '2-3 أيام',
      freeShippingThreshold: 1200,
    },
    {
      name: 'باقي المحافظات والصعيد',
      governorates: ['بورسعيد', 'السويس', 'الإسماعيلية', 'أسيوط', 'المنيا', 'سوهاج', 'قنا', 'الأقصر', 'أسوان'],
      price: 85,
      deliveryTime: '3-5 أيام',
      freeShippingThreshold: 1500,
    },
  ];
  for (const z of zones) {
    let zone = await prisma.shippingZone.findFirst({
      where: { companyId: company.id, name: z.name },
      select: { id: true },
    });
    if (!zone) {
      zone = await prisma.shippingZone.create({
        data: {
          companyId: company.id,
          name: z.name,
          governorates: JSON.stringify(z.governorates),
          price: z.price,
          deliveryTime: z.deliveryTime,
          deliveryTimeType: 'custom',
          pricingType: 'flat',
          freeShippingThreshold: z.freeShippingThreshold,
          isActive: true,
        },
      });
    }
    const methodCount = await prisma.shippingMethod.count({ where: { zoneId: zone.id } });
    if (methodCount === 0) {
      await prisma.shippingMethod.create({
        data: {
          zoneId: zone.id,
          type: 'flat_rate',
          title: `شحن عادي - ${z.name}`,
          isEnabled: true,
          sortOrder: 0,
          settings: JSON.stringify({ price: z.price, freeShippingThreshold: z.freeShippingThreshold }),
        },
      });
      await prisma.shippingMethod.create({
        data: {
          zoneId: zone.id,
          type: 'express',
          title: `شحن سريع - ${z.name}`,
          isEnabled: true,
          sortOrder: 1,
          settings: JSON.stringify({ price: z.price + 30 }),
        },
      });
    }
  }
  ok('shipping zones ready', zones.length);
}

async function seedFinance(company, ownerUser) {
  // 1. Treasury Accounts + Capital + Expenses
  const accountSpecs = [
    { name: 'الخزينة النقدية الرئيسية (الكاش)', type: 'CASH', isDefault: true, seedCapital: 50000, desc: 'خزينة النقدية اليومية والمصروفات النثرية' },
    { name: 'الحساب البنكي الرئيسي', type: 'BANK', isDefault: false, seedCapital: 175000, desc: 'الحساب البنكي لشركة سوفي — البنك التجاري الدولي' },
    { name: 'محفظة إلكترونية / InstaPay', type: 'WALLET', isDefault: false, seedCapital: 45000, desc: 'تحصيلات إنستاباي وفودافون كاش' },
  ];
  const accountsByType = {};
  for (const spec of accountSpecs) {
    let acc = await prisma.treasuryAccount.findFirst({
      where: { companyId: company.id, type: spec.type },
      orderBy: { createdAt: 'asc' },
    });
    if (!acc) {
      acc = await prisma.treasuryAccount.create({
        data: {
          companyId: company.id,
          name: spec.name,
          type: spec.type,
          balance: 0,
          currency: 'EGP',
          description: spec.desc,
          isDefault: spec.isDefault,
          isActive: true,
        },
      });
    }
    accountsByType[spec.type] = acc;
  }

  const capitalCount = await prisma.capitalTransaction.count({ where: { companyId: company.id } });
  if (capitalCount === 0) {
    for (const spec of accountSpecs) {
      const acc = accountsByType[spec.type];
      const newBalance = money(Number(acc.balance) + spec.seedCapital);
      await prisma.treasuryAccount.update({ where: { id: acc.id }, data: { balance: newBalance } });
      accountsByType[spec.type] = { ...acc, balance: newBalance };
      const cap = await prisma.capitalTransaction.create({
        data: {
          companyId: company.id,
          treasuryAccountId: acc.id,
          amount: spec.seedCapital,
          type: 'INITIAL_CAPITAL',
          investorName: 'سفيان أحمد (المالك)',
          referenceNumber: `SOF-CAP-${spec.type}`,
          notes: `رأس مال تأسيسي — ${spec.name}`,
          date: atDaysAgo(90, 10),
          createdById: ownerUser.id,
        },
      });
      await prisma.treasuryTransaction.create({
        data: {
          companyId: company.id,
          treasuryAccountId: acc.id,
          amount: spec.seedCapital,
          type: 'DEPOSIT',
          runningBalance: newBalance,
          referenceType: 'CAPITAL',
          referenceId: cap.id,
          description: `إيداع رأس المال — ${spec.name}`,
          date: atDaysAgo(90, 10),
          createdById: ownerUser.id,
        },
      });
    }
  }
  ok('treasury accounts + capital ready', Object.keys(accountsByType).length);

  const expenseCategories = [
    { name: 'مرتبات وأجور الموظفين', nameEn: 'Salaries & Payroll', type: 'OPEX', color: '#10b981', icon: 'Users' },
    { name: 'إيجارات مقرات ومستودعات', nameEn: 'Rent & Facilities', type: 'OPEX', color: '#6366f1', icon: 'Home' },
    { name: 'تسويق وحملات إعلانية', nameEn: 'Marketing & Ads', type: 'OPEX', color: '#ec4899', icon: 'Megaphone' },
    { name: 'أدوات ومستلزمات تشغيل', nameEn: 'Operating Supplies', type: 'OPEX', color: '#14b8a6', icon: 'Package' },
    { name: 'إنترنت واتصالات وسيرفرات', nameEn: 'Internet, Telecom & Cloud', type: 'OPEX', color: '#06b6d4', icon: 'Wifi' },
  ];
  const catByName = {};
  for (const c of expenseCategories) {
    let row = await prisma.expenseCategory.findFirst({ where: { companyId: company.id, name: c.name } });
    if (!row) {
      row = await prisma.expenseCategory.create({ data: { companyId: company.id, ...c, isSystem: true } });
    }
    catByName[c.name] = row;
  }

  const expenses = [
    { number: 'SOF-EXP-001', title: 'إيجار مقر ومخزن مدينة نصر', amount: 14000, cat: 'إيجارات مقرات ومستودعات', accType: 'BANK', beneficiary: 'شركة النصر العقارية', daysAgo: 25 },
    { number: 'SOF-EXP-002', title: 'رواتب فريق العمل الشهرية', amount: 38500, cat: 'مرتبات وأجور الموظفين', accType: 'BANK', beneficiary: 'فريق شركة سوفي', daysAgo: 18 },
    { number: 'SOF-EXP-003', title: 'حملات إعلانات ميتا وتيك توك', amount: 12500, cat: 'تسويق وحملات إعلانية', accType: 'WALLET', beneficiary: 'Meta Platforms Ireland', daysAgo: 12 },
    { number: 'SOF-EXP-004', title: 'كراتين تغليف وأكياس براند سوفي', amount: 4200, cat: 'أدوات ومستلزمات تشغيل', accType: 'CASH', beneficiary: 'مطبعة الشروق للتغليف', daysAgo: 7 },
    { number: 'SOF-EXP-005', title: 'فواتير إنترنت وكهرباء المقر', amount: 1850, cat: 'إنترنت واتصالات وسيرفرات', accType: 'CASH', beneficiary: 'الشركة المصرية للاتصالات', daysAgo: 3 },
  ];
  for (const exp of expenses) {
    const existing = await prisma.companyExpense.findFirst({
      where: { companyId: company.id, expenseNumber: exp.number },
      select: { id: true },
    });
    if (existing) continue;
    const acc = accountsByType[exp.accType] || accountsByType.CASH;
    const newBalance = money(Number(acc.balance) - exp.amount);
    await prisma.treasuryAccount.update({ where: { id: acc.id }, data: { balance: newBalance } });
    accountsByType[exp.accType] = { ...acc, balance: newBalance };
    const createdExp = await prisma.companyExpense.create({
      data: {
        companyId: company.id,
        expenseNumber: exp.number,
        title: exp.title,
        amount: exp.amount,
        categoryId: catByName[exp.cat]?.id || null,
        treasuryAccountId: acc.id,
        type: 'OPEX',
        beneficiary: exp.beneficiary,
        paymentDate: atDaysAgo(exp.daysAgo, 14),
        status: 'PAID',
        createdById: ownerUser.id,
      },
    });
    await prisma.treasuryTransaction.create({
      data: {
        companyId: company.id,
        treasuryAccountId: acc.id,
        amount: exp.amount,
        type: 'EXPENSE',
        runningBalance: newBalance,
        referenceType: 'EXPENSE',
        referenceId: createdExp.id,
        description: exp.title,
        date: atDaysAgo(exp.daysAgo, 14),
        createdById: ownerUser.id,
      },
    });
  }
  ok('company expenses ready', expenses.length);

  // 2. Chart of Accounts + Fiscal Period + Journal Entries
  if (AccountingService && typeof AccountingService.getEgyptianStandardCOA === 'function') {
    const tree = AccountingService.getEgyptianStandardCOA().sort(
      (a, b) => a.code.length - b.code.length || a.code.localeCompare(b.code)
    );
    const codeToIdMap = {};
    for (const item of tree) {
      const parentCode = item.parentCode === item.code ? '5' : item.parentCode;
      const parentId = parentCode ? codeToIdMap[parentCode] || null : null;
      const acc = await prisma.account.upsert({
        where: { companyId_code: { companyId: company.id, code: item.code } },
        create: {
          companyId: company.id,
          code: item.code,
          name: item.name,
          nameEn: item.nameEn,
          type: item.type,
          parentId,
          isGroup: item.isGroup,
          isPostable: item.isPostable,
          isActive: true,
          currency: 'EGP',
        },
        update: {
          name: item.name,
          nameEn: item.nameEn,
          type: item.type,
          parentId,
          isGroup: item.isGroup,
          isPostable: item.isPostable,
          isActive: true,
        },
      });
      codeToIdMap[item.code] = acc.id;
    }

    await prisma.accountingSettings.upsert({
      where: { companyId: company.id },
      create: {
        companyId: company.id,
        fiscalYearStartMonth: 1,
        defaultCashAccountId: codeToIdMap['110101'] || null,
        defaultBankAccountId: codeToIdMap['110201'] || null,
        defaultArAccountId: codeToIdMap['110301'] || null,
        defaultApAccountId: codeToIdMap['210101'] || null,
        defaultSalesAccountId: codeToIdMap['4101'] || null,
        defaultCogsAccountId: codeToIdMap['5101'] || null,
        defaultInventoryAccountId: codeToIdMap['110403'] || null,
        defaultExpenseAccountId: codeToIdMap['5301'] || null,
        defaultRetainedEarningsAccountId: codeToIdMap['3103'] || null,
        defaultVatOutputAccountId: codeToIdMap['210202'] || null,
        defaultVatInputAccountId: codeToIdMap['110502'] || null,
        defaultTaxRate: 14.0,
        autoPostingEnabled: true,
      },
      update: { autoPostingEnabled: true },
    });

    await prisma.fiscalPeriod.upsert({
      where: {
        companyId_year_month: {
          companyId: company.id,
          year: NOW.getFullYear(),
          month: NOW.getMonth() + 1,
        },
      },
      update: { status: 'OPEN' },
      create: {
        companyId: company.id,
        year: NOW.getFullYear(),
        month: NOW.getMonth() + 1,
        status: 'OPEN',
      },
    });

    const journalDefs = [
      {
        number: 'SOF-JE-0001',
        narration: 'قيد إثبات رأس المال الافتتاحي لشركة سوفي',
        daysAgo: 90,
        lines: [
          { code: '110101', debit: 50000, credit: 0, narration: 'الخزينة النقدية الرئيسية' },
          { code: '110201', debit: 175000, credit: 0, narration: 'الحساب البنكي الجاري' },
          { code: '110202', debit: 45000, credit: 0, narration: 'محفظة InstaPay' },
          { code: '3101', debit: 0, credit: 270000, narration: 'رأس المال المدفوع' },
        ],
      },
      {
        number: 'SOF-JE-0002',
        narration: 'إثبات إيرادات مبيعات المتجر الإلكتروني المحصلة',
        daysAgo: 10,
        lines: [
          { code: '110201', debit: 48500, credit: 0, narration: 'تحصيلات طلبات متجر سوفي' },
          { code: '4101', debit: 0, credit: 48500, narration: 'مبيعات منتجات تامة الصنع' },
        ],
      },
      {
        number: 'SOF-JE-0003',
        narration: 'إثبات مصروفات التشغيل والرواتب والتسويق الشهرية',
        daysAgo: 5,
        lines: [
          { code: '5301', debit: 38500, credit: 0, narration: 'رواتب وأجور الموظفين' },
          { code: '5302', debit: 14000, credit: 0, narration: 'إيجار مقر ومخزن مدينة نصر' },
          { code: '5201', debit: 12500, credit: 0, narration: 'حملات إعلانية Meta & TikTok' },
          { code: '110201', debit: 0, credit: 52500, narration: 'سداد بنكي' },
          { code: '110202', debit: 0, credit: 12500, narration: 'سداد من المحفظة الإلكترونية' },
        ],
      },
    ];
    for (const je of journalDefs) {
      const existing = await prisma.journalEntry.findUnique({
        where: { companyId_entryNumber: { companyId: company.id, entryNumber: je.number } },
        select: { id: true },
      });
      if (existing) continue;
      const validLines = je.lines.filter((l) => codeToIdMap[l.code]);
      if (validLines.length < 2) continue;
      await prisma.journalEntry.create({
        data: {
          companyId: company.id,
          entryNumber: je.number,
          date: atDaysAgo(je.daysAgo, 12),
          narration: je.narration,
          sourceType: 'SEED',
          status: 'POSTED',
          postedAt: atDaysAgo(je.daysAgo, 12),
          postedById: ownerUser.id,
          createdById: ownerUser.id,
          lines: {
            create: validLines.map((l) => ({
              accountId: codeToIdMap[l.code],
              debit: l.debit,
              credit: l.credit,
              narration: l.narration,
            })),
          },
        },
      });
    }
    ok('accounting COA + journal entries ready', tree.length);
  }

  // 3. Invoices
  const invoiceDefs = [
    { number: 'SOF-INV-0001', subtotal: 2450, tax: 0, discount: 0, daysAgo: 20, desc: 'فاتورة طلبات عملاء التجزئة — دفعة 1' },
    { number: 'SOF-INV-0002', subtotal: 3890, tax: 0, discount: 150, daysAgo: 12, desc: 'فاتورة طلبات عملاء التجزئة — دفعة 2' },
    { number: 'SOF-INV-0003', subtotal: 5120, tax: 0, discount: 200, daysAgo: 4, desc: 'فاتورة طلبات عملاء التجزئة — دفعة 3' },
  ];
  for (const inv of invoiceDefs) {
    const exists = await prisma.invoice.findUnique({ where: { invoiceNumber: inv.number }, select: { id: true } });
    if (exists) continue;
    await prisma.invoice.create({
      data: {
        invoiceNumber: inv.number,
        companyId: company.id,
        status: 'PAID',
        type: 'INCOME',
        issueDate: atDaysAgo(inv.daysAgo, 10),
        dueDate: atDaysAgo(inv.daysAgo - 5, 10),
        paidDate: atDaysAgo(inv.daysAgo, 15),
        subtotal: inv.subtotal,
        taxAmount: inv.tax,
        discountAmount: inv.discount,
        totalAmount: inv.subtotal - inv.discount + inv.tax,
        currency: 'EGP',
        notes: inv.desc,
        invoiceItems: {
          create: [
            { description: inv.desc, quantity: 1, unitPrice: inv.subtotal, totalPrice: inv.subtotal },
          ],
        },
      },
    });
  }
  ok('invoices ready', invoiceDefs.length);
}

async function seedStorefront(company, categoryIds) {
  await prisma.checkoutFormSettings.upsert({
    where: { companyId: company.id },
    update: {},
    create: {
      companyId: company.id,
      showGuestName: true,
      requireGuestName: true,
      showGuestPhone: true,
      requireGuestPhone: true,
      showGuestEmail: true,
      requireGuestEmail: false,
      showCity: true,
      requireCity: true,
      showShippingAddress: true,
      requireShippingAddress: true,
      showPaymentMethod: true,
      showNotes: true,
    },
  });

  const sofyHeader = {
    variant: 'utility-frame',
    brandName: 'سوفي',
    showSearch: true,
    showCart: true,
    announcementText: 'الدفع عند الاستلام + شحن مجاني للطلبات فوق ١٠٠٠ جنيه',
    announcementLinkText: 'تسوّقي الآن',
    announcementLinkTo: '/shop',
    navigation: [
      { label: 'الرئيسية', to: '/' },
      { label: 'كل المنتجات', to: '/shop' },
      ...(categoryIds['modest-fashion'] ? [{ label: 'عبايات وأزياء', to: `/shop?category=${categoryIds['modest-fashion']}` }] : []),
      ...(categoryIds['beauty-fragrance'] ? [{ label: 'عطور وتجميل', to: `/shop?category=${categoryIds['beauty-fragrance']}` }] : []),
      { label: 'تواصل معنا', to: '/contact' },
    ],
  };

  const sofyFooter = {
    variant: 'utility-frame',
    description: 'سوفي — أزياء وعبايات وأحذية وإكسسوارات ومستلزمات منزلية بجودة عالية وتوصيل لجميع المحافظات.',
    copyrightText: '© 2026 سوفي. جميع الحقوق محفوظة.',
    socialLinks: {
      instagram: COMPANY_SETTINGS.social.instagram,
      facebook: COMPANY_SETTINGS.social.facebook,
      tiktok: COMPANY_SETTINGS.social.tiktok,
      whatsapp: 'https://wa.me/201001234567',
    },
    navigation: [
      {
        title: 'روابط سريعة',
        links: [
          { label: 'كل المنتجات', to: '/shop' },
          { label: 'الشحن والتوصيل', to: '/shipping' },
          { label: 'الاستبدال والاسترجاع', to: '/returns' },
        ],
      },
    ],
    contactRows: [
      { label: 'واتساب', value: '0100 123 4567', href: 'https://wa.me/201001234567' },
    ],
  };

  const homeSections = [
    {
      id: 'promo-strip',
      type: 'promo-strip',
      variant: 'easyorders-black-bar',
      settings: {
        badge: 'عرض سوفي',
        message: 'تشكيلة ٢٠٢٦ الجديدة — دفع عند الاستلام وشحن مجاني فوق ١٠٠٠ جنيه',
        saleLabel: 'شحن مجاني',
      },
    },
    {
      id: 'hero',
      type: 'hero-banner',
      variant: 'easyorders-masonry',
      settings: {
        eyebrow: 'تشكيلة سوفي الجديدة',
        title: 'أزياء وعبايات وعطور بلمسة مصرية راقية',
        subtitle: 'خامات طبيعية مريحة، مقاسات من M إلى XL، مع استبدال مجاني خلال ١٤ يوم.',
        ctaText: 'تسوّقي الآن',
        ctaLink: '/shop',
        slides: [
          { image: 'https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&w=1000&q=80' },
          { image: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1000&q=80' },
          { image: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1000&q=80' },
        ],
      },
    },
    {
      id: 'categories',
      type: 'featured-collections',
      variant: 'easyorders-circles',
      settings: {
        title: 'تسوقي حسب القسم',
        subtitle: 'استعرضي أقسام متجر سوفي المتنوعة',
        collections: CATEGORIES.map((cat) => ({
          title: cat.name,
          image: cat.image,
          link: categoryIds[cat.slug] ? `/shop?category=${categoryIds[cat.slug]}` : '/shop',
        })),
      },
    },
    { id: 'featured-products', type: 'featured-products', settings: { title: 'الأكثر مبيعًا', limit: 8 } },
    {
      id: 'newsletter',
      type: 'newsletter',
      settings: {
        title: 'اشتركي في النشرة البريدية',
        subtitle: 'تصلك أحدث العروض والكولكشنات الحصرية قبل الجميع.',
        buttonText: 'اشتركي الآن',
        placeholder: 'أدخلي بريدك الإلكتروني',
      },
    },
  ];

  const designTokens = {
    themeId: 'women-fashion-noor',
    storeName: 'سوفي',
    description: COMPANY_SETTINGS.description,
    header: sofyHeader,
    footer: sofyFooter,
    pages: {
      home: {
        pageGoal: 'conversion',
        sections: homeSections,
      },
    },
  };

  await prisma.storefrontSettings.upsert({
    where: { companyId: company.id },
    update: {
      supportedLanguages: 'ar,en',
      defaultLanguage: 'ar',
      quickViewEnabled: true,
      wishlistEnabled: true,
      reviewsEnabled: true,
      comparisonEnabled: true,
      advancedFiltersEnabled: true,
      countdownEnabled: true,
      backInStockEnabled: true,
      recentlyViewedEnabled: true,
      sizeGuideEnabled: true,
      socialSharingEnabled: true,
      stickyAddToCartEnabled: true,
      seoEnabled: true,
      designTokens,
    },
    create: {
      companyId: company.id,
      supportedLanguages: 'ar,en',
      defaultLanguage: 'ar',
      quickViewEnabled: true,
      wishlistEnabled: true,
      reviewsEnabled: true,
      comparisonEnabled: true,
      advancedFiltersEnabled: true,
      countdownEnabled: true,
      backInStockEnabled: true,
      recentlyViewedEnabled: true,
      sizeGuideEnabled: true,
      socialSharingEnabled: true,
      stickyAddToCartEnabled: true,
      seoEnabled: true,
      designTokens,
    },
  });

  await prisma.footerSettings.upsert({
    where: { companyId: company.id },
    update: {
      aboutStore: COMPANY_SETTINGS.description,
      showAboutStore: true,
      email: COMPANY_SETTINGS.supportEmail,
      showEmail: true,
      phone: COMPANY_PROFILE.phone,
      showPhone: true,
      address: COMPANY_PROFILE.address,
      showAddress: true,
      showQuickLinks: true,
      copyrightText: '© 2026 سوفي. جميع الحقوق محفوظة.',
      showCopyright: true,
    },
    create: {
      companyId: company.id,
      aboutStore: COMPANY_SETTINGS.description,
      showAboutStore: true,
      email: COMPANY_SETTINGS.supportEmail,
      showEmail: true,
      phone: COMPANY_PROFILE.phone,
      showPhone: true,
      address: COMPANY_PROFILE.address,
      showAddress: true,
      showQuickLinks: true,
      copyrightText: '© 2026 سوفي. جميع الحقوق محفوظة.',
      showCopyright: true,
    },
  });

  await prisma.storePromotionSettings.upsert({
    where: { companyId: company.id },
    update: {
      freeShippingEnabled: true,
      freeShippingThreshold: 1000,
      freeShippingMessage: 'شحن مجاني للطلبات فوق ١٠٠٠ جنيه!',
      flatShippingEnabled: true,
      flatShippingFee: 50,
    },
    create: {
      companyId: company.id,
      freeShippingEnabled: true,
      freeShippingThreshold: 1000,
      freeShippingMessage: 'شحن مجاني للطلبات فوق ١٠٠٠ جنيه!',
      flatShippingEnabled: true,
      flatShippingFee: 50,
    },
  });

  const homepage = await prisma.homepageTemplate.findFirst({
    where: { companyId: company.id, pageType: 'HOMEPAGE' },
  });
  const content = {
    format: 'storefront-theme-v1',
    settings: {
      themeId: 'women-fashion-noor',
      storeName: 'سوفي',
      description: COMPANY_SETTINGS.description,
    },
    sections: homeSections,
  };
  if (homepage) {
    await prisma.homepageTemplate.update({
      where: { id: homepage.id },
      data: { name: 'سوفي — الصفحة الرئيسية', content, publishedContent: content, isActive: true },
    });
  } else {
    await prisma.homepageTemplate.create({
      data: {
        companyId: company.id,
        name: 'سوفي — الصفحة الرئيسية',
        description: 'الصفحة الرئيسية لمتجر سوفي',
        slug: 'home',
        pageType: 'HOMEPAGE',
        isActive: true,
        content,
        publishedContent: content,
        version: 1,
      },
    });
  }

  const storePages = [
    { slug: 'about-us', title: 'من نحن', pageType: 'ABOUT_US', order: 1, content: '<h2>شركة سوفي للتجارة والتوزيع</h2><p>نقدم تشكيلة مختارة من العبايات والأزياء المحتشمة والأحذية والعطور الشرقية ومستلزمات المنزل بخامات عالية الجودة وتوصيل سريع لجميع محافظات مصر.</p>' },
    { slug: 'contact-us', title: 'تواصل معنا', pageType: 'CONTACT_US', order: 2, content: '<h2>تواصل مع خدمة عملاء سوفي</h2><p>الهاتف وواتساب: 01001234567 — البريد: support@sofy-style.com — العنوان: ٢٧ شارع مصطفى النحاس، مدينة نصر، القاهرة.</p>' },
    { slug: 'shipping-policy', title: 'سياسة الشحن والتوصيل', pageType: 'SHIPPING_POLICY', order: 3, content: '<h2>سياسة الشحن والتوصيل</h2><p>التوصيل خلال ٢ إلى ٣ أيام عمل داخل القاهرة والجيزة، و٣ إلى ٥ أيام لباقي المحافظات. شحن مجاني للطلبات فوق ١٠٠٠ جنيه.</p>' },
    { slug: 'return-policy', title: 'سياسة الاستبدال والاسترجاع', pageType: 'RETURN_POLICY', order: 4, content: '<h2>الاستبدال والاسترجاع</h2><p>استبدال أو استرجاع خلال ١٤ يومًا من الاستلام بشرط سلامة المنتج والتغليف الأصلي.</p>' },
    { slug: 'privacy-policy', title: 'سياسة الخصوصية', pageType: 'PRIVACY_POLICY', order: 5, content: '<h2>سياسة الخصوصية</h2><p>نلتزم بحماية بيانات عملائنا وعدم مشاركتها إلا مع شركات الشحن لإتمام التوصيل.</p>' },
  ];
  for (const sp of storePages) {
    await prisma.storePage.upsert({
      where: { companyId_slug: { companyId: company.id, slug: sp.slug } },
      update: { title: sp.title, content: sp.content, pageType: sp.pageType, isActive: true, showInFooter: true, order: sp.order },
      create: { companyId: company.id, ...sp, isActive: true, showInFooter: true },
    });
  }
  ok('storefront settings + theme + footer + pages ready');

  let branch = await prisma.branche.findFirst({ where: { companyId: company.id, name: 'فرع مدينة نصر' } });
  if (!branch) {
    branch = await prisma.branche.create({
      data: {
        companyId: company.id,
        name: 'فرع مدينة نصر',
        address: '٢٧ شارع مصطفى النحاس، مدينة نصر، القاهرة',
        city: 'القاهرة',
        phone: '01001234567',
        email: 'nasr.city@sofy-style.com',
        workingHours: 'السبت - الخميس: ١٠ ص - ١٠ م',
        isActive: true,
      },
    });
  }
  ok('branch ready', branch.id);

  for (const faq of FAQS) {
    const existing = await prisma.faq.findFirst({ where: { companyId: company.id, question: faq.question } });
    if (!existing) {
      await prisma.faq.create({ data: { companyId: company.id, question: faq.question, answer: faq.answer, category: 'general', isActive: true } });
    }
  }
  ok('faqs ready', FAQS.length);

  for (const policy of POLICIES) {
    const existing = await prisma.policy.findFirst({ where: { companyId: company.id, title: policy.title } });
    if (!existing) {
      await prisma.policy.create({
        data: { companyId: company.id, title: policy.title, content: policy.content, category: policy.category, isActive: true, effectiveAt: atDaysAgo(60, 0) },
      });
    }
  }
  ok('policies ready', POLICIES.length);
}

async function seedInboxAndAi(company, customers, ownerUser) {
  await prisma.aiSetting.upsert({
    where: { companyId: company.id },
    update: {
      autoReplyEnabled: true,
      autoSuggestProducts: true,
      includeImages: true,
      maxSuggestions: 3,
      workingHoursEnabled: true,
      aiResponseStyle: 'balanced',
    },
    create: {
      companyId: company.id,
      autoReplyEnabled: true,
      autoCreateOrders: false,
      autoSuggestProducts: true,
      includeImages: true,
      maxSuggestions: 3,
      humanApprovalRequiredForWrite: true,
      workingHoursEnabled: true,
      workingHours: JSON.stringify({ timezone: 'Africa/Cairo', open: '10:00', close: '22:00' }),
      multimodalEnabled: true,
      ragEnabled: true,
      qualityEvaluationEnabled: true,
      aiResponseStyle: 'balanced',
      aiTemperature: 0.7,
      confidenceThreshold: 0.7,
    },
  });
  ok('ai settings ready');

  const convCount = await prisma.conversation.count({ where: { companyId: company.id } });
  if (convCount === 0 && customers.length >= 6) {
    const threads = [
      {
        customer: customers[0],
        channel: 'WHATSAPP',
        subject: 'استفسار عن مقاس عباية كتان مطرزة',
        unread: 1,
        messages: [
          { fromCustomer: true, minsAgo: 45, text: 'مساء الخير، العباية الكتان المطرزة متاحة مقاس L؟' },
          { fromCustomer: false, minsAgo: 40, text: 'مساء النور يا فندم، أيوه متاحة حاليًا مقاس M و L و XL والتوصيل خلال ٤٨ ساعة.' },
          { fromCustomer: true, minsAgo: 12, text: 'تمام ممكن تأكدولي الشحن لمصر الجديدة بكام؟' },
        ],
      },
      {
        customer: customers[1],
        channel: 'WHATSAPP',
        subject: 'تتبع شحنة طلب SOF-1042',
        unread: 0,
        messages: [
          { fromCustomer: true, minsAgo: 180, text: 'لو سمحت عايز أعرف الطلب رقم SOF-1042 وصل فين؟' },
          { fromCustomer: false, minsAgo: 170, text: 'الطلب حاليًا مع شركة بوسطة للشحن وهيتواصل معاك المندوب اليوم قبل الوصول.' },
        ],
      },
      {
        customer: customers[2],
        channel: 'INSTAGRAM',
        subject: 'سؤال عن عطر شرقي فاخر ١٠٠ مل',
        unread: 1,
        messages: [
          { fromCustomer: true, minsAgo: 30, text: 'ثبات العطر الشرقي قد إيه؟ وهل ينفع هدية بتغليف؟' },
        ],
      },
      {
        customer: customers[3],
        channel: 'FACEBOOK',
        subject: 'طلب جملة شنط يد جلد',
        unread: 0,
        messages: [
          { fromCustomer: true, minsAgo: 360, text: 'عندكم خصم لو طلبت ٣ قطع مع بعض؟' },
          { fromCustomer: false, minsAgo: 350, text: 'طبعًا يا فندم! تقدر تستخدم كود WELCOME10 لخصم ١٠٪ وكمان الشحن مجاني فوق ١٠٠٠ جنيه.' },
        ],
      },
      {
        customer: customers[4],
        channel: 'WHATSAPP',
        subject: 'الدفع عن طريق InstaPay',
        unread: 0,
        messages: [
          { fromCustomer: true, minsAgo: 520, text: 'هل متاح الدفع بإنستاباي عند الطلب من الموقع؟' },
          { fromCustomer: false, minsAgo: 515, text: 'أيوه متاح الدفع عبر InstaPay أو فودافون كاش أو الدفع عند الاستلام.' },
        ],
      },
      {
        customer: customers[5],
        channel: 'INSTAGRAM',
        subject: 'استبدال مقاس سنيكرز',
        unread: 0,
        messages: [
          { fromCustomer: true, minsAgo: 900, text: 'لو المقاس طلع صغير ينفع أستبدل بمقاس ٤٠؟' },
          { fromCustomer: false, minsAgo: 890, text: 'أكيد يا فندم، متاح استبدال المقاس خلال ١٤ يوم من الاستلام.' },
        ],
      },
    ];
    for (const t of threads) {
      const last = t.messages[t.messages.length - 1];
      const lastAt = new Date(NOW.getTime() - last.minsAgo * 60 * 1000);
      const conv = await prisma.conversation.create({
        data: {
          companyId: company.id,
          customerId: t.customer.id,
          assignedUserId: ownerUser.id,
          channel: t.channel,
          status: 'ACTIVE',
          subject: t.subject,
          lastMessageAt: lastAt,
          lastMessagePreview: last.text.slice(0, 120),
          isRead: t.unread === 0,
          lastMessageIsFromCustomer: last.fromCustomer,
          unreadCount: t.unread,
          aiEnabled: true,
        },
      });
      for (const m of t.messages) {
        const msgTime = new Date(NOW.getTime() - m.minsAgo * 60 * 1000);
        await prisma.message.create({
          data: {
            conversationId: conv.id,
            senderId: m.fromCustomer ? null : ownerUser.id,
            type: 'TEXT',
            content: m.text,
            isFromCustomer: m.fromCustomer,
            isRead: !m.fromCustomer || t.unread === 0,
            channel: t.channel,
            createdAt: msgTime,
            updatedAt: msgTime,
          },
        });
      }
    }
  }
  ok('unified inbox conversations ready');
}

async function verify(company) {
  const user = await prisma.user.findUnique({ where: { email: EMAIL } });
  const [appsTotal, appsInstalled, appsActive, wallet] = await Promise.all([
    prisma.marketplaceApp.count({ where: { isActive: true } }),
    prisma.companyApp.count({ where: { companyId: company.id } }),
    prisma.companyApp.count({ where: { companyId: company.id, status: 'ACTIVE' } }),
    prisma.companyWallet.findUnique({ where: { companyId: company.id }, select: { balance: true } }),
  ]);
  const counts = {
    users: await prisma.user.count({ where: { companyId: company.id } }),
    categories: await prisma.category.count({ where: { companyId: company.id } }),
    products: await prisma.product.count({ where: { companyId: company.id } }),
    productVariants: await prisma.productVariant.count({ where: { product: { companyId: company.id } } }),
    productReviews: await prisma.productReview.count({ where: { companyId: company.id } }),
    customers: await prisma.customer.count({ where: { companyId: company.id } }),
    orders: await prisma.order.count({ where: { companyId: company.id } }),
    orderItems: await prisma.orderItem.count({ where: { order: { companyId: company.id } } }),
    coupons: await prisma.coupon.count({ where: { companyId: company.id } }),
    shippingZones: await prisma.shippingZone.count({ where: { companyId: company.id } }),
    warehouses: await prisma.warehouse.count({ where: { companyId: company.id } }),
    inventoryRows: await prisma.inventory.count({ where: { warehouse: { companyId: company.id } } }),
    suppliers: await prisma.supplier.count({ where: { companyId: company.id } }),
    departments: await prisma.department.count({ where: { companyId: company.id } }),
    positions: await prisma.position.count({ where: { companyId: company.id } }),
    employees: await prisma.employee.count({ where: { companyId: company.id } }),
    attendance: await prisma.attendance.count({ where: { companyId: company.id } }),
    leaveRequests: await prisma.leaveRequest.count({ where: { companyId: company.id } }),
    tasks: await prisma.task.count({ where: { companyId: company.id } }),
    treasuryAccounts: await prisma.treasuryAccount.count({ where: { companyId: company.id } }),
    expenses: await prisma.companyExpense.count({ where: { companyId: company.id } }),
    accounts: await prisma.account.count({ where: { companyId: company.id } }),
    journalEntries: await prisma.journalEntry.count({ where: { companyId: company.id } }),
    invoices: await prisma.invoice.count({ where: { companyId: company.id } }),
    conversations: await prisma.conversation.count({ where: { companyId: company.id } }),
    messages: await prisma.message.count({ where: { conversation: { companyId: company.id } } }),
    storePages: await prisma.storePage.count({ where: { companyId: company.id } }),
    faqs: await prisma.faq.count({ where: { companyId: company.id } }),
    policies: await prisma.policy.count({ where: { companyId: company.id } }),
  };
  const passwordMatches = Boolean(user && user.password && (await bcrypt.compare(PASSWORD, user.password)));
  const missingApps = await prisma.marketplaceApp.findMany({
    where: {
      isActive: true,
      installations: { none: { companyId: company.id } },
    },
    select: { slug: true },
    orderBy: { slug: 'asc' },
  });

  const summary = {
    company: {
      id: company.id,
      name: company.name,
      slug: company.slug,
      email: company.email,
      isActive: company.isActive,
      businessSpecialtyId: company.businessSpecialtyId,
      walletBalance: wallet ? Number(wallet.balance) : 0,
    },
    owner: user ? { id: user.id, email: user.email, role: user.role, isActive: user.isActive, passwordMatches } : null,
    apps: { activeCatalog: appsTotal, installed: appsInstalled, active: appsActive, missing: missingApps.map((a) => a.slug) },
    counts,
  };

  console.log('\n=== VERIFY ===');
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

async function main() {
  const verifyOnly = process.argv.includes('--verify');
  console.log(`[SOFY-SEED] mode=${verifyOnly ? 'verify' : 'seed'} email=${EMAIL}`);
  console.log(`[SOFY-SEED] target=${String(process.env.POSTGRES_URL || process.env.DATABASE_URL || '').replace(/:[^:@/]+@/, ':***@')}`);

  let company = await prisma.company.findUnique({ where: { email: EMAIL } });
  if (!company) {
    if (verifyOnly) throw new Error(`Company not found for ${EMAIL}`);
    company = await ensureCompany();
  }

  if (verifyOnly) {
    await verify(company);
    return;
  }

  company = await ensureCompany();
  const user = await ensureOwner(company);
  const apps = await installAllApps(company);
  const { categoryIds } = await seedCatalog(company);
  const customers = await seedCustomers(company);
  await seedOrders(company, customers, user);
  await seedMarketing(company);
  await seedShipping(company);
  await seedOperations(company, user);
  await seedFinance(company, user);
  await seedStorefront(company, categoryIds);
  await seedInboxAndAi(company, customers, user);

  console.log('\n=== RESULT ===');
  console.log(JSON.stringify({
    companyId: company.id,
    companySlug: company.slug,
    ownerEmail: user.email,
    appsInstalled: apps.length,
    appValidity: FUTURE.toISOString(),
    sections: report,
  }, null, 2));

  await verify(company);
}

main()
  .catch((error) => {
    console.error('[SOFY-SEED] FATAL:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => {});
    process.exit(process.exitCode || 0);
  });
