/**
 * Curated demo content for the Lines / Glozin kids-fashion replica.
 *
 * The marketplace preview shows the exact reference merchandising (English
 * copy, EGP pricing, campaign imagery). When the theme is applied to a real
 * store the same components render the merchant's own products, categories
 * and currency instead.
 */

export const LINES_ASSET_BASE =
  '/assets/themes/tpl-011-local-market-kids-fashion/media';

export const linesAsset = (file: string) => `${LINES_ASSET_BASE}/${file}`;

export interface LinesDemoProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  badge?: string;
  discountPercent?: number;
  swatches?: string[];
  categoryId?: string;
}

export interface LinesDemoCategory {
  id: string;
  label: string;
  image: string;
  href: string;
}

export interface LinesDemoReview {
  id: string;
  image: string;
  name: string;
  text: string;
  product: {
    name: string;
    price: number;
    comparePrice?: number;
    image: string;
  };
}

export interface LinesHeroCard {
  image: string;
  eyebrow: string;
  title: string;
  cta: string;
  href: string;
}

export const LINES_DEMO_PRODUCTS: LinesDemoProduct[] = [
  {
    id: 'lines-kids-tulle-flutter-dress',
    slug: 'kids-tulle-flutter-dress',
    name: 'Kids Tulle Flutter Dress',
    price: 499,
    comparePrice: 749,
    image: linesAsset('1790172422424470891.webp'),
    hoverImage: linesAsset('1790172461904186625.webp'),
    badge: '-33%',
    discountPercent: 33,
    swatches: ['S (Small)', 'M (Medium)', 'L (Large)'],
    categoryId: 'girls',
  },
  {
    id: 'lines-kids-green-fox-knitted-jumper',
    slug: 'kids-green-fox-knitted-jumper',
    name: 'Kids Green Fox Knitted Jumper',
    price: 349,
    image: linesAsset('1790172660883784877.jpg'),
    hoverImage: linesAsset('1790172664080826640.webp'),
    swatches: ['S (Small)', 'M (Medium)', 'L (Large)'],
    categoryId: 'boys',
  },
  {
    id: 'lines-kids-snowy-fair-isle-sweater',
    slug: 'kids-snowy-fair-isle-sweater',
    name: 'Kids Snowy Fair Isle Sweater',
    price: 349,
    image: linesAsset('1790173307117846666.webp'),
    hoverImage: linesAsset('1790173311833466646.jpg'),
    swatches: ['S (Small)', 'M (Medium)', 'L (Large)'],
    categoryId: 'girls',
  },
  {
    id: 'lines-kids-green-white-checked-shirt',
    slug: 'kids-green-white-checked-shirt',
    name: 'Kids Green/White Checked Shirt',
    price: 349,
    comparePrice: 649,
    image: linesAsset('1790172995888064979.webp'),
    hoverImage: linesAsset('1790173019559746455.webp'),
    badge: '-46%',
    discountPercent: 46,
    swatches: ['S (Small)', 'M (Medium)', 'L (Large)'],
    categoryId: 'boys',
  },
  {
    id: 'lines-green-animal-pattern-sweatshirt',
    slug: 'green-animal-pattern-sweatshirt',
    name: 'Green Animal Pattern Sweatshirt',
    price: 349,
    image: linesAsset('1790173359887504726.webp'),
    hoverImage: linesAsset('1790173364725987158.webp'),
    swatches: ['S (Small)', 'M (Medium)', 'L (Large)'],
    categoryId: 'boys',
  },
  {
    id: 'lines-kids-red-white-checked-shirt',
    slug: 'kids-red-white-checked-shirt-1',
    name: "Kids' Red/White Checked Shirt",
    price: 349,
    image: linesAsset('1790172857960639869.webp'),
    hoverImage: linesAsset('1790172910968448517.webp'),
    swatches: ['S (Small)', 'M (Medium)', 'L (Large)'],
    categoryId: 'boys',
  },
  {
    id: 'lines-baby-lilac-red-velour-dress',
    slug: 'baby-lilac-red-velour-dress',
    name: 'Baby Lilac/Red Velour Dress',
    price: 499,
    comparePrice: 749,
    image: linesAsset('1790172191602146214.webp'),
    hoverImage: linesAsset('1790172195403093680.jpg'),
    badge: '-33%',
    discountPercent: 33,
    swatches: ['S (Small)', 'M (Medium)', 'L (Large)'],
    categoryId: 'baby',
  },
  {
    id: 'lines-girls-pink-floral-print-dress',
    slug: 'girls-pink-floral-print-dress',
    name: 'Girls Pink Floral Print Dress',
    price: 499,
    comparePrice: 749,
    image: linesAsset('1790172269038727558.webp'),
    hoverImage: linesAsset('1790172363948282629.webp'),
    badge: '-33%',
    discountPercent: 33,
    swatches: ['S (Small)', 'M (Medium)', 'L (Large)'],
    categoryId: 'girls',
  },
];

export const LINES_DEMO_CATEGORIES: LinesDemoCategory[] = [
  {
    id: 'girls-clothes',
    label: 'Girls Clothes',
    image: linesAsset('1790169666323782903.webp'),
    href: '/shop',
  },
  {
    id: 'boys-clothes',
    label: 'Boys Clothes',
    image: linesAsset('1790169701750830745.webp'),
    href: '/shop',
  },
  {
    id: 'dresses',
    label: 'Dresses',
    image: linesAsset('1790169724144648968.webp'),
    href: '/shop',
  },
  {
    id: 'outerwear',
    label: 'Outerwear',
    image: linesAsset('1790169749651245879.webp'),
    href: '/shop',
  },
  {
    id: 'accessory',
    label: 'Accessory',
    image: linesAsset('1790169771483634357.webp'),
    href: '/shop',
  },
];

export const LINES_DEMO_HERO_ROWS: LinesHeroCard[][] = [
  [
    {
      image: linesAsset('1790169072234675584.webp'),
      eyebrow: 'SALE 30—50% OUTERWEAR.',
      title: 'Colorful Clothes',
      cta: 'Shop Save',
      href: '/shop',
    },
    {
      image: linesAsset('1790169099473427017.jpg'),
      eyebrow: 'SAVE 30—50% DRESSES',
      title: 'Adorable Outfits',
      cta: 'Shop Save',
      href: '/shop',
    },
  ],
  [
    {
      image: linesAsset('1790169241863747972.webp'),
      eyebrow: 'SALE 30—50% OUTERWEAR.',
      title: 'Colorful Clothes',
      cta: 'Shop Sale',
      href: '/shop',
    },
    {
      image: linesAsset('1790169262180174913.webp'),
      eyebrow: 'SAVE 30—50% DRESSES',
      title: 'Adorable Outfits',
      cta: 'Shop Sale',
      href: '/shop',
    },
  ],
];

export const LINES_MARQUEE_ITEMS = [
  'Great-free returns product within 10 days',
  'Free delivery and returns from $120',
  'Subscribe and get 10% off your first purchase',
];

export const LINES_STORY = {
  video: linesAsset('1790171765198274276.webm'),
  eyebrow: "TRENDY KIDS' CLOTHING",
  title: 'Connect. Communicate. Collaborate.',
  cta: 'Shop Collection',
  href: '/shop',
};

export const LINES_DEMO_REVIEWS: LinesDemoReview[] = [
  {
    id: 'review-1',
    image: linesAsset('1790169343415662041.webp'),
    name: 'Algistino Lionel',
    text: 'My little daughter loves this outfit! She looks so delighted and happy in it. We will definitely support you again next time. Thank you so much! 😍',
    product: {
      name: "Kids' Red/White Checked Shirt",
      price: 349,
      image: linesAsset('1790172857960639869.webp'),
    },
  },
  {
    id: 'review-2',
    image: linesAsset('1790169357192178979.webp'),
    name: 'Carie-Gosée H',
    text: "Kids' clothing perfectly merges comfort and style, ideal for all-day fun. Bright colors and playful patterns let them express their unique personalities! 😋",
    product: {
      name: 'Kids Tulle Flutter Dress',
      price: 499,
      comparePrice: 749,
      image: linesAsset('1790172422424470891.webp'),
    },
  },
  {
    id: 'review-3',
    image: linesAsset('1790169363102046267.avif'),
    name: 'Susan Gibson',
    text: 'Beautiful quality and the sizing was exactly right. The fabric is soft, the colours are rich, and delivery arrived earlier than expected.',
    product: {
      name: 'Kids Velvet Bloom Dress',
      price: 499,
      comparePrice: 749,
      image: linesAsset('1790173231146958234.webp'),
    },
  },
  {
    id: 'review-4',
    image: linesAsset('1790169390925119497.avif'),
    name: 'Algistino Lionel',
    text: 'The little details make this outfit feel special. It washes well, keeps its shape and my daughter refuses to take it off.',
    product: {
      name: 'Kids Velvet Bloom Dress',
      price: 499,
      comparePrice: 749,
      image: linesAsset('1790173231146958234.webp'),
    },
  },
];

export const LINES_FEATURES = [
  {
    title: 'Free Shipping',
    description:
      'Enjoy free worldwide shipping and returns, with customs and duties taxes included.',
    icon: linesAsset('1790169421435472662.webp'),
  },
  {
    title: 'Free Returns',
    description:
      'Free returns within 15 days, please make sure the items are in undamaged condition.',
    icon: linesAsset('1790169444540898845.webp'),
  },
  {
    title: 'Support Online',
    description:
      'We support customers 24/7, send questions we will solve for you immediately.',
    icon: linesAsset('1790169453195305005.webp'),
  },
];

export const LINES_ANNOUNCEMENTS = [
  'Sign up for 10% off your first order. Sign Up',
  'Coats—every friday 75% Off . Shop Sale',
  'Summer sale discount off 50%. Shop Sale',
];
