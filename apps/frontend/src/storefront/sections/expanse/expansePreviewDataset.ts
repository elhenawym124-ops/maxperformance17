import type {
  ThemePreviewDataset,
  ThemePreviewProduct,
} from '../../preview/themePreviewData';
import { expanseAsset } from './expanseContent';

type ExpanseProductSeed = Omit<ThemePreviewProduct, 'id' | 'slug' | 'name'> & {
  slug: string;
  name: string;
  vendor: string;
  descriptionAr?: string;
  available?: boolean;
  stock?: number;
  variants?: ThemePreviewProduct['variants'];
};

const product = (seed: ExpanseProductSeed): ThemePreviewProduct => ({
  ...seed,
  id: seed.slug,
  slug: seed.slug,
  images: seed.images?.length ? seed.images : [expanseAsset('cat-furniture.jpg')],
  mainImage: seed.images?.[0] || expanseAsset('cat-furniture.jpg'),
}) as ThemePreviewProduct;

export const EXPANSE_FURNITURE_DATASET: ThemePreviewDataset = {
  themeId: 'tpl-029-beauty-expanse-editorial',
  version: '2.0.0',
  companyName: 'Expanse Furniture',
  companySlug: 'expanse-furniture',
  storeName: 'Expanse Furniture',
  currency: 'EGP',
  description:
    'قالب Expanse Furniture — أثاث وديكور بستايل تحريري، هيدر داكن، هيرو سلايدر، فئات دائرية، صفوف منتجات، وصفحة منتج كاملة.',
  categories: [
    {
      id: 'coffee-makers',
      name: 'أدوات القهوة',
      nameEn: 'Coffee Makers',
      slug: 'coffee-makers',
      image: expanseAsset('cat-coffee.jpg'),
      description: 'أدوات قهوة وتقطير وإسبريسو من براندات مختارة.',
    } as any,
    {
      id: 'coffee-accessories',
      name: 'إكسسوارات القهوة',
      nameEn: 'Coffee Accessories',
      slug: 'coffee-accessories',
      image: expanseAsset('cat-coffee.jpg'),
      description: 'أكواب وأدوات تقديم القهوة.',
    } as any,
    {
      id: 'award-winning-design',
      name: 'تصميمات حائزة على جوائز',
      nameEn: 'Award Winning Design',
      slug: 'award-winning-design',
      image: expanseAsset('cat-design-icons.jpg'),
      description: 'قطع تصميم أيقونية.',
    } as any,
    {
      id: 'furniture',
      name: 'أثاث',
      nameEn: 'Furniture',
      slug: 'furniture',
      image: expanseAsset('cat-furniture.jpg'),
      description: 'كراسي وقطع أثاث مختارة.',
    } as any,
    {
      id: 'planters',
      name: 'أصص',
      nameEn: 'Planters',
      slug: 'planters',
      image: expanseAsset('cat-planters.jpg'),
      description: 'أصص نباتات ديكورية.',
    } as any,
    {
      id: 'outdoor-garden-decor',
      name: 'حديقة وخارج البيت',
      nameEn: 'Outdoor & Garden',
      slug: 'outdoor-garden-decor',
      image: expanseAsset('cat-outdoor.jpg'),
      description: 'ديكور الحدائق والشرفات.',
    } as any,
    {
      id: 'bergo-kids',
      name: 'أطفال',
      nameEn: 'Kids',
      slug: 'bergo-kids',
      image: expanseAsset('cat-kids.jpg'),
      description: 'قطع مبهجة للأطفال.',
    } as any,
    {
      id: 'knives',
      name: 'سكاكين',
      nameEn: 'Knives',
      slug: 'knives',
      image: expanseAsset('cat-knives.jpg'),
      description: 'سكاكين مطبخ احترافية.',
    } as any,
    {
      id: 'bookends',
      name: 'حوامل كتب',
      nameEn: 'Bookends',
      slug: 'bookends',
      image: expanseAsset('cat-bookends.jpg'),
      description: 'حوامل كتب بتصميم مميز.',
    } as any,
    {
      id: 'canadiana',
      name: 'كاناديانا',
      nameEn: 'Canadiana',
      slug: 'canadiana',
      image: expanseAsset('cat-canadiana.jpg'),
      description: 'قطع مستوحاة من كندا.',
    } as any,
    {
      id: 'design-icons',
      name: 'أيقونات التصميم',
      nameEn: 'Design icons',
      slug: 'design-icons',
      image: expanseAsset('cat-design-icons.jpg'),
      description: 'أيقونات تصميم خالدة.',
    } as any,
    {
      id: 'limited-editions',
      name: 'إصدارات محدودة',
      nameEn: 'Limited Editions',
      slug: 'limited-editions',
      image: expanseAsset('cat-limited.jpg'),
      description: 'إصدارات محدودة الكمية.',
    } as any,
    {
      id: 'games-puzzles',
      name: 'ألعاب وألغاز',
      nameEn: 'Games & Puzzles',
      slug: 'games-puzzles',
      image: expanseAsset('cat-games.jpg'),
      description: 'ألعاب وألغاز للبيت.',
    } as any,
    {
      id: 'candleholders',
      name: 'شمعدانات',
      nameEn: 'Candleholders',
      slug: 'candleholders',
      image: expanseAsset('prod-cobra-candles.jpg'),
      description: 'شمعدانات ديكورية.',
    } as any,
    {
      id: 'storage',
      name: 'تخزين وتنظيم',
      nameEn: 'Storage',
      slug: 'storage',
      image: expanseAsset('prod-stowit.webp'),
      description: 'صناديق وحلول تخزين.',
    } as any,
    {
      id: 'sale',
      name: 'تخفيضات',
      nameEn: 'Sale',
      slug: 'sale',
      image: expanseAsset('cat-sale.jpg'),
      description: 'قطع مختارة بأسعار مخفضة.',
    } as any,
  ],
  products: [
    product({
      slug: 'theo-slow-brew-coffee-maker',
      name: 'Theo Slow Brew Coffee Maker',
      description:
        'A slow-brew coffee maker with a clean Scandinavian silhouette and a double-walled glass carafe that keeps coffee warm for longer.',
      descriptionAr:
        'ماكينة قهوة بطيئة التقطير بتصميم اسكندنافي نضيف ودورق زجاجي مزدوج الجدار يحفظ سخونة القهوة لفترة أطول.',
      price: 93.95,
      images: [expanseAsset('prod-theo-slow-brew.jpg')],
      categoryId: 'coffee-makers',
      vendor: 'Stelton',
      available: false,
      stock: 0,
      tags: ['قهوة', 'تقطير', 'ستيلتون'],
    }),
    product({
      slug: 'ossidiana-espresso-coffee-maker-black',
      name: 'Ossidiana Espresso Coffee Maker | Black',
      description:
        'A sculptural stovetop espresso maker in black aluminium with a faceted body inspired by volcanic stone.',
      descriptionAr:
        'ماكينة إسبريسو على البوتاجاز بشكل نحتي من الألومنيوم الأسود مستوحاة من الحجر البركاني.',
      price: 121.95,
      images: [expanseAsset('prod-ossidiana-black.jpg')],
      categoryId: 'coffee-makers',
      vendor: 'Alessi',
      available: false,
      stock: 0,
      tags: ['إسبريسو', 'أليسّي'],
    }),
    product({
      slug: '90018-neapolitan-coffee-maker',
      name: '90018 Neapolitan Flip Coffee Maker',
      description:
        'The iconic Alessi Neapolitan flip coffee maker in mirror-polished stainless steel with a Canaletto walnut handle. Suitable for gas, electric and induction cooktops.',
      descriptionAr:
        'ماكينة القهوة النابوليتانية الأيقونية من أليسّي في ستانلس ستيل مصقول بيد خشب الجوز. مناسبة للبوتاجاز الكهربائي والغاز والإندكشن.',
      price: 649.95,
      images: [expanseAsset('prod-neapolitan.jpg')],
      categoryId: 'coffee-makers',
      vendor: 'Alessi',
      available: true,
      stock: 3,
      tags: ['قهوة', 'أليسّي', 'إسبريسو'],
    }),
    product({
      slug: 'pulcina-espresso-maker',
      name: 'Pulcina Moka Pot',
      description:
        'Designed by Michele De Lucchi, Pulcina combines the technology of a moka pot with the function of an espresso machine. Available in 1, 3 and 6 cup sizes.',
      descriptionAr:
        'من تصميم ميكيلي دي لوكي، بتجمع تقنية الموكا مع وظيفة ماكينة الإسبريسو. متاحة في 3 مقاسات.',
      price: 98.95,
      images: [
        expanseAsset('prod-pulcina-red.jpg'),
        expanseAsset('prod-pulcina-black.jpg'),
      ],
      categoryId: 'coffee-makers',
      vendor: 'Alessi',
      available: true,
      stock: 2,
      tags: ['موكا', 'أليسّي', 'إسبريسو'],
      variants: [
        {
          id: 'pulcina-1-red',
          name: '1 cup / Red',
          price: 98.95,
          attributes: { Size: '1 cup', Color: 'Red' },
          image: expanseAsset('prod-pulcina-red.jpg'),
        },
        {
          id: 'pulcina-3-red',
          name: '3 cup / Red',
          price: 118.95,
          attributes: { Size: '3 cup', Color: 'Red' },
          image: expanseAsset('prod-pulcina-red.jpg'),
        },
        {
          id: 'pulcina-6-red',
          name: '6 cup / Red',
          price: 138.95,
          attributes: { Size: '6 cup', Color: 'Red' },
          image: expanseAsset('prod-pulcina-red.jpg'),
        },
        {
          id: 'pulcina-1-black',
          name: '1 cup / Black',
          price: 98.95,
          attributes: { Size: '1 cup', Color: 'Black' },
          image: expanseAsset('prod-pulcina-black.jpg'),
        },
        {
          id: 'pulcina-3-black',
          name: '3 cup / Black',
          price: 118.95,
          attributes: { Size: '3 cup', Color: 'Black' },
          image: expanseAsset('prod-pulcina-black.jpg'),
        },
        {
          id: 'pulcina-6-black',
          name: '6 cup / Black',
          price: 138.95,
          attributes: { Size: '6 cup', Color: 'Black' },
          image: expanseAsset('prod-pulcina-black.jpg'),
        },
      ],
    }),
    product({
      slug: 'ossidiana-espresso-maker',
      name: 'Ossidiana Espresso Coffee Maker',
      description:
        'The Ossidiana espresso maker by Alessi, available in multiple sizes. A modern classic for the stovetop.',
      descriptionAr:
        'ماكينة إسبريسو أوسيديانا من أليسّي، متاحة بأكثر من مقاس. كلاسيك مودرن على البوتاجاز.',
      price: 84.95,
      images: [expanseAsset('prod-ossidiana-steel.jpg')],
      categoryId: 'coffee-makers',
      vendor: 'Alessi',
      available: true,
      stock: 8,
      tags: ['إسبريسو', 'أليسّي'],
    }),
    product({
      slug: 'theo-collection',
      name: 'Theo Collection',
      description:
        'A complete tea and coffee serving collection in double-walled glass. Clean lines and a soft, practical silhouette.',
      descriptionAr:
        'مجموعة تقديم شاي وقهوة كاملة من الزجاج المزدوج. خطوط نضيفة وشكل عملي وأنيق.',
      price: 33.95,
      images: [expanseAsset('prod-theo-collection.jpg')],
      categoryId: 'award-winning-design',
      vendor: 'Stelton',
      available: true,
      stock: 14,
      tags: ['شاي', 'قهوة', 'ستيلتون'],
    }),
    product({
      slug: 'garject',
      name: 'Garject',
      description:
        'The award-winning garlic press that peels, presses and scrapes garlic in one motion. Dishwasher safe.',
      descriptionAr:
        'أداة الثوم الحائزة على جوائز: بتقشر وتضغط وتجمع الثوم في حركة واحدة. آمنة في غسالة الأطباق.',
      price: 56.95,
      images: [expanseAsset('prod-garject.jpg')],
      categoryId: 'award-winning-design',
      vendor: 'Dreamfarm',
      available: false,
      stock: 0,
      tags: ['مطبخ', 'أدوات'],
    }),
    product({
      slug: 'secrid-dutch-martin-collection',
      name: 'Secrid | Dutch Martin Collection',
      description:
        'A slim leather wallet with a quick-access card mechanism, handmade in Holland from Dutch Martin leather.',
      descriptionAr:
        'محفظة جلد رفيعة بآلية إخراج كروت سريعة، مصنوعة يدويًا في هولندا من جلد داتش مارتن.',
      price: 102.95,
      images: [expanseAsset('prod-secrid.jpg')],
      categoryId: 'award-winning-design',
      vendor: 'Secrid',
      available: true,
      stock: 9,
      tags: ['محفظة', 'جلد', 'سيكريد'],
    }),
    product({
      slug: 'eva-solo-to-go-cup',
      name: 'Eva Solo To Go Cup',
      description:
        'A leak-proof to-go cup with a soft silicone grip and a clean, minimal profile. Perfect for coffee on the move.',
      descriptionAr:
        'كوب سفر محكم الغلق بقبضة سيليكون ناعمة وتصميم بسيط. مثالي للقهوة أثناء التنقل.',
      price: 54.95,
      images: [expanseAsset('prod-eva-cup.jpg')],
      categoryId: 'award-winning-design',
      vendor: 'Eva Solo',
      available: true,
      stock: 16,
      tags: ['كوب', 'سفر', 'إيفا سولو'],
    }),
    product({
      slug: 'stowit-storage-box',
      name: 'Stowit Storage Box',
      description:
        'A modular storage box with a bamboo lid and felt trays that keep small everyday objects tidy.',
      descriptionAr:
        'صندوق تخزين مودولار بغطاء بامبو وصواني جوخ تحافظ على ترتيب الأشياء الصغيرة اليومية.',
      price: 65.95,
      images: [expanseAsset('prod-stowit.webp')],
      categoryId: 'storage',
      vendor: 'Umbra',
      available: false,
      stock: 0,
      tags: ['تخزين', 'تنظيم', 'أمبرا'],
    }),
    product({
      slug: 'bistro-gooseneck-electric-kettle',
      name: 'Bistro Gooseneck Electric Kettle',
      description:
        'A precision gooseneck kettle with variable temperature control for pour-over coffee and tea.',
      descriptionAr:
        'غلاية كهربائية بدقة تحكم في درجة الحرارة ورقبة إوزة لتحضير القهوة المقطرة والشاي.',
      price: 84.95,
      images: [expanseAsset('prod-em-press.jpg')],
      categoryId: 'coffee-accessories',
      vendor: 'Bodum',
      available: false,
      stock: 0,
      tags: ['غلاية', 'قهوة', 'بودم'],
    }),
    product({
      slug: 'cigar-glass',
      name: 'Cigar Glass',
      description:
        'A whiskey glass with a built-in cigar rest, combining two rituals in one clean silhouette.',
      descriptionAr:
        'كوب ويسكي بتصميم يحتوي على مكان لارتكاز السيجار، يجمع طقسين في شكل واحد أنيق.',
      price: 33.95,
      images: [expanseAsset('prod-cigar-glass.jpg')],
      categoryId: 'coffee-accessories',
      vendor: 'Corkcicle',
      available: true,
      stock: 11,
      tags: ['ويسكي', 'كوب', 'كوركيسيكل'],
    }),
    product({
      slug: 'umbra-oh-chair',
      name: 'Umbra Oh Chair',
      description:
        'A sculptural matte-black chair with a generous seat and a graphic silhouette that works in any room.',
      descriptionAr:
        'كرسي أسود مطفي بشكل نحتي مع قاعدة مريحة وتصميم جرافيك يناسب أي غرفة.',
      price: 175,
      images: [expanseAsset('cat-furniture.jpg')],
      categoryId: 'furniture',
      vendor: 'Umbra',
      available: true,
      stock: 5,
      tags: ['كرسي', 'أثاث', 'أمبرا'],
    }),
    product({
      slug: 'umbra-trigg-planter',
      name: 'Umbra Trigg Planter',
      description:
        'A wall-mounted geometric planter in matte finish. Perfect for small plants and herbs.',
      descriptionAr:
        'أصيص هندسي معلق على الحائط بلمسة مطفية. مثالي للنباتات الصغيرة والأعشاب.',
      price: 25,
      images: [expanseAsset('cat-planters.jpg')],
      categoryId: 'planters',
      vendor: 'Umbra',
      available: true,
      stock: 20,
      tags: ['أصيص', 'نباتات', 'أمبرا'],
    }),
    product({
      slug: 'eva-solo-bird-feeding-cage',
      name: 'Eva Solo Bird Feeding Cage',
      description:
        'A minimalist bird feeder in powder-coated steel that brings life to balconies and gardens.',
      descriptionAr:
        'مغذي طيور بسيط من الصلب المطلي بودرة يضيف حياة للبلكونة أو الحديقة.',
      price: 120,
      images: [expanseAsset('cat-outdoor.jpg')],
      categoryId: 'outdoor-garden-decor',
      vendor: 'Eva Solo',
      available: true,
      stock: 6,
      tags: ['حديقة', 'طيور', 'إيفا سولو'],
    }),
    product({
      slug: 'sock-monkey-laundry-bag',
      name: 'Sock Monkey Laundry Bag',
      description:
        'A playful laundry bag shaped like a sock monkey. Makes laundry day a little more fun.',
      descriptionAr:
        'كيس غسيل مرح على شكل قرد جوارب. يخلي يوم الغسيل أكتر متعة.',
      price: 46,
      images: [expanseAsset('cat-kids.jpg')],
      categoryId: 'bergo-kids',
      vendor: 'Suck UK',
      available: true,
      stock: 12,
      tags: ['أطفال', 'غسيل', 'ساك يو كي'],
    }),
    product({
      slug: 'barbry-knives',
      name: 'Barbry Knives',
      description:
        'Georg Jensen Barbry paring knife with a stainless steel blade and a sculptural handle.',
      descriptionAr:
        'سكينة تقشير باربري من جورج جنسن بنصل ستانلس ستيل ومقبض نحتي.',
      price: 142,
      images: [expanseAsset('cat-knives.jpg')],
      categoryId: 'knives',
      vendor: 'Georg Jensen',
      available: true,
      stock: 7,
      tags: ['سكين', 'مطبخ', 'جورج جنسن'],
    }),
    product({
      slug: 'alessi-lola-bookend',
      name: 'Alessi Lola Bookend',
      description:
        'A playful dog-shaped bookend in mirror-polished stainless steel by Alessi.',
      descriptionAr:
        'حامل كتب على شكل كلب من الستانلس ستيل المصقول من أليسّي.',
      price: 110,
      images: [expanseAsset('cat-bookends.jpg')],
      categoryId: 'bookends',
      vendor: 'Alessi',
      available: true,
      stock: 4,
      tags: ['حامل كتب', 'أليسّي'],
    }),
    product({
      slug: 'final-touch-caesar-cocktail-set',
      name: 'Final Touch Caesar Cocktail Set',
      description:
        'A complete cocktail set for the perfect Caesar, with a shaker, jigger and serving glass.',
      descriptionAr:
        'طقم كوكتيل كامل لعمل سيزر مثالي، مع شيكر وجيجر وكوب تقديم.',
      price: 156,
      images: [expanseAsset('cat-canadiana.jpg')],
      categoryId: 'canadiana',
      vendor: 'Final Touch',
      available: true,
      stock: 8,
      tags: ['كوكتيل', 'بار', 'فاينال تاتش'],
    }),
    product({
      slug: 'projects-witherspoon-steel-watch',
      name: 'Witherspoon Steel Watch',
      description:
        'A minimal steel watch with a clean dial and a brushed link bracelet. Designed to be worn every day.',
      descriptionAr:
        'ساعة ستيل بسيطة بميناء نضيف وسوار مفرش. مصممة للاستخدام اليومي.',
      price: 150,
      images: [expanseAsset('cat-design-icons.jpg')],
      categoryId: 'design-icons',
      vendor: 'Projects',
      available: true,
      stock: 5,
      tags: ['ساعة', 'ستيل', 'بروجكتس'],
    }),
    product({
      slug: 'alessi-red-tea-infuser',
      name: '(PRODUCT) RED You Tea Infuser',
      description:
        'A red tea infuser by Alessi with a playful silhouette and a fine stainless steel mesh.',
      descriptionAr:
        'مصفاة شاي حمراء من أليسّي بتصميم مرح وشبكة ستانلس ستيل دقيقة.',
      price: 40,
      images: [expanseAsset('cat-limited.jpg')],
      categoryId: 'limited-editions',
      vendor: 'Alessi',
      available: true,
      stock: 10,
      tags: ['شاي', 'أليسّي', 'إصدار محدود'],
    }),
    product({
      slug: 'umbra-buddy-chess-set',
      name: 'Umbra Buddy Chess Set',
      description:
        'A modern chess set with sculptural Buddy pieces and a foldable board.',
      descriptionAr:
        'طقم شطرنج مودرن بقطع بادي النحتية ورقعة قابلة للطي.',
      price: 180,
      images: [expanseAsset('cat-games.jpg')],
      categoryId: 'games-puzzles',
      vendor: 'Umbra',
      available: true,
      stock: 3,
      tags: ['شطرنج', 'ألعاب', 'أمبرا'],
    }),
    product({
      slug: 'seletti-hybrid-dinnerware',
      name: 'Hybrid Dinnerware',
      description:
        'Seletti Hybrid dinnerware that mixes Eastern and Western porcelain traditions in one graphic plate.',
      descriptionAr:
        'أطباق سيلتي هايبرد اللي بتمزج تقاليد البورسلين الشرقي والغربي في طبق واحد.',
      price: 39,
      comparePrice: 49,
      images: [expanseAsset('cat-sale.jpg')],
      categoryId: 'sale',
      vendor: 'Seletti',
      available: true,
      stock: 18,
      tags: ['أطباق', 'سيلتي', 'عرض'],
    }),
    product({
      slug: 'em-press-coffee-maker',
      name: 'EM Press Coffee Maker',
      description:
        'A classic French press in white with a clean cylindrical form and a stainless steel filter.',
      descriptionAr:
        'فرنش بريس كلاسيك أبيض بشكل أسطواني نضيف وفلتر ستانلس ستيل.',
      price: 68,
      images: [expanseAsset('prod-em-press.jpg')],
      categoryId: 'coffee-accessories',
      vendor: 'Stelton',
      available: true,
      stock: 12,
      tags: ['قهوة', 'فرنش بريس', 'ستيلتون'],
    }),
    product({
      slug: 'cobra-candlesticks',
      name: 'Cobra Candlesticks',
      description:
        'A set of three cobra-shaped candlesticks in mirror-polished stainless steel from Georg Jensen.',
      descriptionAr:
        'طقم 3 شمعدانات على شكل كوبرا من الستانلس ستيل المصقول من جورج جنسن.',
      price: 320,
      images: [expanseAsset('prod-cobra-candles.jpg')],
      categoryId: 'candleholders',
      vendor: 'Georg Jensen',
      available: true,
      stock: 4,
      tags: ['شمعدان', 'جورج جنسن', 'ديكور'],
    }),
  ],
};
