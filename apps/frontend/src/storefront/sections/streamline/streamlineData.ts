export const STREAMLINE_MEDIA_BASE =
  '/assets/themes/tpl-025-cinematic-fragrance-perfume/media';

export const streamlineAsset = (path: string) =>
  `${STREAMLINE_MEDIA_BASE}/${path.replace(/^\/+/, '')}`;

export interface StreamlineDemoProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  gallery?: string[];
  badge?: string;
  category: 'leggings' | 'tops' | 'bras' | 'outerwear';
  sizes?: string[];
  description?: string;
  colors?: string[];
}

const product = (
  id: string,
  name: string,
  price: number,
  image: string,
  hoverImage: string,
  category: StreamlineDemoProduct['category'],
  extra: Partial<StreamlineDemoProduct> = {},
): StreamlineDemoProduct => ({
  id,
  slug: id,
  name,
  price,
  image: streamlineAsset(`products/${image}`),
  hoverImage: streamlineAsset(`products/${hoverImage}`),
  category,
  sizes: ['XS', 'S', 'M', 'L'],
  ...extra,
});

export const STREAMLINE_LEGGINGS: StreamlineDemoProduct[] = [
  product('bolt-legging-grey', 'Bolt Legging Grey', 115, 'bolt-legging-grey.jpg', 'bolt-legging-grey-2.jpg', 'leggings'),
  product('bolt-legging', 'Bolt Legging', 75, 'bolt-legging.jpg', 'bolt-legging-2.jpg', 'leggings'),
  product('velvet-legging', 'Velvet Legging', 88, 'velvet-legging.jpg', 'velvet-legging-2.jpg', 'leggings'),
  product('calatrava-legging-blush', 'Calatrava Legging Blush', 140, 'calatrava-legging-blush.jpg', 'calatrava-legging-blush-2.jpg', 'leggings'),
  product('taronga-legging', 'Taronga Legging', 115, 'taronga-legging.jpg', 'taronga-legging-2.jpg', 'leggings'),
  product('calatrava-legging-grey', 'Calatrava Legging Grey', 140, 'calatrava-legging-grey.jpg', 'calatrava-legging-grey-2.jpg', 'leggings'),
  product('highline-legging', 'Highline Legging', 115, 'highline-legging.jpg', 'highline-legging-2.jpg', 'leggings'),
  product('color-block-legging', 'Color Block Legging', 165, 'color-block-legging.jpg', 'color-block-legging-2.jpg', 'leggings'),
  product('blue-block-legging', 'Blue Block Legging', 165, 'blue-block-legging.jpg', 'blue-block-legging-2.jpg', 'leggings'),
];

export const STREAMLINE_TOPS: StreamlineDemoProduct[] = [
  product('stadium-tee', 'Stadium Tee', 125, 'stadium-tee.jpg', 'stadium-tee-2.jpg', 'tops', {
    colors: ['#ffffff', '#111111'],
  }),
  product('turanga-jacket', 'Turanga Jacket', 165, 'turanga-jacket.jpg', 'turanga-jacket-2.jpg', 'outerwear'),
  product('redfern-tank', 'Redfern Tank', 75, 'redfern-tank.jpg', 'redfern-tank-2.jpg', 'tops', {
    colors: ['#7b233f', '#111111'],
  }),
  product('ripstop-vest', 'Ripstop Vest', 125, 'ripstop-vest.jpg', 'ripstop-vest-2.jpg', 'outerwear', {
    comparePrice: 145,
    badge: 'Sold Out',
  }),
  product('elora-tank', 'Elora Tank', 45, 'elora-tank.jpg', 'elora-tank-2.jpg', 'tops'),
  product('longsleeve-ruffle', 'Longsleeve Ruffle', 130, 'longsleeve-ruffle.jpg', 'longsleeve-ruffle-2.jpg', 'tops'),
];

export const STREAMLINE_BRAS: StreamlineDemoProduct[] = [
  product('mccarren-bra', 'McCarren Bra', 75, 'mccarren-bra.jpg', 'mccarren-bra-2.jpg', 'bras', {
    gallery: [streamlineAsset('products/mccarren-bra.jpg'), streamlineAsset('products/mccarren-bra-2.jpg')],
    description:
      'High coverage, removable pads, and no-dig straps make this medium support bra a stylish choice for almost any fitness activity. Best of all? The 3 hook and eye bra back make it a cinch to get in and out of. True to size.',
  }),
  product('mccarren-track-bra', 'McCarren Track Bra', 75, 'mccarren-track-bra.jpg', 'mccarren-track-bra-2.jpg', 'bras'),
  product('calatrava-bra-grey', 'Calatrava Bra Grey', 75, 'calatrava-bra-grey.jpg', 'calatrava-bra-grey-2.jpg', 'bras'),
  product('calatrava-bra-blush', 'Calatrava Bra Blush', 75, 'calatrava-bra-blush.jpg', 'calatrava-bra-blush-2.jpg', 'bras'),
  product('calatrava-bra-black', 'Calatrava Bra Black', 75, 'calatrava-bra-black.jpg', 'calatrava-bra-black-2.jpg', 'bras'),
];

export const STREAMLINE_LOOK = STREAMLINE_BRAS[0];

export const STREAMLINE_CLEARANCE: StreamlineDemoProduct[] = [
  STREAMLINE_BRAS[0],
  STREAMLINE_BRAS[1],
  STREAMLINE_TOPS[4],
  STREAMLINE_TOPS[0],
  product('moto-jacket', 'Moto Jacket', 198, 'moto-jacket.jpg', 'moto-jacket-2.jpg', 'outerwear'),
  STREAMLINE_TOPS[5],
  STREAMLINE_TOPS[2],
  STREAMLINE_TOPS[3],
  product('cathill-tank', 'Cathill Tank', 45, 'cathill-tank.jpg', 'cathill-tank-2.jpg', 'tops', {
    comparePrice: 65,
    badge: 'Save 31%',
  }),
  STREAMLINE_TOPS[1],
  STREAMLINE_BRAS[2],
  STREAMLINE_BRAS[3],
  STREAMLINE_BRAS[4],
  STREAMLINE_LEGGINGS[1],
  STREAMLINE_LEGGINGS[0],
  STREAMLINE_LEGGINGS[5],
  STREAMLINE_LEGGINGS[3],
  STREAMLINE_LEGGINGS[2],
  STREAMLINE_LEGGINGS[4],
  STREAMLINE_LEGGINGS[7],
  STREAMLINE_LEGGINGS[8],
  STREAMLINE_LEGGINGS[6],
];

export const STREAMLINE_ALL: StreamlineDemoProduct[] = [
  ...STREAMLINE_LEGGINGS,
  ...STREAMLINE_TOPS,
  ...STREAMLINE_BRAS,
];

export const STREAMLINE_RELATED: StreamlineDemoProduct[] = [
  STREAMLINE_BRAS[1],
  product('mp4-test', 'MP4 Test', 75, 'calatrava-bra-grey.jpg', 'calatrava-bra-grey-2.jpg', 'bras'),
  STREAMLINE_BRAS[4],
  STREAMLINE_BRAS[2],
  STREAMLINE_BRAS[3],
  STREAMLINE_TOPS[2],
  STREAMLINE_TOPS[5],
  STREAMLINE_TOPS[4],
  STREAMLINE_TOPS[0],
  STREAMLINE_LEGGINGS[1],
  STREAMLINE_LEGGINGS[0],
  STREAMLINE_LEGGINGS[5],
  STREAMLINE_LEGGINGS[3],
];

export const streamlineProductBySlug = (slug?: string) =>
  STREAMLINE_ALL.find((item) => item.slug === slug) ||
  STREAMLINE_CLEARANCE.find((item) => item.slug === slug);

export const streamlineMedia = {
  heroVideo: streamlineAsset('video/hero.mp4'),
  heroPoster: streamlineAsset('editorial/hero-poster.jpg'),
  promoSlides: [
    streamlineAsset('editorial/promo-1.jpg'),
    streamlineAsset('editorial/promo-2.png'),
    streamlineAsset('editorial/promo-3.png'),
  ],
  look: streamlineAsset('editorial/look.jpg'),
  story: [streamlineAsset('editorial/story-1.jpg'), streamlineAsset('editorial/story-2.jpg')],
  getInMove: [
    streamlineAsset('editorial/getmove-1.jpg'),
    streamlineAsset('editorial/getmove-2.jpg'),
    streamlineAsset('editorial/getmove-3.jpg'),
  ],
  journal: [
    streamlineAsset('editorial/blog-1.jpg'),
    streamlineAsset('editorial/blog-2.jpg'),
    streamlineAsset('editorial/blog-3.jpg'),
  ],
  categories: {
    bras: streamlineAsset('editorial/cat-bras.jpg'),
    leggings: streamlineAsset('editorial/cat-leggings.jpg'),
    tops: streamlineAsset('editorial/cat-tops.jpg'),
  },
  countdown: streamlineAsset('editorial/countdown-bg.png'),
  compare: [streamlineAsset('editorial/compare-1.jpg'), streamlineAsset('editorial/compare-2.jpg')],
  editorial: [streamlineAsset('editorial/editorial-1.jpg'), streamlineAsset('editorial/editorial-2.jpg')],
  summerVideo: streamlineAsset('video/summer.mp4'),
  icons: {
    shipping: streamlineAsset('icons/icon-shipping.png'),
    price: streamlineAsset('icons/icon-price.png'),
    eco: streamlineAsset('icons/icon-eco.png'),
  },
};

export const STREAMLINE_JOURNAL = [
  {
    title: '30-minute back blast',
    author: 'by Paul Pritchard',
    excerpt: 'Get the back you always wanted with this patented French Contrast circuit.',
    image: streamlineMedia.journal[0],
    href: '/shop',
  },
  {
    title: 'Training shoes for 2023',
    author: 'by Paul Pritchard',
    excerpt: "We're seeing some promising features in the latest training shoes to hit the market.",
    image: streamlineMedia.journal[1],
    href: '/shop',
  },
  {
    title: '10 outdoor cardio ideas',
    author: 'by Paul Pritchard',
    excerpt: "Rain or shine, we've got a new exercise that will spice up your outdoor cardio routine.",
    image: streamlineMedia.journal[2],
    href: '/shop',
  },
];

export const STREAMLINE_NAV = {
  announcement: 'FREE SHIPPING AND RETURNS',
  links: [
    { label: 'Shop', to: '/shop' },
    { label: 'Lookbook', to: '/shop' },
    { label: 'About', to: '/shop' },
    { label: 'Theme Features', to: '/shop' },
  ],
  dropdowns: [
    {
      label: 'Shop',
      to: '/shop',
      items: [
        { label: 'Leggings', to: '/shop?category=leggings' },
        { label: 'Tops', to: '/shop?category=tops' },
        { label: 'Bras', to: '/shop?category=bras' },
        { label: 'Outerwear', to: '/shop?category=outerwear' },
        { label: 'All', to: '/shop' },
      ],
    },
    {
      label: 'Lookbook',
      to: '/shop',
      items: [
        { label: 'Spring 2021', to: '/shop' },
        { label: 'Fall 2021', to: '/shop' },
      ],
    },
    {
      label: 'About',
      to: '/shop',
      items: [
        { label: 'Our story', to: '/shop' },
        { label: 'Training ideas', to: '/shop' },
      ],
    },
  ],
};
