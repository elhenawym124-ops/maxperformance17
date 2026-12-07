/**
 * Curated demo content for the RAFIQ pets replica (Crush "Ruff" reference).
 * All product and editorial imagery is self-hosted under
 * /assets/themes/tpl-078-rafiq-pets/ruff.
 */

export const RUFF_ASSET_BASE = '/assets/themes/tpl-078-rafiq-pets/ruff';

export const ruffAsset = (file: string) => `${RUFF_ASSET_BASE}/${file}`;

export interface RuffProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  comparePrice?: number;
  images: string[];
  hoverImage?: string;
  type: string;
  tags: string;
  badges?: Array<{ label: string; tone: 'sale' | 'info' }>;
  sizes?: string[];
  colors?: string[];
  stock?: number;
}

export const RUFF_PRODUCTS: RuffProduct[] = [
  {
    id: 'adjustable-cat-harness',
    slug: 'adjustable-cat-harness',
    name: 'Adjustable Cat Harness',
    description:
      'A light strap harness for cats with adjustable neck and chest straps and a quick-release buckle. The leash ring sits on the back for calm, supervised outdoor time.',
    price: 22.95,
    comparePrice: 29.95,
    images: [ruffAsset('product-adjustable-cat-harness-1.webp'), ruffAsset('product-adjustable-cat-harness-2.webp')],
    hoverImage: ruffAsset('product-adjustable-cat-harness-2.webp'),
    type: 'Harness',
    tags: 'Cats',
    badges: [{ label: 'SALE', tone: 'sale' }],
    sizes: ['S', 'M', 'L'],
  },
  {
    id: 'no-pull-dog-harness',
    slug: 'no-pull-dog-harness',
    name: 'No-Pull Dog Harness',
    description:
      'A Y-shaped padded harness with a front clip that helps reduce pulling and keeps pressure off the throat. Four points of adjustment for a secure, comfortable fit.',
    price: 39.95,
    images: [ruffAsset('product-no-pull-dog-harness-1.webp'), ruffAsset('product-no-pull-dog-harness-2.webp')],
    hoverImage: ruffAsset('product-no-pull-dog-harness-2.webp'),
    type: 'Harness',
    tags: 'Dogs',
    sizes: ['S', 'M', 'L'],
  },
  {
    id: 'outdoor-dog-harness',
    slug: 'outdoor-dog-harness',
    name: 'Outdoor Dog Harness',
    description:
      'A durable padded harness for trail days, with reflective trim for low-light walks and four points of adjustment. Two leash rings let you choose the front or back.',
    price: 45.95,
    images: [ruffAsset('product-outdoor-dog-harness-1.webp'), ruffAsset('product-outdoor-dog-harness-2.webp')],
    hoverImage: ruffAsset('product-outdoor-dog-harness-2.webp'),
    type: 'Harness',
    tags: 'Dogs + Outdoor',
    sizes: ['S', 'M', 'L'],
    stock: 20,
  },
  {
    id: 'cat-harness-leash-set',
    slug: 'cat-harness-leash-set',
    name: 'Cat Harness & Leash Set',
    description:
      'A padded cat harness with a snug, escape-resistant fit and a matching leash for supervised outdoor time. Light enough for indoor cats taking their first steps out.',
    price: 35.95,
    images: [ruffAsset('product-cat-harness-leash-set-1.webp'), ruffAsset('product-cat-harness-leash-set-2.webp')],
    hoverImage: ruffAsset('product-cat-harness-leash-set-2.webp'),
    type: 'Harness',
    tags: 'Cats + Outdoor',
    sizes: ['S', 'M'],
    stock: 32,
  },
  {
    id: 'padded-dog-harness',
    slug: 'padded-dog-harness',
    name: 'Padded Dog Harness',
    description:
      'A lightweight padded harness with a soft neoprene lining, sized for small dogs. Two quick-release buckles make it easy to put on, and the straps adjust for a snug fit.',
    price: 22.95,
    comparePrice: 37.95,
    images: [
      ruffAsset('product-padded-dog-harness-1.webp'),
      ruffAsset('product-padded-dog-harness-2.webp'),
      ruffAsset('product-padded-dog-harness-3.webp'),
    ],
    hoverImage: ruffAsset('product-padded-dog-harness-2.webp'),
    type: 'Harness',
    tags: 'Dogs + Small Breeds',
    badges: [{ label: 'SALE', tone: 'sale' }],
    sizes: ['XS', 'S', 'M'],
    colors: ['Blue', 'Green'],
  },
  {
    id: 'rope-leash',
    slug: 'rope-leash',
    name: 'Braided Rope Leash',
    description:
      'A braided rope leash with a soft, comfortable grip and a strong metal clip, made for everyday walks. The rope stays supple in the rain and is easy to hold on to.',
    price: 30.95,
    images: [ruffAsset('product-rope-leash-1.webp'), ruffAsset('product-rope-leash-2.webp')],
    hoverImage: ruffAsset('product-rope-leash-2.webp'),
    type: 'Leash',
    tags: 'Dogs + Outdoor',
  },
  {
    id: 'waterproof-leash',
    slug: 'waterproof-leash',
    name: 'Waterproof Leash',
    description:
      'A waterproof coated leash that wipes clean after rainy walks and pairs with our Waterproof Dog Collar. Light, strong and easy to grip, even with wet or cold hands.',
    price: 26.95,
    images: [ruffAsset('product-waterproof-leash-1.webp'), ruffAsset('product-waterproof-leash-2.webp')],
    hoverImage: ruffAsset('product-waterproof-leash-2.webp'),
    type: 'Leash',
    tags: 'Dogs + Outdoor',
  },
  {
    id: 'polka-dot-leash',
    slug: 'polka-dot-leash',
    name: 'Polka Dot Leash',
    description:
      'A printed nylon leash with a padded handle for a comfortable grip and a swivel clip that keeps it from tangling. Pairs with our collars for a matching walk-ready look.',
    price: 20.95,
    comparePrice: 28.95,
    images: [
      ruffAsset('product-polka-dot-leash-1.webp'),
      ruffAsset('product-polka-dot-leash-2.webp'),
      ruffAsset('product-polka-dot-leash-3.webp'),
    ],
    hoverImage: ruffAsset('product-polka-dot-leash-2.webp'),
    type: 'Leash',
    tags: 'Dogs + Small Breeds',
    badges: [{ label: 'SALE', tone: 'sale' }],
    colors: ['Pink', 'Blue'],
  },
  {
    id: 'patterned-cat-collar',
    slug: 'patterned-cat-collar',
    name: 'Patterned Cat Collar',
    description:
      'A geometric print cat collar with a breakaway safety buckle and an adjustable fit. The small bell is removable, so you can decide how quiet your cat should be at home.',
    price: 11.95,
    images: [ruffAsset('product-patterned-cat-collar-1.webp'), ruffAsset('product-patterned-cat-collar-2.webp')],
    hoverImage: ruffAsset('product-patterned-cat-collar-2.webp'),
    type: 'Collar',
    tags: 'Cats',
  },
  {
    id: 'floral-cat-collar',
    slug: 'floral-cat-collar',
    name: 'Floral Cat Collar',
    description:
      'A floral print cat collar with a breakaway buckle that releases under pressure and a small bell to keep track of your cat. Light, soft and easy to adjust for fit.',
    price: 11.95,
    comparePrice: 18.95,
    images: [
      ruffAsset('product-floral-cat-collar-1.webp'),
      ruffAsset('product-floral-cat-collar-2.webp'),
      ruffAsset('product-floral-cat-collar-3.webp'),
    ],
    hoverImage: ruffAsset('product-floral-cat-collar-2.webp'),
    type: 'Collar',
    tags: 'Cats',
    badges: [{ label: 'SALE', tone: 'sale' }],
    colors: ['Purple', 'Red'],
  },
  {
    id: 'small-dog-collar',
    slug: 'small-dog-collar',
    name: 'Small Dog Collar',
    description:
      'A lightweight coated collar sized for small dogs and puppies, with a matching coated buckle. Easy to wipe clean and gentle on the neck for all-day comfortable wear.',
    price: 18.95,
    images: [ruffAsset('product-small-dog-collar-1.webp'), ruffAsset('product-small-dog-collar-2.webp')],
    hoverImage: ruffAsset('product-small-dog-collar-2.webp'),
    type: 'Collar',
    tags: 'Dogs + Small Breeds',
    sizes: ['XS', 'S'],
  },
  {
    id: 'waterproof-dog-collar',
    slug: 'waterproof-dog-collar',
    name: 'Waterproof Dog Collar',
    description:
      'A waterproof coated collar that resists dirt and odors and wipes clean after swims or rainy walks. Stays flexible in the cold and keeps its color season after season.',
    price: 22.95,
    images: [ruffAsset('product-waterproof-dog-collar-1.webp'), ruffAsset('product-waterproof-dog-collar-2.webp')],
    hoverImage: ruffAsset('product-waterproof-dog-collar-2.webp'),
    type: 'Collar',
    tags: 'Dogs + Outdoor',
    sizes: ['S', 'M', 'L'],
  },
  {
    id: 'nylon-dog-collar',
    slug: 'nylon-dog-collar',
    name: 'Nylon Dog Collar',
    description:
      'A soft nylon webbing collar with contrast stitching and a quick-release buckle for everyday walks around the block. A sturdy D-ring holds the leash and the tags.',
    price: 16.95,
    images: [
      ruffAsset('product-nylon-dog-collar-1.webp'),
      ruffAsset('product-nylon-dog-collar-2.webp'),
      ruffAsset('product-nylon-dog-collar-3.webp'),
    ],
    hoverImage: ruffAsset('product-nylon-dog-collar-2.webp'),
    type: 'Collar',
    tags: 'Dogs',
    sizes: ['S', 'M', 'L'],
    colors: ['Yellow', 'Pink'],
  },
  {
    id: 'catnip-fish-toy',
    slug: 'catnip-fish-toy',
    name: 'Catnip Fish Toy',
    description:
      'A soft plush fish filled with real catnip and a crinkle layer, sized just right for cats to grab, bite and kick. A favourite for solo play on the living room floor.',
    price: 11.95,
    images: [ruffAsset('product-catnip-fish-toy-1.webp'), ruffAsset('product-catnip-fish-toy-2.webp')],
    hoverImage: ruffAsset('product-catnip-fish-toy-2.webp'),
    type: 'Toy',
    tags: 'Cats + Indoor',
  },
  {
    id: 'chew-bone-toy',
    slug: 'chew-bone-toy',
    name: 'Ridged Chew Bone Toy',
    description:
      'A firm natural rubber chew bone with ridges that help clean teeth during everyday play. Made for moderate chewers and easy to rinse clean after a muddy garden game.',
    price: 15.95,
    images: [ruffAsset('product-chew-bone-toy-1.webp'), ruffAsset('product-chew-bone-toy-2.webp')],
    hoverImage: ruffAsset('product-chew-bone-toy-2.webp'),
    type: 'Toy',
    tags: 'Dogs + Indoor',
  },
  {
    id: 'rubber-dog-ball',
    slug: 'rubber-dog-ball',
    name: 'Rubber Dog Ball',
    description:
      'A textured rubber ball that is easy to catch and carry, bounces well and floats in water. Bright enough to spot in the grass for long games of fetch at the park.',
    price: 13.95,
    images: [ruffAsset('product-rubber-dog-ball-1.webp'), ruffAsset('product-rubber-dog-ball-2.webp')],
    hoverImage: ruffAsset('product-rubber-dog-ball-2.webp'),
    type: 'Toy',
    tags: 'Dogs + Outdoor',
  },
  {
    id: 'bolster-dog-bed',
    slug: 'bolster-dog-bed',
    name: 'Bolster Dog Bed',
    description:
      'A cushioned bed with raised bolsters that support the head and neck and a soft fleece lining for long naps after long walks. The cover zips off for easy washing.',
    price: 82.95,
    images: [
      ruffAsset('product-bolster-dog-bed-1.webp'),
      ruffAsset('product-bolster-dog-bed-2.webp'),
      ruffAsset('product-bolster-dog-bed-3.webp'),
    ],
    hoverImage: ruffAsset('product-bolster-dog-bed-2.webp'),
    type: 'Bed',
    tags: 'Dogs + Indoor',
    colors: ['Blue', 'Pink'],
  },
  {
    id: 'slow-feeder-bowl-set',
    slug: 'slow-feeder-bowl-set',
    name: 'Slow Feeder Bowl Set',
    description:
      'A slow-feeder bowl and a stainless steel water bowl on one non-slip silicone mat that catches spills. The ridged insert slows eager eaters down at every single meal.',
    price: 39.95,
    comparePrice: 52.95,
    images: [
      ruffAsset('product-slow-feeder-bowl-set-1.webp'),
      ruffAsset('product-slow-feeder-bowl-set-2.webp'),
      ruffAsset('product-slow-feeder-bowl-set-3.webp'),
    ],
    hoverImage: ruffAsset('product-slow-feeder-bowl-set-2.webp'),
    type: 'Bowl',
    tags: 'Dogs + Indoor',
    badges: [{ label: 'SALE', tone: 'sale' }],
    colors: ['Pink', 'Brown'],
  },
];

export const RUFF_PRODUCT_BY_SLUG = Object.fromEntries(
  RUFF_PRODUCTS.map((product) => [product.slug, product]),
);

export interface RuffHeroSlide {
  rating: string;
  reviews: string;
  lines: [string, string];
  image: string;
}

export const RUFF_HERO_SLIDES: RuffHeroSlide[] = [
  {
    rating: '4.9',
    reviews: '6,4K Reviews',
    lines: ['Gear for the Park,', 'Trail and City'],
    image: ruffAsset('hero-1.jpg'),
  },
  {
    rating: '4.8',
    reviews: '8.1K Reviews',
    lines: ['Everything They Need,', 'Day to Day'],
    image: ruffAsset('hero-2.jpg'),
  },
  {
    rating: '4.7',
    reviews: '4,2K Reviews',
    lines: ['Made for Meals,', 'Walks, and Naps'],
    image: ruffAsset('hero-3.jpg'),
  },
];

export const RUFF_POPULAR_TABS = [
  { id: 'new-arrival', label: 'NEW ARRIVAL' },
  { id: 'most-loved', label: 'MOST LOVED' },
] as const;

export const RUFF_NEW_ARRIVAL_SLUGS = [
  'outdoor-dog-harness',
  'padded-dog-harness',
  'cat-harness-leash-set',
  'chew-bone-toy',
  'slow-feeder-bowl-set',
  'no-pull-dog-harness',
  'polka-dot-leash',
  'adjustable-cat-harness',
];

export const RUFF_MOST_LOVED_SLUGS = [
  'no-pull-dog-harness',
  'bolster-dog-bed',
  'catnip-fish-toy',
  'polka-dot-leash',
  'outdoor-dog-harness',
  'padded-dog-harness',
  'rubber-dog-ball',
  'waterproof-dog-collar',
];

export const RUFF_FEATURED_PRODUCT_SLUGS = ['slow-feeder-bowl-set', 'bolster-dog-bed', 'catnip-fish-toy'];

export const RUFF_FEATURED_COLLECTION_SLUGS = [
  'no-pull-dog-harness',
  'polka-dot-leash',
  'cat-harness-leash-set',
  'rubber-dog-ball',
  'waterproof-dog-collar',
  'patterned-cat-collar',
];

export interface RuffFeaturedCollection {
  title: string;
  description: string;
  image: string;
  link: string;
}

export const RUFF_FEATURED_COLLECTIONS: RuffFeaturedCollection[] = [
  {
    title: 'Leashes',
    description: 'Braided rope leashes with solid brass clips, in lengths for city blocks and trails.',
    image: ruffAsset('collection-bg-1.png'),
    link: '/shop?category=leash',
  },
  {
    title: 'Harnesses',
    description: 'Padded harnesses with front and back clips and four points to adjust the fit.',
    image: ruffAsset('collection-bg-2.png'),
    link: '/shop?category=harness',
  },
  {
    title: 'Collars',
    description: 'Machine-washable collars in bold prints, finished with brass buckles and ID rings.',
    image: ruffAsset('collection-bg-3.png'),
    link: '/shop?category=collar',
  },
  {
    title: 'Accessories',
    description: 'Poop-bag holders, ID tags and treat pouches that clip onto any leash or collar.',
    image: ruffAsset('collection-bg-4.png'),
    link: '/shop?category=accessory',
  },
];

export const RUFF_COMPARISON_ROWS = [
  { label: 'Padded Comfort', ruff: true, mass: false, pet: true },
  { label: 'Reflective Trim', ruff: true, mass: false, pet: false },
  { label: 'Durability', ruff: 'Long-lasting', mass: 'Short-term', pet: 'Short-term' },
  { label: 'Machine Washable', ruff: true, mass: false, pet: false },
  { label: 'Hardware', ruff: 'Solid brass', mass: 'Plastic', pet: 'Plated steel' },
] as const;

export const RUFF_VIDEOS = [
  { handle: '@ethan_brooks', poster: ruffAsset('video-1.jpg'), productSlug: 'padded-dog-harness' },
  { handle: '@sophia_bennett', poster: ruffAsset('video-2.jpg'), productSlug: 'cat-harness-leash-set' },
  { handle: '@emma_wilson', poster: ruffAsset('video-3.jpg'), productSlug: 'rope-leash' },
  { handle: '@noah_anderson', poster: ruffAsset('video-4.jpg'), productSlug: 'no-pull-dog-harness' },
  { handle: '@olivia_parker', poster: ruffAsset('video-5.jpg'), productSlug: 'waterproof-dog-collar' },
  { handle: '@mia_torres', poster: ruffAsset('video-6.jpg'), productSlug: 'polka-dot-leash' },
  { handle: '@leo_foster', poster: ruffAsset('video-7.jpg'), productSlug: 'bolster-dog-bed' },
];

export const RUFF_VIDEO_AVATARS = [
  ruffAsset('product-outdoor-dog-harness-1.webp'),
  ruffAsset('product-catnip-fish-toy-1.webp'),
  ruffAsset('product-padded-dog-harness-1.webp'),
  ruffAsset('product-bolster-dog-bed-1.webp'),
];

export const RUFF_BLOG_POSTS = [
  {
    tag: 'Care',
    title: "How to Wash a Big Dog Without a Flooded Floor",
    image: ruffAsset('article-wash-dog.webp'),
    link: '/pages/journal',
  },
  {
    tag: 'Gear',
    title: "Fitting a Cat Harness She Can't Wriggle Out Of",
    image: ruffAsset('article-cat-harness.webp'),
    link: '/pages/journal',
  },
];

export const RUFF_BRANDS = [
  { name: 'ECLAT', image: ruffAsset('brand-eclat.svg') },
  { name: 'NOIRE', image: ruffAsset('brand-noire.svg') },
  { name: '12 FORM', image: ruffAsset('brand-12form.svg') },
  { name: 'iconique', image: ruffAsset('brand-iconique.svg') },
  { name: 'The Atelier', image: ruffAsset('brand-atelier.svg') },
];

export const RUFF_NAV = [
  { label: 'SHOP', to: '/shop?catalog=1' },
  { label: 'COLLECTIONS', to: '/shop?catalog=1' },
  { label: 'EXPLORE', to: '/pages/about' },
  { label: 'FEATURES', to: '/pages/features' },
];

export const RUFF_FOOTER_GROUPS = [
  {
    title: 'Products',
    links: [
      { label: 'Bestsellers', to: '/shop?sort=popular' },
      { label: 'New In', to: '/shop?sort=newest' },
      { label: 'Harnesses', to: '/shop?category=harness' },
      { label: 'Leashes', to: '/shop?category=leash' },
      { label: 'Collars', to: '/shop?category=collar' },
      { label: 'Accessories', to: '/shop?category=accessory' },
    ],
  },
  {
    title: 'About',
    links: [
      { label: 'About Us', to: '/pages/about' },
      { label: 'FAQ', to: '/pages/faq' },
      { label: 'Blog', to: '/pages/journal' },
      { label: 'Contacts', to: '/pages/contact' },
    ],
  },
  {
    title: 'Information',
    links: [
      { label: 'Privacy Policy', to: '/pages/privacy' },
      { label: 'Refund Policy', to: '/pages/refund-policy' },
      { label: 'Terms of Service', to: '/pages/terms' },
    ],
  },
];

export const RUFF_CATEGORIES = [
  { id: 'harness', name: 'Harness', slug: 'harness', description: 'Padded and no-pull harnesses for dogs and cats.', image: ruffAsset('product-outdoor-dog-harness-1.webp') },
  { id: 'leash', name: 'Leash', slug: 'leash', description: 'Rope, waterproof and printed leashes for every walk.', image: ruffAsset('product-rope-leash-1.webp') },
  { id: 'collar', name: 'Collar', slug: 'collar', description: 'Everyday collars in bold prints and easy-clean coated webbing.', image: ruffAsset('product-patterned-cat-collar-1.webp') },
  { id: 'toy', name: 'Toy', slug: 'toy', description: 'Chew, fetch and catnip toys for indoor and outdoor play.', image: ruffAsset('product-catnip-fish-toy-1.webp') },
  { id: 'bed', name: 'Bed', slug: 'bed', description: 'Cushioned beds for long naps after long walks.', image: ruffAsset('product-bolster-dog-bed-1.webp') },
  { id: 'bowl', name: 'Bowl', slug: 'bowl', description: 'Slow feeders and water bowls on non-slip mats.', image: ruffAsset('product-slow-feeder-bowl-set-1.webp') },
];

export const RUFF_SHOP_CATEGORIES = [
  { label: 'SHOP ALL', category: '' },
  { label: 'BED', category: 'bed' },
  { label: 'BOWL', category: 'bowl' },
  { label: 'COLLAR', category: 'collar' },
  { label: 'HARNESS', category: 'harness' },
  { label: 'LEASH', category: 'leash' },
  { label: 'TOY', category: 'toy' },
];

export const formatRuffPrice = (value: number) => `€${value.toFixed(2).replace('.', ',')}`;
