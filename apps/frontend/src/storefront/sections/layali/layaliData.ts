/**
 * Layali — layered marketplace clone of the "Luxe" beauty storefront.
 * All preview media is self-hosted under
 * /assets/themes/tpl-075-layali-dining/luxe.
 */
import type { Product } from '../../services/storefrontProducts';

export const layaliAsset = (file: string) =>
  `/assets/themes/tpl-075-layali-dining/luxe/${file}`;

export interface LayaliDemoProduct {
  id: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  inStock: boolean;
  hasVariants?: boolean;
  preorder?: boolean;
}

const demoProduct = (
  id: string,
  name: string,
  price: number,
  image: string,
  extra: Partial<LayaliDemoProduct> = {},
): LayaliDemoProduct => ({
  id,
  name,
  price,
  image: layaliAsset(image),
  inStock: true,
  ...extra,
});

export const LAYALI_DEMO_PRODUCTS: LayaliDemoProduct[] = [
  demoProduct('layali-out-of-stock', 'مزيل مكياج ديتوكس', 296, 'p1.webp', {
    inStock: false,
  }),
  demoProduct('layali-lip-jelly', 'جيلي شفاه لامع', 146, 'p2.webp', {
    hasVariants: true,
  }),
  demoProduct('layali-lip-balm', 'بلسم شفاه بالهيالورونيك', 371, 'p3.webp'),
  demoProduct('layali-blush', 'بلاش بودرة مرطب', 296, 'p4.webp'),
  demoProduct('layali-eyeshadow', 'ظلال عيون مات', 296, 'p5.webp', {
    comparePrice: 371,
  }),
  demoProduct('layali-cleansing-oil', 'زيت تنظيف ورد المسك', 296, 'p6.webp', {
    preorder: true,
  }),
  demoProduct('layali-brush', 'فرشاة البودرة النهائية', 296, 'p7.webp'),
  demoProduct('layali-foundation', 'فاونديشن سائل', 296, 'p8.webp'),
];

export const LAYALI_TABS = [
  { label: 'جـــــــديـد' },
  { label: 'يبـــــــــــاع ســــــــريـــــعا' },
  { label: 'تخفيضـــــــــات الموســـــــــــــم' },
];

export interface LayaliHeroSlide {
  image: string;
  mobileImage: string;
  title: string;
  description: string;
  ctaText: string;
  align: 'start' | 'end';
}

export const LAYALI_HERO_SLIDES: LayaliHeroSlide[] = [
  {
    image: layaliAsset('hero-1.webp'),
    mobileImage: layaliAsset('hero-1-mobile.png'),
    title: 'دلّعي بشرتك كل يوم',
    description: 'عناية تحسّينها من أول لمسة',
    ctaText: 'اكتشفي الروتين',
    align: 'start',
  },
  {
    image: layaliAsset('hero-2.webp'),
    mobileImage: layaliAsset('hero-2-mobile.png'),
    title: 'جمالك يبدأ من بشرتك',
    description: 'منتجات تبرز جمالك الطبيعي',
    ctaText: 'تسوّقي الحين',
    align: 'end',
  },
  {
    image: layaliAsset('hero-3.webp'),
    mobileImage: layaliAsset('hero-3-mobile.png'),
    title: 'لوني المثالي موجود هنا',
    description: 'درجات تناسب كل بشرة',
    ctaText: 'اختاري درجتك',
    align: 'end',
  },
];

export const LAYALI_CREATIVE_TEXT = {
  lines: [
    { text: 'نخلّيكِ تلمعين' },
    { text: 'ببشرة مشرقة', image: 'creative-2.jpg' },
    { text: 'وجمال طبيعي', image: 'creative-3.jpg' },
  ],
};

export const LAYALI_SENSITIVE = {
  image: layaliAsset('sensitive.webp'),
  subtitle: 'لطيف وآمن على بشرتك',
  title: 'مصنوع للبشرة الحساسة',
  description: 'نصنع لك منتجات آمنة تفرق معك فعلاً وتخلّيكِ تحسين بجمالك',
  ctaText: 'تسوّقي الحين',
};

export const LAYALI_RITUAL = {
  video: layaliAsset('ritual.mp4'),
  poster: layaliAsset('ritual-poster.jpg'),
  mark: layaliAsset('sensitive-mark.png'),
  subtitle: 'لطيف وآمن على بشرتك',
  title: 'مصنوع للبشرة الحساسة',
  description: 'نصنع لك منتجات آمنة تفرق معك فعلاً وتخلّيكِ تحسين جمالك',
  ctaText: 'تسوّقي الحين',
};

export const LAYALI_SLIDER_TITLE = 'خصــــــــــــــم حتــــــــي 30%';

export interface LayaliInstagramCard {
  media: string;
  video?: boolean;
  poster?: string;
  productName: string;
  productPrice: number;
  productImage: string;
}

export const LAYALI_INSTAGRAM_CARDS: LayaliInstagramCard[] = [
  {
    media: layaliAsset('ig-1.webp'),
    productName: 'زيت الحماية النهاري',
    productPrice: 371,
    productImage: layaliAsset('igp1.webp'),
  },
  {
    media: layaliAsset('ig-2.webp'),
    productName: 'دريم بيو ريتينول',
    productPrice: 146,
    productImage: layaliAsset('igp2.webp'),
  },
  {
    media: layaliAsset('ig-3.mp4'),
    video: true,
    poster: layaliAsset('ig-3-poster.jpg'),
    productName: 'سيروم الترطيب',
    productPrice: 296,
    productImage: layaliAsset('igp3.webp'),
  },
  {
    media: layaliAsset('ig-4.mp4'),
    video: true,
    poster: layaliAsset('ig-4-poster.jpg'),
    productName: 'منظف بمستخلص الخيار',
    productPrice: 296,
    productImage: layaliAsset('igp4.webp'),
  },
];

export const LAYALI_BEFORE_AFTER = {
  before: layaliAsset('before.png'),
  after: layaliAsset('after.png'),
  beforeLabel: 'قبل الاستخدام',
  afterLabel: 'بعد الاستخدام',
  productName: 'منظف بمستخلص الخيار',
  oldPrice: 424,
  price: 296,
  productImage: layaliAsset('igp4.webp'),
};

export const LAYALI_VIDEO_SHOP = {
  video: layaliAsset('video-shop.mp4'),
  poster: layaliAsset('video-shop-poster.jpg'),
  products: [
    {
      name: 'جيلي شفاه لامع',
      price: 146,
      image: layaliAsset('p2.webp'),
    },
    {
      name: 'منظف بمستخلص الخيار',
      price: 296,
      image: layaliAsset('igp4.webp'),
    },
    {
      name: 'ماسك ورقي لتفتيح البشرة',
      price: 109,
      image: layaliAsset('mask.jpg'),
    },
  ],
};

export const LAYALI_IMAGE_GROUP = [
  { image: layaliAsset('group-1.webp'), title: 'عناية يومية لبشرة أكثر إشراقاً' },
  { image: layaliAsset('group-2.webp'), title: 'لمسة ترطيب تعيد الحيوية' },
  { image: layaliAsset('group-3.webp'), title: 'اختياراتك المفضلة في مكان واحد' },
];

export const LAYALI_ANNOUNCEMENTS = [
  'خصم صيفي يصل إلى 50% على النظارات الشمسية!',
  'منتجاتنا غير مُجرّبة على الحيوانات',
];

export interface LayaliProductDetail {
  shortDescription: string;
  sku: string;
  weight: string;
  colors: string[];
  description: string;
}

export const LAYALI_PRODUCT_DETAILS: Record<string, LayaliProductDetail> = {
  'layali-out-of-stock': {
    shortDescription: 'مزيل مكياج منقّي ينظّف ويزيل السموم بلطف',
    sku: 'Z.665711.25076799999952316901',
    weight: '150 g',
    colors: ['افتراضي'],
    description:
      'مزيل مكياج ديتوكس ينظّف البشرة بعمق ويزيل المكياج والملوثات دون أن يترك إحساسًا بالشد، ويترك البشرة ناعمة ومنعشة.',
  },
  'layali-lip-jelly': {
    shortDescription: 'جيلي شفاه بلمعة عالية لنتيجة عصيرية ولامعة',
    sku: 'Z.665711.25076799999952316911',
    weight: '10 g',
    colors: ['ابيض', 'احمر', 'وردي', 'بيبي بنك'],
    description:
      'احصلي على شفاه لامعة لا تقاوم مع جيلي الشفاه اللامع. تركيبة عصيرية تمنح لمعة كالمرآة بملمس مريح وغير لزج، تملأ شفاهك بدفعة من الترطيب وتمنح لفة زجاجية عاكسة تدوم.',
  },
  'layali-lip-balm': {
    shortDescription: 'بلسم شفاه مرطب بالهيالورونيك لترطيب يدوم',
    sku: 'Z.665711.25076799999952316922',
    weight: '12 g',
    colors: ['شفاف', 'وردي'],
    description:
      'بلسم شفاه غني بالهيالورونيك يغلق الترطيب داخل الشفاه ويحميها من الجفاف، بلمسة نهائية ناعمة وغير لزجة.',
  },
  'layali-blush': {
    shortDescription: 'بلاش بودرة مرطب بدرجات طبيعية',
    sku: 'Z.665711.25076799999952316933',
    weight: '8 g',
    colors: ['وردي', 'خوخي', 'برونزي'],
    description:
      'بلاش بودرة بلمسة مرطبة يندمج مع البشرة بسهولة ويمنح خدودك لونًا طبيعيًا يدوم طول اليوم.',
  },
  'layali-eyeshadow': {
    shortDescription: 'باليت ظلال عيون بدرجات ترابية وثبات طويل',
    sku: 'Z.665711.25076799999952316944',
    weight: '14 g',
    colors: ['ترابي', 'وردي'],
    description:
      'لوحة ظلال عيون مات بدرجات ترابية سهلة الدمج وثبات طويل، تنقلك من إطلالة نهارية هادئة إلى سموكي مسائي.',
  },
  'layali-cleansing-oil': {
    shortDescription: 'زيت تنظيف لطيف برائحة ورد المسك',
    sku: 'Z.665711.25076799999952316955',
    weight: '200 ml',
    colors: ['افتراضي'],
    description:
      'زيت تنظيف لطيف يذيب المكياج والواقي الشمسي دون إزالة زيوت البشرة الطبيعية، ويتركها نظيفة وناعمة برائحة ورد المسك.',
  },
  'layali-brush': {
    shortDescription: 'فرشاة ناعمة لتطبيق البودرة بلمسة نهائية',
    sku: 'Z.665711.25076799999952316966',
    weight: '45 g',
    colors: ['افتراضي'],
    description:
      'فرشاة بودرة بشعيرات صناعية ناعمة توزع المنتج بالتساوي وتمنح لمسة نهائية غير مصطنعة.',
  },
  'layali-foundation': {
    shortDescription: 'فاونديشن سائل بتغطية قابلة للبناء',
    sku: 'Z.665711.25076799999952316977',
    weight: '30 ml',
    colors: ['فاتح', 'متوسط', 'داكن'],
    description:
      'فاونديشن سائل خفيف القوام بتغطية قابلة للبناء ولمسة نهائية طبيعية، يوحّد لون البشرة ويبقى ثابتًا لساعات.',
  },
};

export const LAYALI_FOOTER = {  aboutTitle: 'عن لوكس',
  about:
    'نؤمن إن كل بشرة تستاهل عناية تليق فيها. منتجاتنا مصنوعة بعناية من مكونات طبيعية وآمنة، عشان تحسّين بالفرق من أول استخدام. جمالك طبيعي، واحنا بس نبرزه.',
  languageLabel: 'تغير اللغة و الموقع :',
  languageValue: 'Saudi Arabia - العربيّة',
  contactTitle: 'تواصل معنا',
  phone: '+249993535955',
  email: 'XSpqcTl3UK@zam-partner.email',
  columns: [
    {
      title: 'خدمة العملاء',
      links: [
        { label: 'تواصلي معنا', to: '/contact' },
        { label: 'سياسة الاستبدال والاسترجاع', to: '/pages/refund-policy' },
        { label: 'الأسئلة الشائعة', to: '/faq' },
        { label: 'تتبّعي طلبك', to: '/track-order' },
      ],
    },
    {
      title: 'تسوّقي',
      links: [
        { label: 'العناية بالبشرة', to: '/shop?category=skincare' },
        { label: 'المكياج', to: '/shop?category=makeup' },
        { label: 'العناية بالشعر', to: '/shop?category=haircare' },
        { label: 'العطور', to: '/shop?category=perfume' },
        { label: 'الأكثر مبيعاً', to: '/shop?sort=best-selling' },
      ],
    },
  ],
};

const layaliCategory = {
  id: 'luxe-beauty',
  name: 'الكل',
};

const buildPreviewProduct = (
  product: LayaliDemoProduct,
  index: number,
): Product => ({
  id: product.id,
  slug: product.id,
  name: product.name,
  description:
    'منتج عناية بالبشرة من مجموعة لوكس — تركيبة لطيفة وآمنة مصنوعة بعناية لبشرة أكثر إشراقاً.',
  price: product.price,
  comparePrice: product.comparePrice,
  images: [product.image],
  mainImage: product.image,
  categoryId: layaliCategory.id,
  category: layaliCategory,
  tags: ['عناية', 'بشرة'],
  stock: product.inStock ? 20 : 0,
  rating: 4.8,
  reviewCount: 12 + index,
  productVariants: [],
  variants: [],
  createdAt: '2026-04-27T12:00:00.000Z',
});

export const LAYALI_PREVIEW_PRODUCTS: Product[] = LAYALI_DEMO_PRODUCTS.map(
  buildPreviewProduct,
);
