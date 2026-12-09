/**
 * Curated demo content for the tpl-031 Ritual COD beauty storefront.
 *
 * The marketplace preview mirrors the Lines / Coconut Cosmetics reference
 * merchandising (burgundy palette, Jost typography, editorial beauty media)
 * while the Arabic copy keeps the theme native to the MaxP storefront.
 * When the theme is applied to a real store the components render the
 * merchant's own products, categories and currency instead.
 */

export const BEAUTY_ASSET_BASE = '/assets/themes/tpl-031-beauty-ritual-cod/media';

export const beautyAsset = (file: string) => `${BEAUTY_ASSET_BASE}/${file}`;

export interface BeautyColorOption {
  name: string;
  value: string;
}

export interface BeautyStyleOption {
  name: string;
  image: string;
}

export interface BeautyDemoProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  gallery: string[];
  description: string;
  stock: number;
  watchers: number;
  badge?: string;
  discountPercent?: number;
  sizes: string[];
  colors: BeautyColorOption[];
  styles: BeautyStyleOption[];
  group: 'cream' | 'lip' | 'eye';
}

export interface BeautyDemoCategory {
  id: string;
  label: string;
  image: string;
}

export interface BeautyDemoReview {
  id: string;
  name: string;
  text: string;
  image: string;
  product: {
    name: string;
    price: number;
    comparePrice?: number;
    image: string;
  };
}

const COLORS: BeautyColorOption[] = [
  { name: 'أسود', value: '#000000' },
  { name: 'أبيض', value: '#FFFFFF' },
  { name: 'بني', value: '#8B4513' },
];

const SIZES = ['41', '42', '43'];

const styleSet = (images: string[]): BeautyStyleOption[] =>
  images.slice(0, 3).map((image, index) => ({
    name: `ستايل ${index + 1}`,
    image,
  }));

const description =
  'سواء كانت منتجات عضوية أو طبيعية أو مناسبة للبشرة الحساسة، فكل سيروم أو مرطب أو علاج فعّال سريريًا لروتين جمال نظيف.';

const product = (
  slug: string,
  name: string,
  image: string,
  hoverImage: string,
  group: BeautyDemoProduct['group'],
  gallery: string[],
): BeautyDemoProduct => ({
  id: `beauty-${slug}`,
  slug,
  name,
  price: 1199,
  comparePrice: 1499,
  image: beautyAsset(image),
  hoverImage: beautyAsset(hoverImage),
  gallery: gallery.map(beautyAsset),
  description,
  stock: 30,
  watchers: 46,
  badge: '-20%',
  discountPercent: 20,
  sizes: SIZES,
  colors: COLORS,
  styles: styleSet(gallery.map(beautyAsset)),
  group,
});

export const BEAUTY_DEMO_PRODUCTS: BeautyDemoProduct[] = [
  product('cucumber-extract-cleanser', 'Cucumber extract cleanser', 'cream-1.webp', 'cream-1-hover.webp', 'cream', [
    'pdp-1.webp',
    'pdp-2.webp',
    'pdp-3.webp',
    'pdp-4.webp',
    'pdp-5.webp',
    'pdp-6.webp',
  ]),
  product('cleasing-foam', 'Cleasing foam', 'cream-2.webp', 'cream-2-hover.webp', 'cream', [
    'cream-2.webp',
    'cream-2-hover.webp',
    'pdp-2.webp',
    'pdp-3.webp',
  ]),
  product('botanical-cleanser', 'Botanical cleanser', 'cream-3.webp', 'cream-3-hover.webp', 'cream', [
    'cream-3.webp',
    'cream-3-hover.webp',
    'pdp-4.webp',
    'pdp-5.webp',
  ]),
  product('rosehip-cleasing-oil', 'Rosehip cleasing oil', 'cream-4.webp', 'cream-4-hover.webp', 'cream', [
    'cream-4.webp',
    'cream-4-hover.webp',
    'pdp-1.webp',
    'pdp-6.webp',
  ]),
  product('gloss-lip-jelly', 'Gloss lip jelly', 'lip-1.webp', 'lip-1-hover.webp', 'lip', [
    'lip-1.webp',
    'lip-1-hover.webp',
    'pdp-2.webp',
  ]),
  product('hyaluronic-lip-balm', 'Hyaluronic lip balm', 'lip-2.webp', 'lip-2-hover.webp', 'lip', [
    'lip-2.webp',
    'lip-2-hover.webp',
    'pdp-3.webp',
  ]),
  product('matte-lipstick', 'Matte lipstick', 'lip-3.webp', 'lip-3-hover.webp', 'lip', [
    'lip-3.webp',
    'lip-3-hover.webp',
    'pdp-4.webp',
  ]),
  product('hydrating-pink-lipstick', 'Hydrating Pink Lipstick', 'lip-4.webp', 'lip-4-hover.webp', 'lip', [
    'lip-4.webp',
    'lip-4-hover.webp',
    'pdp-5.webp',
  ]),
  product('red-cherry-lipstick', 'Red cherry lipstick', 'lip-5.webp', 'lip-5-hover.webp', 'lip', [
    'lip-5.webp',
    'lip-5-hover.webp',
    'pdp-6.webp',
  ]),
  product('the-beautiful-tint', 'The beautiful tint', 'lip-6.webp', 'lip-6-hover.webp', 'lip', [
    'lip-6.webp',
    'lip-6-hover.webp',
    'pdp-1.webp',
  ]),
  product('soft-matte-lipstick', 'Soft matte lipstick', 'lip-7.webp', 'lip-7-hover.webp', 'lip', [
    'lip-7.webp',
    'lip-7-hover.webp',
    'pdp-2.webp',
  ]),
  product('light-work-rosehip-toner', 'Light work rosehip toner', 'lip-8.webp', 'lip-8-hover.webp', 'lip', [
    'lip-8.webp',
    'lip-8-hover.webp',
    'pdp-3.webp',
  ]),
  product('eyeshadown-palette', 'Eyeshadown palette', 'eye-1.webp', 'eye-1-hover.webp', 'eye', [
    'eye-1.webp',
    'eye-1-hover.webp',
    'pdp-4.webp',
  ]),
  product('warm-eye-shadow-palette', 'Warm eye shadow palette', 'eye-2.webp', 'eye-2-hover.webp', 'eye', [
    'eye-2.webp',
    'eye-2-hover.webp',
    'pdp-5.webp',
  ]),
  product('matte-eyeshadow', 'Matte eyeshadow', 'eye-3.webp', 'eye-3-hover.webp', 'eye', [
    'eye-3.webp',
    'eye-3-hover.webp',
    'pdp-6.webp',
  ]),
  product('touch-concealer', 'Touch concealer', 'eye-4.webp', 'eye-4-hover.webp', 'eye', [
    'eye-4.webp',
    'eye-4-hover.webp',
    'pdp-1.webp',
  ]),
];

export const BEAUTY_DEMO_CATEGORIES: BeautyDemoCategory[] = [
  { id: 'creame-oils', label: 'كريمات وزيوت', image: beautyAsset('cat-cream.jpg') },
  { id: 'eye-shadow', label: 'ظلال العيون', image: beautyAsset('cat-eye.jpg') },
  { id: 'lipstick', label: 'أحمر الشفاه', image: beautyAsset('cat-lip.jpg') },
  { id: 'accessories', label: 'إكسسوارات', image: beautyAsset('cat-accessories.jpg') },
];

export const BEAUTY_HERO = {
  eyebrow: 'الأكثر مبيعًا',
  title: 'منتجات طبيعية للعناية بالبشرة',
  cta: 'تسوقي الآن',
  video: beautyAsset('hero.mp4'),
};

export const BEAUTY_BANNERS = [
  {
    image: beautyAsset('banner-new-season.jpg'),
    eyebrow: 'العناية ببشرتك',
    title: 'موسم جديد',
    cta: 'تسوقي المجموعة',
  },
  {
    image: beautyAsset('banner-rescue.webp'),
    eyebrow: 'بكل حب',
    title: 'أنقذي بشرتك',
    cta: 'تسوقي المجموعة',
  },
];

export const BEAUTY_MARQUEE_ITEMS = ['مناسبة للبشرة الحساسة', 'أظهري لمعانك'];

export const BEAUTY_COMPARISON = {
  eyebrow: 'منتجات مميزة',
  title: 'غيّري إطلالتك بأناقة مثالية!',
  description: 'لأنك تحتاجين وقتًا لنفسك. ادمجي الجمال بداخلك',
  before: beautyAsset('compare-before.png'),
  after: beautyAsset('compare-after.png'),
  beforeLabel: 'قبل',
  afterLabel: 'بعد',
};

export const BEAUTY_BRAND_ICONS = Array.from({ length: 8 }, (_, index) =>
  beautyAsset(
    [
      'brand-1.webp',
      'brand-2.jpg',
      'brand-3.webp',
      'brand-4.webp',
      'brand-5.png',
      'brand-6.png',
      'brand-7.png',
      'brand-8.png',
    ][index] || 'brand-1.webp',
  ),
);

export const BEAUTY_NEWSLETTER = {
  title: 'اشتركي — وفّري كثيرًا!',
  body: 'اشتركي واحصلي على خصم 10% على أول طلب مع شحن مجاني. تابعي أحدث العروض والتخفيضات.',
  placeholder: 'أدخلي بريدك الإلكتروني...',
  button: 'اشتراك',
  fine: 'بإدخال بريدك الإلكتروني فإنك توافقين على الشروط والأحكام وسياسة الخصوصية.',
  image: beautyAsset('newsletter.jpg'),
  imageMobile: beautyAsset('newsletter-mobile.jpg'),
};

export const BEAUTY_PDP_POLICIES = [
  {
    title: 'سياسة الشحن والتوصيل',
    html: `
      <p>يتم تجهيز الطلبات خلال <strong>1–2 يوم عمل</strong> بعد تأكيد الدفع. يعتمد وقت التوصيل على المحافظة.</p>
      <p><strong>مواعيد التوصيل المتوقعة:</strong></p>
      <ul>
        <li>القاهرة والجيزة: 1–2 يوم عمل</li>
        <li>الإسكندرية والدلتا: 2–3 أيام عمل</li>
        <li>الصعيد والمناطق البعيدة: 3–5 أيام عمل</li>
      </ul>
      <p>تُحسب رسوم الشحن عند إتمام الطلب حسب عنوان التوصيل.</p>
      <p>ستصلك رسالة برقم التتبع بمجرد خروج الطلب من المخزن.</p>
    `,
  },
  {
    title: 'سياسة الاستبدال والاسترجاع',
    html: `
      <p>يمكنك طلب الاستبدال أو الاسترجاع خلال <strong>7 أيام</strong> من استلام المنتج.</p>
      <p>شروط الاسترجاع:</p>
      <ul>
        <li>أن يكون المنتج غير مستخدم وبعلبته الأصلية.</li>
        <li>إثبات الشراء (رقم الطلب أو الفاتورة).</li>
        <li>لا تُقبل المنتجات التالفة بسبب سوء الاستخدام.</li>
      </ul>
      <p>بعد الموافقة يمكنك اختيار منتج بديل أو رصيد بالمتجر أو استرداد المبلغ بنفس طريقة الدفع.</p>
      <p>تتم معالجة الاسترداد خلال <strong>3–7 أيام عمل</strong> بعد فحص المنتج.</p>
    `,
  },
  {
    title: 'الدفع عند الاستلام',
    html: `
      <p>نوفر <strong>الدفع عند الاستلام</strong> لجميع المحافظات.</p>
      <ul>
        <li>تدفعين قيمة الطلب مباشرة لمندوب التوصيل عند استلام الشحنة.</li>
        <li>يرجى تجهيز المبلغ بالكامل إن أمكن.</li>
        <li>قد يتم تأكيد الطلب هاتفيًا قبل الشحن.</li>
      </ul>
      <p>في حال رفض الاستلام بدون سبب واضح، قد يتم تقييد طلبات الدفع عند الاستلام القادمة.</p>
    `,
  },
];

export const BEAUTY_DEMO_REVIEWS: BeautyDemoReview[] = [
  {
    id: 'beauty-review-1',
    name: 'سارة م.',
    text: 'المنتج أصلي والتغليف محكم جدًا. البشرة اتحسنت بعد أسبوع استخدام، وهطلب تاني أكيد.',
    image: beautyAsset('newsletter-mobile.jpg'),
    product: {
      name: 'Cucumber extract cleanser',
      price: 1199,
      comparePrice: 1499,
      image: beautyAsset('cream-1.webp'),
    },
  },
  {
    id: 'beauty-review-2',
    name: 'نور ه.',
    text: 'ألوان الروج ثابتة ودرجاتها جميلة، والتوصيل وصل أسرع من المتوقع.',
    image: beautyAsset('cat-lip.jpg'),
    product: {
      name: 'Matte lipstick',
      price: 1199,
      comparePrice: 1499,
      image: beautyAsset('lip-3.webp'),
    },
  },
  {
    id: 'beauty-review-3',
    name: 'مريم ع.',
    text: 'الباليت درجاته عملية جدًا وثباته ممتاز طول اليوم. تجربة شراء مريحة.',
    image: beautyAsset('cat-eye.jpg'),
    product: {
      name: 'Eyeshadown palette',
      price: 1199,
      comparePrice: 1499,
      image: beautyAsset('eye-1.webp'),
    },
  },
];
