import {
  isDevSandboxPreviewHost,
  isMarketplaceThemePreview,
  resolvePreviewSource,
  resolvePreviewThemeId,
} from './previewContext';
import { getStorefrontLocale } from '../i18n/storefrontLocale';
import { EXPANSE_FURNITURE_DATASET } from '../sections/expanse/expansePreviewDataset';

type ArchetypeDatasetsModule = typeof import('./archetypeDatasets');

let cachedArchetypeDatasetsModule: ArchetypeDatasetsModule | null = null;
let pendingArchetypeDatasetsModule: Promise<ArchetypeDatasetsModule> | null = null;

const loadArchetypeDatasetsModule = (): Promise<ArchetypeDatasetsModule> => {
  if (cachedArchetypeDatasetsModule) {
    return Promise.resolve(cachedArchetypeDatasetsModule);
  }

  if (!pendingArchetypeDatasetsModule) {
    pendingArchetypeDatasetsModule = import('./archetypeDatasets')
      .then((mod) => {
        cachedArchetypeDatasetsModule = mod;
        return mod;
      })
      .catch((error) => {
        pendingArchetypeDatasetsModule = null;
        throw error;
      });
  }

  return pendingArchetypeDatasetsModule;
};

const buildGeneratedThemePreviewMetadata = (themeId: string) => {
  const cleanName = themeId.replace(/^tpl-\d+-/, '').replace(/-/g, ' ');
  const storeTitle = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);

  return {
    themeId,
    version: '1.0.0',
    companyName: storeTitle,
    companySlug: themeId,
    storeName: storeTitle,
    currency: 'EGP',
    description: `متجر تجريبي لقالب ${storeTitle}`,
  };
};

export interface ThemePreviewCategory {
  id: string;
  name: string;
  nameEn?: string;
  slug: string;
  image?: string;
  description?: string;
  descriptionEn?: string;
}

export interface ThemePreviewProductVariant {
  id: string;
  name: string;
  price?: number | null;
  comparePrice?: number | null;
  sku?: string;
  image?: string;
  attributes?: Record<string, string> | null;
  attributeValues?: Record<string, string> | string | null;
}

export interface ThemePreviewProduct {
  id: string;
  name: string;
  description: string;
  price: number;
  comparePrice?: number;
  images: string[];
  mainImage?: string;
  slug: string;
  categoryId?: string;
  category?: ThemePreviewCategory;
  createdAt?: string;
  tags?: string[];
  productVariants?: ThemePreviewProductVariant[];
  variants?: ThemePreviewProductVariant[];
  relatedProductIds?: string[];
  bundleProductIds?: string[];
  [key: string]: unknown;
}

export interface ThemePreviewDataset {
  themeId: string;
  version: string;
  companyName: string;
  companySlug: string;
  storeName: string;
  currency: string;
  description: string;
  logo?: string | null;
  categories: ThemePreviewCategory[];
  products: ThemePreviewProduct[];
}

interface ThemePreviewQueryParams {
  page?: number;
  limit?: number;
  category?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  minPrice?: number;
  maxPrice?: number;
}

interface ThemePreviewProductsResponse {
  data: ThemePreviewProduct[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

type RecommendationMode = 'related' | 'bundle';

const buildCategoryMap = (
  categories: ThemePreviewCategory[],
): Record<string, ThemePreviewCategory> =>
  categories.reduce<Record<string, ThemePreviewCategory>>((accumulator, category) => {
    accumulator[category.id] = category;
    accumulator[category.slug] = category;
    return accumulator;
  }, {});

const WOODMART_FASHION_ASSETS =
  '/assets/themes/tpl-002-marketplace-multi-women-fashion';

const WOODMART_FASHION_DATASET: ThemePreviewDataset = {
  themeId: 'tpl-002-marketplace-multi-women-fashion',
  version: '1.0.0',
  companyName: 'WoodMart Fashion',
  companySlug: 'woodmart-fashion',
  storeName: 'WoodMart Fashion',
  currency: 'EGP',
  description: 'تشكيلة أزياء متعددة الأقسام بستايل WoodMart Fashion Colors.',
  categories: [
    { id: 'clothing', name: 'Clothing', slug: 'clothing', image: `${WOODMART_FASHION_ASSETS}/cat-3.webp` },
    { id: 'furniture', name: 'Furniture', slug: 'furniture', image: `${WOODMART_FASHION_ASSETS}/cat-1.webp` },
    { id: 'toys', name: 'Toys', slug: 'toys', image: `${WOODMART_FASHION_ASSETS}/cat-2.webp` },
    { id: 'accessories', name: 'Accessories', slug: 'accessories', image: `${WOODMART_FASHION_ASSETS}/cat-4.webp` },
    { id: 'shoes', name: 'Shoes', slug: 'shoes', image: `${WOODMART_FASHION_ASSETS}/cat-5.webp` },
  ],
  products: [
    {
      id: 'sweater-wide-sleeve',
      slug: 'sweater-wide-sleeve',
      name: 'Sweater Wide Sleeve',
      description: 'بلوزة واسعة بأكمام منفوشة بخامة قطنية ناعمة.',
      price: 599,
      comparePrice: 799,
      images: [`${WOODMART_FASHION_ASSETS}/prod-1.webp`],
      categoryId: 'clothing',
      tags: ['Fashion Colored', 'Tops'],
    },
    {
      id: 'winoose-with-ruffle',
      slug: 'winoose-with-ruffle',
      name: 'Winoose with Ruffle',
      description: 'فستان بطبقات الكشكشة ونقشة زهور صيفية.',
      price: 520,
      comparePrice: 699,
      images: [`${WOODMART_FASHION_ASSETS}/prod-2.webp`],
      categoryId: 'clothing',
      tags: ['Fashion Flat', 'Dresses'],
    },
    {
      id: 'flowers-ring-detail',
      slug: 'flowers-ring-detail',
      name: 'Flowers Ring Detail',
      description: 'فستان أخضر بنقشة زهور وتفاصيل حلقات معدنية.',
      price: 599,
      comparePrice: 799,
      images: [`${WOODMART_FASHION_ASSETS}/prod-3.webp`],
      categoryId: 'clothing',
      tags: ['Fashion Colored', 'Dresses'],
    },
    {
      id: 'oversized-long-t-shirt',
      slug: 'oversized-long-t-shirt',
      name: 'Oversized Long T-Shirt',
      description: 'تيشيرت واسع بخامة قطنية مريحة للاستخدام اليومي.',
      price: 499,
      comparePrice: 650,
      images: [`${WOODMART_FASHION_ASSETS}/prod-4.webp`],
      categoryId: 'clothing',
      tags: ['Fashion', 'Tops'],
    },
    {
      id: 'tibby-narrow-band',
      slug: 'tibby-narrow-band',
      name: 'Tibby Narrow Band',
      description: 'معطف أخضر بقصة عريضة وحزام خصر.',
      price: 599,
      comparePrice: 899,
      images: [`${WOODMART_FASHION_ASSETS}/prod-5.webp`],
      categoryId: 'clothing',
      tags: ['Fashion Colored', 'Coats'],
    },
    {
      id: 'wine-dress-top-layer',
      slug: 'wine-dress-top-layer',
      name: 'Wine Dress Top Layer',
      description: 'فستان أحمر بقصة طبقات وخامة خفيفة للمناسبات.',
      price: 599,
      comparePrice: 850,
      images: [`${WOODMART_FASHION_ASSETS}/prod-6.webp`],
      categoryId: 'clothing',
      tags: ['Fashion Flat', 'Dresses'],
    },
  ],
};

const BELLA_FASHION_ASSETS =
  '/assets/themes/tpl-003-local-market-women-fashion';

const BELLA_FASHION_DATASET: ThemePreviewDataset = {
  themeId: 'tpl-003-local-market-women-fashion',
  version: '1.0.0',
  companyName: 'BELLA',
  companySlug: 'bella-fashion',
  storeName: 'BELLA',
  currency: 'EGP',
  description: 'أزياء نسائية محلية بستايل بيلا: راحة وستايل لكل يوم.',
  categories: [
    { id: 'clothing', name: 'Blouses & Dresses', slug: 'clothing', image: `${BELLA_FASHION_ASSETS}/cat-blouses.webp` },
    { id: 'sports', name: 'Sports Wear', slug: 'sports', image: `${BELLA_FASHION_ASSETS}/cat-sports.webp` },
    { id: 'sweatpants', name: 'Sweatpants', slug: 'sweatpants', image: `${BELLA_FASHION_ASSETS}/cat-sweatpants.jpg` },
    { id: 'hoodies', name: 'Hoodies', slug: 'hoodies', image: `${BELLA_FASHION_ASSETS}/cat-hoodies.jpg` },
  ],
  products: [
    {
      id: 'ruffle-sleeve-blouse',
      slug: 'ruffle-sleeve-blouse',
      name: 'Ruffle Sleeve Blouse',
      description: 'بلوزة بأكمام كشكشة وخامة قطنية خفيفة.',
      price: 899,
      comparePrice: 1199,
      images: [`${BELLA_FASHION_ASSETS}/prod-1.webp`],
      categoryId: 'clothing',
      tags: ['Blouses & Dresses'],
    },
    {
      id: 'floral-midi-dress',
      slug: 'floral-midi-dress',
      name: 'Floral Midi Dress',
      description: 'فستان ميدي بنقشة زهور صيفية وقصة واسعة.',
      price: 1299,
      comparePrice: 1599,
      images: [`${BELLA_FASHION_ASSETS}/prod-2.webp`],
      categoryId: 'clothing',
      tags: ['Blouses & Dresses'],
    },
    {
      id: 'green-wrap-dress',
      slug: 'green-wrap-dress',
      name: 'Green Wrap Dress',
      description: 'فستان أخضر بقصة لف وخامة انسيابية.',
      price: 1499,
      comparePrice: 1899,
      images: [`${BELLA_FASHION_ASSETS}/prod-3.webp`],
      categoryId: 'clothing',
      tags: ['Blouses & Dresses'],
    },
    {
      id: 'oversized-hoodie',
      slug: 'oversized-hoodie',
      name: 'Oversized Hoodie',
      description: 'هودي أوفر سايز بخامة ثقيلة ودافية.',
      price: 999,
      comparePrice: 1299,
      images: [`${BELLA_FASHION_ASSETS}/prod-4.webp`],
      categoryId: 'hoodies',
      tags: ['Hoodies'],
    },
    {
      id: 'spring-utility-jacket',
      slug: 'spring-utility-jacket',
      name: 'Spring Utility Jacket',
      description: 'جاكيت خفيف بقصة واسعة وجيوب عملية.',
      price: 1599,
      comparePrice: 1999,
      images: [`${BELLA_FASHION_ASSETS}/prod-5.webp`],
      categoryId: 'clothing',
      tags: ['Spring Styles'],
    },
    {
      id: 'plaid-skirt-set',
      slug: 'plaid-skirt-set',
      name: 'Plaid Skirt Set',
      description: 'طقم بلوزة وجيبة كاروهات بخامة مريحة.',
      price: 1399,
      comparePrice: 1799,
      images: [`${BELLA_FASHION_ASSETS}/prod-6.webp`],
      categoryId: 'clothing',
      tags: ['Spring Styles'],
    },
    {
      id: 'sports-set-black',
      slug: 'sports-set-black',
      name: 'Sports Set Black',
      description: 'طقم رياضي أسود مرن يتحرك معاكي.',
      price: 899,
      comparePrice: 1099,
      images: [`${BELLA_FASHION_ASSETS}/cat-sports.webp`],
      categoryId: 'sports',
      tags: ['Sports Wear'],
    },
    {
      id: 'wide-leg-sweatpants',
      slug: 'wide-leg-sweatpants',
      name: 'Wide Leg Sweatpants',
      description: 'سويت بانتس واسع بخامة قطنية ناعمة.',
      price: 749,
      comparePrice: 999,
      images: [`${BELLA_FASHION_ASSETS}/cat-sweatpants.jpg`],
      categoryId: 'sweatpants',
      tags: ['Sweatpants'],
    },
  ],
};

const WHOLESALE_FASHION_ASSETS =
  '/assets/themes/tpl-001-bulk-commerce-women-fashion';

const WHOLESALE_FASHION_PRODUCTS: Array<[string, string, string, number, number]> = [
  ['ruffle-poplin-blouse', 'Ruffle Poplin Blouse', 'prod-1.webp', 399, 549],
  ['floral-midi-dress-bulk', 'Floral Midi Dress', 'prod-2.webp', 549, 749],
  ['sage-wrap-dress', 'Sage Wrap Dress', 'prod-3.webp', 629, 849],
  ['cotton-tank-top', 'Cotton Tank Top', 'prod-4.webp', 249, 349],
  ['utility-field-jacket', 'Utility Field Jacket', 'prod-5.webp', 899, 1199],
  ['plaid-skirt-coord', 'Plaid Skirt Coord', 'prod-6.webp', 749, 999],
  ['satin-shirt-dress', 'Satin Shirt Dress', 'cat-blouses.webp', 699, 949],
  ['sport-lounge-set', 'Sport Lounge Set', 'cat-sports.webp', 589, 799],
  ['wide-leg-sweatpants', 'Wide Leg Sweatpants', 'cat-sweatpants.jpg', 329, 449],
  ['oversized-hoodie-bulk', 'Oversized Hoodie', 'cat-hoodies.jpg', 449, 599],
];

const WHOLESALE_FASHION_DATASET: ThemePreviewDataset = {
  themeId: 'tpl-001-bulk-commerce-women-fashion',
  version: '1.0.0',
  companyName: 'Wholesale House',
  companySlug: 'wholesale-house',
  storeName: 'Wholesale House',
  currency: 'EGP',
  description: 'أزياء حريمي بالجملة — كميات أعلى وأسعار أفضل.',
  categories: [
    { id: 'clothing', name: 'Dresses & Sets', slug: 'clothing', image: `${WHOLESALE_FASHION_ASSETS}/cat-blouses.webp` },
    { id: 'sports', name: 'Sportswear', slug: 'sports', image: `${WHOLESALE_FASHION_ASSETS}/cat-sports.webp` },
    { id: 'sweatpants', name: 'Sweatpants', slug: 'sweatpants', image: `${WHOLESALE_FASHION_ASSETS}/cat-sweatpants.jpg` },
    { id: 'hoodies', name: 'Hoodies', slug: 'hoodies', image: `${WHOLESALE_FASHION_ASSETS}/cat-hoodies.jpg` },
  ],
  products: WHOLESALE_FASHION_PRODUCTS.map(([id, name, image, price, comparePrice]) => ({
    id,
    slug: id,
    name,
    description: `${name} — خامة مريحة وقصة عملية مناسبة للبيع بالجملة.`,
    price,
    comparePrice,
    images: [`${WHOLESALE_FASHION_ASSETS}/${image}`],
    categoryId: 'clothing',
    tags: ['Wholesale', 'Fashion'],
  })),
};

const BABY_SHOP_ASSETS =
  '/assets/themes/tpl-010-multi-department-kids-fashion';

const BABY_SHOP_DATASET: ThemePreviewDataset = {
  themeId: 'tpl-010-multi-department-kids-fashion',
  version: '1.2.0',
  companyName: 'SmartBaby',
  companySlug: 'smartbaby',
  storeName: 'SmartBaby',
  currency: 'EGP',
  description: 'مستلزمات وأجهزة البيبي: أجهزة مراقبة، زجاجات، عربيات، وكراسي طعام.',
  logo: `${BABY_SHOP_ASSETS}/header-logo.png`,
  categories: [
    { id: 'monitors', name: 'أجهزة مراقبة', slug: 'monitors', image: `${BABY_SHOP_ASSETS}/1.0-4-300x300.jpg` },
    { id: 'bottles', name: 'زجاجات', slug: 'bottles', image: `${BABY_SHOP_ASSETS}/2.1-1-300x300.jpg` },
    { id: 'strollers', name: 'عربيات أطفال', slug: 'strollers', image: `${BABY_SHOP_ASSETS}/3.0-6-300x300.jpg` },
    { id: 'highchairs', name: 'كراسي طعام', slug: 'highchairs', image: `${BABY_SHOP_ASSETS}/1.0-5-300x300.jpg` },
    { id: 'baby-sets', name: 'أطقم مواليد', slug: 'baby-sets', image: `${BABY_SHOP_ASSETS}/16-600x550.jpg` },
    { id: 'toys', name: 'ألعاب تعليمية', slug: 'toys', image: `${BABY_SHOP_ASSETS}/18-600x550.jpg` },
  ],
  products: [
    {
      id: 'baby-monitor-camera',
      slug: 'baby-monitor-camera',
      name: 'جهاز مراقبة بيبي بالكاميرا',
      description: 'كاميرا مراقبة بوصلة ليلية وشاشة استقبال، متابعة صوت وصورة لطفلك على مدار اليوم.',
      price: 2190,
      comparePrice: 2590,
      images: [`${BABY_SHOP_ASSETS}/1.0-4-300x300.jpg`, `${BABY_SHOP_ASSETS}/1.1-2-300x300.jpg`],
      categoryId: 'monitors',
      tags: ['أجهزة مراقبة', 'بيبي'],
    },
    {
      id: 'baby-monitor-audio',
      slug: 'baby-monitor-audio',
      name: 'جهاز مراقبة صوتي رقمي',
      description: 'جهاز مراقبة صوتي بمدى بعيد وإضاءة ليلية هادئة، مناسب لغرفة الطفل.',
      price: 1450,
      comparePrice: 1690,
      images: [`${BABY_SHOP_ASSETS}/1.1-2-300x300.jpg`],
      categoryId: 'monitors',
      tags: ['أجهزة مراقبة', 'بيبي'],
    },
    {
      id: 'baby-monitor-screen',
      slug: 'baby-monitor-screen',
      name: 'جهاز مراقبة بشاشة ملونة',
      description: 'شاشة استقبال ملونة بحجم كبير مع إضاءة ليلية وحساس صوت.',
      price: 2450,
      comparePrice: 2890,
      images: [`${BABY_SHOP_ASSETS}/2.1-3-300x300.jpg`],
      categoryId: 'monitors',
      tags: ['أجهزة مراقبة', 'شاشة'],
    },
    {
      id: 'baby-monitor-motorola',
      slug: 'baby-monitor-motorola',
      name: 'جهاز مراقبة Motorola',
      description: 'جهاز مراقبة عملي بمدى بعيد وجودة صوت واضحة لغرفة الطفل.',
      price: 1850,
      comparePrice: 2150,
      images: [`${BABY_SHOP_ASSETS}/6.0-4-300x300.jpg`],
      categoryId: 'monitors',
      tags: ['أجهزة مراقبة', 'بيبي'],
    },
    {
      id: 'baby-monitor-nightlight',
      slug: 'baby-monitor-nightlight',
      name: 'جهاز مراقبة بوصلة ليلية',
      description: 'جهاز مراقبة مع إضاءة ليلية متعددة الألوان وأصوات مهدئة.',
      price: 1990,
      comparePrice: 2350,
      images: [`${BABY_SHOP_ASSETS}/6.1-2-300x300.jpg`],
      categoryId: 'monitors',
      tags: ['أجهزة مراقبة', 'إضاءة'],
    },
    {
      id: 'baby-monitor-dual',
      slug: 'baby-monitor-dual',
      name: 'جهاز مراقبة مزدوج',
      description: 'جهاز مراقبة مزدوج بجهازين استقبال لتغطية أكتر من غرفة.',
      price: 2650,
      comparePrice: 3100,
      images: [`${BABY_SHOP_ASSETS}/7.0-4-300x300.jpg`],
      categoryId: 'monitors',
      tags: ['أجهزة مراقبة', 'مزدوج'],
    },
    {
      id: 'baby-monitor-wifi',
      slug: 'baby-monitor-wifi',
      name: 'جهاز مراقبة بالواي فاي',
      description: 'مراقبة عبر تطبيق الموبايل مع تسجيل ومتابعة من أي مكان.',
      price: 2890,
      comparePrice: 3390,
      images: [`${BABY_SHOP_ASSETS}/7.1-1-300x300.jpg`],
      categoryId: 'monitors',
      tags: ['أجهزة مراقبة', 'واي فاي'],
    },
    {
      id: 'baby-monitor-portable',
      slug: 'baby-monitor-portable',
      name: 'جهاز مراقبة محمول',
      description: 'جهاز مراقبة محمول بحجم صغير وبطارية طويلة الأمد.',
      price: 1750,
      comparePrice: 2050,
      images: [`${BABY_SHOP_ASSETS}/8.0-4-300x300.jpg`],
      categoryId: 'monitors',
      tags: ['أجهزة مراقبة', 'محمول'],
    },
    {
      id: 'avent-natural-bottle',
      slug: 'avent-natural-bottle',
      name: 'زجاجة Avent الطبيعية 260 مل',
      description: 'زجاجة رضاعة بحلمة سيليكون ناعمة وفتحة تهوية مضادة للمغص.',
      price: 320,
      comparePrice: 380,
      images: [`${BABY_SHOP_ASSETS}/2.1-1-300x300.jpg`],
      categoryId: 'bottles',
      tags: ['زجاجات', 'رضاعة'],
    },
    {
      id: 'classic-feeding-bottle',
      slug: 'classic-feeding-bottle',
      name: 'زجاجة رضاعة كلاسيك',
      description: 'زجاجة بسيطة سهلة التنظيف مناسبة للاستخدام اليومي.',
      price: 350,
      comparePrice: 410,
      images: [`${BABY_SHOP_ASSETS}/1.0-1-300x300.jpg`],
      categoryId: 'bottles',
      tags: ['زجاجات', 'رضاعة'],
    },
    {
      id: 'anti-colic-bottle',
      slug: 'anti-colic-bottle',
      name: 'زجاجة ضد المغص 160 مل',
      description: 'تصميم مضاد للمغص بتهوية سفلية وحلمة مريحة للأطفال حديثي الولادة.',
      price: 320,
      comparePrice: 390,
      images: [`${BABY_SHOP_ASSETS}/8.0-1-300x300.jpg`],
      categoryId: 'bottles',
      tags: ['زجاجات', 'رضاعة'],
    },
    {
      id: 'silicone-bottle',
      slug: 'silicone-bottle',
      name: 'زجاجة بحلمة سيليكون',
      description: 'زجاجة بحلمة سيليكون مرنة وآمنة على لثة الطفل.',
      price: 350,
      comparePrice: 420,
      images: [`${BABY_SHOP_ASSETS}/7.0-1-300x300.jpg`],
      categoryId: 'bottles',
      tags: ['زجاجات', 'سيليكون'],
    },
    {
      id: 'travel-stroller',
      slug: 'travel-stroller',
      name: 'عربية أطفال متعددة الاستخدامات',
      description: 'عربية قابلة للطي بأكثر من وضعية، مناسبة للنوم والمشاوير والسفر.',
      price: 5100,
      comparePrice: 5900,
      images: [`${BABY_SHOP_ASSETS}/3.0-6-300x300.jpg`],
      categoryId: 'strollers',
      tags: ['عربيات', 'سفر'],
    },
    {
      id: 'compact-stroller',
      slug: 'compact-stroller',
      name: 'عربية سفر قابلة للطي',
      description: 'عربية خفيفة تُطوى بيد واحدة وتوفر مساحة في السيارة.',
      price: 5600,
      comparePrice: 6400,
      images: [`${BABY_SHOP_ASSETS}/4.1-3-300x300.jpg`],
      categoryId: 'strollers',
      tags: ['عربيات', 'سفر'],
    },
    {
      id: 'everyday-stroller',
      slug: 'everyday-stroller',
      name: 'عربية أطفال مدمجة',
      description: 'عربية مدمجة بعجلات مرنة وحزام أمان خمس نقاط.',
      price: 5100,
      comparePrice: 5850,
      images: [`${BABY_SHOP_ASSETS}/4.0-6-300x300.jpg`],
      categoryId: 'strollers',
      tags: ['عربيات', 'مدمجة'],
    },
    {
      id: 'light-stroller',
      slug: 'light-stroller',
      name: 'عربية خفيفة للاستخدام اليومي',
      description: 'عربية خفيفة الوزن سهلة الفتح والطي لكل يوم.',
      price: 5100,
      comparePrice: 5900,
      images: [`${BABY_SHOP_ASSETS}/8.0-6-300x300.jpg`],
      categoryId: 'strollers',
      tags: ['عربيات', 'خفيفة'],
    },
    {
      id: 'wooden-highchair',
      slug: 'wooden-highchair',
      name: 'كرسي طعام خشبي',
      description: 'كرسي طعام خشبي طبيعي بارتفاع قابل للتعديل ومسند قدم مريح.',
      price: 2700,
      comparePrice: 3100,
      images: [`${BABY_SHOP_ASSETS}/1.0-5-300x300.jpg`],
      categoryId: 'highchairs',
      tags: ['كراسي طعام', 'خشب'],
    },
    {
      id: 'adjustable-highchair',
      slug: 'adjustable-highchair',
      name: 'كرسي طعام قابل للتعديل',
      description: 'كرسي طعام عملي بثلاث وضعيات وترابيزة قابلة للفك وسهولة تنظيف.',
      price: 2500,
      comparePrice: 2950,
      images: [`${BABY_SHOP_ASSETS}/3.0-5-300x300.jpg`],
      categoryId: 'highchairs',
      tags: ['كراسي طعام', 'بيبي'],
    },
    {
      id: 'tray-highchair',
      slug: 'tray-highchair',
      name: 'كرسي طعام بترابيزة',
      description: 'كرسي طعام بترابيزة واسعة وحزام أمان ثابت.',
      price: 2700,
      comparePrice: 3150,
      images: [`${BABY_SHOP_ASSETS}/4.0-5-300x300.jpg`],
      categoryId: 'highchairs',
      tags: ['كراسي طعام', 'ترابيزة'],
    },
    {
      id: 'comfort-highchair',
      slug: 'comfort-highchair',
      name: 'كرسي طعام مريح',
      description: 'كرسي طعام مبطن بمقاسات مريحة وسهل التنظيف.',
      price: 2500,
      comparePrice: 2900,
      images: [`${BABY_SHOP_ASSETS}/3.1-3-300x300.jpg`],
      categoryId: 'highchairs',
      tags: ['كراسي طعام', 'مريح'],
    },
    {
      id: 'organic-baby-set',
      slug: 'organic-baby-set',
      name: 'طقم مواليد قطني ناعم',
      description: 'طقم مواليد من القطن العضوي بخامة مسامية مريحة على بشرة الرضيع.',
      price: 650,
      comparePrice: 780,
      images: [`${BABY_SHOP_ASSETS}/16-600x550.jpg`],
      categoryId: 'baby-sets',
      tags: ['أطقم مواليد', 'قطن'],
    },
    {
      id: 'sensory-wood-toy',
      slug: 'sensory-wood-toy',
      name: 'لعبة حسية خشبية',
      description: 'لعبة تعليمية خشبية بألوان آمنة تساعد على تطوير المهارات الحسية.',
      price: 420,
      comparePrice: 520,
      images: [`${BABY_SHOP_ASSETS}/18-600x550.jpg`],
      categoryId: 'toys',
      tags: ['ألعاب', 'خشب'],
    },
  ],
};

const BABY_GALLERY_FALLBACKS: Record<string, string[]> = {
  monitors: ['1.0-4-300x300.jpg', '1.1-2-300x300.jpg', '2.1-3-300x300.jpg', '6.1-2-300x300.jpg'],
  bottles: ['2.1-1-300x300.jpg', '1.0-1-300x300.jpg', '8.0-1-300x300.jpg', '7.0-1-300x300.jpg'],
  strollers: ['3.0-6-300x300.jpg', '4.1-3-300x300.jpg', '4.0-6-300x300.jpg', '8.0-6-300x300.jpg'],
  highchairs: ['1.0-5-300x300.jpg', '3.0-5-300x300.jpg', '4.0-5-300x300.jpg', '3.1-3-300x300.jpg'],
  'baby-sets': ['16-600x550.jpg'],
  toys: ['18-600x550.jpg'],
};

BABY_SHOP_DATASET.products = BABY_SHOP_DATASET.products.map((product) => {
  const fallbacks = (BABY_GALLERY_FALLBACKS[product.categoryId || ''] || []).map(
    (file) => `${BABY_SHOP_ASSETS}/${file}`,
  );
  return {
    ...product,
    images: Array.from(new Set([...product.images, ...fallbacks])).slice(0, 4),
  };
});

const DAWN_ASSETS = '/assets/themes/tpl-121-classic';

const dawnGallery = (slug: string, count = 2): string[] =>
  Array.from({ length: count }, (_, index) => `${DAWN_ASSETS}/p-${slug}-${index + 1}.jpg`);

const dawnColorVariants = (
  slug: string,
  price: number,
  comparePrice: number | undefined,
  colors: string[],
) =>
  colors.map((color, index) => ({
    id: `${slug}-${index + 1}`,
    name: color,
    price,
    comparePrice,
    attributes: { Color: color },
  }));

const dawnSizeVariants = (
  slug: string,
  price: number,
  comparePrice: number | undefined,
  sizes: string[],
) =>
  sizes.map((size, index) => ({
    id: `${slug}-${index + 1}`,
    name: size,
    price,
    comparePrice,
    attributes: { Size: size },
  }));

const DAWN_DATASET: ThemePreviewDataset = {
  themeId: 'tpl-121-classic',
  version: '1.0.0',
  companyName: 'MONO',
  companySlug: 'dawn',
  storeName: 'MONO',
  currency: 'EGP',
  description: 'DAWN — حقائب وأحذية جلدية بتصميم صناعي وخامات فاخرة.',
  categories: [
    {
      id: 'bags',
      name: 'شنط',
      slug: 'bags',
      description: 'شنط كتف وكروس وميني بأشكال هندسية وخامات جلد طبيعي.',
      image: `${DAWN_ASSETS}/collage-bags.jpg`,
    },
    {
      id: 'shoes',
      name: 'أحذية',
      slug: 'shoes',
      description: 'صنادل وبوت بخطوط نظيفة وكعب مريح للاستخدام اليومي.',
      image: `${DAWN_ASSETS}/collage-shoes.jpg`,
    },
  ],
  products: [
    {
      id: 'small-convertible-flex-bag-cappuccino',
      slug: 'small-convertible-flex-bag-cappuccino',
      name: 'حقيبة فليكس الصغيرة القابلة للتحويل',
      description:
        'حقيبة كتف بتصميم أوريجامي قابل للتحويل لشنطة رسغ. جلد طبيعي بتفاصيل هندسية، جيب داخلي بسحاب، وحزام كتف قابل للفك.',
      price: 3200,
      comparePrice: 3950,
      images: dawnGallery('small-convertible-flex-bag-cappuccino', 4),
      categoryId: 'bags',
      stock: 0,
      demoBadge: 'sold-out',
      tags: ['شنط', 'كروس', 'جلد طبيعي'],
      createdAt: '2026-11-28T09:00:00.000Z',
      productVariants: dawnColorVariants(
        'small-convertible-flex-bag-cappuccino',
        3200,
        3950,
        ['كابتشينو', 'كلاي', 'دينم', 'هارفست'],
      ),
      variants: dawnColorVariants(
        'small-convertible-flex-bag-cappuccino',
        3200,
        3950,
        ['كابتشينو', 'كلاي', 'دينم', 'هارفست'],
      ),
    },
    {
      id: 'studio-denim',
      slug: 'studio-denim',
      name: 'حقيبة ستوديو — دينم',
      description:
        'شنطة كتف بشكل مستطيل مدوّر وقفل ذهبي صغير. جلد دينم مطفي، جيب أمامي سريع، وحزام كتف قابل للتعديل.',
      price: 4650,
      images: dawnGallery('studio-denim'),
      categoryId: 'bags',
      stock: 6,
      tags: ['شنط', 'كتف', 'دينم'],
      createdAt: '2026-11-24T09:00:00.000Z',
      productVariants: dawnColorVariants('studio-denim', 4650, undefined, ['دينم', 'أسود']),
      variants: dawnColorVariants('studio-denim', 4650, undefined, ['دينم', 'أسود']),
    },
    {
      id: 'louise-slide-sandal',
      slug: 'louise-slide-sandal',
      name: 'صندل لويز سلايد',
      description:
        'صندل سلايد بكعب مربع منخفض وحزام عريض مبطن. نعل داخلي طري وخفيف، مناسب للوقوف الطويل.',
      price: 3950,
      comparePrice: 4300,
      images: dawnGallery('louise-slide-sandal'),
      categoryId: 'shoes',
      stock: 9,
      tags: ['أحذية', 'صنادل'],
      createdAt: '2026-11-21T09:00:00.000Z',
      productVariants: dawnSizeVariants('louise-slide-sandal', 3950, 4300, ['36', '37', '38', '39', '40']),
      variants: dawnSizeVariants('louise-slide-sandal', 3950, 4300, ['36', '37', '38', '39', '40']),
    },
    {
      id: 'mini-naomi-bag-harvest',
      slug: 'mini-naomi-bag-harvest',
      name: 'حقيبة ميني نعومي — هارفست',
      description:
        'نسخة ميني من حقيبة نعومي بقفل معدني وحزام كتف رفيع. حجم صغير يكفي الموبايل والكارت والمفاتيح.',
      price: 2990,
      comparePrice: 3150,
      images: dawnGallery('mini-naomi-bag-harvest'),
      categoryId: 'bags',
      stock: 0,
      demoBadge: 'sold-out',
      tags: ['شنط', 'ميني'],
      createdAt: '2026-11-18T09:00:00.000Z',
      productVariants: dawnColorVariants('mini-naomi-bag-harvest', 2990, 3150, ['هارفست', 'عاجي']),
      variants: dawnColorVariants('mini-naomi-bag-harvest', 2990, 3150, ['هارفست', 'عاجي']),
    },
    {
      id: 'helix-denim',
      slug: 'helix-denim',
      name: 'حقيبة هيليكس — ملتي كولور',
      description:
        'شنطة بشكل حلزوني بطبقات لونية وأزرار معدنية. مساحة داخلية مبطنة وحزام كتف مريح.',
      price: 4700,
      images: dawnGallery('helix-denim'),
      categoryId: 'bags',
      stock: 4,
      tags: ['شنط', 'كتف', 'ملتي كولور'],
      createdAt: '2026-11-14T09:00:00.000Z',
      productVariants: dawnColorVariants('helix-denim', 4700, undefined, ['ملتي كولور']),
      variants: dawnColorVariants('helix-denim', 4700, undefined, ['ملتي كولور']),
    },
    {
      id: 'bo-ivy-black',
      slug: 'bo-ivy-black',
      name: 'حقيبة بو آيفي — زمردي',
      description:
        'شنطة كتف بشكل منحني وحافة علوية ناعمة. جلد ناعم وسحاب داخلي، بتشيل احتياجات اليوم كله.',
      price: 3900,
      images: dawnGallery('bo-ivy-black'),
      categoryId: 'bags',
      stock: 8,
      tags: ['شنط', 'كتف'],
      createdAt: '2026-11-10T09:00:00.000Z',
      productVariants: dawnColorVariants('bo-ivy-black', 3900, undefined, ['زمردي', 'أسود']),
      variants: dawnColorVariants('bo-ivy-black', 3900, undefined, ['زمردي', 'أسود']),
    },
    {
      id: 'pleated-heel-mule',
      slug: 'pleated-heel-mule',
      name: 'مول بليتيد هيل',
      description:
        'مول بكعب مكشوف وحزام أمامي بليتيد. جلد مبطن ونعل خارجي مانع للانزلاق.',
      price: 4950,
      images: dawnGallery('pleated-heel-mule'),
      categoryId: 'shoes',
      stock: 5,
      tags: ['أحذية', 'مول'],
      createdAt: '2026-11-06T09:00:00.000Z',
      productVariants: dawnSizeVariants('pleated-heel-mule', 4950, undefined, ['36', '37', '38', '39']),
      variants: dawnSizeVariants('pleated-heel-mule', 4950, undefined, ['36', '37', '38', '39']),
    },
    {
      id: 'brick-apple',
      slug: 'brick-apple',
      name: 'حقيبة بريك — كاشمير روز',
      description:
        'حقيبة هارد كيس بمقبض أفعواني وقفل مغناطيسي. شكل معماري وقاعدة ثابتة تحافظ على الوقفة.',
      price: 3850,
      images: dawnGallery('brick-apple'),
      categoryId: 'bags',
      stock: 7,
      tags: ['شنط', 'هارد كيس'],
      createdAt: '2026-11-02T09:00:00.000Z',
      productVariants: dawnColorVariants('brick-apple', 3850, undefined, ['كاشمير روز', 'عسلي']),
      variants: dawnColorVariants('brick-apple', 3850, undefined, ['كاشمير روز', 'عسلي']),
    },
    {
      id: 'mini-eddy-cappuccino',
      slug: 'mini-eddy-cappuccino',
      name: 'حقيبة ميني إيدي — موكا',
      description:
        'شنطة ميني بثلاث طبقات جلد وحزام طويل قابل للتعديل. حجمها صغير وتشيل الأساسيات بأناقة.',
      price: 3750,
      images: dawnGallery('mini-eddy-cappuccino'),
      categoryId: 'bags',
      stock: 12,
      tags: ['شنط', 'ميني', 'كروس'],
      createdAt: '2026-10-29T09:00:00.000Z',
      productVariants: dawnColorVariants('mini-eddy-cappuccino', 3750, undefined, ['موكا', 'عاجي']),
      variants: dawnColorVariants('mini-eddy-cappuccino', 3750, undefined, ['موكا', 'عاجي']),
    },
    {
      id: 'art-deco-cyclamen',
      slug: 'art-deco-cyclamen',
      name: 'حقيبة آرت ديكو — سيكلامن',
      description:
        'شنطة كروس بتصميم آرت ديكو وخطوط هندسية. جلد ناعم وسلسلة معدنية قابلة للفك.',
      price: 1650,
      comparePrice: 3750,
      images: dawnGallery('art-deco-cyclamen'),
      categoryId: 'bags',
      stock: 5,
      tags: ['شنط', 'كروس', 'عرض'],
      createdAt: '2026-10-25T09:00:00.000Z',
      productVariants: dawnColorVariants('art-deco-cyclamen', 1650, 3750, ['سيكلامن']),
      variants: dawnColorVariants('art-deco-cyclamen', 1650, 3750, ['سيكلامن']),
    },
    {
      id: 'bo-soft-strap-brown',
      slug: 'bo-soft-strap-brown',
      name: 'حقيبة بو سوفت ستراب — بني',
      description:
        'شنطة كتف بحزام جلدي عريض وطري. جيبين داخليين وسحاب علوي مغطى بلحام مخفي.',
      price: 3650,
      images: dawnGallery('bo-soft-strap-brown'),
      categoryId: 'bags',
      stock: 10,
      tags: ['شنط', 'كتف'],
      createdAt: '2026-10-21T09:00:00.000Z',
      productVariants: dawnColorVariants('bo-soft-strap-brown', 3650, undefined, ['بني', 'أسود']),
      variants: dawnColorVariants('bo-soft-strap-brown', 3650, undefined, ['بني', 'أسود']),
    },
    {
      id: 'puff-large-latte',
      slug: 'puff-large-latte',
      name: 'حقيبة باف لارج — لاتيه',
      description:
        'شنطة توت كبيرة بحجم يومي شاملة لابتوب ١٣ بوصة. حزام كتف مبطّن وجيب داخلي للأوراق.',
      price: 5200,
      images: dawnGallery('puff-large-latte'),
      categoryId: 'bags',
      stock: 6,
      tags: ['شنط', 'توت', 'شغل'],
      createdAt: '2026-10-17T09:00:00.000Z',
      productVariants: dawnColorVariants('puff-large-latte', 5200, undefined, ['لاتيه', 'زيتوني']),
      variants: dawnColorVariants('puff-large-latte', 5200, undefined, ['لاتيه', 'زيتوني']),
    },
    {
      id: 'small-naomi-gummy',
      slug: 'small-naomi-gummy',
      name: 'حقيبة نعومي الصغيرة — جومي',
      description:
        'شنطة صغيرة بقفل نحاسي وحزام كتف رفيع. لون جومي لامع وتفاصيل مطبوعة بإيد.',
      price: 4850,
      images: dawnGallery('small-naomi-gummy'),
      categoryId: 'bags',
      stock: 3,
      tags: ['شنط', 'ميني'],
      createdAt: '2026-10-13T09:00:00.000Z',
      productVariants: dawnColorVariants('small-naomi-gummy', 4850, undefined, ['جومي']),
      variants: dawnColorVariants('small-naomi-gummy', 4850, undefined, ['جومي']),
    },
    {
      id: 'stormi-olive-leaf',
      slug: 'stormi-olive-leaf',
      name: 'حقيبة ستورمي — أوليف ليف',
      description:
        'شنطة كتف بجيوب أمامية متعددة وقفل ضغط. لون زيتوني هادي وخامة جلد مطفي.',
      price: 5450,
      images: dawnGallery('stormi-olive-leaf'),
      categoryId: 'bags',
      stock: 4,
      tags: ['شنط', 'كتف'],
      createdAt: '2026-10-09T09:00:00.000Z',
      productVariants: dawnColorVariants('stormi-olive-leaf', 5450, undefined, ['أوليف ليف']),
      variants: dawnColorVariants('stormi-olive-leaf', 5450, undefined, ['أوليف ليف']),
    },
    {
      id: 'hobo-m-latte',
      slug: 'hobo-m-latte',
      name: 'حقيبة هوبو ميديم — لاتيه',
      description:
        'شنطة هوبو بحجم متوسط وقاعدة ناعمة بتريح على الكتف. سحاب داخلي وجيبين.',
      price: 4200,
      images: dawnGallery('hobo-m-latte'),
      categoryId: 'bags',
      stock: 8,
      tags: ['شنط', 'كتف', 'هوبو'],
      createdAt: '2026-10-05T09:00:00.000Z',
      productVariants: dawnColorVariants('hobo-m-latte', 4200, undefined, ['لاتيه']),
      variants: dawnColorVariants('hobo-m-latte', 4200, undefined, ['لاتيه']),
    },
    {
      id: 'mini-sera-tote-butter',
      slug: 'mini-sera-tote-butter',
      name: 'حقيبة ميني سيرا توت — بتر',
      description:
        'توت ميني بمقبض علوي ثابت وقفل مطوي. خامة جلد مطفية وحجم مناسب للخروجات السريعة.',
      price: 3650,
      images: dawnGallery('mini-sera-tote-butter'),
      categoryId: 'bags',
      stock: 9,
      tags: ['شنط', 'توت', 'ميني'],
      createdAt: '2026-10-01T09:00:00.000Z',
      productVariants: dawnColorVariants('mini-sera-tote-butter', 3650, undefined, ['بتر']),
      variants: dawnColorVariants('mini-sera-tote-butter', 3650, undefined, ['بتر']),
    },
    {
      id: 'mini-woven-bag-latte',
      slug: 'mini-woven-bag-latte',
      name: 'حقيبة ميني ووفن — لاتيه',
      description:
        'شنطة ميني بضفيرة يدوية وتفاصيل معدنية. حجم صغير بحزام كتف قابل للتعديل.',
      price: 2450,
      comparePrice: 3750,
      images: dawnGallery('mini-woven-bag-latte'),
      categoryId: 'bags',
      stock: 6,
      tags: ['شنط', 'ميني', 'عرض'],
      createdAt: '2026-09-27T09:00:00.000Z',
      productVariants: dawnColorVariants('mini-woven-bag-latte', 2450, 3750, ['لاتيه']),
      variants: dawnColorVariants('mini-woven-bag-latte', 2450, 3750, ['لاتيه']),
    },
  ],
};

const SOUQ_AUTO_ASSETS = '/assets/themes/tpl-087-souq-auto-market';

const souqAutoGallery = (slug: string): string[] => [
  `${SOUQ_AUTO_ASSETS}/p-${slug}-1.jpg`,
  `${SOUQ_AUTO_ASSETS}/p-${slug}-2.jpg`,
];

const souqAutoBrandVariants = (
  slug: string,
  price: number,
  comparePrice: number | undefined,
  brands: string[],
) =>
  brands.map((brand, index) => ({
    id: `${slug}-${index + 1}`,
    name: brand,
    price,
    comparePrice,
    attributes: { 'الماركة': brand },
  }));

const SOUQ_AUTO_DATASET: ThemePreviewDataset = {
  themeId: 'tpl-087-souq-auto-market',
  version: '1.0.0',
  companyName: 'SOUQ PARTS',
  companySlug: 'souq-parts',
  storeName: 'SOUQ PARTS',
  currency: 'EGP',
  logo: null,
  description: 'سوق القطع — قطع غيار أصلية وبديلة للمحلات والورش بأسعار جملة وفاتورة ضريبية.',
  categories: [
    {
      id: 'brakes',
      name: 'فرامل',
      slug: 'brakes',
      description: 'تيل وأقراص وأطقم فرامل أمامية وخلفية.',
      image: `${SOUQ_AUTO_ASSETS}/p-brake-disc-1.jpg`,
    },
    {
      id: 'filters',
      name: 'فلاتر',
      slug: 'filters',
      description: 'فلاتر هواء وزيت وتكييف بأرقام مصنع مطابقة.',
      image: `${SOUQ_AUTO_ASSETS}/p-air-filter-1.jpg`,
    },
    {
      id: 'oils',
      name: 'زيوت وسوائل',
      slug: 'oils',
      description: 'زيوت موتور وفتيس وسوائل تبريد.',
      image: `${SOUQ_AUTO_ASSETS}/p-oil-1.jpg`,
    },
    {
      id: 'ignition',
      name: 'كهرباء وإشعال',
      slug: 'ignition',
      description: 'بوجيهات وطقم أسلاك إشعال.',
      image: `${SOUQ_AUTO_ASSETS}/p-spark-plugs-1.jpg`,
    },
    {
      id: 'suspension',
      name: 'تعليق ومساعدين',
      slug: 'suspension',
      description: 'مساعدين ويايات ومقصات.',
      image: `${SOUQ_AUTO_ASSETS}/p-shock-1.jpg`,
    },
    {
      id: 'tires',
      name: 'إطارات وجنوط',
      slug: 'tires',
      description: 'إطارات وجنوط بمقاسات مختلفة.',
      image: `${SOUQ_AUTO_ASSETS}/p-tire-1.jpg`,
    },
  ],
  products: [
    {
      id: 'brake-pads-ceramic',
      slug: 'brake-pads-ceramic',
      name: 'تيل فرامل سيراميك',
      description:
        'تيل فرامل سيراميك بأداء هادي وغبار أقل على الجنوط. مناسب للاستخدام اليومي والمشاوير الطويلة، ومتوافق مع أقراص الفرامل المهواة.',
      price: 1250,
      comparePrice: 1450,
      images: souqAutoGallery('brake-pads'),
      categoryId: 'brakes',
      stock: 18,
      tags: ['فرامل', 'تيل', 'سيراميك'],
      createdAt: '2026-12-10T09:00:00.000Z',
      productVariants: souqAutoBrandVariants('brake-pads-ceramic', 1250, 1450, [
        'TRW',
        'Bosch',
        'ATE',
      ]),
      variants: souqAutoBrandVariants('brake-pads-ceramic', 1250, 1450, [
        'TRW',
        'Bosch',
        'ATE',
      ]),
    },
    {
      id: 'brake-disc-vented',
      slug: 'brake-disc-vented',
      name: 'قرص فرامل مهوي',
      description:
        'قرص فرامل مهوي بتبريد أفضل وثبات أعلى تحت الحرارة. سطح مطلي ضد الصدأ ومقاس مطابق للمصنع.',
      price: 1850,
      images: souqAutoGallery('brake-disc'),
      categoryId: 'brakes',
      stock: 12,
      tags: ['فرامل', 'قرص', 'مهوي'],
      createdAt: '2026-12-08T09:00:00.000Z',
      productVariants: souqAutoBrandVariants('brake-disc-vented', 1850, undefined, [
        'Brembo',
        'TRW',
      ]),
      variants: souqAutoBrandVariants('brake-disc-vented', 1850, undefined, [
        'Brembo',
        'TRW',
      ]),
    },
    {
      id: 'air-filter-panel',
      slug: 'air-filter-panel',
      name: 'فلتر هواء بانل',
      description:
        'فلتر هواء بانل بورق مضلع عالي الكفاءة، بيحافظ على تدفق الهواء وينظف الموتور من الأتربة.',
      price: 320,
      comparePrice: 390,
      images: souqAutoGallery('air-filter'),
      categoryId: 'filters',
      stock: 30,
      tags: ['فلاتر', 'فلتر هواء'],
      createdAt: '2026-12-06T09:00:00.000Z',
      productVariants: souqAutoBrandVariants('air-filter-panel', 320, 390, [
        'Mann',
        'Bosch',
      ]),
      variants: souqAutoBrandVariants('air-filter-panel', 320, 390, [
        'Mann',
        'Bosch',
      ]),
    },
    {
      id: 'oil-5w30',
      slug: 'oil-5w30',
      name: 'زيت موتور 5W-30',
      description:
        'زيت تخليقي كامل 5W-30 لحماية الموتور في درجات الحرارة المختلفة. مناسب للبنزين والديزل الحديث.',
      price: 1450,
      comparePrice: 1650,
      images: souqAutoGallery('oil'),
      categoryId: 'oils',
      stock: 24,
      tags: ['زيوت', 'موتور', '5W-30'],
      createdAt: '2026-12-04T09:00:00.000Z',
      productVariants: souqAutoBrandVariants('oil-5w30', 1450, 1650, [
        'Mobil',
        'Castrol',
        'Shell',
      ]),
      variants: souqAutoBrandVariants('oil-5w30', 1450, 1650, [
        'Mobil',
        'Castrol',
        'Shell',
      ]),
    },
    {
      id: 'spark-plugs-iridium',
      slug: 'spark-plugs-iridium',
      name: 'بوجيهات إيريديوم (4)',
      description:
        'طقم بوجيهات إيريديوم بأربع قطع، شرر أقوى وعمر أطول واستهلاك بنزين أقل.',
      price: 980,
      images: souqAutoGallery('spark-plugs'),
      categoryId: 'ignition',
      stock: 0,
      demoBadge: 'sold-out',
      tags: ['كهرباء', 'بوجيهات', 'إيريديوم'],
      createdAt: '2026-12-02T09:00:00.000Z',
      productVariants: souqAutoBrandVariants('spark-plugs-iridium', 980, undefined, [
        'NGK',
        'Denso',
      ]),
      variants: souqAutoBrandVariants('spark-plugs-iridium', 980, undefined, [
        'NGK',
        'Denso',
      ]),
    },
    {
      id: 'shock-absorber-gas',
      slug: 'shock-absorber-gas',
      name: 'مساعد تعليق غاز',
      description:
        'مساعد تعليق غاز بثبات أعلى على المطبات وحمل أفضل. بيتحمل الأحمال اليومية وأوزان الورش.',
      price: 2350,
      images: souqAutoGallery('shock'),
      categoryId: 'suspension',
      stock: 0,
      demoBadge: 'sold-out',
      tags: ['تعليق', 'مساعدين', 'غاز'],
      createdAt: '2026-11-30T09:00:00.000Z',
      productVariants: souqAutoBrandVariants('shock-absorber-gas', 2350, undefined, [
        'KYB',
        'Monroe',
      ]),
      variants: souqAutoBrandVariants('shock-absorber-gas', 2350, undefined, [
        'KYB',
        'Monroe',
      ]),
    },
    {
      id: 'tire-17-inch',
      slug: 'tire-17-inch',
      name: 'إطار 17 بوصة',
      description:
        'إطار 17 بوصة بتركيبة كمفورت وتماسك عالي على الأسفلت المبلول. يتحمل المسافات الطويلة بهدوء.',
      price: 3450,
      comparePrice: 3950,
      images: souqAutoGallery('tire'),
      categoryId: 'tires',
      stock: 10,
      tags: ['إطارات', 'جنوط', '17 بوصة'],
      createdAt: '2026-11-28T09:00:00.000Z',
      productVariants: souqAutoBrandVariants('tire-17-inch', 3450, 3950, [
        'Michelin',
        'Bridgestone',
      ]),
      variants: souqAutoBrandVariants('tire-17-inch', 3450, 3950, [
        'Michelin',
        'Bridgestone',
      ]),
    },
    {
      id: 'coil-spring-front',
      slug: 'coil-spring-front',
      name: 'ياي تعليق أمامي',
      description:
        'ياي تعليق أمامي بسلك معالج ضد الصدأ وارتفاع مطابق للمصنع. بيرجع ارتفاع العربية الأصلي.',
      price: 1750,
      images: souqAutoGallery('spring'),
      categoryId: 'suspension',
      stock: 5,
      tags: ['تعليق', 'يايات'],
      createdAt: '2026-11-26T09:00:00.000Z',
      productVariants: souqAutoBrandVariants('coil-spring-front', 1750, undefined, [
        'Eibach',
        'KYB',
      ]),
      variants: souqAutoBrandVariants('coil-spring-front', 1750, undefined, [
        'Eibach',
        'KYB',
      ]),
    },
  ],
};

const THEME_PREVIEW_DATASETS: Record<string, ThemePreviewDataset> = {
  'tpl-029-beauty-expanse-editorial': EXPANSE_FURNITURE_DATASET,
  'tpl-001-bulk-commerce-women-fashion': WHOLESALE_FASHION_DATASET,
  'tpl-002-marketplace-multi-women-fashion': WOODMART_FASHION_DATASET,
  'tpl-003-local-market-women-fashion': BELLA_FASHION_DATASET,
  'tpl-010-multi-department-kids-fashion': BABY_SHOP_DATASET,
  'tpl-075-layali-dining': {
    themeId: 'tpl-075-layali-dining',
    version: '1.0.0',
    companyName: 'Luxe',
    companySlug: 'luxe',
    storeName: 'Luxe',
    currency: 'SAR',
    description: 'متجر العناية بالبشرة والمكياج — نسخة لوكس.',
    categories: [
      {
        id: 'layali-skincare',
        name: 'العناية بالبشرة',
        slug: 'skincare',
        image: '/assets/themes/tpl-075-layali-dining/luxe/group-1.webp',
        description: 'منتجات العناية اليومية بالبشرة',
      },
      {
        id: 'layali-makeup',
        name: 'المكياج',
        slug: 'makeup',
        image: '/assets/themes/tpl-075-layali-dining/luxe/group-2.webp',
        description: 'مكياج ودرجات تناسب كل بشرة',
      },
      {
        id: 'layali-tools',
        name: 'أدوات',
        slug: 'tools',
        image: '/assets/themes/tpl-075-layali-dining/luxe/group-3.webp',
        description: 'فرش وأدوات تطبيق',
      },
    ],
    products: [
      {
        id: 'layali-out-of-stock',
        slug: 'layali-out-of-stock',
        name: 'مزيل مكياج ديتوكس',
        description: 'مزيل مكياج منقّي ينظّف ويزيل السموم.',
        price: 296,
        images: ['/assets/themes/tpl-075-layali-dining/luxe/p1.webp'],
        mainImage: '/assets/themes/tpl-075-layali-dining/luxe/p1.webp',
        categoryId: 'layali-skincare',
        createdAt: '2026-04-27T12:00:00.000Z',
        tags: ['عناية', 'تنظيف'],
      },
      {
        id: 'layali-lip-jelly',
        slug: 'layali-lip-jelly',
        name: 'جيلي شفاه لامع',
        description: 'جيلي شفاه بلمعة خفيفة وترطيب يدوم.',
        price: 146,
        images: ['/assets/themes/tpl-075-layali-dining/luxe/p2.webp'],
        mainImage: '/assets/themes/tpl-075-layali-dining/luxe/p2.webp',
        categoryId: 'layali-makeup',
        createdAt: '2026-04-27T12:00:00.000Z',
        tags: ['مكياج', 'شفاه'],
      },
      {
        id: 'layali-lip-balm',
        slug: 'layali-lip-balm',
        name: 'بلسم شفاه بالهيالورونيك',
        description: 'بلسم مرطب بالهيالورونيك لشفاه ناعمة.',
        price: 371,
        images: ['/assets/themes/tpl-075-layali-dining/luxe/p3.webp'],
        mainImage: '/assets/themes/tpl-075-layali-dining/luxe/p3.webp',
        categoryId: 'layali-skincare',
        createdAt: '2026-04-27T12:00:00.000Z',
        tags: ['عناية', 'شفاه'],
      },
      {
        id: 'layali-blush',
        slug: 'layali-blush',
        name: 'بلاش بودرة مرطب',
        description: 'بلاش بودرة بلمسة مرطبة ودرجات طبيعية.',
        price: 296,
        images: ['/assets/themes/tpl-075-layali-dining/luxe/p4.webp'],
        mainImage: '/assets/themes/tpl-075-layali-dining/luxe/p4.webp',
        categoryId: 'layali-makeup',
        createdAt: '2026-04-27T12:00:00.000Z',
        tags: ['مكياج', 'بلاش'],
      },
      {
        id: 'layali-eyeshadow',
        slug: 'layali-eyeshadow',
        name: 'ظلال عيون مات',
        description: 'باليت ظلال بدرجات ترابية وثبات طويل.',
        price: 296,
        comparePrice: 371,
        images: ['/assets/themes/tpl-075-layali-dining/luxe/p5.webp'],
        mainImage: '/assets/themes/tpl-075-layali-dining/luxe/p5.webp',
        categoryId: 'layali-makeup',
        createdAt: '2026-04-27T12:00:00.000Z',
        tags: ['مكياج', 'عيون'],
      },
      {
        id: 'layali-cleansing-oil',
        slug: 'layali-cleansing-oil',
        name: 'زيت تنظيف ورد المسك',
        description: 'زيت تنظيف لطيف برائحة ورد المسك.',
        price: 296,
        images: ['/assets/themes/tpl-075-layali-dining/luxe/p6.webp'],
        mainImage: '/assets/themes/tpl-075-layali-dining/luxe/p6.webp',
        categoryId: 'layali-skincare',
        createdAt: '2026-04-27T12:00:00.000Z',
        tags: ['عناية', 'تنظيف'],
      },
      {
        id: 'layali-brush',
        slug: 'layali-brush',
        name: 'فرشاة البودرة النهائية',
        description: 'فرشاة ناعمة لتطبيق البودرة بلمسة نهائية.',
        price: 296,
        images: ['/assets/themes/tpl-075-layali-dining/luxe/p7.webp'],
        mainImage: '/assets/themes/tpl-075-layali-dining/luxe/p7.webp',
        categoryId: 'layali-tools',
        createdAt: '2026-04-27T12:00:00.000Z',
        tags: ['أدوات'],
      },
      {
        id: 'layali-foundation',
        slug: 'layali-foundation',
        name: 'فاونديشن سائل',
        description: 'فاونديشن سائل بتغطية قابلة للبناء.',
        price: 296,
        images: ['/assets/themes/tpl-075-layali-dining/luxe/p8.webp'],
        mainImage: '/assets/themes/tpl-075-layali-dining/luxe/p8.webp',
        categoryId: 'layali-makeup',
        createdAt: '2026-04-27T12:00:00.000Z',
        tags: ['مكياج', 'بشرة'],
      },
    ],
  },
  'tpl-121-classic': DAWN_DATASET,
  'tpl-126-classic-clean': { ...DAWN_DATASET, themeId: 'tpl-126-classic-clean' },
  'tpl-087-souq-auto-market': SOUQ_AUTO_DATASET,
};

const isRecord = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const normalizeText = (value: string): string =>
  value.trim().toLowerCase();

const normalizeProduct = (
  product: ThemePreviewProduct,
  categoryMap: Record<string, ThemePreviewCategory>,
): ThemePreviewProduct => {
  const category =
    (product.categoryId && categoryMap[product.categoryId]) ||
    (product.category?.id && categoryMap[product.category.id]) ||
    product.category;
  const images = Array.isArray(product.images) && product.images.length > 0
    ? product.images.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    : product.mainImage
      ? [product.mainImage]
      : category?.image
        ? [category.image]
        : [];

  const normalizedProduct = {
    ...product,
    categoryId: category?.id || product.categoryId,
    category,
    images,
    mainImage: images[0],
  };

  if (!normalizedProduct.productVariants && Array.isArray(normalizedProduct.variants)) {
    normalizedProduct.productVariants = normalizedProduct.variants;
  }

  if (!normalizedProduct.variants && Array.isArray(normalizedProduct.productVariants)) {
    normalizedProduct.variants = normalizedProduct.productVariants;
  }

  return normalizedProduct;
};

const normalizeDataset = (dataset: ThemePreviewDataset): ThemePreviewDataset => {
  const categoryMap = buildCategoryMap(dataset.categories);

  return {
    ...dataset,
    categories: dataset.categories.map((category) => ({ ...category })),
    products: dataset.products.map((product) => normalizeProduct(product, categoryMap)),
  };
};

const PREVIEW_CATEGORY_ALIASES: Record<string, string> = {
  'kitchen-tools': 'kitchen',
  cookware: 'kitchen',
  appliances: 'kitchen',
  'home-kitchen': 'kitchen',
  electronics: 'kitchen',
  dinnerware: 'table',
  bedding: 'table',
  'storage-organization': 'storage',
};

// 2026-12-23: قوالب قطع الغيار (085–088) بتشاور على /shop?category=parts كاسم عام
// لكل أقسام كتالوج قطع الغيار الستة — من غير المجموعة دي الصفحة بترجع فاضية.
// Object.create(null): مفاتيح prototype زي constructor/toString ما ترجعش دوال
// (BUG من مراجعة OpenCode على 4b34b5007: `.includes is not a function`).
const PREVIEW_CATEGORY_GROUPS = Object.assign(Object.create(null), {
  parts: ['brakes', 'filters', 'oils', 'ignition', 'suspension', 'tires'],
}) as Readonly<Record<string, readonly string[]>>;

const matchesCategory = (
  product: ThemePreviewProduct,
  categoryValue: string,
): boolean => {
  const normalizedToken = normalizeText(categoryValue);
  const normalizedValue = Object.prototype.hasOwnProperty.call(PREVIEW_CATEGORY_ALIASES, normalizedToken)
    ? PREVIEW_CATEGORY_ALIASES[normalizedToken]
    : normalizedToken;
  const group = PREVIEW_CATEGORY_GROUPS[normalizedValue];
  const acceptedValues: readonly string[] = group ?? [normalizedValue];
  return [
    product.categoryId,
    product.category?.id,
    product.category?.slug,
    product.category?.name,
  ]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .some((value) => acceptedValues.includes(normalizeText(value)));
};

const matchesSearch = (
  product: ThemePreviewProduct,
  searchValue: string,
): boolean => {
  const normalizedSearch = normalizeText(searchValue);
  const haystack = [
    product.name,
    product.description,
    product.category?.name || '',
    ...(Array.isArray(product.tags) ? product.tags : []),
  ]
    .join(' ')
    .toLowerCase();

  return haystack.includes(normalizedSearch);
};

const sortProducts = (
  products: ThemePreviewProduct[],
  params: ThemePreviewQueryParams,
): ThemePreviewProduct[] => {
  const sortedProducts = [...products];
  const sortBy = String(params.sortBy || '').trim();
  const sortOrder = params.sortOrder === 'asc' ? 'asc' : 'desc';

  if (sortBy === 'price') {
    sortedProducts.sort((left, right) =>
      sortOrder === 'asc' ? left.price - right.price : right.price - left.price,
    );
    return sortedProducts;
  }

  if (sortBy === 'createdAt') {
    sortedProducts.sort((left, right) => {
      const leftTime = Date.parse(String(left.createdAt || 0));
      const rightTime = Date.parse(String(right.createdAt || 0));
      return sortOrder === 'asc' ? leftTime - rightTime : rightTime - leftTime;
    });
    return sortedProducts;
  }

  return sortedProducts;
};

const buildPagination = (
  total: number,
  page: number,
  limit: number,
): ThemePreviewProductsResponse['pagination'] => ({
  total,
  page,
  limit,
  pages: total === 0 ? 0 : Math.ceil(total / limit),
});

const buildArchetypeThemePreviewDataset = (
  archetypeModule: ArchetypeDatasetsModule,
  themeId: string,
  locale: 'ar' | 'en',
): ThemePreviewDataset => {
  const catalog = archetypeModule.localizeArchetypeCatalog(
    archetypeModule.resolveArchetypeCatalog(themeId),
    themeId,
    locale,
  );

  const generated: ThemePreviewDataset = {
    ...buildGeneratedThemePreviewMetadata(themeId),
    categories: catalog.categories,
    products: catalog.products,
  };

  return normalizeDataset(generated);
};

/**
 * Synchronously resolves a preview dataset for inline themes or already-cached
 * archetype datasets. When the lazy archetype module has not been cached yet,
 * this starts a background preload and returns `null` so public storefronts
 * never statically bundle `archetypeDatasets`. Sync consumers MUST handle a
 * `null` return value (or use `getThemePreviewDatasetAsync` /
 * `useActiveThemePreviewDataset`).
 */
export const getThemePreviewDataset = (
  themeId: string,
  locale: 'ar' | 'en' = 'ar',
): ThemePreviewDataset | null => {
  if (!themeId) return null;
  const dataset = THEME_PREVIEW_DATASETS[themeId];
  if (dataset) {
    return normalizeDataset(dataset);
  }

  if (!cachedArchetypeDatasetsModule) {
    void loadArchetypeDatasetsModule().catch(() => null);
    return null;
  }

  return buildArchetypeThemePreviewDataset(
    cachedArchetypeDatasetsModule,
    themeId,
    locale,
  );
};

export const getThemePreviewDatasetAsync = async (
  themeId: string,
  locale: 'ar' | 'en' = 'ar',
): Promise<ThemePreviewDataset | null> => {
  if (!themeId) return null;
  const dataset = THEME_PREVIEW_DATASETS[themeId];
  if (dataset) {
    return normalizeDataset(dataset);
  }

  const archetypeModule = await loadArchetypeDatasetsModule();
  return buildArchetypeThemePreviewDataset(archetypeModule, themeId, locale);
};

export const resolveActiveThemePreviewDataset = (
  search?: string,
  hostname?: string,
): ThemePreviewDataset | null => {
  if (isDevSandboxPreviewHost(hostname)) return null;
  const themeId = resolvePreviewThemeId(search);
  if (!themeId) return null;
  const locale = getStorefrontLocale(search, 'ar');
  return getThemePreviewDataset(themeId, locale);
};

export const resolveActiveThemePreviewDatasetAsync = async (
  search?: string,
  hostname?: string,
): Promise<ThemePreviewDataset | null> => {
  if (isDevSandboxPreviewHost(hostname)) return null;
  const themeId = resolvePreviewThemeId(search);
  if (!themeId) return null;
  const locale = getStorefrontLocale(search, 'ar');
  return getThemePreviewDatasetAsync(themeId, locale);
};

export const preloadActiveThemePreviewDataset = async (
  search?: string,
): Promise<ThemePreviewDataset | null> =>
  resolveActiveThemePreviewDatasetAsync(search);

export const resolveThemeCatalogPreviewKey = (search?: string): string => {
  const themeId = resolvePreviewThemeId(search);
  if (!themeId) return '';
  const locale = getStorefrontLocale(search, 'ar');
  const inlineDataset = THEME_PREVIEW_DATASETS[themeId];
  const version = inlineDataset?.version ?? '1.0.0';
  return `${themeId}:${version}:${locale}`;
};

export const filterThemePreviewProducts = (
  dataset: ThemePreviewDataset,
  params: ThemePreviewQueryParams = {},
): ThemePreviewProductsResponse => {
  const page = Number.isFinite(Number(params.page)) && Number(params.page) > 0
    ? Math.round(Number(params.page))
    : 1;
  const limit = Number.isFinite(Number(params.limit)) && Number(params.limit) > 0
    ? Math.round(Number(params.limit))
    : 12;

  const filteredProducts = sortProducts(
    dataset.products.filter((product) => {
      if (params.category && !matchesCategory(product, params.category)) {
        return false;
      }

      if (params.search && !matchesSearch(product, params.search)) {
        return false;
      }

      if (typeof params.minPrice === 'number' && product.price < params.minPrice) {
        return false;
      }

      if (typeof params.maxPrice === 'number' && product.price > params.maxPrice) {
        return false;
      }

      return true;
    }),
    params,
  );

  const offset = (page - 1) * limit;

  return {
    data: filteredProducts.slice(offset, offset + limit),
    pagination: buildPagination(filteredProducts.length, page, limit),
  };
};

export const findThemePreviewProduct = (
  dataset: ThemePreviewDataset,
  idOrSlug: string,
): ThemePreviewProduct | null => {
  const normalizedValue = normalizeText(idOrSlug);

  return (
    dataset.products.find((product) =>
      normalizeText(product.id) === normalizedValue ||
      normalizeText(product.slug) === normalizedValue,
    ) || null
  );
};

export const getThemePreviewProductRecommendations = (
  dataset: ThemePreviewDataset,
  productIdOrSlug: string,
  mode: RecommendationMode,
  limit = 4,
): ThemePreviewProduct[] => {
  const seedProduct = findThemePreviewProduct(dataset, productIdOrSlug);
  if (!seedProduct) {
    return [];
  }

  const preferredIds =
    mode === 'bundle'
      ? seedProduct.bundleProductIds || []
      : seedProduct.relatedProductIds || [];
  const preferredProducts = preferredIds
    .map((productId) => findThemePreviewProduct(dataset, productId))
    .filter((product): product is ThemePreviewProduct => Boolean(product))
    .filter((product) => product.id !== seedProduct.id);

  const fallbackProducts = dataset.products.filter(
    (product) =>
      product.id !== seedProduct.id &&
      product.categoryId === seedProduct.categoryId &&
      !preferredProducts.some((candidate) => candidate.id === product.id),
  );

  const crossCategoryFallback = dataset.products.filter(
    (product) =>
      product.id !== seedProduct.id &&
      product.categoryId !== seedProduct.categoryId &&
      !preferredProducts.some((candidate) => candidate.id === product.id) &&
      !fallbackProducts.some((candidate) => candidate.id === product.id),
  );

  return [...preferredProducts, ...fallbackProducts, ...crossCategoryFallback].slice(
    0,
    Math.max(1, limit),
  );
};

export const applyThemePreviewSettingsPatch = <
  T extends {
    company?: Record<string, any>;
    storefront?: Record<string, any>;
    storefrontSettings?: Record<string, any>;
  },
>(
  settings: T,
  previewThemeId: string,
  previewSource: string = resolvePreviewSource(),
  hostname?: string,
): T => {
  if (
    !previewThemeId ||
    previewSource !== 'marketplace' ||
    isDevSandboxPreviewHost(hostname)
  ) {
    return settings;
  }

  const inlineDataset = THEME_PREVIEW_DATASETS[previewThemeId];
  const datasetMeta = inlineDataset || buildGeneratedThemePreviewMetadata(previewThemeId);

  const company = isRecord(settings.company) ? settings.company : {};
  const companySettings = isRecord(company.settings) ? company.settings : {};
  const storefront = isRecord(settings.storefront) ? settings.storefront : {};
  const storefrontRuntimeSettings = isRecord(storefront.settings) ? storefront.settings : {};
  const publicStorefrontSettings = isRecord(settings.storefrontSettings)
    ? settings.storefrontSettings
    : {};
  const resolvedCurrency =
    previewThemeId === 'tpl-075-layali-dining'
      ? 'SAR'
      : String(
          storefrontRuntimeSettings['currency'] ||
            publicStorefrontSettings['currency'] ||
            company['currency'] ||
            datasetMeta.currency,
        ).trim() || datasetMeta.currency;

  return {
    ...settings,
    company: {
      ...company,
      name: datasetMeta.companyName,
      slug: datasetMeta.companySlug,
      logo: inlineDataset?.logo ?? company.logo ?? null,
      currency: resolvedCurrency,
      settings: {
        ...companySettings,
        description: datasetMeta.description,
      },
    },
    storefront: {
      ...storefront,
      settings: {
        ...storefrontRuntimeSettings,
        storeName: datasetMeta.storeName,
        currency: resolvedCurrency,
        description: datasetMeta.description,
      },
    },
    storefrontSettings: {
      ...publicStorefrontSettings,
      storeName: datasetMeta.storeName,
      description: datasetMeta.description,
      currency: resolvedCurrency,
      companySlug: datasetMeta.companySlug,
    },
  };
};
