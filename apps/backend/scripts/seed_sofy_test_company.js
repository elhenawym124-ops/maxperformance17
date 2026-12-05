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
  'SOF-HOM-003': 'https://images.unsplash.com/photo-1603006905003-be475563bc59?w=800&auto=format&fit=crop',
  'SOF-HOM-004': 'https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?w=800&auto=format&fit=crop',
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
  { number: 'SOF-EMP-001', first: 'سفيان', last: 'أحمد', dept: 'SLS', pos: 'SLS-MGR', hireDaysAgo: 1080, salary: 25000, email: 'sofy@gmail.com', phone: '01001234567' },
  { number: 'SOF-EMP-002', first: 'منى', last: 'عبد الرحمن', dept: 'MKT', pos: 'MKT-SPEC', hireDaysAgo: 980, salary: 12000, email: 'mona@sofy-style.com', phone: '01004561201' },
  { number: 'SOF-EMP-003', first: 'أحمد', last: 'سعيد', dept: 'INV', pos: 'INV-KEEP', hireDaysAgo: 860, salary: 8000, email: 'ahmed@sofy-style.com', phone: '01004561202' },
  { number: 'SOF-EMP-004', first: 'سارة', last: 'محمود', dept: 'CS', pos: 'CS-REP', hireDaysAgo: 700, salary: 7500, email: 'sara@sofy-style.com', phone: '01004561203' },
  { number: 'SOF-EMP-005', first: 'كريم', last: 'حسن', dept: 'ACC', pos: 'ACC-ACC', hireDaysAgo: 620, salary: 11000, email: 'karim@sofy-style.com', phone: '01004561204' },
  { number: 'SOF-EMP-006', first: 'ياسمين', last: 'خالد', dept: 'SLS', pos: 'SLS-REP', hireDaysAgo: 520, salary: 9000, email: 'yasmin@sofy-style.com', phone: '01004561205' },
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
      settings: JSON.stringify({ ...existingSettings, ...COMPANY_SETTINGS }),
    },
  });
  ok('company profile updated', `${company.id} | ${company.name}`);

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

  for (const app of apps) {
    await prisma.companyApp.upsert({
      where: { companyId_appId: { companyId: company.id, appId: app.id } },
      update: {
        status: 'ACTIVE',
        activePricingModel: app.pricingModel,
        trialEndsAt: null,
        validUntil: FUTURE,
        nextBillingAt: FUTURE,
        installedInTrial: false,
        settings: {
          installedBy: 'sofy-test-account-seed',
          testAccount: true,
          bypassExpiry: true,
        },
      },
      create: {
        companyId: company.id,
        appId: app.id,
        status: 'ACTIVE',
        activePricingModel: app.pricingModel,
        validUntil: FUTURE,
        nextBillingAt: FUTURE,
        installedInTrial: false,
        settings: {
          installedBy: 'sofy-test-account-seed',
          testAccount: true,
          bypassExpiry: true,
        },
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

  for (const product of PRODUCTS) {
    const slug = product.sku.toLowerCase();
    await prisma.product.upsert({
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
        mainImage: PRODUCT_IMAGES[product.sku] || null,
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
        mainImage: PRODUCT_IMAGES[product.sku] || null,
      },
    });
  }
  ok('products ready', PRODUCTS.length);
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

  // Employees
  for (const emp of EMPLOYEES) {
    const hireDate = atDaysAgo(emp.hireDaysAgo, 9);
    await prisma.employee.upsert({
      where: { companyId_employeeNumber: { companyId: company.id, employeeNumber: emp.number } },
      update: {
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
  ok('employees ready', EMPLOYEES.length);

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

async function seedStorefront(company) {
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

  let homepage = await prisma.homepageTemplate.findFirst({
    where: { companyId: company.id, pageType: 'HOMEPAGE' },
  });
  const content = {
    format: 'storefront-theme-v1',
    settings: {
      themeId: 'modern-minimal',
      storeName: 'Sofy',
      description: 'سوفي — أزياء وعبايات وأحذية وإكسسوارات',
    },
    sections: [
      {
        id: 'hero',
        type: 'hero-banner',
        settings: {
          title: 'تشكيلة سوفي الجديدة',
          subtitle: 'عبايات وأزياء صيف ٢٠٢٦ — خامات فاخرة وتصاميم حصرية',
          ctaText: 'تسوق الآن',
        },
      },
      { id: 'featured-products', type: 'featured-products', settings: { title: 'المنتجات المميزة', limit: 8 } },
      { id: 'categories', type: 'categories-grid', settings: { title: 'تسوق حسب الفئة' } },
      { id: 'newsletter', type: 'newsletter', settings: { title: 'اشترك في النشرة البريدية' } },
    ],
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
  ok('storefront settings + homepage ready');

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

async function verify(company) {
  const user = await prisma.user.findUnique({ where: { email: EMAIL } });
  const [appsTotal, appsInstalled, appsActive] = await Promise.all([
    prisma.marketplaceApp.count({ where: { isActive: true } }),
    prisma.companyApp.count({ where: { companyId: company.id } }),
    prisma.companyApp.count({ where: { companyId: company.id, status: 'ACTIVE' } }),
  ]);
  const counts = {
    users: await prisma.user.count({ where: { companyId: company.id } }),
    categories: await prisma.category.count({ where: { companyId: company.id } }),
    products: await prisma.product.count({ where: { companyId: company.id } }),
    customers: await prisma.customer.count({ where: { companyId: company.id } }),
    orders: await prisma.order.count({ where: { companyId: company.id } }),
    orderItems: await prisma.orderItem.count({ where: { order: { companyId: company.id } } }),
    coupons: await prisma.coupon.count({ where: { companyId: company.id } }),
    warehouses: await prisma.warehouse.count({ where: { companyId: company.id } }),
    inventoryRows: await prisma.inventory.count({ where: { warehouse: { companyId: company.id } } }),
    suppliers: await prisma.supplier.count({ where: { companyId: company.id } }),
    departments: await prisma.department.count({ where: { companyId: company.id } }),
    positions: await prisma.position.count({ where: { companyId: company.id } }),
    employees: await prisma.employee.count({ where: { companyId: company.id } }),
    tasks: await prisma.task.count({ where: { companyId: company.id } }),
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
    company: { id: company.id, name: company.name, slug: company.slug, email: company.email, isActive: company.isActive },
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
  await seedCatalog(company);
  const customers = await seedCustomers(company);
  await seedOrders(company, customers, user);
  await seedMarketing(company);
  await seedOperations(company, user);
  await seedStorefront(company);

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
    await prisma.$disconnect();
  });
