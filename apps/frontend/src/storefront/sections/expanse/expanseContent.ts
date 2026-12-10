import type { StorefrontLocale } from '../../i18n/types';

export type ExpanseLocale = StorefrontLocale;

export type ExpanseBilingual = {
  ar: string;
  en: string;
};

export const EXPANSE_ASSET_BASE =
  '/assets/themes/tpl-029-beauty-expanse-editorial/expanse';

export const expanseAsset = (file: string): string =>
  `${EXPANSE_ASSET_BASE}/${file}`;

export const expanseCopy = (
  copy: ExpanseBilingual | undefined,
  locale: ExpanseLocale,
): string => (copy ? copy[locale] || copy.ar : '');

export interface ExpanseHeroSlide {
  id: string;
  eyebrow?: ExpanseBilingual;
  title: ExpanseBilingual;
  subtitle: ExpanseBilingual;
  cta: ExpanseBilingual;
  href: string;
  secondaryCta?: ExpanseBilingual;
  secondaryHref?: string;
  image: string;
  background: string;
  foreground: string;
  imagePosition?: string;
}

export const EXPANSE_HERO_SLIDES: ExpanseHeroSlide[] = [
  {
    id: 'kitchen',
    title: {
      ar: 'أساسيات المطبخ اللي لازم تكون عندك',
      en: 'Must-have kitchen essentials',
    },
    subtitle: {
      ar: 'الربيع وصل، وده وقت تجديد مساحة السفرة والطعام في بيتك.',
      en: "Spring has sprung and it's time to make your dinning space come to life.",
    },
    cta: { ar: 'تسوق البيت', en: 'Shop Home' },
    href: '/shop?category=furniture',
    image: expanseAsset('hero-kitchen.jpg'),
    background: '#EFEBEB',
    foreground: '#272831',
    imagePosition: 'center',
  },
  {
    id: 'planters',
    title: {
      ar: 'أصص البيت المثالية',
      en: 'The Perfect Home Planters',
    },
    subtitle: {
      ar: 'أصص ديكورية تضيف حياة لركن الشغل أو ركن القهوة في بيتك.',
      en: 'Decorative planters that will bring your home office to life.',
    },
    cta: { ar: 'تسوق الأصص', en: 'Shop Planters' },
    href: '/shop?category=planters',
    image: expanseAsset('hero-planters.jpg'),
    background: '#D3DAC9',
    foreground: '#272831',
    imagePosition: 'center',
  },
  {
    id: 'decor',
    eyebrow: { ar: 'ديكور البيت', en: 'home decor' },
    title: {
      ar: 'تصميم أوروبي خالد',
      en: 'Timeless European Design',
    },
    subtitle: {
      ar: 'اختاري من قائمتنا المختارة من البراندات المستدامة.',
      en: 'Shop from our curated list of sustainable brands.',
    },
    cta: { ar: 'اعرف أكثر', en: 'Read more' },
    href: '/collections',
    image: expanseAsset('hero-decor.png'),
    background: '#343643',
    foreground: '#EFEBEB',
    imagePosition: 'center',
  },
  {
    id: 'coffee',
    eyebrow: { ar: 'وصل حديثاً', en: 'Back in stock' },
    title: {
      ar: 'قهوة بتقفيل دقيق',
      en: 'Precision brewing',
    },
    subtitle: {
      ar: 'رجّعنا ستوك أدوات القهوة من Jonathan Adler وTom Dixon وأكتر من المصممين اللي بتحبيهم.',
      en: "We've restocked on coffee items from Jonathan Adler, Tom Dixon, and more of your favourite designers.",
    },
    cta: { ar: 'تسوق الجديد', en: 'Shop New' },
    href: '/shop?category=coffee-accessories',
    secondaryCta: { ar: 'تسوق الكل', en: 'Shop All' },
    secondaryHref: '/shop',
    image: expanseAsset('hero-coffee.jpg'),
    background: '#EFEBEB',
    foreground: '#272831',
    imagePosition: 'center',
  },
];

export interface ExpanseCategory {
  id: string;
  href: string;
  image: string;
  label: ExpanseBilingual;
}

export const EXPANSE_CATEGORIES: ExpanseCategory[] = [
  {
    id: 'furniture',
    href: '/shop?category=furniture',
    image: expanseAsset('cat-furniture.jpg'),
    label: { ar: 'أثاث', en: 'Furniture' },
  },
  {
    id: 'planters',
    href: '/shop?category=planters',
    image: expanseAsset('cat-planters.jpg'),
    label: { ar: 'أصص', en: 'Planters' },
  },
  {
    id: 'outdoor',
    href: '/shop?category=outdoor-garden-decor',
    image: expanseAsset('cat-outdoor.jpg'),
    label: { ar: 'حديقة وخارج البيت', en: 'Outdoor & Garden' },
  },
  {
    id: 'kids',
    href: '/shop?category=bergo-kids',
    image: expanseAsset('cat-kids.jpg'),
    label: { ar: 'أطفال', en: 'Kids' },
  },
  {
    id: 'coffee',
    href: '/shop?category=coffee-accessories',
    image: expanseAsset('cat-coffee.jpg'),
    label: { ar: 'أدوات القهوة', en: 'Coffee Accessories' },
  },
  {
    id: 'knives',
    href: '/shop?category=knives',
    image: expanseAsset('cat-knives.jpg'),
    label: { ar: 'سكاكين', en: 'Knives' },
  },
  {
    id: 'bookends',
    href: '/shop?category=bookends',
    image: expanseAsset('cat-bookends.jpg'),
    label: { ar: 'حوامل كتب', en: 'Bookends' },
  },
  {
    id: 'canadiana',
    href: '/shop?category=canadiana',
    image: expanseAsset('cat-canadiana.jpg'),
    label: { ar: 'كاناديانا', en: 'Canadiana' },
  },
  {
    id: 'design-icons',
    href: '/shop?category=design-icons',
    image: expanseAsset('cat-design-icons.jpg'),
    label: { ar: 'أيقونات التصميم', en: 'Design icons' },
  },
  {
    id: 'limited',
    href: '/shop?category=limited-editions',
    image: expanseAsset('cat-limited.jpg'),
    label: { ar: 'إصدارات محدودة', en: 'Limited Editions' },
  },
  {
    id: 'games',
    href: '/shop?category=games-puzzles',
    image: expanseAsset('cat-games.jpg'),
    label: { ar: 'ألعاب وألغاز', en: 'Games & Puzzles' },
  },
  {
    id: 'sale',
    href: '/shop?category=sale',
    image: expanseAsset('cat-sale.jpg'),
    label: { ar: 'تخفيضات', en: 'Sale' },
  },
];

export const EXPANSE_COFFEE_SLUGS = [
  'theo-slow-brew-coffee-maker',
  'ossidiana-espresso-coffee-maker-black',
  '90018-neapolitan-coffee-maker',
  'pulcina-espresso-maker',
  'ossidiana-espresso-maker',
];

export const EXPANSE_SPRING_SLUGS = [
  'theo-collection',
  'garject',
  'ossidiana-espresso-coffee-maker-black',
  'secrid-dutch-martin-collection',
  'eva-solo-to-go-cup',
];

export interface ExpansePromoTile {
  href: string;
  background: string;
  foreground: string;
  prefix: ExpanseBilingual;
  discount: string;
  title: ExpanseBilingual;
  image: string;
}

export const EXPANSE_PROMO_TILES: ExpansePromoTile[] = [
  {
    href: '/shop?category=coffee-accessories',
    background: '#D3DAC9',
    foreground: '#272831',
    prefix: { ar: 'خصم يصل إلى', en: 'Up to' },
    discount: '-20%',
    title: { ar: 'أدوات القهوة', en: 'Coffee accessories' },
    image: expanseAsset('prod-em-press.jpg'),
  },
  {
    href: '/shop?category=candleholders',
    background: '#EFEBEB',
    foreground: '#272831',
    prefix: { ar: 'خصم يصل إلى', en: 'Up to' },
    discount: '-15%',
    title: { ar: 'شمعدانات مختارة', en: 'Selected candleholders' },
    image: expanseAsset('prod-cobra-candles.jpg'),
  },
];

export const EXPANSE_OUTDOOR_BANNER = {
  title: {
    ar: 'اعملي واحة أحلامك في الهوا الطلق.',
    en: 'Build your dream outdoor oasis.',
  },
  primaryCta: { ar: 'تسوق الخارج', en: 'Shop Outdoor' },
  primaryHref: '/shop?category=outdoor-garden-decor',
  secondaryCta: { ar: 'تسوق الكل', en: 'Shop All' },
  secondaryHref: '/shop',
  image: expanseAsset('outdoor-banner.jpg'),
};

export const EXPANSE_BRANDS = [
  { name: 'Alessi', image: expanseAsset('brand-alessi.png'), href: '/shop?search=Alessi' },
  { name: 'Bella Tunno', image: expanseAsset('brand-bella-tunno.png'), href: '/shop?search=Bella%20Tunno' },
  { name: 'Corkcicle', image: expanseAsset('brand-corkcicle.png'), href: '/shop?search=Corkcicle' },
  { name: 'Eva Solo', image: expanseAsset('brand-eva-solo.png'), href: '/shop?search=Eva%20Solo' },
  { name: 'Georg Jensen', image: expanseAsset('brand-georg-jensen.png'), href: '/shop?search=Georg%20Jensen' },
  { name: 'Iittala', image: expanseAsset('brand-iittala.png'), href: '/shop?search=Iittala' },
  { name: 'Jonathan Adler', image: expanseAsset('brand-jonathan-adler.jpg'), href: '/shop?search=Jonathan%20Adler' },
  { name: 'Kikkerland', image: expanseAsset('brand-kikkerland.png'), href: '/shop?search=Kikkerland' },
  { name: 'Moleskine', image: expanseAsset('brand-moleskine.jpg'), href: '/shop?search=Moleskine' },
  { name: 'MoMA', image: expanseAsset('brand-moma.png'), href: '/shop?search=MoMA' },
  { name: 'Tom Dixon', image: expanseAsset('brand-tom-dixon.png'), href: '/shop?search=Tom%20Dixon' },
  { name: 'Umbra', image: expanseAsset('brand-umbra.png'), href: '/shop?search=Umbra' },
];

export const EXPANSE_NEWSLETTER = {
  title: {
    ar: 'وفري 10% على أول طلب',
    en: 'Save 10% on your first purchase',
  },
  subtitle: {
    ar: 'اشتركي النهاردة وهنبعتلك كود خصم 10% على أول طلب ليكي.',
    en: "Sign up today and we'll send you a 10% discount code towards your first purchase.",
  },
  placeholder: { ar: 'اكتبي بريدك الإلكتروني', en: 'Enter your email' },
  button: { ar: 'اشتركي', en: 'Subscribe' },
  success: {
    ar: 'تم الاشتراك! كود الخصم هيوصلك على البريد.',
    en: 'Subscribed! Your discount code is on its way.',
  },
};

export const EXPANSE_PROMO_GRID_TWO = {
  product: {
    image: expanseAsset('prod-cigar-glass.jpg'),
    badge: { ar: 'جديد', en: 'New' },
    kicker: { ar: 'وصل تاني', en: 'Restocked' },
    title: { ar: 'أساسيات الويسكي', en: 'A Whiskey essential' },
    subtitle: {
      ar: 'اجمع اللي بتحبه في كوب واحد.',
      en: 'Combine the things you love with a single glass.',
    },
    cta: { ar: 'تسوق الآن', en: 'Shop now' },
    href: '/shop?category=coffee-accessories',
  },
  shipping: {
    image: expanseAsset('ship-promo.png'),
    title: {
      ar: 'شحن مجاني على كل الطلبات فوق 100 دولار',
      en: 'Enjoy free shipping on all orders over $100',
    },
    subtitle: {
      ar: 'داخل الولايات المتحدة المتصلة.',
      en: 'Within the contigious United States',
    },
    cta: { ar: 'اعرف أكثر', en: 'Learn more' },
    href: '/shipping',
  },
};

export const EXPANSE_COUNTDOWN = {
  eyebrow: { ar: 'حتى تخفيضات الجمعة السوداء', en: 'Until Black Friday Sale' },
  title: { ar: 'تخفيضات تصل إلى 60%', en: 'Sales Up to 60% OFF' },
  units: {
    days: { ar: 'يوم', en: 'DAYS' },
    hours: { ar: 'ساعة', en: 'HOURS' },
    minutes: { ar: 'دقيقة', en: 'MINUTES' },
    seconds: { ar: 'ثانية', en: 'SECONDS' },
  },
  values: ['12', '12', '12', '12'],
};

export const EXPANSE_STORY = {
  title: { ar: 'بنخدم القاهرة من 1994.', en: 'Serving Cairo since 1994.' },
  subtitle: {
    ar: 'بفضل ثقتكم كبرنا ووصلنا لأكتر من حي. ودلوقتي بنقدم استلام محلي في اليوم التالي.',
    en: "Thanks to your business over the years we've grown to cover more neighborhoods. Now offering next-day local pickup.",
  },
  cta: { ar: 'شوف الفروع', en: 'View locations' },
  href: '/contact',
  image: expanseAsset('story-nyc.jpg'),
};

export const EXPANSE_SHOP_THE_LOOK = {
  title: { ar: 'تسوق الإطلالة', en: 'Shop the look' },
  subtitle: {
    ar: 'لمّة تفاصيل صغيرة تغيّر شكل الركنة كلها.',
    en: 'A few small details change the whole corner.',
  },
  image: expanseAsset('prod-stowit.webp'),
  productSlug: 'stowit-storage-box',
  hotspots: [
    { top: '28%', start: '22%' },
    { top: '62%', start: '73%' },
  ],
};

export const EXPANSE_FEATURES = [
  {
    icon: 'spark',
    title: { ar: 'براندات مميزة', en: 'Unique Brands' },
    description: {
      ar: 'بنختار منتجات من مصممين مستقلين وبراندات عالمية موثوقة.',
      en: 'We source products from young independent designers and established brands.',
    },
  },
  {
    icon: 'leaf',
    title: { ar: 'خامات مستدامة', en: 'Sustainable Materials' },
    description: {
      ar: 'بننتقي بعناية المنتجات المصممة باحترام للبيئة.',
      en: 'We carefully curate only products designed with the environment in mind.',
    },
  },
  {
    icon: 'pin',
    title: { ar: 'أكتر من فرع', en: 'Multiple Locations' },
    description: {
      ar: 'فروعنا موجودة في أكتر من مكان عشان توصلك أسرع.',
      en: 'Our unique stores are located across the city.',
    },
  },
];

export const EXPANSE_JOURNAL = [
  {
    category: { ar: 'منتج جديد', en: 'New Product' },
    title: {
      ar: 'جديد من Umbra: طقم القهوة المفضل عندنا',
      en: 'New from Umbra: Our Favourite Coffeeset',
    },
    image: expanseAsset('journal-umbra.jpg'),
    href: '/shop?category=coffee-accessories',
  },
  {
    category: { ar: 'عقار مميز', en: 'Featured Property' },
    title: {
      ar: 'فيلا توسكاني بسفرة خارجية مودرن',
      en: 'Featured Property: Tuscan Villa with Modern Outdoor Dining',
    },
    image: expanseAsset('journal-tuscan.jpg'),
    href: '/shop?category=outdoor-garden-decor',
  },
  {
    category: { ar: 'خارج البيت', en: 'Outdoor' },
    title: {
      ar: 'اعملي واحة أحلامك في الهوا الطلق',
      en: 'Create Your Dream Outdoor Oasis',
    },
    image: expanseAsset('journal-oasis.jpg'),
    href: '/shop?category=outdoor-garden-decor',
  },
  {
    category: { ar: 'أخبار المتجر', en: 'Store Updates' },
    title: {
      ar: 'دلوقتي بنقدم استلام محلي في اليوم التالي',
      en: 'Now Offering Next-day Local Pickup',
    },
    image: expanseAsset('journal-pickup.jpg'),
    href: '/contact',
  },
];

export interface ExpanseFooterPromo {
  title: ExpanseBilingual;
  description: ExpanseBilingual;
  cta: ExpanseBilingual;
  href: string;
  image: string;
  tone: 'sage' | 'cream' | 'ink';
}

export const EXPANSE_FOOTER_PROMOS: ExpanseFooterPromo[] = [
  {
    title: { ar: 'توفير الربيع', en: 'Spring Savings' },
    description: {
      ar: 'بنفضي ستوك الموسم اللي فات، تسوقي دلوقتي ووفري لحد 40%.',
      en: "We're clearing out last years inventory, shop now and save up to 40% off!",
    },
    cta: { ar: 'تسوق التخفيضات', en: 'Shop Sale' },
    href: '/shop?category=sale',
    image: expanseAsset('footer-promo-spring.jpg'),
    tone: 'sage',
  },
  {
    title: { ar: 'جديد من Umbra', en: 'New from Umbra' },
    description: {
      ar: 'أحدث إضافة بتقدم ساعات ومجوهرات معاصرة بتصميم مميز.',
      en: 'Our latest addition makes unique watches and contemporary jewellery.',
    },
    cta: { ar: 'تسوق Umbra', en: 'Shop Umbra' },
    href: '/shop?search=Umbra',
    image: expanseAsset('footer-promo-umbra.jpg'),
    tone: 'cream',
  },
  {
    title: { ar: 'استلام في اليوم التالي', en: 'Next-day pickup' },
    description: {
      ar: 'الاثنين - الجمعة: 10ص - 7م\nالسبت - الأحد: 11ص - 6م',
      en: 'Mon - Fri: 10am - 7pm\nSat - Sun: 11am - 6pm',
    },
    cta: { ar: 'شوف الفروع', en: 'View locations' },
    href: '/contact',
    image: expanseAsset('footer-promo-pickup.jpg'),
    tone: 'ink',
  },
];

export const EXPANSE_SECTION_COPY = {
  categoriesTitle: { ar: 'تسوق حسب الفئة', en: 'Shop by Category' },
  categoriesCta: { ar: 'شوف الكل', en: 'View all' },
  coffeeTitle: { ar: 'الأكثر مبيعاً في القهوة', en: 'Coffee Brewing Bestsellers' },
  coffeeCta: { ar: 'شوف الكل', en: 'View all' },
  springTitle: { ar: 'وصل حديثاً', en: 'Spring arrivals' },
  springCta: { ar: 'شوف الكل', en: 'View all' },
  brandsTitle: { ar: 'تسوق حسب البراند', en: 'Shop by brand' },
  journalTitle: { ar: 'من المجلة', en: 'From the journal' },
  journalCta: { ar: 'شوف الكل', en: 'View all' },
  journalLatest: { ar: 'أحدث المقالات', en: 'Latest posts' },
  shopTheLookCta: { ar: 'شوف المنتج', en: 'Shop the look' },
  soldOut: { ar: 'نفذ', en: 'SOLD OUT' },
  from: { ar: 'يبدأ من', en: 'from' },
  quickShop: { ar: 'نظرة سريعة', en: 'Quick shop' },
  addToCart: { ar: 'أضيفي للسلة', en: 'Add to cart' },
  searchPlaceholder: { ar: 'ابحثي...', en: 'Search' },
  account: { ar: 'حسابي', en: 'Account' },
  cart: { ar: 'السلة', en: 'Cart' },
  menu: { ar: 'القائمة', en: 'Menu' },
  close: { ar: 'إغلاق', en: 'Close' },
  returns: {
    ar: 'إرجاع مجاني بدون تعقيد. 30 يوم إرجاع مدفوع الشحن.',
    en: 'Hassle-free returns. 30-day postage paid returns',
  },
  newsletterPlaceholder: { ar: 'بريدك الإلكتروني', en: 'Enter your email' },
  footerAbout: { ar: 'عن المتجر', en: 'About us' },
  footerSupport: { ar: 'خدمة العملاء', en: 'Customer support' },
  footerContact: { ar: 'كلمنا', en: 'Get in touch' },
  footerFollow: { ar: 'تابعنا', en: 'Follow us' },
  footerAccept: { ar: 'بنقبل', en: 'We accept' },
  footerCurrency: { ar: 'العملة', en: 'Currency' },
  poweredBy: { ar: 'مدعوم بواسطة MaxP', en: 'Powered by MaxP' },
  terms: { ar: 'شروط الاستخدام', en: 'Terms of use' },
  privacy: { ar: 'سياسة الخصوصية', en: 'Privacy Policy' },
};

export type ExpanseSectionCopyKey = keyof typeof EXPANSE_SECTION_COPY;
