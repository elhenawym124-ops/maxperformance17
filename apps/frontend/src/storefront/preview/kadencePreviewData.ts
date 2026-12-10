import type { Product } from "../hooks/useProducts";

const KD_MEDIA = "/assets/themes/tpl-018-shoes-kadence-clean/media";

const kdProduct = (item: {
  slug: string;
  name: string;
  nameAr: string;
  price: number;
  comparePrice?: number;
  description: string;
  descriptionAr: string;
  images: string[];
  category: string;
}): Product =>
  ({
    id: item.slug,
    slug: item.slug,
    name: item.name,
    nameAr: item.nameAr,
    description: item.description,
    descriptionAr: item.descriptionAr,
    price: item.price,
    comparePrice: item.comparePrice,
    stock: 12,
    images: item.images.map((image) => `${KD_MEDIA}/${image}`),
    categoryId: item.category,
    category: {
      id: item.category,
      name: item.category === "bags" ? "Bags" : "Wallets",
    },
    productVariants: [],
    variants: [],
  }) as unknown as Product;

export const KADENCE_PREVIEW_PRODUCTS: Product[] = [
  kdProduct({
    slug: "hand-made-crossbody-leather-purse",
    name: "Hand-made Crossbody Leather Purse",
    nameAr: "حقيبة كتف جلد يدوية",
    price: 160,
    description:
      "A compact crossbody cut from vegetable-tanned leather and finished by hand. The adjustable strap and quick front pocket make it the piece you reach for every day.",
    descriptionAr:
      "حقيبة كتف عملية من جلد طبيعي مدبوغ نباتيًا ومصنوعة يدويًا. حزام قابل للتعديل وجيب أمامي سريع يجعلها قطعة يومية لا تستغني عنها.",
    images: ["story-purse.webp", "story-crossbody.webp", "craft-2.webp"],
    category: "bags",
  }),
  kdProduct({
    slug: "hand-made-leather-purse",
    name: "Hand-made Leather Purse",
    nameAr: "حقيبة جلد يدوية",
    price: 160,
    description:
      "A softly structured purse in full-grain leather. Hand-burnished edges, solid brass hardware and a suede lining that feels as good as it looks.",
    descriptionAr:
      "حقيبة بتصميم ناعم من جلد كامل الحبيبات. حواف مصقولة يدويًا، إكسسوارات نحاسية متينة، وبطانة شمواه فاخرة.",
    images: ["story-purse.webp", "story-satchel.webp", "craft-4.webp"],
    category: "bags",
  }),
  kdProduct({
    slug: "hand-made-leather-satchel",
    name: "Hand-made Leather Satchel",
    nameAr: "حقيبة ساتشيل جلد يدوية",
    price: 160,
    description:
      "Our signature satchel: full-grain leather, hand-stitched seams and a shape that softens with use. Built to carry a laptop, a notebook and everything else.",
    descriptionAr:
      "حقيبة الساتشيل الأساسية: جلد كامل الحبيبات، خياطة يدوية، وتصميم يزداد نعومة مع الاستخدام. تتسع للابتوب والدفتر وكل ما تحتاجه.",
    images: ["story-satchel.webp", "story-purse.webp", "craft-6.webp"],
    category: "bags",
  }),
  kdProduct({
    slug: "hand-sewn-leather-passport-wallet-in-coffee",
    name: "Hand-sewn Leather Passport Wallet in Coffee",
    nameAr: "محفظة سفر جلدية — بني",
    price: 185,
    description:
      "A travel wallet sized for a passport, cards and boarding passes. Hand-sewn in coffee leather with a smooth natural finish.",
    descriptionAr:
      "محفظة سفر بحجم مناسب لجواز السفر والبطاقات وتذكرة الطيران. مخيطة يدويًا من جلد بني بلمسة طبيعية ناعمة.",
    images: ["product-passport.webp", "craft-3.webp", "craft-5.webp"],
    category: "wallets",
  }),
  kdProduct({
    slug: "hand-sewn-leather-wallet-in-camel",
    name: "Hand-sewn Leather Wallet in Camel",
    nameAr: "محفظة جلد يدوية — كامل",
    price: 160,
    description:
      "Slim, hand-sewn and made from a single piece of camel leather. Six card slots and a full-width note pocket with no bulky lining.",
    descriptionAr:
      "محفظة نحيفة مخيطة يدويًا من قطعة واحدة من الجلد الكامل. ست جيوب للبطاقات وجيب كامل للأوراق النقدية بدون أي انتفاخ.",
    images: ["gallery-3a.webp", "gallery-3b.webp", "gallery-3c.webp"],
    category: "wallets",
  }),
  kdProduct({
    slug: "hand-sewn-leather-wallet-in-coffee",
    name: "Hand-sewn Leather Wallet in Coffee",
    nameAr: "محفظة جلد يدوية — بني",
    price: 160,
    description:
      "The everyday wallet: four card slots, a note sleeve and a hidden coin pocket. Cut from coffee full-grain leather and stitched by hand.",
    descriptionAr:
      "محفظة اليومية: أربعة جيوب للبطاقات، جيب للأوراق، وجيب داخلي للعملات. من جلد كامل الحبيبات بلون بني ومخيطة يدويًا.",
    images: ["product-wallet-coffee.webp", "craft-1.webp", "gallery-3b.webp"],
    category: "wallets",
  }),
  kdProduct({
    slug: "hand-sewn-leather-wallet-in-ebony",
    name: "Hand-sewn Leather Wallet in Ebony",
    nameAr: "محفظة جلد يدوية — أسود",
    price: 160,
    description:
      "A sharp black wallet with a soft hand and a clean edge. Hand-sewn from ebony leather with a discreet embossed mark.",
    descriptionAr:
      "محفظة سوداء أنيقة بملمس ناعم وحواف نظيفة. مخيطة يدويًا من جلد أسود مع علامة محفورة بسيطة.",
    images: ["product-wallet-ebony.webp", "craft-7.webp", "gallery-3c.webp"],
    category: "wallets",
  }),
];

export const KADENCE_PREVIEW_CATEGORIES = [
  { id: "bags", name: "Bags", slug: "bags" },
  { id: "wallets", name: "Wallets", slug: "wallets" },
];
