export const BY_MEDIA = "/assets/themes/tpl-033-skincare-derme-editorial/media";

export const BY_BRAND = {
  name: { ar: "بي يورز", en: "BE YOURS" },
  logo: `${BY_MEDIA}/logo.png`,
  logoWhite: `${BY_MEDIA}/logo-white.png`,
  tagline: {
    ar: "البشرة أولاً. المكياج ثانياً.",
    en: "Skin first. Make-up second.",
  },
};

export type ByLocale = "ar" | "en";

export const byPick = <T,>(value: { ar: T; en: T }, locale: ByLocale): T =>
  locale === "en" ? value.en : value.ar;

export const localizeCartItemName = (
  item: { name: string; productId?: string; productSlug?: string },
  locale: ByLocale,
): string => {
  const key = item.productSlug || item.productId || "";
  const data = BY_PRODUCTS.find(
    (product) =>
      product.slug === key ||
      product.name === item.name ||
      product.nameAr === item.name,
  );
  if (!data) return item.name;
  return locale === "en" ? data.name : data.nameAr;
};

export interface ByProduct {
  slug: string;
  name: string;
  nameAr: string;
  vendor: string;
  vendorAr: string;
  price: number;
  comparePrice?: number;
  badge?: string;
  badgeAr?: string;
  badgeStyle?: "lime" | "black" | "outline";
  category: "cleanse" | "treat" | "protect";
  collection: string;
  images: string[];
  description: string;
  descriptionAr: string;
  shortDescription: string;
  shortDescriptionAr: string;
  specs: Array<{ label: string; labelAr: string; value: string; valueAr: string }>;
  rating: number;
  reviewCount: number;
}

const spec = (
  label: string,
  labelAr: string,
  value: string,
  valueAr: string,
) => ({ label, labelAr, value, valueAr });

export const BY_PRODUCTS: ByProduct[] = [
  {
    slug: "glow-drops",
    name: "Glow Drops",
    nameAr: "قطرات الإشراق",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 2450,
    badge: "JUST DROPPED",
    badgeAr: "وصل حديثاً",
    badgeStyle: "lime",
    category: "treat",
    collection: "serums",
    images: [`${BY_MEDIA}/product-glow-drops.png`],
    description:
      "A silky, lightweight layer that holds water in the upper skin. Use it in the morning, under SPF, for a lit-from-within finish.",
    descriptionAr:
      "طبقة حريرية خفيفة تحتفظ بالماء في الطبقات العليا من البشرة. استخدميه صباحاً تحت واقي الشمس لإشراقة طبيعية.",
    shortDescription: "Hydrating glow serum",
    shortDescriptionAr: "سيروم ترطيب وإشراق",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Wild Rose + Bistorta", "ورد بري + بستورتا"),
      spec("BEST FOR", "الأنسب لـ", "Dull, tired skin", "البشرة الباهتة والمتعبة"),
      spec("TEXTURE", "القوام", "Light liquid", "سائل خفيف"),
      spec("AFTER OPENING", "بعد الفتح", "12 months", "12 شهراً"),
    ],
    rating: 5,
    reviewCount: 128,
  },
  {
    slug: "the-vitamin-c-serum",
    name: "The Vitamin C Serum",
    nameAr: "سيروم فيتامين C",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 2450,
    comparePrice: 2950,
    badge: "SELLING FAST",
    badgeAr: "الأكثر طلباً",
    badgeStyle: "black",
    category: "treat",
    collection: "serums",
    images: [`${BY_MEDIA}/product-vitamin-c.png`],
    description:
      "A 15% vitamin C serum that brightens uneven tone and defends against daily pollution. Silky, fast-absorbing and fragrance-free.",
    descriptionAr:
      "سيروم بتركيز 15% من فيتامين C يفتّح لون البشرة غير الموحّد ويحمي من التلوث اليومي. قوام حريري سريع الامتصاص وخالٍ من العطور.",
    shortDescription: "Brightening vitamin C",
    shortDescriptionAr: "تفتيح بفيتامين C",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Vitamin C 15%", "فيتامين C 15%"),
      spec("BEST FOR", "الأنسب لـ", "Uneven, dull tone", "لون غير موحّد وباهت"),
      spec("TEXTURE", "القوام", "Silky serum", "سيروم حريري"),
      spec("AFTER OPENING", "بعد الفتح", "6 months", "6 أشهر"),
    ],
    rating: 5,
    reviewCount: 96,
  },
  {
    slug: "calming-serum",
    name: "Calming Serum",
    nameAr: "سيروم التهدئة",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 3700,
    badge: "TIKTOK FAVE",
    badgeAr: "الأشهر على تيك توك",
    badgeStyle: "outline",
    category: "treat",
    collection: "serums",
    images: [
      `${BY_MEDIA}/product-calming.png`,
      `${BY_MEDIA}/product-calming-2.png`,
      `${BY_MEDIA}/product-calming-3.png`,
      `${BY_MEDIA}/product-calming-4.png`,
    ],
    description:
      "This calming serum is ideal for nourishing and soothing the complexion after sun exposure, environmental pollution, air conditioning, travel and sleep loss. Formulated with centella and chamomile, gentle on sensitive skin and free from PEG, GMO, parabens and fragrance.",
    descriptionAr:
      "سيروم مهدّئ مثالي لتغذية البشرة وتهدئتها بعد التعرض للشمس أو التلوث أو التكييف أو السفر أو قلة النوم. بتركيبة من السنتيلا والبابونج، لطيف على البشرة الحساسة وخالٍ من البارابين والعطور.",
    shortDescription: "Soothing centella serum",
    shortDescriptionAr: "تهدئة بالسنتيلا",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Centella + Chamomile", "سنتيلا + بابونج"),
      spec("BEST FOR", "الأنسب لـ", "Sensitive, reactive skin", "البشرة الحساسة والمتهيجة"),
      spec("TEXTURE", "القوام", "Gel-liquid", "جل سائل"),
      spec("AFTER OPENING", "بعد الفتح", "12 months", "12 شهراً"),
    ],
    rating: 5,
    reviewCount: 214,
  },
  {
    slug: "sun-drops",
    name: "Sun Drops",
    nameAr: "قطرات الشمس",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 2450,
    badge: "JUST DROPPED",
    badgeAr: "وصل حديثاً",
    badgeStyle: "lime",
    category: "protect",
    collection: "serums",
    images: [`${BY_MEDIA}/product-sun-drops.png`],
    description:
      "Weightless SPF 50+ drops with a barely-there finish. No white cast, no pilling, designed to sit under make-up.",
    descriptionAr:
      "قطرات واقية من الشمس بعامل حماية +50 وقوام خفيف جداً. بدون أثر أبيض أو تكتل، مصممة لتُستخدم تحت المكياج.",
    shortDescription: "Invisible SPF 50",
    shortDescriptionAr: "حماية شمس خفيفة",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "SPF 50+", "SPF 50+"),
      spec("BEST FOR", "الأنسب لـ", "All skin types", "جميع أنواع البشرة"),
      spec("TEXTURE", "القوام", "Fluid drops", "قطرات سائلة"),
      spec("AFTER OPENING", "بعد الفتح", "6 months", "6 أشهر"),
    ],
    rating: 5,
    reviewCount: 72,
  },
  {
    slug: "anti-pollution-drops",
    name: "Anti-Pollution Drops",
    nameAr: "قطرات ضد التلوث",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 2450,
    category: "protect",
    collection: "serums",
    images: [`${BY_MEDIA}/product-anti-pollution.png`],
    description:
      "An antioxidant shield that helps skin defend itself against city air, blue light and daily stress.",
    descriptionAr:
      "درع مضاد للأكسدة يساعد البشرة على حماية نفسها من هواء المدينة والضوء الأزرق وإجهاد اليوم.",
    shortDescription: "Antioxidant shield",
    shortDescriptionAr: "درع مضاد للأكسدة",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Green tea + Ectoin", "شاي أخضر + إكتوين"),
      spec("BEST FOR", "الأنسب لـ", "City life", "حياة المدينة"),
      spec("TEXTURE", "القوام", "Light fluid", "سائل خفيف"),
      spec("AFTER OPENING", "بعد الفتح", "12 months", "12 شهراً"),
    ],
    rating: 4,
    reviewCount: 48,
  },
  {
    slug: "hyaluronic-serum",
    name: "Hyaluronic Serum",
    nameAr: "سيروم الهيالورونيك",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 5100,
    category: "treat",
    collection: "serums",
    images: [`${BY_MEDIA}/product-hyaluronic.png`],
    description:
      "Multi-weight hyaluronic acid that quenches dry layers and leaves a soft, bouncy finish.",
    descriptionAr:
      "هيالورونيك بأوزان متعددة يرطّب الطبقات الجافة ويترك ملمساً ناعماً وممتلئاً.",
    shortDescription: "Deep hydration",
    shortDescriptionAr: "ترطيب عميق",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Hyaluronic acid", "حمض الهيالورونيك"),
      spec("BEST FOR", "الأنسب لـ", "Dehydrated skin", "البشرة الجافة"),
      spec("TEXTURE", "القوام", "Rich serum", "سيروم غني"),
      spec("AFTER OPENING", "بعد الفتح", "12 months", "12 شهراً"),
    ],
    rating: 5,
    reviewCount: 88,
  },
  {
    slug: "night-serum",
    name: "Night Serum",
    nameAr: "سيروم الليل",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 5300,
    category: "treat",
    collection: "serums",
    images: [`${BY_MEDIA}/product-night-serum.png`],
    description:
      "Works overnight to restore moisture and even out tone. Layer it last, over the essence.",
    descriptionAr:
      "يعمل طوال الليل لاستعادة الترطيب وتوحيد اللون. ضعيه أخيراً فوق الإيسنس.",
    shortDescription: "Overnight repair",
    shortDescriptionAr: "إصلاح ليلي",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Retinal + Ceramides", "ريتينال + سيراميدات"),
      spec("BEST FOR", "الأنسب لـ", "Tired, textured skin", "البشرة المتعبة والمحببة"),
      spec("TEXTURE", "القوام", "Night balm", "بلسم ليلي"),
      spec("AFTER OPENING", "بعد الفتح", "6 months", "6 أشهر"),
    ],
    rating: 5,
    reviewCount: 64,
  },
  {
    slug: "snow-lotus-lifting-serum",
    name: "Snow Lotus Lifting Serum",
    nameAr: "سيروم زهرة اللوتس المشدّ",
    vendor: "Boutijour",
    vendorAr: "بوتيجور",
    price: 1180,
    category: "treat",
    collection: "serums",
    images: [`${BY_MEDIA}/product-snow-lotus.png`],
    description:
      "A featherlight lifting serum with snow lotus extract for a smoother, firmer look.",
    descriptionAr:
      "سيروم خفيف لشد البشرة بخلاصة زهرة اللوتس لمظهر أنعم وأكثر تماسكاً.",
    shortDescription: "Firming serum",
    shortDescriptionAr: "شد ونعومة",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Snow lotus", "زهرة اللوتس"),
      spec("BEST FOR", "الأنسب لـ", "Early fine lines", "الخطوط الدقيقة المبكرة"),
      spec("TEXTURE", "القوام", "Silk serum", "سيروم حريري"),
      spec("AFTER OPENING", "بعد الفتح", "12 months", "12 شهراً"),
    ],
    rating: 5,
    reviewCount: 54,
  },
  {
    slug: "cleanser",
    name: "Cleanser",
    nameAr: "غسول الوجه",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 1080,
    category: "cleanse",
    collection: "cleansers",
    images: [`${BY_MEDIA}/product-cleanser.png`],
    description:
      "A gentle daily cleanser that removes dirt and make-up without stripping the skin's moisture barrier.",
    descriptionAr:
      "غسول يومي لطيف يزيل الأتربة والمكياج دون التخلص من حاجز الترطيب الطبيعي للبشرة.",
    shortDescription: "Soft daily cleanse",
    shortDescriptionAr: "تنظيف يومي لطيف",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Aloe + Glycerin", "ألوفيرا + جليسرين"),
      spec("BEST FOR", "الأنسب لـ", "All skin types", "جميع أنواع البشرة"),
      spec("TEXTURE", "القوام", "Soft gel", "جل ناعم"),
      spec("AFTER OPENING", "بعد الفتح", "12 months", "12 شهراً"),
    ],
    rating: 5,
    reviewCount: 176,
  },
  {
    slug: "face-cream",
    name: "Face Cream",
    nameAr: "كريم الوجه",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 2950,
    category: "protect",
    collection: "moisturizers",
    images: [`${BY_MEDIA}/product-face-cream.png`],
    description:
      "A barrier cream with ceramides and squalane. Rich enough for night, light enough for morning.",
    descriptionAr:
      "كريم حاجز بالسيراميدات والسكوالان. غني بما يكفي لليل وخفيف لصباح اليوم التالي.",
    shortDescription: "Barrier moisturizer",
    shortDescriptionAr: "ترطيب وحماية الحاجز",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Ceramides + Squalane", "سيراميدات + سكوالان"),
      spec("BEST FOR", "الأنسب لـ", "Dry, tight skin", "البشرة الجافة والمشدودة"),
      spec("TEXTURE", "القوام", "Soft cream", "كريم ناعم"),
      spec("AFTER OPENING", "بعد الفتح", "12 months", "12 شهراً"),
    ],
    rating: 5,
    reviewCount: 102,
  },
  {
    slug: "balancing-toner",
    name: "Balancing Toner",
    nameAr: "تونر موازن",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 1800,
    category: "cleanse",
    collection: "cleansers",
    images: [`${BY_MEDIA}/product-balancing-toner.png`],
    description:
      "Balances skin's pH and controls excess oil with witch hazel and green tea.",
    descriptionAr:
      "يوازن حموضة البشرة ويتحكم في الزيوت الزائدة بخلاصة الهاماميليس والشاي الأخضر.",
    shortDescription: "pH balancing toner",
    shortDescriptionAr: "تونر يوازن البشرة",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Witch hazel + Green tea", "هاماميليس + شاي أخضر"),
      spec("BEST FOR", "الأنسب لـ", "Oily, combination", "الدهنية والمختلطة"),
      spec("TEXTURE", "القوام", "Watery", "مائي"),
      spec("AFTER OPENING", "بعد الفتح", "12 months", "12 شهراً"),
    ],
    rating: 5,
    reviewCount: 81,
  },
  {
    slug: "enzyme-cleanser",
    name: "Enzyme Cleanser",
    nameAr: "غسول إنزيمات",
    vendor: "Dr. Elowen Liz",
    vendorAr: "د. إلوين ليز",
    price: 1450,
    category: "cleanse",
    collection: "cleansers",
    images: [`${BY_MEDIA}/product-enzyme-cleanser.png`],
    description:
      "A weekly enzyme powder that gently resurfaces and leaves skin polished, never stripped.",
    descriptionAr:
      "مسحوق إنزيمي أسبوعي يجدّد البشرة بلطف ويتركها أكثر صفاءً دون جفاف.",
    shortDescription: "Weekly resurfacing",
    shortDescriptionAr: "تقشير إنزيمي أسبوعي",
    specs: [
      spec("ACTIVES", "المكوّنات الفعّالة", "Papaya enzyme", "إنزيم البابايا"),
      spec("BEST FOR", "الأنسب لـ", "Dull, textured skin", "البشرة الباهتة"),
      spec("TEXTURE", "القوام", "Powder", "مسحوق"),
      spec("AFTER OPENING", "بعد الفتح", "9 months", "9 أشهر"),
    ],
    rating: 4,
    reviewCount: 37,
  },
];

export const BY_HERO_SLIDES = [
  {
    eyebrow: { ar: "عناية متقدمة", en: "ADVANCED CARE" },
    title: { ar: "في الأفق", en: "ON THE HORIZON" },
    kicker: { ar: "البشرة أولاً", en: "SKIN FIRST" },
    cta: { ar: "اكتشفي المجموعة", en: "VIEW COLLECTION" },
    image: `${BY_MEDIA}/video-poster.jpg`,
  },
  {
    eyebrow: { ar: "مجموعة بيوتي يو", en: "BEAUTY YOU" },
    title: { ar: "مجموعة بيوتي يو", en: "BEAUTY YOU COLLECTION" },
    kicker: { ar: "جمالك الحقيقي", en: "BEAUTY YOU" },
    cta: { ar: "اكتشفي المجموعة", en: "VIEW COLLECTION" },
    image: `${BY_MEDIA}/hero-1.jpg`,
  },
  {
    eyebrow: { ar: "عرض محدود", en: "LIMITED OFFER" },
    title: { ar: "أساسيات الإشراق", en: "GLOW ESSENTIALS" },
    kicker: { ar: "إشراقة كل يوم", en: "GLOW ESSENTIALS" },
    cta: { ar: "تسوّقي المجموعة", en: "SHOP THE COLLECTION" },
    image: `${BY_MEDIA}/hero-3.jpg`,
  },
];

export const BY_PROMISES = [
  {
    title: { ar: "تركيبات نظيفة", en: "Clean formulas" },
    text: {
      ar: "عناية طبيعية بمكوّنات آمنة وشفافة.",
      en: "Clean and natural skincare with safe and transparent ingredients.",
    },
    icon: "leaf",
  },
  {
    title: { ar: "توصيل سريع", en: "European Delivery" },
    text: {
      ar: "خيارات شحن سريعة مع تتبّع، بدون رسوم استيراد.",
      en: "Fast delivery options with tracking. No EU import duties.",
    },
    icon: "globe",
  },
  {
    title: { ar: "استدامة", en: "Sustainability" },
    text: {
      ar: "علب الشحن قابلة لإعادة التدوير بالكامل.",
      en: "Our signature shipping boxes are fully recyclable and biodegradable.",
    },
    icon: "recycle",
  },
  {
    title: { ar: "موزّع معتمد", en: "Authorised retailer" },
    text: {
      ar: "موزّع معتمد لكل الماركات التي نقدمها.",
      en: "We are an authorized retailer for all the brands we carry.",
    },
    icon: "shield",
  },
];

export const BY_COMPARISON = {
  title: { ar: "اختاري الروتين الصحيح", en: "CHOOSE THE RIGHT ROUTINE" },
  columns: [
    {
      product: BY_PRODUCTS[2]!,
      badge: { ar: "الأكثر مبيعاً", en: "BEST SELLER" },
      rows: [
        {
          ar: ["تهدئة الاحمرار والتهيّج", "استعادة راحة البشرة"],
          en: ["Soothes redness and irritation", "Restores skin comfort"],
        },
        {
          ar: ["البابونج والسنتيلا", "مدعّم بالهيالورونيك"],
          en: ["Chamomile and Centella", "Boosted with Hyaluronic Acid"],
        },
        {
          ar: ["البشرة الحساسة أو الجافة", "مناسب أيضاً للبشرة المختلطة"],
          en: ["Sensitive or dry skin", "Also suits combination skin"],
        },
        {
          ar: ["قوام جل خفيف", "يمتص سريعاً وغير لزج"],
          en: ["Lightweight gel texture", "Absorbs quickly, non-sticky"],
        },
      ],
    },
    {
      product: BY_PRODUCTS[10]!,
      badge: { ar: "الأكثر مبيعاً", en: "BEST SELLER" },
      rows: [
        {
          ar: ["يوازن حموضة البشرة", "يتحكم في الزيوت الزائدة"],
          en: ["Balances skin's pH levels", "Controls excess oil"],
        },
        {
          ar: ["هاماميليس وشاي أخضر", "مدعّم بالنياسيناميد"],
          en: ["Witch Hazel and Green Tea", "Enriched with Niacinamide"],
        },
        {
          ar: ["البشرة الدهنية أو المختلطة", "يعمل جيداً على البشرة العادية"],
          en: ["Oily or combination skin", "Works well on normal skin"],
        },
        {
          ar: ["مائي ومنعش", "لا يترك أثراً"],
          en: ["Watery and refreshing", "Leaves no residue"],
        },
      ],
    },
    {
      product: BY_PRODUCTS[8]!,
      badge: { ar: "", en: "" },
      rows: [
        {
          ar: ["يزيل الأتربة والمكياج بلطف", "ينعش بدون جفاف"],
          en: ["Gently removes dirt and makeup", "Refreshes without dryness"],
        },
        {
          ar: ["ألوفيرا وجليسرين", "مدعّم بفيتامين E لنعومة إضافية"],
          en: ["Aloe Vera and Glycerin", "Added Vitamin E for softness"],
        },
        {
          ar: ["مناسب لجميع أنواع البشرة", "لطيف بما يكفي للاستخدام اليومي"],
          en: ["Suitable for all skin types", "Gentle enough for daily use"],
        },
        {
          ar: ["رغوة ناعمة أو جل", "لمسة نهائية ناعمة ولطيفة"],
          en: ["Soft foam or gel cleanser", "Smooth and mild finish"],
        },
      ],
    },
  ],
  rowLabels: [
    { ar: "الهدف الأساسي", en: "MAIN PURPOSE" },
    { ar: "المكوّنات الأساسية", en: "KEY INGREDIENTS" },
    { ar: "نوع البشرة", en: "SKIN TYPE" },
    { ar: "القوام والإحساس", en: "TEXTURE & FEEL" },
  ],
};

export const BY_TESTIMONIALS = [
  {
    quote:
      "The second product I have bought in the smaller size. Love the little tingle I get on my face after use and a couple of drops is enough.",
    quoteAr:
      "ثاني منتج أشتريه بالحجم الصغير. أحب الإحساس الخفيف على بشرتي بعد الاستخدام، وبضع قطرات تكفي.",
    name: "Paige Alexander",
    nameAr: "بيج أليكساندر",
    avatar: `${BY_MEDIA}/avatar-1.jpg`,
  },
  {
    quote:
      "Fantastic cleanser! My skin is clean & fresh, ready to absorb the rest of my routine.",
    quoteAr:
      "غسول رائع! بشرتي نظيفة ومنتعشة وجاهزة لامتصاص بقية روتيني.",
    name: "Claire Cooper",
    nameAr: "كلير كوبر",
    avatar: `${BY_MEDIA}/avatar-2.jpg`,
    featured: true,
  },
  {
    quote:
      "This cleanser is very lightweight & doesn't dry out your skin like most cleansers. It has helped my teenage son's acne too.",
    quoteAr:
      "هذا الغسول خفيف جداً ولا يجفف البشرة مثل معظم الغسولات. ساعد أيضاً في حبوب ابني المراهق.",
    name: "Sara Bond",
    nameAr: "سارة بوند",
    avatar: `${BY_MEDIA}/avatar-3.jpg`,
  },
  {
    quote:
      "I now don't want to use any other cleanser. It doesn't dry the skin and leaves it nicely clean.",
    quoteAr:
      "لم أعد أريد استخدام أي غسول آخر. لا يجفف البشرة ويتركها نظيفة تماماً.",
    name: "Nikolay Balushev",
    nameAr: "نيكولاي بالوشيف",
    avatar: `${BY_MEDIA}/avatar-4.jpg`,
  },
  {
    quote:
      "My skin feels soft and clean after using this cleanser because it's very gentle. I combine it with the facial scrub every other day.",
    quoteAr:
      "بشرتي ناعمة ونظيفة بعد استخدام هذا الغسول لأنه لطيف جداً. أستخدم معه المقشر كل يومين.",
    name: "Angela McCafferty",
    nameAr: "أنجيلا مكافيرتي",
    avatar: `${BY_MEDIA}/avatar-5.jpg`,
  },
];

export const BY_REVIEWS = [
  {
    title: { ar: "بشرة أهدأ من أول أسبوع", en: "Calmer skin in the first week" },
    text: {
      ar: "الاحمرار حول الأنف خف كثيراً. السيروم خفيف وسريع الامتصاص وملمسه غير لزج.",
      en: "The redness around my nose calmed a lot. The serum is light, fast-absorbing and not sticky.",
    },
    name: "Nour H.",
    nameAr: "نور ح.",
    avatar: `${BY_MEDIA}/avatar-3.jpg`,
    rating: 5,
  },
  {
    title: { ar: "روتيني أصبح أبسط", en: "My routine got simpler" },
    text: {
      ar: "دمجت السيروم مع التونر والغسول، والنتيجة بشرة أصفى بدون طبقات كثيرة.",
      en: "I paired the serum with the toner and cleanser — clearer skin without a hundred steps.",
    },
    name: "Mariam S.",
    nameAr: "مريم س.",
    avatar: `${BY_MEDIA}/avatar-2.jpg`,
    rating: 5,
  },
  {
    title: { ar: "مناسب للبشرة الحساسة", en: "Safe for sensitive skin" },
    text: {
      ar: "بشرتي حساسة جداً ولم يسبب لي أي تهيّج. أستخدمه تحت المكياج صباحاً.",
      en: "My skin is very sensitive and this never irritates it. I wear it under make-up in the morning.",
    },
    name: "Farida A.",
    nameAr: "فريدة أ.",
    avatar: `${BY_MEDIA}/avatar-1.jpg`,
    rating: 5,
  },
  {
    title: { ar: "يستاهل كل قرش", en: "Worth every pound" },
    text: {
      ar: "العبوة تكفي شهوراً والنتيجة تظهر تدريجياً. سأعيد الشراء بالتأكيد.",
      en: "The bottle lasts months and the results build week after week. I will repurchase.",
    },
    name: "Dina K.",
    nameAr: "دينا ك.",
    avatar: `${BY_MEDIA}/avatar-4.jpg`,
    rating: 5,
  },
];

export const BY_COLLECTIONS = [
  {
    slug: "cleansers",
    title: { ar: "غسولات وتونرات", en: "CLEANSERS & TONERS" },
    copy: {
      ar: "تنظيف لطيف وعميق يهيّئ البشرة لامتصاص المكوّنات الفعّالة، دون الإخلال بتوازن الحموضة أو الترطيب.",
      en: "Gentle but thorough cleansing prepares the skin to absorb active ingredients, without upsetting its pH or moisture balance.",
    },
    image: `${BY_MEDIA}/category-1.jpg`,
  },
  {
    slug: "serums",
    title: { ar: "سيرومات وإيسنس", en: "SERUMS & ESSENCES" },
    copy: {
      ar: "تركيزات فعّالة بتركيبات خفيفة تتغلغل سريعاً وتعمل على النضارة والترطيب والتهدئة.",
      en: "High-performance concentrates in featherlight textures that sink in fast and work on glow, hydration and calm.",
    },
    image: `${BY_MEDIA}/category-2.jpg`,
  },
  {
    slug: "body",
    title: { ar: "العناية بالجسم واليدين", en: "BODY & HAND" },
    copy: {
      ar: "روتين يومي للجسم بمكوّنات مغذية تترك البشرة ناعمة ومرنة.",
      en: "A daily body ritual with nourishing ingredients that leave skin soft and supple.",
    },
    image: `${BY_MEDIA}/category-3.jpg`,
  },
  {
    slug: "baby",
    title: { ar: "الأطفال", en: "BABY & KIDS" },
    copy: {
      ar: "تركيبات فائقة اللطف على بشرة الأطفال الحساسة، بلا عطور قوية أو مواد مهيّجة.",
      en: "Ultra-gentle formulas for delicate skin, free from harsh fragrance and irritants.",
    },
    image: `${BY_MEDIA}/category-4.jpg`,
  },
  {
    slug: "sets",
    title: { ar: "هدايا وأطقم", en: "GIFTS & SETS" },
    copy: {
      ar: "أطقم جاهزة للروتين الكامل، بتغليف أنيق وتوفير حقيقي.",
      en: "Ready-made routines in considered packaging, with real savings.",
    },
    image: `${BY_MEDIA}/category-5.jpg`,
  },
];

export const BY_BRANDS = [
  { name: "Dr. Elowen Liz", image: `${BY_MEDIA}/brand-1.png` },
  { name: "Ophelia", image: `${BY_MEDIA}/brand-2.png` },
  { name: "Boutijour", image: `${BY_MEDIA}/brand-3.png` },
  { name: "Vesper", image: `${BY_MEDIA}/brand-4.png` },
  { name: "Aurelle", image: `${BY_MEDIA}/brand-5.png` },
  { name: "Maison Lune", image: `${BY_MEDIA}/brand-6.png` },
];

export const BY_SHOP_CATEGORIES = [
  { id: "all", label: { ar: "الكل", en: "All" } },
  { id: "cleanse", label: { ar: "تنظيف", en: "Cleanse" } },
  { id: "treat", label: { ar: "علاج", en: "Treat" } },
  { id: "protect", label: { ar: "حماية", en: "Protect" } },
];

export const BY_PDP_TABS = [
  { id: "product", label: { ar: "المنتج", en: "Calming Serum" } },
  { id: "formula", label: { ar: "المكوّنات", en: "Inside the formula" } },
  { id: "difference", label: { ar: "الفرق", en: "See the difference" } },
  { id: "routines", label: { ar: "روتين حقيقي", en: "In real routines" } },
  { id: "reviews", label: { ar: "آراء العملاء", en: "What customers say" } },
  { id: "set", label: { ar: "طقمك", en: "Your set, your steps" } },
  { id: "promise", label: { ar: "وعدنا", en: "Our promise" } },
  { id: "faqs", label: { ar: "الأسئلة", en: "FAQs" } },
];

export const BY_TIMELINE = [
  {
    label: { ar: "اليوم 1", en: "DAY 1" },
    week: { ar: "الأسبوع 1", en: "WEEK 1" },
    text: {
      ar: "البشرة تشربه فوراً — جل خفيف بلا أثر، والمكياج يجلس فوقه بشكل مثالي.",
      en: "Skin drinks it in — a light gel, no residue, and make-up sits fine on top.",
    },
    image: `${BY_MEDIA}/timeline-1.jpg`,
  },
  {
    label: { ar: "الأسبوع 1", en: "WEEK 1" },
    week: { ar: "الأسبوع 2", en: "WEEK 2" },
    text: {
      ar: "الإشراق الصباحي لا يختفي عند الظهر بعد الآن.",
      en: "The morning glow stops washing off by noon.",
    },
    image: `${BY_MEDIA}/timeline-2.jpg`,
  },
  {
    label: { ar: "الأسبوع 2", en: "WEEK 2" },
    week: { ar: "الأسبوع 4", en: "WEEK 4" },
    text: {
      ar: "الملمس يتوحد، وتبدأ المجاملات غير المتوقعة.",
      en: "Texture evens out; the first compliments arrive uninvited.",
    },
    image: `${BY_MEDIA}/timeline-3.jpg`,
  },
  {
    label: { ar: "الأسبوع 4", en: "WEEK 4" },
    week: { ar: "اليوم 28", en: "DAY 28" },
    text: {
      ar: "بشرة أهدأ وأكثر توحيداً، وروتين صار جزءاً من يومك.",
      en: "Calmer, more even skin — and a routine that finally sticks.",
    },
    image: `${BY_MEDIA}/timeline-4.jpg`,
  },
];

export const BY_FAQS = [
  {
    q: { ar: "هل المنتجات طبيعية أو عضوية؟", en: "Are your products organic / natural?" },
    a: {
      ar: "نستخدم مكوّنات نباتية عالية النقاء مع تراكيز فعّالة مختبرة. كل مكوّن مذكور على العبوة بالاسم والنسبة.",
      en: "We use high-purity botanicals alongside clinically tested actives. Every ingredient is listed by name and concentration on the pack.",
    },
  },
  {
    q: { ar: "هل تحتوي المنتجات على عطور؟", en: "Do your products contain fragrance?" },
    a: {
      ar: "معظم تركيباتنا خالية من العطور، وما يظهر منها عطر طبيعي من المستخلصات نفسها وبأقل نسبة.",
      en: "Most formulas are fragrance-free. Where a scent exists it comes from the botanicals themselves, at the lowest possible level.",
    },
  },
  {
    q: { ar: "هل يوجد تلك في أي منتج؟", en: "Is there talc in any of your products?" },
    a: {
      ar: "لا. لا نستخدم التلك في أي من تركيباتنا، ونعتمد على النشا النباتي والطين المعدني بدلاً منه.",
      en: "No. We do not use talc in any formula. We work with plant starches and mineral clays instead.",
    },
  },
  {
    q: { ar: "ما مدة صلاحية المنتج؟", en: "What is the shelf life of my product?" },
    a: {
      ar: "36 شهراً غير مفتوح، و6-12 شهراً بعد الفتح حسب المنتج. تجدين الرمز على العبوة.",
      en: "36 months unopened, and 6–12 months after opening depending on the product. The code is printed on the pack.",
    },
  },
];

export const BY_INGREDIENTS = [
  { ar: "سنتيلا آسيوية", en: "Centella Asiatica" },
  { ar: "بابونج", en: "Chamomile" },
  { ar: "هيالورونيك", en: "Hyaluronic Acid" },
  { ar: "نياسيناميد", en: "Niacinamide" },
  { ar: "سكوالان", en: "Squalane" },
  { ar: "شاي أخضر", en: "Green Tea" },
];

export const BY_QUIZ = [
  {
    question: { ar: "كيف تبدو بشرتك بعد الغسول؟", en: "How does your skin feel after cleansing?" },
    options: [
      { label: { ar: "مشدودة وجافة", en: "Tight and dry" }, category: "cleanse" },
      { label: { ar: "لامعة في منطقة T", en: "Shiny across the T-zone" }, category: "treat" },
      { label: { ar: "حمراء أو متهيجة", en: "Red or stinging" }, category: "protect" },
    ],
  },
  {
    question: { ar: "ما أكثر شيء تلاحظينه في بشرتك؟", en: "What bothers you most?" },
    options: [
      { label: { ar: "قشور وملمس خشن", en: "Flaking and rough patches" }, category: "cleanse" },
      { label: { ar: "مسام واسعة وانغلاق", en: "Visible pores and congestion" }, category: "treat" },
      { label: { ar: "احمرار متكرر", en: "Redness that comes and goes" }, category: "protect" },
    ],
  },
  {
    question: { ar: "كم خطوة تحبينها في روتينك؟", en: "How many steps do you enjoy?" },
    options: [
      { label: { ar: "خطوتان أو ثلاث", en: "Two or three" }, category: "cleanse" },
      { label: { ar: "واحدة فقط", en: "One, if that" }, category: "treat" },
      { label: { ar: "أربع أو أكثر", en: "Four or more" }, category: "protect" },
    ],
  },
];

export const BY_SOCIAL = [
  { handle: "@glow.diary", image: `${BY_MEDIA}/ins-1.jpg` },
  { handle: "@linh.skin", image: `${BY_MEDIA}/ins-2.jpg` },
  { handle: "@morning.layers", image: `${BY_MEDIA}/ins-3.jpg` },
  { handle: "@bare.rituals", image: `${BY_MEDIA}/ins-4.jpg` },
  { handle: "@skin.first", image: `${BY_MEDIA}/ins-5.jpg` },
];
