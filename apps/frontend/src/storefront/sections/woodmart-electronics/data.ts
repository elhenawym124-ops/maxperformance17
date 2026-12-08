export interface WoodmartSlide {
  eyebrow: string;
  title: string;
  subtitle: string;
  cta: string;
  image: string;
}

export const WOODMART_SLIDES: WoodmartSlide[] = [
  {
    eyebrow: "ساعات ذكية",
    title: "متابعة صحتك على مدار اليوم",
    subtitle:
      "شاشة AMOLED دائمة التشغيل، قياس الأكسجين والنبض، ومقاومة للماء — اختار ساعتك من أحدث الإصدارات.",
    cta: "اشتري الآن",
    image:
      "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&q=80&w=1100",
  },
  {
    eyebrow: "سماعات لاسلكية",
    title: "عزل ضوضاء… صوت نقي",
    subtitle:
      "سماعات ANC ببطارية 40 ساعة وصوت Hi-Res، مع شحن سريع يكفيك يوم كامل في 10 دقائق.",
    cta: "اكتشف السماعات",
    image:
      "https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=1100&q=80",
  },
  {
    eyebrow: "هواتف Flagship",
    title: "كاميرا 200MP وشاشة 120Hz",
    subtitle:
      "أحدث هواتف Pro Max بشحن 65W وذاكرة 256GB — متوفرة بضمان محلي واستبدال 14 يوم.",
    cta: "شوف الهواتف",
    image:
      "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1100&q=80",
  },
];

export interface WoodmartHeroBanner {
  eyebrow: string;
  title: string;
  subtitle: string;
  cta: string;
  to: string;
  tone: "light" | "blue";
  image: string;
}

export const WOODMART_HERO_BANNERS: WoodmartHeroBanner[] = [
  {
    eyebrow: "أحدث التقنيات",
    title: "كاميرات ويب 2024",
    subtitle: "دقة 4K وميكروفون مزدوج لاجتماعات وشغل أونلاين أوضح.",
    cta: "تسوّق الآن",
    to: "/shop?category=accessories",
    tone: "light",
    image:
      "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&q=80&w=900",
  },
  {
    eyebrow: "إكسسوارات آبل",
    title: "جرابات وحمايات",
    subtitle: "حماية أصلية للابتوب والتابلت بتصاميم جلدية أنيقة.",
    cta: "تسوّق الآن",
    to: "/shop?category=accessories",
    tone: "blue",
    image:
      "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&q=80&w=900",
  },
];

export interface WoodmartMosaicTile {
  eyebrow: string;
  title: string;
  cta: string;
  to: string;
  tone: "blue" | "red" | "dark" | "green";
  tall?: boolean;
  image: string;
}

export const WOODMART_MOSAIC: WoodmartMosaicTile[] = [
  {
    eyebrow: "أخبار التقنية",
    title: "سماعات مونستر بيتس",
    cta: "اقرأ المزيد",
    to: "/shop?category=accessories",
    tone: "blue",
    tall: true,
    image:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&q=80&w=800",
  },
  {
    eyebrow: "العب الحلم",
    title: "آيفون 7 أحمر",
    cta: "",
    to: "/shop?category=phones",
    tone: "red",
    image:
      "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&q=80&w=800",
  },
  {
    eyebrow: "تصميم بسيط",
    title: "الموسيقى بتحسّن المزاج",
    cta: "",
    to: "/shop?category=accessories",
    tone: "dark",
    image:
      "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&q=80&w=800",
  },
  {
    eyebrow: "صحة ولياقة",
    title: "آبل ووتش نايك",
    cta: "شوف الساعة",
    to: "/shop?category=accessories",
    tone: "green",
    tall: true,
    image:
      "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&q=80&w=800",
  },
];

export interface WoodmartPost {
  day: string;
  month: string;
  category: string;
  title: string;
  excerpt: string;
  image: string;
  to: string;
}

export const WOODMART_POSTS: WoodmartPost[] = [
  {
    day: "23",
    month: "يوليو",
    category: "أخبار وإلهام",
    title: "طريقة جديدة لتحضير القهوة في المكتب",
    excerpt:
      "أدوات صغيرة بتخلي يوم الشغل أسهل: منظم مكتب، شاحن لاسلكي، وكوب يحافظ على حرارة القهوة.",
    image:
      "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&q=80&w=900",
    to: "/shop?category=accessories",
  },
  {
    day: "23",
    month: "يوليو",
    category: "تصميم وأثاث",
    title: "أفكار خارجية: 10 كراسي ملونة للحديقة",
    excerpt:
      "لمسات لونية بسيطة تغيّر شكل البلكونة أو الحديقة، مع خامات مقاومة للشمس والمطر.",
    image:
      "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&q=80&w=900",
    to: "/shop?category=accessories",
  },
  {
    day: "23",
    month: "يوليو",
    category: "تصميم يدوي",
    title: "جولة في أحدث بيوت أتلانتا العصرية",
    excerpt:
      "بيوت مفتوحة على الضوء الطبيعي، وأجهزة ذكية مدمجة في كل ركن من أركان المنزل.",
    image:
      "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&q=80&w=900",
    to: "/shop?category=accessories",
  },
];

export const WOODMART_PARTNERS = [
  "SAMSUNG",
  "APPLE",
  "SONY",
  "LG",
  "HUAWEI",
  "DELL",
  "LENOVO",
  "ASUS",
  "XIAOMI",
];

export interface WoodmartSidebarItem {
  label: string;
  to: string;
  icon:
    | "laptop"
    | "phone"
    | "headphones"
    | "gaming"
    | "charger"
    | "powerbank"
    | "cable"
    | "case"
    | "screen"
    | "watch";
}

export const WOODMART_SIDEBAR_ITEMS: WoodmartSidebarItem[] = [
  { label: "لابتوبات وشاشات", to: "/shop?category=laptops", icon: "laptop" },
  { label: "هواتف ذكية وأجهزة لوحية", to: "/shop?category=mobiles", icon: "phone" },
  { label: "إكسسوارات وصوتيات", to: "/shop?category=accessories", icon: "headphones" },
  { label: "جيمنج ومعدات الألعاب", to: "/shop?category=gaming", icon: "gaming" },
  { label: "شواحن سريعة 65W GaN", to: "/shop?category=accessories", icon: "charger" },
  { label: "باور بانك وشحن سلكي", to: "/shop?category=accessories", icon: "powerbank" },
  { label: "كابلات Type-C و Lightning", to: "/shop?category=accessories", icon: "cable" },
  { label: "جرابات وحمايات أصلية", to: "/shop?category=accessories", icon: "case" },
  { label: "سكرينات حماية زجاجية", to: "/shop?category=accessories", icon: "screen" },
  { label: "ساعات ذكية وسماعات TWS", to: "/shop?category=accessories", icon: "watch" },
];
