import type { ChantillyCategory } from "../../preview/chantillyPreviewData";

export type ChLocale = "en" | "ar";

export const CH_MEDIA = "/assets/themes/tpl-125-chantilly-swimwear/media";

export const chPick = <T,>(value: { en: T; ar: T } | undefined, locale: ChLocale): T | undefined =>
  value ? value[locale] ?? value.en : undefined;

export interface ChLocalized {
  en: string;
  ar: string;
}

export const CH_THEME_ID = "tpl-125-chantilly-swimwear";

export const CH_NAV: Array<{ label: ChLocalized; to: string }> = [
  { label: { en: "SHOP", ar: "تسوق" }, to: "/shop" },
  { label: { en: "BRANDS", ar: "الماركات" }, to: "/shop" },
  { label: { en: "OUR WORLD", ar: "عالمنا" }, to: "/shop?category=one-pieces" },
  { label: { en: "PRESETS", ar: "القوالب" }, to: "/shop?category=bikinis" },
  { label: { en: "FEATURES", ar: "المميزات" }, to: "/shop?category=beachwear" },
];

export const CH_MEGA_MENU: Record<string, Array<{ title: ChLocalized; links: Array<{ label: ChLocalized; to: string }> }>> = {
  SHOP: [
    {
      title: { en: "SWIMWEAR", ar: "ملابس السباحة" },
      links: [
        { label: { en: "Swim Tops", ar: "توبات سباحة" }, to: "/shop?category=swim-tops" },
        { label: { en: "Swim Bottoms", ar: "بوتومات سباحة" }, to: "/shop?category=bikinis" },
        { label: { en: "One Pieces", ar: "قطعة واحدة" }, to: "/shop?category=one-pieces" },
        { label: { en: "Cover-ups", ar: "ملابس الشاطئ" }, to: "/shop?category=beachwear" },
        { label: { en: "Clearance", ar: "تصفية" }, to: "/shop?sort=price-asc" },
      ],
    },
    {
      title: { en: "COLLECTIONS", ar: "كولكشنات" },
      links: [
        { label: { en: "Texture & Rib", ar: "ملمس وتضليع" }, to: "/shop?category=one-pieces" },
        { label: { en: "Animal Print", ar: "طبعات حيوانية" }, to: "/shop?category=bikinis" },
        { label: { en: "Floral Print", ar: "طبعات زهور" }, to: "/shop?category=swim-tops" },
      ],
    },
    {
      title: { en: "DESIGNERS", ar: "المصممون" },
      links: [
        { label: { en: "Best Swimwear", ar: "بيست سويم وير" }, to: "/shop" },
        { label: { en: "Rhythm", ar: "ريذم" }, to: "/shop?category=bikinis" },
        { label: { en: "Swim Systems", ar: "سويم سيستمز" }, to: "/shop?category=swim-tops" },
        { label: { en: "Sunsets", ar: "صن سيتس" }, to: "/shop?category=one-pieces" },
      ],
    },
  ],
  BRANDS: [
    {
      title: { en: "FEATURED BRANDS", ar: "ماركات مميزة" },
      links: [
        { label: { en: "Sunsets", ar: "صن سيتس" }, to: "/shop?category=one-pieces" },
        { label: { en: "Swim Systems", ar: "سويم سيستمز" }, to: "/shop?category=swim-tops" },
        { label: { en: "B Swim", ar: "بي سويم" }, to: "/shop?category=bikinis" },
        { label: { en: "Rhythm", ar: "ريذم" }, to: "/shop?category=beachwear" },
      ],
    },
  ],
  "OUR WORLD": [
    {
      title: { en: "CHANTILLY", ar: "شانتيللي" },
      links: [
        { label: { en: "Our story", ar: "قصتنا" }, to: "/shop" },
        { label: { en: "Swim Life Blog", ar: "مدونة حياة البحر" }, to: "/shop" },
        { label: { en: "Size guide", ar: "دليل المقاسات" }, to: "/shop" },
      ],
    },
  ],
  PRESETS: [
    {
      title: { en: "SYMMETRY PRESETS", ar: "قوالب سيمتري" },
      links: [
        { label: { en: "Clothing and Beauty", ar: "ملابس وجمال" }, to: "/shop?category=one-pieces" },
        { label: { en: "Jewelry and Accessories", ar: "مجوهرات وإكسسوارات" }, to: "/shop?category=swim-tops" },
        { label: { en: "Clothing and Fashion", ar: "ملابس وأزياء" }, to: "/shop?category=bikinis" },
      ],
    },
  ],
};

export const CH_HERO_SLIDES = [
  {
    eyebrow: { en: "LUXURY SWIMWEAR", ar: "ملابس سباحة فاخرة" } as ChLocalized,
    title: { en: "Come find your best fit...", ar: "اكتشفي المقاس الأنسب لك..." } as ChLocalized,
    image: `${CH_MEDIA}/hero-1.jpg`,
    align: "left" as const,
    cta: { en: "SHOP RESORT WEAR", ar: "تسوقي ملابس المنتجع" } as ChLocalized,
    ctaTo: "/shop",
    secondaryCta: null,
  },
  {
    eyebrow: { en: "that feel good fit", ar: "المقاس اللي يريحك" } as ChLocalized,
    title: { en: "Iconic style, maximum heat.", ar: "ستايل أيقوني بإطلالة لا تُقاوم." } as ChLocalized,
    image: `${CH_MEDIA}/hero-2.png`,
    align: "left" as const,
    cta: { en: "Shop Swimwear", ar: "تسوقي ملابس السباحة" } as ChLocalized,
    ctaTo: "/shop?category=swim-tops",
    secondaryCta: null,
  },
  {
    eyebrow: { en: "just landed", ar: "وصل حديثًا" } as ChLocalized,
    title: { en: "Blending beauty with purpose.", ar: "جمال يلتقي بالهدف." } as ChLocalized,
    image: `${CH_MEDIA}/hero-3.jpg`,
    align: "left" as const,
    cta: { en: "Be the first to shop the drop", ar: "كوني أول من يتسوق المجموعة" } as ChLocalized,
    ctaTo: "/shop?category=bikinis",
    secondaryCta: {
      first: { en: "Shop tops", ar: "تسوقي التوبات" },
      firstTo: "/shop?category=swim-tops",
      second: { en: "Shop bottoms", ar: "تسوقي البوتومات" },
      secondTo: "/shop?category=bikinis",
    },
  },
];

export const CH_CATEGORY_TILES: Array<ChantillyCategory & { cta: ChLocalized }> = [
  {
    id: "bikinis",
    name: "Bikinis",
    nameAr: "بيكيني",
    image: `${CH_MEDIA}/cat-bikinis.jpg`,
    to: "/shop?category=bikinis",
    cta: { en: "SHOP NOW", ar: "تسوقي الآن" },
  },
  {
    id: "one-pieces",
    name: "One Pieces",
    nameAr: "قطعة واحدة",
    image: `${CH_MEDIA}/cat-one-pieces.jpg`,
    to: "/shop?category=one-pieces",
    cta: { en: "ONE PIECES", ar: "قطعة واحدة" },
  },
  {
    id: "swim-tops",
    name: "Swim Tops",
    nameAr: "توبات سباحة",
    image: `${CH_MEDIA}/cat-swim-tops.jpg`,
    to: "/shop?category=swim-tops",
    cta: { en: "SWIM TOPS", ar: "توبات سباحة" },
  },
  {
    id: "beachwear",
    name: "Beachwear",
    nameAr: "ملابس الشاطئ",
    image: `${CH_MEDIA}/cat-beachwear.jpg`,
    to: "/shop?category=beachwear",
    cta: { en: "SHOP COVER-UPS", ar: "تسوقي ملابس التغطية" },
  },
];

export const CH_QUOTE = {
  eyebrow: { en: "CHANTILLY SWIMWEAR", ar: "شانتيللي سويم وير" },
  quote: {
    en: "“We believe in two things: the pursuit of quality in all we do, and looking after one another. Everything else should just take care of itself.”",
    ar: "«نؤمن بشيئين: السعي للجودة في كل ما نفعله، والاهتمام ببعضنا البعض. أما الباقي فيأتي من تلقاء نفسه.»",
  },
};

export const CH_FLASH_SALE = {
  strong: { en: "FLASH SALE", ar: "سيل سريع" },
  rest: { en: " : UP TO 40% OFF!", ar: " : خصم حتى 40%!" },
  cta: { en: "SHOP CLEARANCE", ar: "تسوقي التصفية" },
  to: "/shop?sort=price-asc",
};

export const CH_VIDEO = {
  eyebrow: { en: "CHANTILLY SWIMWEAR", ar: "شانتيللي سويم وير" },
  title: { en: "Escape the Everyday", ar: "اهربي من الروتين" },
  text: {
    en: "Swimwear that fits. Cute, chic & supportive DD+, bra-sized, longer-length & curve styles for when we can escape to the sun",
    ar: "ملابس سباحة بمقاسات مريحة وأنيقة ودعم لمقاسات DD+، بمقاسات حمالة الصدر وأطوال أطول وقصات مناسبة لكل القوام، لأيام الشمس والهروب من الروتين.",
  },
  video: `${CH_MEDIA}/escape.mp4`,
  poster: `${CH_MEDIA}/escape-poster.jpg`,
};

export const CH_TESTIMONIALS = [
  {
    image: `${CH_MEDIA}/testimonial-1.jpg`,
    caption: { en: "Shop the Rhythm Collection", ar: "تسوقي مجموعة ريذم" },
    href: "/shop?category=bikinis",
    quote: {
      en: "I have shopped here to buy swimsuits for my friends and they both love the fit and quality! I will definitely continue to come to this shop!",
      ar: "اشتريت من هنا ملابس سباحة لصديقاتي وأحبهن المقاس والخامة! سأستمر بالتأكيد في الشراء من هذا المتجر!",
    },
    author: { en: "— Adele S, Toronto", ar: "— أديل س، تورونتو" },
  },
  {
    image: `${CH_MEDIA}/testimonial-2.jpg`,
    caption: { en: "Shop the B Swim Collection", ar: "تسوقي مجموعة بي سويم" },
    href: "/shop?category=swim-tops",
    quote: {
      en: "I have ordered from Chantilly Swimwear several times in the past. They always ship fast, and returns are easy. Fantastic selection of cute swimsuits and clothing.",
      ar: "طلبت من شانتيللي سويم وير عدة مرات. الشحن دائمًا سريع والإرجاع سهل. تشكيلة رائعة من ملابس السباحة والملابس.",
    },
    author: { en: "— Izzy, London", ar: "— إيزي، لندن" },
  },
];

export const CH_PROMOS = [
  {
    image: `${CH_MEDIA}/promo-summer.jpg`,
    title: { en: "Summer shop", ar: "متجر الصيف" },
    line1: { en: "Fresh styles. Fresh colors.", ar: "ستايلات جديدة وألوان منعشة." },
    line2: { en: "The countdown for summer has started.", ar: "العد التنازلي للصيف بدأ." },
    to: "/shop?category=bikinis",
  },
  {
    image: `${CH_MEDIA}/promo-bikini.jpg`,
    title: { en: "The dream bikini", ar: "البيكيني المثالي" },
    line1: { en: "Find your dazzling two-piece bikini.", ar: "اكتشفي بيكيني القطعتين الذي يخطف الأنظار." },
    line2: { en: "From only €60.", ar: "يبدأ من 60 يورو فقط." },
    to: "/shop?category=swim-tops",
  },
  {
    image: `${CH_MEDIA}/promo-gift.jpg`,
    title: { en: "Gift Cards", ar: "بطاقات الهدايا" },
    line1: { en: "Give the gift of Swimwear!", ar: "أهديها ملابس سباحة!" },
    line2: { en: "from €10–€250.", ar: "من 10 إلى 250 يورو." },
    to: "/shop?category=one-pieces",
  },
];

export const CH_VALUES = [
  {
    image: `${CH_MEDIA}/values-1.jpg`,
    title: { en: "Sustainability as standard", ar: "الاستدامة كقاعدة" },
    bold: {
      en: "We are focused as a company on the idea of more eco and less ego.",
      ar: "نركز كشركة على فكرة مزيد من الاستدامة وأقل من الأنانية.",
    },
    text: {
      en: "The brands we feature have all paved the way for sustainability in swimwear, with their collections featuring a variety of textiles including recycled, organic, and plant-based fabrics.",
      ar: "كل الماركات التي نعرضها مهدت الطريق للاستدامة في ملابس السباحة، بمجموعات تستخدم أقمشة متنوعة تشمل المعاد تدويرها والعضوية والنباتية.",
    },
  },
  {
    image: `${CH_MEDIA}/values-2.jpg`,
    title: { en: "Size Inclusive Swim", ar: "سباحة تشمل كل المقاسات" },
    bold: { en: "We embrace all women, featuring sizes 6-24.", ar: "نحتضن كل النساء بمقاسات من 6 إلى 24." },
    text: {
      en: "Inspired by exotic travel destinations and the bold colors of the beach, our swimwear designs never go out of style. No matter your shape or size, there’s a selection of suits to find your perfect fit.",
      ar: "مستوحاة من وجهات السفر الغريبة وألوان الشاطئ الجريئة، تصاميمنا لا تخرج من الموضة. أي كان قوامك أو مقاسك، ستجدين ما يناسبك تمامًا.",
    },
  },
  {
    image: `${CH_MEDIA}/values-3.jpg`,
    title: { en: "Run for women, by women.", ar: "من نساء وللنساء." },
    bold: {
      en: "A warm environment where instead of feeling self-conscious she feels secure in her own body.",
      ar: "بيئة دافئة تشعر فيها المرأة بالأمان في جسدها بدلًا من الحرج.",
    },
    text: {
      en: "Not limited by age, size or shape, wearing swimwear that fits, feels good, and frees her to be the woman she’s meant to be.",
      ar: "من دون حدود للعمر أو المقاس أو القوام، بملابس سباحة بمقاس مناسب وملمس مريح يحررها لتكون المرأة التي خُلقت لتكونها.",
    },
  },
];

export const CH_HOTSPOTS = {
  eyebrow: { en: "WE ARE CHANTILLY", ar: "نحن شانتيللي" },
  title: { en: "The best for women, by women.", ar: "الأفضل للنساء، من النساء." },
  text: {
    en: "We feature: Supportive bra sized swim separates in sizes D Cup to H Cup. Flattering one pieces. Dare to bare ultra cheeky cuts. Sustainable and eco-conscious suits. Bold prints, fresh colors, and luxe textures.",
    ar: "نقدم: قطع سباحة منفصلة بدعم لمقاسات حمالة الصدر من D إلى H، قطع كاملة تبرز القوام، قصات جريئة، ملابس سباحة مستدامة واعية بالبيئة، وطبعات جريئة وألوان منعشة وخامات فاخرة.",
  },
  cta: { en: "Shop Collections", ar: "تسوقي المجموعات" },
  image: `${CH_MEDIA}/hotspots.jpg`,
  points: [
    {
      x: "52%",
      y: "34%",
      title: { en: "Wear a different bikini everyday", ar: "بدّلي البيكيني كل يوم" },
      text: {
        en: "Wear a different bikini everyday to make your suits last and keep your style fresh!",
        ar: "ارتديه بشكل مختلف كل يوم لتدوم قطعك ويبقى ستايلك منعشًا!",
      },
    },
    {
      x: "35%",
      y: "74%",
      title: { en: "Cold water care", ar: "عناية بالماء البارد" },
      text: {
        en: "Always use cold water, and soap that is good for your fabrics and the environment.",
        ar: "استخدمي دائمًا الماء البارد وصابونًا لطيفًا على الأقمشة والبيئة.",
      },
    },
    {
      x: "68%",
      y: "84%",
      title: { en: "Made to last", ar: "مصنوعة لتدوم" },
      text: {
        en: "Quality swimwear you'll wear over and over again. Better for the environment, and you.",
        ar: "ملابس سباحة بجودة عالية ترتدينها مرارًا. أفضل للبيئة ولك.",
      },
    },
  ],
};

export const CH_BLOG_POSTS = [
  {
    image: `${CH_MEDIA}/blog-1.jpg`,
    title: { en: "Vitamin A: Brand Spotlight", ar: "فيتامين إيه: تسليط الضوء على الماركة" },
    date: { en: "January 8, 2025", ar: "8 يناير 2025" },
    author: { en: "Victoria Admin", ar: "فيكتوريا" },
    excerpt: {
      en: "Vitamin A is more than a brand we carry at Bestswimwear, it is a movement that has changed the way we view the entire swimwear industry. We feel lucky to work with such a beautiful company.",
      ar: "فيتامين إيه ليست مجرد ماركة نعرضها، بل حركة غيّرت نظرتنا إلى صناعة ملابس السباحة بالكامل. نحن محظوظون بالعمل مع شركة بهذا الجمال.",
    },
    to: "/shop?category=one-pieces",
  },
  {
    image: `${CH_MEDIA}/blog-2.jpg`,
    title: { en: "Finding styles that work for you", ar: "ستايلات تناسبك أنت" },
    date: { en: "October 10, 2024", ar: "10 أكتوبر 2024" },
    author: { en: "Laura Admin", ar: "لورا" },
    excerpt: {
      en: "Dare-to-bare in a V cut bottom with a sharp cut that shapes beautifully or adjust your height to your comfort with a tie-side bottom.",
      ar: "جرّبي بوتوم بقصة V يبرز القوام بشكل جميل، أو اضبطي الطول كما يريحك مع بوتوم برباط جانبي.",
    },
    to: "/shop?category=bikinis",
  },
  {
    image: `${CH_MEDIA}/blog-3.jpg`,
    title: { en: "Earth Month & Chantilly", ar: "شهر الأرض وشانتيللي" },
    date: { en: "July 10, 2024", ar: "10 يوليو 2024" },
    author: { en: "Victoria Admin", ar: "فيكتوريا" },
    excerpt: {
      en: "As women who love the ocean as much as we are neighbors to it, we do see it as our responsibility to do our part as a team to help in conservation.",
      ar: "كنساء يحببن المحيط بقدر ما نحن جيرانه، نرى أن من مسؤوليتنا أن نساهم كفريق في الحفاظ عليه.",
    },
    to: "/shop?category=swim-tops",
  },
];

export const CH_LOOKBOOK = {
  eyebrow: { en: "MAKE A SPLASH", ar: "اصنعي دوية" },
  title: { en: "Bikini time is here!", ar: "وقت البيكيني وصل!" },
  subtitle: { en: "This seasons must-have bathing suits", ar: "ملابس السباحة الأساسية هذا الموسم" },
  image: `${CH_MEDIA}/lookbook.jpg`,
  picks: [
    "swim-systems-bebot-t516-maya-underwire",
    "sunsets-cacod-50-carmen-underwire",
    "sunsets-gypbr-949-bora-board-short",
    "swim-systems-momir-b310-hazel-hipster",
  ],
};

export const CH_IMAGE_TEXT_ONE = {
  eyebrow: { en: "BEACH READY", ar: "جاهزة للشاطئ" },
  title: { en: "Swimsuit Update", ar: "تجديد ملابس السباحة" },
  text: {
    en: "Whether you're looking for a classic one-piece, a dazzling two-piece bikini or a luxe cover-up that will go from the sand to the city - you'll be ready to soak up the sunshine in no time.",
    ar: "سواء كنت تبحثين عن قطعة واحدة كلاسيكية، أو بيكيني قطعتين لامع، أو قطعة تغطية فاخرة تنتقل من الرمل إلى المدينة — ستكونين جاهزة لأشعة الشمس في لمح البصر.",
  },
  cta: { en: "SHOP COLLECTIONS", ar: "تسوقي المجموعات" },
  to: "/shop",
  main: `${CH_MEDIA}/swimsuit-main.jpg`,
  secondary: `${CH_MEDIA}/swimsuit-secondary.jpg`,
};

export const CH_IMAGE_TEXT_TWO = {
  eyebrow: { en: "OUR PROMISE", ar: "وعدنا" },
  title: { en: "Better for the planet", ar: "أفضل للكوكب" },
  text: {
    en: "Committed to sustainability from the ground up. From recycled packaging, fibers, and even earth-inspired prints. Because we think swimwear should help clean up our waters, not pollute them.",
    ar: "ملتزمون بالاستدامة من الأساس. من التغليف المعاد تدويره والألياف وحتى الطبعات المستوحاة من الأرض. لأننا نؤمن أن ملابس السباحة يجب أن تساعد في تنظيف مياهنا لا أن تلوثها.",
  },
  cta: { en: "OUR STORY", ar: "قصتنا" },
  to: "/shop?category=one-pieces",
  main: `${CH_MEDIA}/planet-main.jpg`,
  secondary: `${CH_MEDIA}/planet-secondary.jpg`,
};

export const CH_SALE_BANNER = {
  eyebrow: { en: "LIMITED TIME ONLY", ar: "لفترة محدودة فقط" },
  title: { en: "Summer Sale", ar: "تخفيضات الصيف" },
  cta: { en: "Shop Now", ar: "تسوقي الآن" },
  to: "/shop?sort=price-asc",
  image: `${CH_MEDIA}/summer-sale.jpg`,
};

export const CH_IG_TITLE = {
  eyebrow: { en: "Follow us @bestswimwear", ar: "تابعينا @bestswimwear" },
  title: { en: "The Salty Bikini Club", ar: "نادي سالتي بيكيني" },
};

export const CH_IG_IMAGES = Array.from({ length: 8 }, (_, index) => `${CH_MEDIA}/insta-${index + 1}.jpg`);
export const CH_FOLLOW_IMAGES = Array.from({ length: 4 }, (_, index) => `${CH_MEDIA}/follow-${index + 1}.jpg`);
export const CH_BANNER_IMAGE = `${CH_MEDIA}/banner-blue.jpg`;
export const CH_STORY_IMAGE = `${CH_MEDIA}/story-banner.jpg`;

export const CH_PRESS = [
  { src: `${CH_MEDIA}/press-vogue.png`, alt: "Vogue" },
  { src: `${CH_MEDIA}/press-elle.png`, alt: "Elle" },
  { src: `${CH_MEDIA}/press-cosmo.png`, alt: "Cosmopolitan" },
  { src: `${CH_MEDIA}/press-bazaar.png`, alt: "Harper's Bazaar" },
];

export const CH_SHOP_TILES: Array<{
  id: string;
  title: ChLocalized;
  image: string;
  to: string;
}> = [
  { id: "tops", title: { en: "Tops", ar: "توبات" }, image: `${CH_MEDIA}/cat-tops.jpg`, to: "/shop?category=swim-tops" },
  { id: "bottoms", title: { en: "Bottoms", ar: "بوتومات" }, image: `${CH_MEDIA}/cat-bottoms.jpg`, to: "/shop?category=bikinis" },
  { id: "swimwear", title: { en: "Swimwear", ar: "ملابس سباحة" }, image: `${CH_MEDIA}/cat-swimwear.jpg`, to: "/shop" },
  { id: "one-piece", title: { en: "One Piece", ar: "قطعة واحدة" }, image: `${CH_MEDIA}/cat-one-piece.jpg`, to: "/shop?category=one-pieces" },
];

export const CH_SHOP_COPY = {
  title: { en: "All Our Products", ar: "كل المنتجات" },
  description: {
    en: "Our latest collection brings together this season's biggest trends on the beach, including vibrant tropical prints and bold neon shades, to create a beautiful range of bikinis, tankinis and swimsuits.",
    ar: "مجموعتنا الجديدة تجمع أكبر صيحات الشاطئ هذا الموسم، من الطبعات الاستوائية الزاهية إلى الدرجات النيون الجريئة، لتقدم تشكيلة جميلة من البيكيني والتانكيني وملابس السباحة.",
  },
  filter: { en: "Filter", ar: "تصفية" },
  sort: { en: "Sort by Featured", ar: "ترتيب حسب المميز" },
  products: { en: "products", ar: "منتج" },
  all: { en: "All", ar: "الكل" },
  storyTitle: { en: "Our world. Our story.", ar: "عالمنا. قصتنا." },
  storyCta: { en: "OUR STORY", ar: "قصتنا" },
  empty: { en: "No products in this collection yet.", ar: "لا توجد منتجات في هذه المجموعة بعد." },
};

export const CH_PRODUCT_COPY = {
  home: { en: "Home", ar: "الرئيسية" },
  shop: { en: "Shop", ar: "المتجر" },
  color: { en: "Color", ar: "اللون" },
  size: { en: "Size", ar: "المقاس" },
  sizeGuide: { en: "Size guide", ar: "دليل المقاسات" },
  inStock: { en: "in stock", ar: "متوفر" },
  fitGuide: { en: "Fit Guide", ar: "دليل المقاس" },
  small: { en: "Small", ar: "صغير" },
  trueToSize: { en: "True to size", ar: "مقاس طبيعي" },
  large: { en: "Large", ar: "كبير" },
  quantity: { en: "Quantity", ar: "الكمية" },
  addToCart: { en: "ADD TO CART", ar: "أضيفي للسلة" },
  buyNow: { en: "BUY IT NOW", ar: "اشتري الآن" },
  preOrder: { en: "Pre-order", ar: "طلب مسبق" },
  soldOut: { en: "Sold out", ar: "نفد" },
  from: { en: "From", ar: "من" },
  reviews: { en: "reviews", ar: "تقييمات" },
  freeShipping: { en: "Free shipping", ar: "شحن مجاني" },
  worldwide: { en: "Worldwide", ar: "لكل العالم" },
  beachReady: { en: "Beach Ready", ar: "جاهزة للشاطئ" },
  stylesForAll: { en: "Styles for all", ar: "ستايلات للجميع" },
  ecoSwimwear: { en: "Eco Swimwear", ar: "سباحة صديقة للبيئة" },
  sustainable: { en: "Sustainable", ar: "مستدامة" },
  description: { en: "Description", ar: "الوصف" },
  shipping: { en: "Shipping & Returns", ar: "الشحن والإرجاع" },
  reviewsTab: { en: "Reviews", ar: "التقييمات" },
  related: { en: "Related products", ar: "منتجات مشابهة" },
  addSuccess: { en: "Added to cart", ar: "تمت الإضافة للسلة" },
  selectOptions: { en: "Please select your color and size.", ar: "اختاري اللون والمقاس أولًا." },
  defaultDescription: {
    en: "Supportive bra-sized swimwear designed for an effortless fit — made for long days in the sun.",
    ar: "ملابس سباحة بدعم لمقاسات حمالة الصدر بتصميم مريح، صُنعت لأيام طويلة تحت الشمس.",
  },
};

export const CH_CART_COPY = {
  title: { en: "Your cart", ar: "سلة التسوق" },
  product: { en: "Product", ar: "المنتج" },
  price: { en: "Price", ar: "السعر" },
  quantity: { en: "Quantity", ar: "الكمية" },
  subtotal: { en: "Subtotal", ar: "المجموع الفرعي" },
  remove: { en: "Remove", ar: "إزالة" },
  checkout: { en: "CHECKOUT", ar: "إتمام الطلب" },
  continue: { en: "Continue shopping", ar: "متابعة التسوق" },
  empty: { en: "Your bag is empty", ar: "سلتك فارغة" },
  emptyCta: { en: "Start shopping", ar: "ابدئي التسوق" },
  beforeYouGo: { en: "Before you go...", ar: "قبل أن تذهبي..." },
  taxNote: { en: "Tax included, shipping calculated at checkout.", ar: "الضريبة مشمولة، والشحن يُحسب عند إتمام الطلب." },
  estimate: { en: "Estimate shipping", ar: "تقدير الشحن" },
};

export const CH_CHECKOUT_COPY = {
  brand: { en: "CHANTILLY", ar: "شانتيللي" },
  contact: { en: "Contact", ar: "التواصل" },
  delivery: { en: "Delivery", ar: "التوصيل" },
  shippingMethod: { en: "Shipping method", ar: "طريقة الشحن" },
  payment: { en: "Payment", ar: "الدفع" },
  yourOrder: { en: "Your order", ar: "طلبك" },
  subtotal: { en: "Subtotal", ar: "المجموع الفرعي" },
  shipping: { en: "Shipping", ar: "الشحن" },
  free: { en: "Free", ar: "مجاني" },
  total: { en: "Total", ar: "الإجمالي" },
  email: { en: "Email", ar: "البريد الإلكتروني" },
  fullName: { en: "Full name", ar: "الاسم بالكامل" },
  phone: { en: "Phone", ar: "الهاتف" },
  address: { en: "Address", ar: "العنوان" },
  city: { en: "City", ar: "المدينة" },
  governorate: { en: "Governorate", ar: "المحافظة" },
  notes: { en: "Order notes", ar: "ملاحظات الطلب" },
  notesPlaceholder: { en: "Notes about your order (optional)", ar: "ملاحظات على الطلب (اختياري)" },
  placeOrder: { en: "Complete order", ar: "إتمام الطلب" },
  emptyCart: { en: "Your cart is empty.", ar: "سلتك فارغة." },
  secure: { en: "All transactions are secure and encrypted.", ar: "جميع المعاملات آمنة ومشفرة." },
  cash: { en: "Cash on delivery", ar: "الدفع عند الاستلام" },
  cashDesc: { en: "Pay when your order arrives.", ar: "ادفعي عند وصول طلبك." },
  card: { en: "Credit card", ar: "بطاقة ائتمان" },
  cardDesc: { en: "Secure card payment.", ar: "دفع آمن بالبطاقة." },
};
