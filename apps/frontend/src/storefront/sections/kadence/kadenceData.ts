export const KD_MEDIA = "/assets/themes/tpl-018-shoes-kadence-clean/media";

export type KdLocalized = { ar: string; en: string };

export const kdPick = (value: KdLocalized, locale: "ar" | "en") =>
  locale === "en" ? value.en : value.ar;

export const KD_BRAND = {
  name: { ar: "سادل", en: "SADDLE" } as KdLocalized,
  tagline: { ar: "منتجات جلدية", en: "LEATHER GOODS" } as KdLocalized,
  logo: `${KD_MEDIA}/logo.png`,
};

export const KD_NAV: Array<{ label: KdLocalized; to: string }> = [
  { label: { ar: "المتجر", en: "Shop" }, to: "/shop" },
  { label: { ar: "الورشة", en: "Process" }, to: "/about" },
  { label: { ar: "تواصل", en: "Contact" }, to: "/contact" },
];

export const KD_PAGES_MENU: Array<{ label: KdLocalized; to: string }> = [
  { label: { ar: "العناية بالمنتج", en: "Product Care" }, to: "/shipping" },
  { label: { ar: "من نحن", en: "About" }, to: "/about" },
  { label: { ar: "المدونة", en: "Blog" }, to: "/about" },
  { label: { ar: "تسجيل الدخول", en: "Login" }, to: "/auth/login" },
];

export const KD_TEAM = [
  {
    image: `${KD_MEDIA}/team-1.webp`,
    name: "Reed Dornan",
    role: { ar: "صانع سيور", en: "Girdler" } as KdLocalized,
  },
  {
    image: `${KD_MEDIA}/team-2.webp`,
    name: "Cathryn Sween",
    role: { ar: "صانعة أحزمة", en: "Thonger" } as KdLocalized,
  },
  {
    image: `${KD_MEDIA}/team-3.webp`,
    name: "Chaol West",
    role: { ar: "دبّاغ جلود", en: "Currier" } as KdLocalized,
  },
  {
    image: `${KD_MEDIA}/team-4.webp`,
    name: "Rowan Bird",
    role: { ar: "مدبّغ جلود", en: "Tanner" } as KdLocalized,
  },
  {
    image: `${KD_MEDIA}/team-5.webp`,
    name: "Archer Finn",
    role: { ar: "نحّات جلود", en: "Carver" } as KdLocalized,
  },
];

export const KD_CRAFT_GALLERY = [
  `${KD_MEDIA}/tools-1.webp`,
  `${KD_MEDIA}/craft-1.webp`,
  `${KD_MEDIA}/craft-2.webp`,
  `${KD_MEDIA}/craft-3.webp`,
  `${KD_MEDIA}/tools-2.webp`,
  `${KD_MEDIA}/craft-4.webp`,
  `${KD_MEDIA}/craft-5.webp`,
  `${KD_MEDIA}/tools-3.webp`,
];

export const KD_REVIEWS = [
  {
    quote: {
      ar: "قطعة جلدية تُصنع مرة واحدة لتبقى معك سنوات. التفاصيل والخياطة اليدوية تفرق في كل لمسة.",
      en: "A leather piece made once to stay with you for years. The details and hand stitching make the difference in every touch.",
    } as KdLocalized,
    name: "Stiles Roper",
  },
  {
    quote: {
      ar: "جلد طبيعي يكتسب لونًا وحكاية مع الوقت. لم أجد هذه الجودة في أي مكان آخر بنفس السعر.",
      en: "Full-grain leather that gains colour and a story over time. I have not found this quality anywhere else at this price.",
    } as KdLocalized,
    name: "Clive Carlisle",
  },
  {
    quote: {
      ar: "من أول طلب وأنا أثق في الورشة. التغليف نظيف، والخياطة دقيقة، والخدمة ترد بسرعة.",
      en: "From the first order I trusted the workshop. Clean packaging, precise stitching and a team that replies fast.",
    } as KdLocalized,
    name: "Craft Prescott",
  },
];

export const KD_STORIES = [
  {
    key: "satchel",
    image: `${KD_MEDIA}/story-satchel.webp`,
    title: { ar: "حقيبة ساتشيل جلدية عصرية", en: "Modern Leather Satchel Saddle Bag" } as KdLocalized,
    text: {
      ar: "حقيبة مصنوعة من جلد طبيعي كامل الحبيبات، بخياطة يدوية وحواف مصقولة. مساحة عملية ليومك مع لمسة من الحرفية التقليدية التي لا تتغير مع الموضة.",
      en: "Cut from full-grain leather with hand stitching and polished edges. A practical everyday carry with the kind of craft that never goes out of style.",
    } as KdLocalized,
    imageFirst: true,
    href: "/shop?category=satchel",
  },
  {
    key: "crossbody",
    image: `${KD_MEDIA}/story-crossbody.webp`,
    title: { ar: "حقيبة كتف جلدية عصرية", en: "Modern Leather CrossBody Purse" } as KdLocalized,
    text: {
      ar: "حقيبة كتف خفيفة من جلد طبيعي بلون كونياك دافئ. جيب أمامي سريع، حزام قابل للتعديل، وتفاصيل معدنية بسيطة تكمل كل إطلالة يومية.",
      en: "A lightweight crossbody in warm cognac leather. A quick front pocket, adjustable strap and simple metal details finish every everyday look.",
    } as KdLocalized,
    imageFirst: false,
    href: "/shop?category=crossbody",
  },
];

export const KD_FOOTER_LINKS: Array<{ label: KdLocalized; to: string }> = [
  { label: { ar: "الورشة", en: "Process" }, to: "/about" },
  { label: { ar: "العناية بالمنتج", en: "Product Care" }, to: "/shipping" },
  { label: { ar: "من نحن", en: "About" }, to: "/about" },
  { label: { ar: "تواصل", en: "Contact" }, to: "/contact" },
];
