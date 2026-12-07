/**
 * Curated demo content for the Azimuth / Workout replica.
 * Product and editorial imagery is self-hosted under
 * /theme-assets/tpl-077-azimuth.
 *
 * The version query busts Cloudflare's cached 404s for assets that were
 * requested before their first deploy (404s are cached for 30 days).
 */
export const AZIMUTH_ASSET_VERSION = '20261207b';

export const azimuthAsset = (file: string) =>
  `/theme-assets/tpl-077-azimuth/${file}?v=${AZIMUTH_ASSET_VERSION}`;

export interface AzimuthColorVariant {
  name: string;
  swatch: string;
}

export interface AzimuthProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  categoryId: string;
  colors?: AzimuthColorVariant[];
  tags?: string[];
}

export interface AzimuthCategory {
  id: string;
  name: string;
  slug: string;
  description?: string;
  image?: string;
}

export const AZIMUTH_CATEGORIES: AzimuthCategory[] = [
  {
    id: 'bra',
    name: 'Bra',
    slug: 'bra',
    description: 'Support-first bras with adjustable straps and soft, recycled stretch fabric.',
    image: azimuthAsset('demo-02-categories-alternative-03.webp'),
  },
  {
    id: 'dress',
    name: 'Dress',
    slug: 'dress',
    description: 'Court-ready dresses and skorts with built-in liner shorts and laser-cut vents.',
    image: azimuthAsset('demo-02-advantages-03.webp'),
  },
  {
    id: 'jacket',
    name: 'Jacket',
    slug: 'jacket',
    description: 'Lightweight layers that zip over your set and go straight into the day.',
    image: azimuthAsset('demo-02-categories-alternative-04.webp'),
  },
  {
    id: 'jumpsuit',
    name: 'Jumpsuit',
    slug: 'jumpsuit',
    description: 'One-and-done silhouettes with sculpting seams and full range of movement.',
    image: azimuthAsset('demo-02-categories-alternative-01.webp'),
  },
  {
    id: 'legging',
    name: 'Legging',
    slug: 'legging',
    description: 'High-rise, squat-proof leggings built to stay put through every rep.',
    image: azimuthAsset('demo-02-categories-alternative-02.webp'),
  },
  {
    id: 'short',
    name: 'Short',
    slug: 'short',
    description: 'Bike shorts and airy training shorts for studio sessions and long runs.',
    image: azimuthAsset('demo-02-advantages-02.webp'),
  },
  {
    id: 'top',
    name: 'Top',
    slug: 'top',
    description: 'Breathable crop tops and tees that move from warm-up to cool-down.',
    image: azimuthAsset('demo-02-advantages-01.webp'),
  },
  {
    id: 'unitard',
    name: 'Unitard',
    slug: 'unitard',
    description: 'Streamlined unitards with buttery stretch and flat, chafe-free seams.',
    image: azimuthAsset('demo-02-future-product-01-1.webp'),
  },
];

const color = (name: string, swatchFile: string): AzimuthColorVariant => ({
  name,
  swatch: azimuthAsset(swatchFile),
});

export const AZIMUTH_PRODUCTS: AzimuthProduct[] = [
  {
    id: 'pace-zip-jacket',
    slug: 'pace-zip-jacket',
    name: 'Pace Zip Jacket',
    description:
      'A cropped zip jacket in soft recycled stretch. Fitted through the body with a stand collar and thumb-friendly cuffs.',
    price: 56.95,
    image: azimuthAsset('07-top.jpg'),
    hoverImage: azimuthAsset('07-top-hover.jpg'),
    categoryId: 'jacket',
    tags: ['jacket', 'layer', 'new'],
  },
  {
    id: 'piped-track-legging',
    slug: 'piped-track-legging',
    name: 'Piped Track Legging',
    description:
      'High-rise track legging with a contrast side pipe, flatlock seams and a wide stay-put waistband.',
    price: 73.95,
    image: azimuthAsset('02-bottom.jpg'),
    hoverImage: azimuthAsset('02-bottom-hover.jpg'),
    categoryId: 'legging',
    tags: ['legging', 'new'],
  },
  {
    id: 'zip-raglan-unitard',
    slug: 'zip-raglan-unitard',
    name: 'Zip Raglan Unitard',
    description:
      'The one-piece answer to early starts: raglan sleeves, a front zip and a sculpting waist seam.',
    price: 97.95,
    image: azimuthAsset('03-jumpsuits.jpg'),
    hoverImage: azimuthAsset('03-jumpsuits-hover.jpg'),
    categoryId: 'unitard',
    tags: ['unitard', 'new'],
  },
  {
    id: 'braid-strap-jumpsuit',
    slug: 'braid-strap-jumpsuit',
    name: 'Braid Strap Jumpsuit',
    description:
      'Scoop-back jumpsuit with braided straps and a second-skin fit that moves from studio to street.',
    price: 82.95,
    comparePrice: 103.95,
    image: azimuthAsset('07-jumpsuits.jpg'),
    hoverImage: azimuthAsset('07-jumpsuits-hover.jpg'),
    categoryId: 'jumpsuit',
    tags: ['jumpsuit', 'sale'],
  },
  {
    id: 'pinpoint-mesh-legging',
    slug: 'pinpoint-mesh-legging',
    name: 'Pinpoint Mesh Legging',
    description:
      'Compression legging with pinpoint mesh panels behind the knee for airflow where it counts.',
    price: 52.95,
    image: azimuthAsset('010-bottom.jpg'),
    hoverImage: azimuthAsset('010-bottom-hover.jpg'),
    categoryId: 'legging',
    tags: ['legging', 'training'],
  },
  {
    id: 'rib-pocket-legging',
    slug: 'rib-pocket-legging',
    name: 'Rib Pocket Legging',
    description:
      'Ribbed high-rise legging with side phone pockets and a soft, brushed inner face.',
    price: 50.95,
    image: azimuthAsset('03-bottom-color-01.jpg'),
    hoverImage: azimuthAsset('03-bottom-hover.jpg'),
    categoryId: 'legging',
    colors: [
      color('Clay', '03-bottom-color-01.jpg'),
      color('Olive', '03-bottom-color-02.jpg'),
    ],
    tags: ['legging', 'training'],
  },
  {
    id: 'crosswire-bra',
    slug: 'crosswire-bra',
    name: 'Crosswire Bra',
    description:
      'Medium-support bra with criss-cross straps and a wide underband for studio and strength days.',
    price: 50.95,
    image: azimuthAsset('01-top-color-01.jpg'),
    hoverImage: azimuthAsset('01-top-hover.jpg'),
    categoryId: 'bra',
    colors: [
      color('Rose', '01-top-color-01.jpg'),
      color('Brown', '01-top-color-02.jpg'),
    ],
    tags: ['bra', 'studio'],
  },
  {
    id: 'flatlock-scoop-bra',
    slug: 'flatlock-scoop-bra',
    name: 'Flatlock Scoop Bra',
    description:
      'A scoop-neck bra with flatlock seams and removable cups for low-impact sessions.',
    price: 32.95,
    image: azimuthAsset('013-top.jpg'),
    hoverImage: azimuthAsset('013-top-hover.jpg'),
    categoryId: 'bra',
    tags: ['bra', 'studio'],
  },
  {
    id: 'frame-rib-bra',
    slug: 'frame-rib-bra',
    name: 'Frame Rib Bra',
    description:
      'Ribbed square-neck bra with a firm underband and adjustable straps for all-day support.',
    price: 49.95,
    image: azimuthAsset('03-top-color-01.jpg'),
    hoverImage: azimuthAsset('03-top-hover-02.jpg'),
    categoryId: 'bra',
    colors: [
      color('Brown', '03-top-color-01.jpg'),
      color('Green', '03-top-color-02.jpg'),
      color('Navy', '03-top-color-03.jpg'),
    ],
    tags: ['bra', 'bestseller'],
  },
  {
    id: 'arc-mesh-bike-short',
    slug: 'arc-mesh-bike-short',
    name: 'Arc Mesh Bike Short',
    description:
      'Mid-thigh bike short with curved mesh panels, a high waistband and a hidden key pocket.',
    price: 33.95,
    image: azimuthAsset('01-bottom-color-01.jpg'),
    hoverImage: azimuthAsset('01-bottom-hover.jpg'),
    categoryId: 'short',
    colors: [
      color('Beige', '01-bottom-color-01.jpg'),
      color('Green', '01-bottom-color-02.jpg'),
    ],
    tags: ['short', 'bestseller'],
  },
  {
    id: 'wrap-crop-top',
    slug: 'wrap-crop-top',
    name: 'Wrap Crop Top',
    description:
      'Long-sleeve wrap crop with a V neckline and a soft, second-skin handfeel.',
    price: 32.95,
    image: azimuthAsset('08-top-color-01.jpg'),
    hoverImage: azimuthAsset('08-top-hover.jpg'),
    categoryId: 'top',
    colors: [
      color('Orange', '08-top-color-01.jpg'),
      color('Gray', '08-top-color-02.jpg'),
    ],
    tags: ['top', 'bestseller'],
  },
  {
    id: 'plunge-training-bra',
    slug: 'plunge-training-bra',
    name: 'Plunge Training Bra',
    description:
      'Plunge-front training bra with a bonded neckline and medium support for yoga and pilates.',
    price: 22.95,
    image: azimuthAsset('010-top.jpg'),
    hoverImage: azimuthAsset('010-top-hover.jpg'),
    categoryId: 'bra',
    tags: ['bra', 'yoga'],
  },
  {
    id: 'fine-rib-legging',
    slug: 'fine-rib-legging',
    name: 'Fine Rib Legging',
    description:
      'Fine-rib legging with a contoured waistband and buttery stretch for long holds.',
    price: 67.95,
    image: azimuthAsset('08-bottom.jpg'),
    hoverImage: azimuthAsset('08-bottom-hover.jpg'),
    categoryId: 'legging',
    tags: ['legging', 'yoga'],
  },
  {
    id: 'anchor-racer-bra',
    slug: 'anchor-racer-bra',
    name: 'Anchor Racer Bra',
    description:
      'Racer-back bra in recycled stretch with a smoothing underband and medium support.',
    price: 42.95,
    image: azimuthAsset('09-top.jpg'),
    hoverImage: azimuthAsset('09-top-hover.jpg'),
    categoryId: 'bra',
    tags: ['bra'],
  },
  {
    id: 'flatlock-legging',
    slug: 'flatlock-legging',
    name: 'Flatlock Legging',
    description:
      'Flatlock legging with a high waist and contrast stitching, designed for daily training.',
    price: 47.95,
    comparePrice: 73.95,
    image: azimuthAsset('09-bottom.jpg'),
    hoverImage: azimuthAsset('09-bottom-hover.jpg'),
    categoryId: 'legging',
    tags: ['legging', 'sale'],
  },
  {
    id: 'cinch-waist-legging',
    slug: 'cinch-waist-legging',
    name: 'Cinch Waist Legging',
    description:
      'Cinch-waist legging with a built-in drawcord and soft compression through the leg.',
    price: 65.95,
    image: azimuthAsset('06-bottom-color-01.jpg'),
    hoverImage: azimuthAsset('06-bottom-hover.jpg'),
    categoryId: 'legging',
    colors: [
      color('Stone', '06-bottom-color-01.jpg'),
      color('Black', '06-bottom-color-02.jpg'),
    ],
    tags: ['legging'],
  },
  {
    id: 'contour-panel-jumpsuit',
    slug: 'contour-panel-jumpsuit',
    name: 'Contour Panel Jumpsuit',
    description:
      'Contour-panel jumpsuit with a square neck, wide straps and a sculpting waist seam.',
    price: 89.95,
    image: azimuthAsset('04-jumpsuits.jpg'),
    hoverImage: azimuthAsset('04-jumpsuits-hover.jpg'),
    categoryId: 'jumpsuit',
    tags: ['jumpsuit'],
  },
  {
    id: 'court-zip-dress',
    slug: 'court-zip-dress',
    name: 'Court Zip Dress',
    description:
      'Court dress with a front zip, built-in liner shorts and laser-cut vents at the back.',
    price: 95.95,
    comparePrice: 141.95,
    image: azimuthAsset('09-dresses.jpg'),
    hoverImage: azimuthAsset('09-dresses-hover.jpg'),
    categoryId: 'dress',
    tags: ['dress', 'sale'],
  },
  {
    id: 'foundation-legging',
    slug: 'foundation-legging',
    name: 'Foundation Legging',
    description:
      'The everyday foundation legging: high-rise, opaque and finished with flat seams.',
    price: 61.95,
    image: azimuthAsset('07-bottom.jpg'),
    hoverImage: azimuthAsset('07-bottom-hover.jpg'),
    categoryId: 'legging',
    tags: ['legging'],
  },
  {
    id: 'split-racer-bra',
    slug: 'split-racer-bra',
    name: 'Split Racer Bra',
    description:
      'Split racer-back bra with a soft scoop front and light support for studio days.',
    price: 32.95,
    comparePrice: 47.95,
    image: azimuthAsset('04-top.jpg'),
    hoverImage: azimuthAsset('04-top-hover.jpg'),
    categoryId: 'bra',
    tags: ['bra', 'sale'],
  },
  {
    id: 'wrap-cross-unitard',
    slug: 'wrap-cross-unitard',
    name: 'Wrap Cross Unitard',
    description:
      'Wrap-front unitard with criss-cross detail and a smooth, compressive finish.',
    price: 58.95,
    comparePrice: 86.95,
    image: azimuthAsset('02-jumpsuits-color-01.jpg'),
    hoverImage: azimuthAsset('02-jumpsuits-hover.jpg'),
    categoryId: 'unitard',
    colors: [
      color('Burgundy', '02-jumpsuits-color-01.jpg'),
      color('Espresso', '02-jumpsuits-color-02.jpg'),
    ],
    tags: ['unitard', 'sale'],
  },
  {
    id: 'halo-high-neck-bra',
    slug: 'halo-high-neck-bra',
    name: 'Halo High-Neck Bra',
    description:
      'High-neck bra with a second-skin fit and light support for studio sessions and long walks.',
    price: 42.95,
    image: azimuthAsset('014-top-color-01.jpg'),
    hoverImage: azimuthAsset('014-top-hover-03.jpg'),
    categoryId: 'bra',
    colors: [
      color('Sand', '014-top-color-01.jpg'),
      color('Black', '014-top-color-02.jpg'),
    ],
    tags: ['bra'],
  },
  {
    id: 'honeycomb-knit-short',
    slug: 'honeycomb-knit-short',
    name: 'Honeycomb Knit Short',
    description:
      'Textured knit short with a high waistband and a soft, sculpting handfeel.',
    price: 50.95,
    image: azimuthAsset('011-bottom-color-01.jpg'),
    hoverImage: azimuthAsset('011-bottom-hover-03.jpg'),
    categoryId: 'short',
    colors: [
      color('Oat', '011-bottom-color-01.jpg'),
      color('Olive', '011-bottom-color-02.jpg'),
    ],
    tags: ['short'],
  },
  {
    id: 'knit-zone-bra',
    slug: 'knit-zone-bra',
    name: 'Knit Zone Bra',
    description:
      'Knitted support bra with a square neck and a wide underband for medium-impact days.',
    price: 41.95,
    image: azimuthAsset('015-top-color-02.jpg'),
    hoverImage: azimuthAsset('015-top-hover-03.jpg'),
    categoryId: 'bra',
    colors: [
      color('Clay', '015-top-color-02.jpg'),
      color('Cream', '015-top-color-01.jpg'),
    ],
    tags: ['bra'],
  },
  {
    id: 'mesh-sleeve-crop',
    slug: 'mesh-sleeve-crop',
    name: 'Mesh Sleeve Crop',
    description:
      'Long-sleeve crop with sheer mesh sleeves and a fitted body for studio layering.',
    price: 32.95,
    image: azimuthAsset('011-top-color-01.jpg'),
    hoverImage: azimuthAsset('011-top-hover.jpg'),
    categoryId: 'top',
    colors: [
      color('Black', '011-top-color-01.jpg'),
      color('Bone', '011-top-color-02.jpg'),
    ],
    tags: ['top'],
  },
  {
    id: 'night-pace-unitard',
    slug: 'night-pace-unitard',
    name: 'Night Pace Unitard',
    description:
      'Sleeveless unitard with a scoop neck and a sculpting waist seam for evening sessions.',
    price: 63.95,
    image: azimuthAsset('01-jumpsuits-color-01.jpg'),
    hoverImage: azimuthAsset('01-jumpsuits-hover.jpg'),
    categoryId: 'unitard',
    colors: [
      color('Espresso', '01-jumpsuits-color-01.jpg'),
      color('Black', '01-jumpsuits-color-02.jpg'),
    ],
    tags: ['unitard'],
  },
  {
    id: 'panel-stride-legging',
    slug: 'panel-stride-legging',
    name: 'Panel Stride Legging',
    description:
      'Panel-stitch legging with a high waist and a smooth, compressive fit for long runs.',
    price: 51.95,
    image: azimuthAsset('04-bottom-color-01.jpg'),
    hoverImage: azimuthAsset('04-bottom-hover-04.jpg'),
    categoryId: 'legging',
    colors: [
      color('Black', '04-bottom-color-01.jpg'),
      color('Stone', '04-bottom-color-02.jpg'),
    ],
    tags: ['legging'],
  },
  {
    id: 'pinpoint-racer-bra',
    slug: 'pinpoint-racer-bra',
    name: 'Pinpoint Racer Bra',
    description:
      'Racer-back bra with pinpoint mesh panels and light support for high-sweat sessions.',
    price: 52.95,
    image: azimuthAsset('012-top.jpg'),
    hoverImage: azimuthAsset('012-top-hover.jpg'),
    categoryId: 'bra',
    tags: ['bra'],
  },
  {
    id: 'piped-twist-jumpsuit',
    slug: 'piped-twist-jumpsuit',
    name: 'Piped Twist Jumpsuit',
    description:
      'Twist-front jumpsuit with contrast piping and a wide leg for studio-to-street days.',
    price: 103.95,
    image: azimuthAsset('06-jumpsuits-color-01.jpg'),
    hoverImage: azimuthAsset('06-jumpsuits-hover.jpg'),
    categoryId: 'jumpsuit',
    colors: [
      color('Brown', '06-jumpsuits-color-01.jpg'),
      color('Black', '06-jumpsuits-color-02.jpg'),
    ],
    tags: ['jumpsuit'],
  },
  {
    id: 'scoop-long-unitard',
    slug: 'scoop-long-unitard',
    name: 'Scoop Long Unitard',
    description:
      'Long-sleeve unitard with a scooped neckline and a second-skin fit for cooler studio days.',
    price: 92.95,
    image: azimuthAsset('05-jumpsuits-color-01.jpg'),
    hoverImage: azimuthAsset('05-jumpsuits-hover.jpg'),
    categoryId: 'unitard',
    colors: [
      color('Green', '05-jumpsuits-color-01.jpg'),
      color('Black', '05-jumpsuits-color-02.jpg'),
    ],
    tags: ['unitard'],
  },
  {
    id: 'studio-zip-jacket',
    slug: 'studio-zip-jacket',
    name: 'Studio Zip Jacket',
    description:
      'Cropped studio jacket with a front zip and soft, brushed stretch for warm-ups.',
    price: 51.95,
    image: azimuthAsset('06-top-color-01.jpg'),
    hoverImage: azimuthAsset('06-top-hover.jpg'),
    categoryId: 'jacket',
    colors: [
      color('Oat', '06-top-color-01.jpg'),
      color('Black', '06-top-color-02.jpg'),
    ],
    tags: ['jacket'],
  },
  {
    id: 'topstitch-rib-legging',
    slug: 'topstitch-rib-legging',
    name: 'Topstitch Rib Legging',
    description:
      'Ribbed legging with contrast topstitch and a wide waistband that stays flat.',
    price: 61.95,
    image: azimuthAsset('05-bottom.jpg'),
    hoverImage: azimuthAsset('05-bottom-hover.jpg'),
    categoryId: 'legging',
    tags: ['legging'],
  },
  {
    id: 'twinline-rib-bra',
    slug: 'twinline-rib-bra',
    name: 'Twinline Rib Bra',
    description:
      'Twin-strap rib bra with a square neck and a firm underband for light-to-medium support.',
    price: 48.95,
    image: azimuthAsset('02-top.jpg'),
    hoverImage: azimuthAsset('02-top-hover-02.jpg'),
    categoryId: 'bra',
    tags: ['bra'],
  },
  {
    id: 'vent-racer-dress',
    slug: 'vent-racer-dress',
    name: 'Vent Racer Dress',
    description:
      'Racer-back tennis dress with laser-cut vents and built-in liner shorts.',
    price: 90.95,
    image: azimuthAsset('08-dresses-color-01.jpg'),
    hoverImage: azimuthAsset('08-dresses-hover.jpg'),
    categoryId: 'dress',
    colors: [
      color('Navy', '08-dresses-color-01.jpg'),
      color('Black', '08-dresses-color-02.jpg'),
    ],
    tags: ['dress'],
  },
  {
    id: 'vent-v-bra',
    slug: 'vent-v-bra',
    name: 'Vent V Bra',
    description:
      'V-neck bra with vented panels and medium support for training and court days.',
    price: 50.95,
    image: azimuthAsset('05-top.jpg'),
    hoverImage: azimuthAsset('05-top-hover.jpg'),
    categoryId: 'bra',
    tags: ['bra'],
  },
];

export const AZIMUTH_SHOP_ORDER = [
  'anchor-racer-bra',
  'arc-mesh-bike-short',
  'braid-strap-jumpsuit',
  'cinch-waist-legging',
  'contour-panel-jumpsuit',
  'court-zip-dress',
  'crosswire-bra',
  'fine-rib-legging',
  'flatlock-legging',
  'flatlock-scoop-bra',
  'foundation-legging',
  'frame-rib-bra',
  'halo-high-neck-bra',
  'honeycomb-knit-short',
  'knit-zone-bra',
  'mesh-sleeve-crop',
  'night-pace-unitard',
  'pace-zip-jacket',
  'panel-stride-legging',
  'pinpoint-mesh-legging',
  'pinpoint-racer-bra',
  'piped-track-legging',
  'piped-twist-jumpsuit',
  'plunge-training-bra',
  'rib-pocket-legging',
  'scoop-long-unitard',
  'split-racer-bra',
  'studio-zip-jacket',
  'topstitch-rib-legging',
  'twinline-rib-bra',
  'vent-racer-dress',
  'vent-v-bra',
  'wrap-crop-top',
  'wrap-cross-unitard',
  'zip-raglan-unitard',
];

export const azimuthProductBySlug = (slug: string | undefined) =>
  AZIMUTH_PRODUCTS.find((product) => product.slug === slug || product.id === slug);

export const AZIMUTH_PRODUCT_MAP = new Map(
  AZIMUTH_PRODUCTS.map((product) => [product.id, product]),
);

export interface AzimuthHeroSlide {
  eyebrow: string;
  title: string;
  cta: string;
  href: string;
  image: string;
  position: string;
}

export const AZIMUTH_HERO_SLIDES: AzimuthHeroSlide[] = [
  {
    eyebrow: 'Strength Series',
    title: 'Strength That Holds Its Line',
    cta: 'Shop Core Pieces',
    href: '/shop?category=bra',
    image: azimuthAsset('demo-02-hero-03.webp'),
    position: '18% 32%',
  },
  {
    eyebrow: 'Studio Essentials',
    title: 'Stretch Higher, Breathe Deeper',
    cta: 'Explore Yoga Sets',
    href: '/shop?category=legging',
    image: azimuthAsset('demo-02-hero-02.webp'),
    position: '44.6% 13%',
  },
  {
    eyebrow: 'New Collection',
    title: 'Train Where the City Moves',
    cta: 'Shop the Collection',
    href: '/shop',
    image: azimuthAsset('demo-02-hero-01.webp'),
    position: '62% 13%',
  },
];

export const AZIMUTH_COLLECTION_TILES = [
  {
    label: 'yoga & pilates',
    href: '/shop?category=legging',
    image: azimuthAsset('demo-02-categories-alternative-01.webp'),
    hoverImage: azimuthAsset('demo-02-categories-alternative-01-second.webp'),
  },
  {
    label: 'running & training',
    href: '/shop?category=short',
    image: azimuthAsset('demo-02-categories-alternative-02.webp'),
    hoverImage: azimuthAsset('demo-02-categories-alternative-02-second.webp'),
  },
  {
    label: 'tennis & padel',
    href: '/shop?category=dress',
    image: azimuthAsset('demo-02-categories-alternative-03.webp'),
    hoverImage: azimuthAsset('demo-02-categories-alternative-03-second.webp'),
  },
  {
    label: 'lifestyle',
    href: '/shop?category=jacket',
    image: azimuthAsset('demo-02-categories-alternative-04.webp'),
    hoverImage: azimuthAsset('demo-02-categories-alternative-04-second.webp'),
  },
];

export const AZIMUTH_BANNERS = [
  {
    eyebrow: 'fitness',
    title: 'Strength in Every Line',
    description:
      'Piped bras and bike shorts that move with you from the first lunge to the last rep.',
    image: azimuthAsset('demo-02-pormo-01.webp'),
    href: '/shop?category=bra',
  },
  {
    eyebrow: 'lifestyle',
    title: 'Off the Mat, On the Move',
    description:
      'Easy layers that go straight over your training set between classes.',
    image: azimuthAsset('demo-02-pormo-02.webp'),
    href: '/shop?category=jacket',
  },
];

export const AZIMUTH_WIDE_BANNER = {
  eyebrow: 'yoga',
  title: 'Summer Flow Edition',
  description:
    'Soft ribbed layers made for long holds, deep stretches and sessions in the open air.',
  image: azimuthAsset('demo-02-pormo-03.webp'),
  href: '/shop?category=legging',
};

export const AZIMUTH_NEW_ARRIVALS = [
  'pace-zip-jacket',
  'piped-track-legging',
  'zip-raglan-unitard',
  'braid-strap-jumpsuit',
];

export const AZIMUTH_BESTSELLERS = [
  'arc-mesh-bike-short',
  'frame-rib-bra',
  'wrap-crop-top',
];

export const AZIMUTH_FEATURED_SECTIONS = [
  {
    eyebrow: 'Training',
    title: 'Jump, Sprint, Repeat',
    description:
      'Compression layers built for fast sessions: mesh where you need air, support where you need it most.',
    cta: 'Shop the Set',
    href: '/shop?category=legging',
    image: azimuthAsset('demo-02-future-product-01.webp'),
    products: [
      'pinpoint-mesh-legging',
      'piped-track-legging',
      'rib-pocket-legging',
    ],
  },
  {
    eyebrow: 'Studio Pilates',
    title: 'Control in Every Move',
    description:
      'Soft support and a second-skin fit for slow, controlled sessions on the mat.',
    cta: 'Explore Pilates',
    href: '/shop?category=bra',
    image: azimuthAsset('demo-02-future-product-01-1.webp'),
    products: ['crosswire-bra', 'flatlock-scoop-bra', 'frame-rib-bra'],
    reverse: true,
  },
];

export const AZIMUTH_YOGA_SET = {
  eyebrow: 'Studio set',
  title: 'A Complete Set for Every Yoga Session',
  description:
    'Buttery stretch fabric and flat seams that move with every transition, from sun salutations to savasana.',
  image: azimuthAsset('demo-02-hotspots-01.webp'),
  products: ['plunge-training-bra', 'fine-rib-legging'],
};

export const AZIMUTH_ABOUT = {
  title: 'Designed for Women Who Train',
  image: azimuthAsset('demo-02-rich-text-01.webp'),
  body:
    'Azimuth started with one rule: nothing you wear should distract you from the workout. We make bras, leggings and one-pieces in recycled stretch fabrics, tested by women who train daily.',
  cta: 'About Us',
  href: '/contact',
};

export const AZIMUTH_FLEX_SLIDES = [
  {
    image: azimuthAsset('demo-02-slider-01.webp'),
    features: [
      {
        title: 'Quick-Dry Fabric',
        description:
          'Sweat moves off your skin fast, so you stay light and dry from warmup to cooldown.',
      },
      {
        title: 'Locked-In Support',
        description:
          'Adjustable straps and a firm underband keep everything steady through sprints and jumps.',
      },
      {
        title: 'Sculpting Waistband',
        description:
          'A tall, smooth waistband stays flat through squats, crunches and floor work.',
      },
    ],
  },
  {
    image: azimuthAsset('demo-02-slider-02.webp'),
    features: [
      {
        title: 'Four-Way Stretch',
        description:
          'Recycled stretch fabric moves in every direction without losing its shape.',
      },
      {
        title: 'Flat Seams',
        description:
          'Bonded and flatlock seams sit smooth against the skin, even under leggings.',
      },
      {
        title: 'Breathable Panels',
        description:
          'Mesh zones release heat exactly where your session builds it.',
      },
    ],
  },
  {
    image: azimuthAsset('demo-02-slider-03.webp'),
    features: [
      {
        title: 'Squat-Proof Knit',
        description:
          'Dense, opaque knit that stays put through deep squats and long holds.',
      },
      {
        title: 'Hidden Pockets',
        description:
          'A discreet waistband pocket keeps keys and cards close without bulk.',
      },
      {
        title: 'All-Day Comfort',
        description:
          'Soft waistbands and tagless finishes make it easy to stay in your set.',
      },
    ],
  },
];

export const AZIMUTH_ACTIVE_LIFE = {
  title: 'Designed for Your Active Life',
  tabs: [
    {
      title: 'Yoga & Pilates',
      image: azimuthAsset('demo-02-advantages-01.webp'),
      description:
        'Soft, sculpting layers that move with your flow, twist and reformer session. Four-way stretch, flat seams and waistbands that never roll, so you can hold the pose with ease and control.',
      href: '/shop?category=legging',
    },
    {
      title: 'Running & Training',
      image: azimuthAsset('demo-02-advantages-02.webp'),
      description:
        'Lightweight, quick-dry layers with locked-in support for road miles and gym floors. Mesh ventilation and flat seams keep everything cool, steady and chafe-free.',
      href: '/shop?category=short',
    },
    {
      title: 'Tennis & Padel',
      image: azimuthAsset('demo-02-advantages-03.webp'),
      description:
        'Training dresses and skorts with built-in liner shorts, made for quick sprints, lateral lunges and long rallies. Laser-cut vents and quick-dry fabric keep you cool from the first serve to match point.',
      href: '/shop?category=dress',
    },
    {
      title: 'Lifestyle',
      image: azimuthAsset('demo-02-advantages-01-1.webp'),
      description:
        'Fitted zip jackets and matching sets that take you from the gym to the rest of your day. Easy layers in soft recycled stretch fabric.',
      href: '/shop?category=jacket',
    },
  ],
};

export const AZIMUTH_SOCIAL = {
  title: 'Stay Connected. Stay Inspired.',
  description:
    'Follow us on social media to discover new collections, wellness tips, and daily inspiration for an active and balanced lifestyle',
  images: [
    'demo-02-social-media-01.webp',
    'demo-02-social-media-02.webp',
    'demo-02-social-media-03.webp',
    'demo-02-social-media-04.webp',
    'demo-02-social-media-05.webp',
    'demo-02-social-media-06.webp',
  ].map(azimuthAsset),
  links: [
    { label: 'Instagram', href: 'https://instagram.com' },
    { label: 'Pinterest', href: 'https://pinterest.com' },
    { label: 'X', href: 'https://x.com' },
  ],
};

export const AZIMUTH_ARTICLES = [
  {
    title: 'Five Stretches to Start Every Session Right',
    tag: 'Training',
    author: 'Sam Smith',
    date: 'September 29, 2026',
    excerpt:
      'A ten-minute rooftop warmup that loosens your hips, shoulders and hamstrings before the real work begins.',
    image: azimuthAsset('demo-02-blog-page-01.webp'),
    href: '/collections',
  },
  {
    title: 'Why Your Yoga Flow Needs a Better Bra',
    tag: 'Training',
    author: 'Sam Smith',
    date: 'September 29, 2026',
    excerpt:
      'Deep backbends and long holds show you quickly which straps slide and which ones stay put.',
    image: azimuthAsset('demo-02-blog-page-02.webp'),
    href: '/collections',
  },
  {
    title: 'What to Wear for Summer Court Sessions',
    tag: 'Outdoors',
    author: 'Sam Smith',
    date: 'September 29, 2026',
    excerpt:
      'Light straps, a high waistband and airy shorts keep you cool through long rallies in full sun.',
    image: azimuthAsset('demo-02-blog-05.webp'),
    href: '/collections',
  },
];

export const AZIMUTH_NEWSLETTER = {
  title: 'Subscribe to Our Newsletter',
  body:
    'First looks at new drops, training tips from our community, and 10% off your first order.',
  note:
    'By pressing the button, you agree to the terms of the User Agreement and consent to the processing of personal data.',
  image: azimuthAsset('demo-02-subscribe-01.webp'),
};

export const AZIMUTH_ANNOUNCEMENT = '15% Free Shipping Over $200';

export const AZIMUTH_FOOTER_SOCIALS = [
  { label: 'Instagram', href: 'https://instagram.com' },
  { label: 'Pinterest', href: 'https://pinterest.com' },
  { label: 'YouTube', href: 'https://youtube.com' },
  { label: 'Threads', href: 'https://threads.net' },
  { label: 'X', href: 'https://x.com' },
];
