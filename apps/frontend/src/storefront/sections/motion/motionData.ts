/**
 * Curated demo content for the Motion activewear replica.
 *
 * The marketplace preview shows the exact reference merchandising (English
 * copy, EUR pricing, campaign imagery). When the theme is applied to a real
 * store the same components render the merchant's own products, categories
 * and currency instead.
 */

export const MOTION_ASSET_BASE = '/assets/themes/tpl-021-bags-motion-rail/media';

export const motionAsset = (file: string) => `${MOTION_ASSET_BASE}/${file}`;

export interface MotionColor {
  name: string;
  hex: string;
}

export interface MotionDemoProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  gallery: string[];
  colors?: MotionColor[];
  description: string;
  bullets: string[];
  sizes: string[];
  sizesLabel: string;
  badge?: string;
  category: 'wear' | 'carry';
}

const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL'];

const gallery = (files: string[]) => files.map(motionAsset);

export const MOTION_PRODUCTS: MotionDemoProduct[] = [
  {
    id: 'merino-wool-quarter-zip',
    slug: 'merino-wool-quarter-zip',
    name: 'Merino Wool Quarter-Zip',
    price: 103.95,
    image: motionAsset('merino-1.jpg'),
    hoverImage: motionAsset('merino-2.jpg'),
    gallery: gallery(['merino-1.jpg', 'merino-2.jpg', 'merino-3.jpg', 'merino-4.jpg', 'merino-5.jpg', 'merino-6.jpg']),
    colors: [
      { name: 'Blue', hex: '#26B7FF' },
      { name: 'Sky', hex: '#B2EDFB' },
    ],
    description:
      "Regulates itself. So you don't have to. Merino wool works across a wide temperature range — warm when it's cold, cool when it's not, and odour-resistant enough to wear multiple days in a row. The Merino Quarter-Zip is cut slim with ribbed cuffs and a zip collar, and packs down into its own chest pocket when conditions warm up.",
    bullets: [
      '200gsm merino wool',
      'Slim athletic fit',
      'Zip collar',
      'Ribbed cuffs',
      'Packable into its own pocket',
      'Machine wash cold (gentle cycle)',
    ],
    sizes: SIZES,
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'technical-fleece-half-zip',
    slug: 'technical-fleece-half-zip',
    name: 'Technical Fleece Half-Zip',
    price: 89.95,
    image: motionAsset('fleece-1.jpg'),
    hoverImage: motionAsset('fleece-2.jpg'),
    gallery: gallery(['fleece-1.jpg', 'fleece-2.jpg']),
    colors: [
      { name: 'Cobalt', hex: '#0052FF' },
      { name: 'Black', hex: '#000000' },
      { name: 'Purple', hex: '#964FFC' },
    ],
    description:
      'A warm, breathable mid-layer for cold starts and changing weather. The colourblock fleece traps heat without bulk, moves with you on the trail and packs flat when the day warms up.',
    bullets: [
      'Recycled technical fleece',
      'Relaxed athletic fit',
      'Half-zip with stand collar',
      'Zip hand pockets',
      'Machine wash cold',
    ],
    sizes: SIZES,
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'hiking-pant',
    slug: 'hiking-pant',
    name: 'Hiking Pant',
    price: 82.95,
    image: motionAsset('hiking-pant-1.jpg'),
    hoverImage: motionAsset('hiking-pant-2.jpg'),
    gallery: gallery(['hiking-pant-1.jpg', 'hiking-pant-2.jpg']),
    description:
      'Colourblock hiking pants built for long days and quick changes in weather. Lightweight stretch fabric, a gusseted crotch and an adjustable waist keep you moving on the climb and comfortable at camp.',
    bullets: [
      'Lightweight stretch nylon',
      'Gusseted for full mobility',
      'Adjustable integrated belt',
      'Zip thigh pocket',
      'Machine wash cold',
    ],
    sizes: SIZES,
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'hiking-crew-sock',
    slug: 'hiking-crew-sock',
    name: 'Hiking Crew Sock',
    price: 20.95,
    image: motionAsset('hiking-crew-sock-1.jpg'),
    gallery: gallery(['hiking-crew-sock-1.jpg']),
    description:
      'A cushioned crew sock with targeted support through the arch and a breathable mesh upper. Made for long miles, repeated wear and everything in between.',
    bullets: [
      'Merino blend knit',
      'Cushioned heel and toe',
      'Arch support band',
      'Breathable mesh upper',
      'Machine wash cold',
    ],
    sizes: ['S', 'M', 'L'],
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'trail-running-shorts',
    slug: 'trail-running-shorts',
    name: 'Trail Running Shorts',
    price: 58.95,
    image: motionAsset('trail-running-shorts-1.jpg'),
    hoverImage: motionAsset('trail-running-shorts-2.jpg'),
    gallery: gallery(['trail-running-shorts-1.jpg', 'trail-running-shorts-2.jpg']),
    description:
      'Lightweight running shorts with a built-in liner and a secure phone pocket. Cut for stride, with a comfortable waistband that stays put on the move.',
    bullets: [
      'Featherweight ripstop shell',
      'Built-in brief liner',
      'Zip rear pocket',
      'Reflective detail',
      'Machine wash cold',
    ],
    sizes: SIZES,
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'trail-running-sock',
    slug: 'trail-running-sock',
    name: 'Trail Running Sock',
    price: 20.95,
    image: motionAsset('trail-running-sock-1.jpg'),
    hoverImage: motionAsset('trail-running-sock-2.jpg'),
    gallery: gallery(['trail-running-sock-1.jpg', 'trail-running-sock-2.jpg']),
    description:
      'A close-fitting trail sock with cushioning exactly where you need it. Breathable, quick-drying and built to stay in place kilometre after kilometre.',
    bullets: [
      'Technical stretch knit',
      'Targeted heel cushioning',
      'Ventilated upper',
      'Seamless toe',
      'Machine wash cold',
    ],
    sizes: ['S', 'M', 'L'],
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'utility-trail-shirt',
    slug: 'utility-trail-shirt',
    name: 'Utility Trail Shirt',
    price: 63.95,
    image: motionAsset('utility-trail-shirt-1.jpg'),
    hoverImage: motionAsset('utility-trail-shirt-2.jpg'),
    gallery: gallery(['utility-trail-shirt-1.jpg', 'utility-trail-shirt-2.jpg']),
    colors: [
      { name: 'Black', hex: '#000000' },
      { name: 'Blue', hex: '#26B7FF' },
    ],
    description:
      'A warm-weather trail shirt with a relaxed cut, chest pockets and a soft, breathable handfeel. Wear it open over a tee or buttoned for the drive home.',
    bullets: [
      'Breathable cotton blend',
      'Relaxed fit',
      'Two chest pockets',
      'Curved hem',
      'Machine wash cold',
    ],
    sizes: SIZES,
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'low-cut-performance-sock',
    slug: 'low-cut-performance-sock',
    name: 'Low-Cut Performance Sock',
    price: 18.95,
    image: motionAsset('low-cut-performance-sock-1.jpg'),
    hoverImage: motionAsset('low-cut-performance-sock-2.jpg'),
    gallery: gallery(['low-cut-performance-sock-1.jpg', 'low-cut-performance-sock-2.jpg']),
    description:
      'A low-cut performance sock with just enough cushioning for training days. The knit keeps its shape and the mesh panels keep things cool.',
    bullets: [
      'Performance stretch knit',
      'Light heel cushioning',
      'Mesh ventilation',
      'Stay-put cuff',
      'Machine wash cold',
    ],
    sizes: ['S', 'M', 'L'],
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'cuffed-knit-beanie',
    slug: 'cuffed-knit-beanie',
    name: 'Cuffed Knit Beanie',
    price: 32.95,
    image: motionAsset('cuffed-knit-beanie-1.jpg'),
    hoverImage: motionAsset('cuffed-knit-beanie-2.jpg'),
    gallery: gallery(['cuffed-knit-beanie-1.jpg', 'cuffed-knit-beanie-2.jpg']),
    colors: [
      { name: 'Black', hex: '#000000' },
      { name: 'Purple', hex: '#964FFC' },
      { name: 'Blue', hex: '#26B7FF' },
    ],
    description:
      'A warm rib-knit beanie with a deep cuff and a clean, low-profile crown. Small enough to pack, warm enough for a windy summit.',
    bullets: [
      'Soft recycled yarn',
      'Deep ribbed cuff',
      'One size',
      'Machine wash cold',
    ],
    sizes: ['One Size'],
    sizesLabel: 'Size',
    category: 'wear',
  },
  {
    id: 'hip-pack-bloom',
    slug: 'hip-pack-bloom',
    name: 'Hip Pack — Bloom',
    price: 48.95,
    image: motionAsset('hip-pack-bloom-1.jpg'),
    hoverImage: motionAsset('hip-pack-bloom-2.jpg'),
    gallery: gallery(['hip-pack-bloom-1.jpg', 'hip-pack-bloom-2.jpg']),
    description:
      'A compact hip pack for the essentials on short days and long walks. The main compartment swallows a phone, keys and snacks, with a quick-access front zip.',
    bullets: [
      'Recycled ripstop shell',
      'Adjustable waist strap',
      'Quick-access front pocket',
      'Internal key clip',
      'Wipe clean',
    ],
    sizes: ['One Size'],
    sizesLabel: 'Size',
    category: 'carry',
  },
  {
    id: 'hip-pack-contrast',
    slug: 'hip-pack-contrast',
    name: 'Hip Pack — Contrast',
    price: 48.95,
    image: motionAsset('hip-pack-contrast-1.jpg'),
    hoverImage: motionAsset('hip-pack-contrast-2.jpg'),
    gallery: gallery(['hip-pack-contrast-1.jpg', 'hip-pack-contrast-2.jpg']),
    description:
      'The everyday hip pack in a contrast colourblock. Light on the waist, roomy enough for the day, and easy to wipe clean after the trail.',
    bullets: [
      'Recycled ripstop shell',
      'Adjustable waist strap',
      'Zip main compartment',
      'Internal key clip',
      'Wipe clean',
    ],
    sizes: ['One Size'],
    sizesLabel: 'Size',
    category: 'carry',
  },
  {
    id: 'hip-pack-dusk',
    slug: 'hip-pack-dusk',
    name: 'Hip Pack — Dusk',
    price: 48.95,
    image: motionAsset('hip-pack-dusk-1.jpg'),
    hoverImage: motionAsset('hip-pack-dusk-2.jpg'),
    gallery: gallery(['hip-pack-dusk-1.jpg', 'hip-pack-dusk-2.jpg']),
    description:
      'A low-profile hip pack in the dusk colourway. Built for fast hikes, travel days and everything that needs both hands free.',
    bullets: [
      'Recycled ripstop shell',
      'Adjustable waist strap',
      'Quick-access front pocket',
      'Internal key clip',
      'Wipe clean',
    ],
    sizes: ['One Size'],
    sizesLabel: 'Size',
    category: 'carry',
  },
  {
    id: 'trail-pack-bloom',
    slug: 'trail-pack-bloom',
    name: 'Trail Pack — Bloom',
    price: 108.95,
    image: motionAsset('trail-pack-bloom-1.jpg'),
    hoverImage: motionAsset('trail-pack-bloom-2.jpg'),
    gallery: gallery(['trail-pack-bloom-1.jpg', 'trail-pack-bloom-2.jpg']),
    description:
      'A 22L daypack with a breathable back panel, a padded laptop sleeve and just enough organisation for a full day outside. The contrast colourblock makes it easy to find in a crowded café.',
    bullets: [
      '22L recycled ripstop',
      'Padded 15" laptop sleeve',
      'Breathable back panel',
      'Adjustable sternum strap',
      'Wipe clean',
    ],
    sizes: ['One Size'],
    sizesLabel: 'Size',
    category: 'carry',
  },
  {
    id: 'trail-pack-contrast',
    slug: 'trail-pack-contrast',
    name: 'Trail Pack — Contrast',
    price: 108.95,
    image: motionAsset('trail-pack-contrast-1.jpg'),
    hoverImage: motionAsset('trail-pack-contrast-2.jpg'),
    gallery: gallery(['trail-pack-contrast-1.jpg', 'trail-pack-contrast-2.jpg']),
    description:
      'The trail-ready daypack in a high-contrast finish. A wide opening, a padded sleeve and a comfortable harness make it an easy choice for the commute and the climb.',
    bullets: [
      '22L recycled ripstop',
      'Padded 15" laptop sleeve',
      'Breathable back panel',
      'Adjustable sternum strap',
      'Wipe clean',
    ],
    sizes: ['One Size'],
    sizesLabel: 'Size',
    category: 'carry',
  },
  {
    id: 'trail-pack-dusk',
    slug: 'trail-pack-dusk',
    name: 'Trail Pack — Dusk',
    price: 108.95,
    image: motionAsset('trail-pack-dusk-1.jpg'),
    hoverImage: motionAsset('trail-pack-dusk-2.jpg'),
    gallery: gallery(['trail-pack-dusk-1.jpg', 'trail-pack-dusk-2.jpg']),
    description:
      'A versatile daypack in the dusk colourway. Light enough to carry all day, structured enough to stand on its own, and sized for a change of layers.',
    bullets: [
      '22L recycled ripstop',
      'Padded 15" laptop sleeve',
      'Breathable back panel',
      'Adjustable sternum strap',
      'Wipe clean',
    ],
    sizes: ['One Size'],
    sizesLabel: 'Size',
    category: 'carry',
  },
];

export const motionProductBySlug = (slug?: string | null): MotionDemoProduct | undefined => {
  if (!slug) return undefined;
  const clean = slug.split('?')[0]?.split('/').filter(Boolean).pop();
  if (!clean) return undefined;
  return MOTION_PRODUCTS.find((product) => product.id === clean || product.slug === clean);
};

export const MOTION_HERO_SLIDES = [
  {
    image: motionAsset('hero-1.jpg'),
    title: 'Made to keep moving',
    subtitle: 'For early starts, shifting weather, and more miles',
    align: 'left' as const,
  },
  {
    image: motionAsset('hero-2.jpg'),
    title: 'New season — New terrain',
    subtitle: 'Fresh layers and trail kit for what’s next',
    align: 'center' as const,
  },
];

export const MOTION_TESTIMONIALS = [
  {
    quote:
      'Took this kit out for a sunrise trail run and ended up wearing the same layers the rest of the weekend. Light, comfortable, and easy to move in.',
    name: 'Evan M.',
    place: 'Bend, OR',
  },
  {
    quote:
      'The fit feels spot on, and nothing feels overbuilt. Just solid gear that works whether I’m heading out for a hike or packing for a quick trip.',
    name: 'Marcus T.',
    place: 'Vancouver, BC',
  },
  {
    quote:
      'I’ve worn the fleece on cool morning walks, long drives, and a windy summit day. It’s the kind of piece you end up reaching for constantly.',
    name: 'Nate R.',
    place: 'Denver, CO',
  },
  {
    quote:
      'The trail shorts were the first thing I tried, and now I’m back for more. Comfortable on the move, easy to pack, and they still look good after plenty of wear.',
    name: 'Cole H.',
    place: 'Portland, ME',
  },
  {
    quote:
      'What I like most is how wearable everything feels. Technical enough for the outdoors, but simple enough that I’m using it well beyond the trail.',
    name: 'Julian S.',
    place: 'Salt Lake City, UT',
  },
];

export const MOTION_BENTO = [
  { label: 'Trail', image: motionAsset('bento-trail.jpg'), href: '/shop', className: 'is-trail' },
  { label: 'Hike', image: motionAsset('bento-hike.jpg'), href: '/shop', className: 'is-hike' },
  { label: 'Accessories', image: motionAsset('bento-accessories.jpg'), href: '/shop', className: 'is-accessories' },
  { label: 'Hats & Socks', image: motionAsset('bento-hats.jpg'), href: '/shop', className: 'is-hats' },
  { label: 'Half-Zips', image: motionAsset('bento-halfzips.jpg'), href: '/shop', className: 'is-halfzips' },
];

export const MOTION_CALLOUT_IMAGES = [
  { src: motionAsset('trail-pack-bloom-1.jpg'), className: 'is-center' },
  { src: motionAsset('trail-pack-contrast-1.jpg'), className: 'is-left-top' },
  { src: motionAsset('trail-pack-dusk-1.jpg'), className: 'is-right-bottom' },
  { src: motionAsset('trail-running-sock-1.jpg'), className: 'is-left-bottom' },
  { src: motionAsset('low-cut-performance-sock-1.jpg'), className: 'is-right-top' },
];

export const MOTION_FADING_IMAGES = [
  motionAsset('fading-1.jpg'),
  motionAsset('fading-2.jpg'),
  motionAsset('fading-3.jpg'),
];

export const MOTION_TEXT_COLUMNS = [
  {
    icon: 'plant' as const,
    title: 'Sustainable materials',
    body: 'Made with recycled and lower-impact fabrics chosen for durability and repeat wear.',
  },
  {
    icon: 'clock' as const,
    title: 'Built for everyday movement',
    body: 'Lightweight layers and everyday essentials designed for miles, movement, and regular use.',
  },
  {
    icon: 'truck' as const,
    title: 'Returns made simple',
    body: 'Try it on, move in it, and see how it fits into your routine. If it’s not right, returns are easy within 30 days.',
  },
];

export const MOTION_FOOTER_PROMOS = [
  {
    text: 'Built for the people who go places, and the days that lead somewhere new.',
    label: 'Our story',
    href: '/shop',
  },
  {
    text: 'Trail guides, field notes, and everyday inspiration from the long way round.',
    label: 'Read the journal',
    href: '/shop',
  },
  {
    text: 'Shipping, returns, sizing, and the details that make getting out easier.',
    label: 'Get the details',
    href: '/contact',
  },
];
