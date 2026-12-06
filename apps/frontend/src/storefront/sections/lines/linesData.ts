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

export const linesGallery = (files: string[]) => files.map(linesAsset);

export interface LinesDemoProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  gallery?: string[];
  description?: string;
  stock?: number;
  watchers?: number;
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
    gallery: linesGallery([
      '1790172422424470891.webp',
      '1790172461904186625.webp',
      '1790172475657913518.jpg',
      '1790172480668798866.webp',
    ]),
    description:
      'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.',
    stock: 20,
    watchers: 10,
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
    gallery: linesGallery([
      '1790172660883784877.jpg',
      '1790172664080826640.webp',
      '1790172700337318059.webp',
      '1790172701680409005.webp',
    ]),
    description:
      'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.',
    stock: 20,
    watchers: 31,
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
    gallery: linesGallery([
      '1790173307117846666.webp',
      '1790173311833466646.jpg',
    ]),
    description:
      'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.',
    stock: 20,
    watchers: 23,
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
    gallery: linesGallery([
      '1790172995888064979.webp',
      '1790173019559746455.webp',
      '1790173025154819501.jpg',
      '1790173028285433384.webp',
    ]),
    description:
      'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.',
    stock: 20,
    watchers: 17,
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
    gallery: linesGallery([
      '1790173359887504726.webp',
      '1790173364725987158.webp',
      '1790173392379318155.webp',
      '1790173394748160613.webp',
    ]),
    description:
      'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.',
    stock: 20,
    watchers: 19,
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
    gallery: linesGallery([
      '1790172857960639869.webp',
      '1790172910968448517.webp',
      '1790172936525295386.webp',
      '1790172946986427792.webp',
    ]),
    description:
      'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.',
    stock: 20,
    watchers: 13,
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
    gallery: linesGallery([
      '1790172191602146214.webp',
      '1790172195403093680.jpg',
      '1790172197285716009.webp',
      '1790172202059902368.webp',
    ]),
    description:
      'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.',
    stock: 20,
    watchers: 31,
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
    gallery: linesGallery([
      '1790172269038727558.webp',
      '1790172363948282629.webp',
      '1790172375169490401.webp',
    ]),
    description:
      'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.',
    stock: 20,
    watchers: 18,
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

export const LINES_PDP_DESCRIPTION_HTML = `
  <p>Product are cut from ripstop that boasts a comfortable, stretchy quality and detailed with an oversized take on utility pockets.</p>
  <p><strong>Features Product:</strong></p>
  <ul>
    <li>Tonal stitching: 97% cotton, 3% elastane.</li>
    <li>Supple and stretch knit with a rich touch of wool.</li>
    <li>Model: Model is 6′1″, wearing a size S.</li>
    <li>Caring for your clothes is caring for the environment.</li>
  </ul>
  <p><strong>Care Instructions:</strong></p>
  <p><img src="${linesAsset('care-icons.jpg')}" alt="Care instructions" width="220" height="34" loading="lazy" /></p>
  <ul>
    <li>Machine wash in cold water at 30°C / 85 °F.</li>
    <li>Do not bleach.</li>
    <li>Do not tumble dry.</li>
    <li>Do not dry clean. Iron at low temperature.</li>
  </ul>
  <p>Product feature front slash pockets, oversized zipped utility-pockets and two zipped back pockets. This design is cut from lightweight, breathable nylon-ripstop blended with stretch for optimal comfort.</p>
`;

export const LINES_PDP_POLICIES = [
  {
    title: 'Shipping & Delivery Policy',
    html: `
      <p>Orders are processed within <strong>1–2 business days</strong> after payment confirmation. Delivery time depends on the shipping location within Egypt.</p>
      <p><strong>Estimated delivery times:</strong></p>
      <ul>
        <li>Cairo &amp; Giza: 1–2 business days</li>
        <li>Alexandria &amp; Delta: 2–3 business days</li>
        <li>Upper Egypt &amp; remote areas: 3–5 business days</li>
      </ul>
      <p>Shipping fees are calculated at checkout based on the delivery location.</p>
      <p>Customers will receive a <strong>tracking number</strong> via SMS or email once the order is shipped.</p>
    `,
  },
  {
    title: 'Returns & Refund Policy',
    html: `
      <p>Customers may request a return within <strong>7 days</strong> of receiving the product.</p>
      <p>Return conditions:</p>
      <ul>
        <li>Item must be unused and in its original packaging.</li>
        <li>Proof of purchase (order number or invoice) is required.</li>
        <li>Items damaged due to misuse are not eligible for return.</li>
      </ul>
      <p>If the return is approved, customers can choose between a replacement product, store credit, or a refund via the original payment method.</p>
      <p>Refund processing may take <strong>3–7 business days</strong> after the returned item is received and inspected.</p>
    `,
  },
  {
    title: 'Cash on Delivery (COD) Policy',
    html: `
      <p>We offer <strong>Cash on Delivery (COD)</strong> for customers across Egypt.</p>
      <p>COD terms:</p>
      <ul>
        <li>Customers pay the order amount directly to the delivery representative upon receiving the package.</li>
        <li>Please prepare the <strong>exact amount</strong> when possible.</li>
        <li>Orders may be confirmed by phone before shipment.</li>
      </ul>
      <p>If an order is refused upon delivery without a valid reason, future COD orders may be restricted.</p>
    `,
  },
];

export const LINES_FEATURES = [  {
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
