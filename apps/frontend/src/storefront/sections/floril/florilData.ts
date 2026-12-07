/**
 * Floril florist boutique replica — curated demo catalog.
 * Imagery is self-hosted under /assets/themes/tpl-079-hadiya-gifts/floril.
 */

export const florilAsset = (file: string) =>
  `/assets/themes/tpl-079-hadiya-gifts/floril/${file}`;

export interface FlorilProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  colors?: string[];
}

const product = (
  n: number,
  slug: string,
  name: string,
  price: number,
  colors?: string[],
): FlorilProduct => ({
  id: `floril-${n}`,
  slug,
  name,
  price,
  image: florilAsset(`p${((n - 1) % 9) + 1}.jpg`),
  hoverImage: florilAsset(`p${((n - 1) % 9) + 1}-hover.jpg`),
  colors,
});

export const FLORIL_PRODUCTS: FlorilProduct[] = [
  product(1, 'flower-beautiful-14', 'Flower Beautiful', 250, ['#f4e94b', '#f7f5ea']),
  product(2, 'flower-beautiful-pink', 'Flower Beautiful Pink Variable', 150, [
    '#ff2f92',
    '#e62263',
    '#ffb400',
  ]),
  product(3, 'flower-beautiful-13', 'Flower Beautiful', 200),
  product(4, 'flower-beautiful-12', 'Flower Beautiful', 300, ['#ff2f92', '#e62263', '#ffb400']),
  product(5, 'flower-beautiful-11', 'Flower Beautiful', 200),
  product(6, 'flower-beautiful-10', 'Flower Beautiful Video', 200),
  product(7, 'flower-beautiful-9', 'Flower Beautiful', 400, ['#e62263', '#4ac1e0', '#ff8fbf']),
  product(8, 'flower-beautiful-8', 'Flower Beautiful', 200),
  product(9, 'flower-beautiful-7', 'Flower Beautiful', 200, ['#f4e94b', '#f7f5ea']),
  product(10, 'flower-beautiful-6', 'Flower Beautiful', 300),
  product(11, 'flower-beautiful-5', 'Flower Beautiful', 200),
  product(12, 'flower-beautiful-4', 'Flower Beautiful', 250, ['#f4e94b', '#f7f5ea']),
];

export const FLORIL_HOME_PRODUCTS = FLORIL_PRODUCTS.slice(0, 9);

export const demoFlorilProduct = (slug?: string | null) =>
  FLORIL_PRODUCTS.find((item) => item.slug === slug) || null;

export const FLORIL_SERVICES = [
  {
    icon: 'icon-shipping.png',
    title: 'SHIPPING & RETURN',
    text: 'Free shipping all order',
  },
  {
    icon: 'icon-support.png',
    title: 'SUPPORT 24/7',
    text: 'Support 24 hours a day',
  },
  {
    icon: 'icon-return.png',
    title: 'MONEY RETURN',
    text: '30 days for free return',
  },
  {
    icon: 'icon-shipping.png',
    title: 'SHIPPING & RETURN',
    text: "We'll even pay shipping.",
  },
];

export const FLORIL_BANNERS = [
  {
    image: 'banner-1.jpg',
    title: 'The Edit: Autumn Jackets',
    href: '/shop',
  },
  {
    image: 'banner-2.jpg',
    title: 'Bella Freud Collection',
    href: '/shop',
  },
];

export const FLORIL_INSTAGRAM = Array.from({ length: 8 }, (_, index) => ({
  image: `instagram-${index + 1}.jpg`,
  href: 'https://www.instagram.com/',
}));

export const FLORIL_SLIDES = [
  {
    image: 'hero-1.jpg',
    eyebrow: 'WELCOME TO OUR',
    title: 'FLOWERS',
    subtitle:
      'On top of selling all kinds of flowers and bouquets, we also provide event and location oriented services!',
  },
  {
    image: 'hero-2.jpg',
    eyebrow: 'WELCOME TO OUR',
    title: 'FLOWERS',
    subtitle:
      'On top of selling all kinds of flowers and bouquets, we also provide event and location oriented services!',
  },
];
