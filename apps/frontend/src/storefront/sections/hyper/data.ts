export const HYPER_ASSET_BASE =
  '/assets/themes/tpl-001-bulk-commerce-women-fashion/hyper';

export const hyperImg = (file: string) => `${HYPER_ASSET_BASE}/${file}`;

export interface HyperProduct {
  name: string;
  price: string;
  image: string;
}

export const newArrivals: HyperProduct[] = [
  { name: 'Cross Chair Heritage', price: '$180.00', image: hyperImg('CrossChairHeritage.jpg') },
  { name: 'Ray Sofa Basic', price: '$890.00', image: hyperImg('RaySofaBasic.jpg') },
  { name: 'Turn Chair Vivid', price: '$220.00', image: hyperImg('TurnChairVivid.jpg') },
  { name: 'Loop Sofa Armrest', price: '$1,290.00', image: hyperImg('LoopSofaArmrest.jpg') },
  { name: 'Pixel Shelves', price: '$340.00', image: hyperImg('PixelShelves.jpg') },
  { name: 'Arc Chair', price: '$260.00', image: hyperImg('ArcChair.jpg') },
];

export const offerProducts: HyperProduct[] = [
  { name: 'Cross Table Bark', price: '$380.00', image: hyperImg('CrossTableBark.jpg') },
  { name: 'Axis Storage System', price: '$420.00', image: hyperImg('AxisStorageSystem.jpg') },
  { name: 'Task Chair Luxe', price: '$310.00', image: hyperImg('TaskChairLuxe.jpg') },
  { name: 'Cross Chair Heritage', price: '$180.00', image: hyperImg('CrossChairHeritage.jpg') },
  { name: 'Plush Stool', price: '$150.00', image: hyperImg('PlushStool.jpg') },
  { name: 'Grind Vessel', price: '$60.00', image: hyperImg('bottlegrinder.jpg') },
];

export const underTwoHundred: HyperProduct[] = [
  { name: 'Turn Chair Vivid', price: '$180.00', image: hyperImg('slider-w-multi-col1-v2.jpg') },
  { name: 'Nook Table', price: '$190.00', image: hyperImg('slider-w-multi-col2-v2.jpg') },
  { name: 'Swivel Table', price: '$150.00', image: hyperImg('slider-w-multi-col3-v2.jpg') },
  { name: 'Round Stool', price: '$120.00', image: hyperImg('slider-w-multi-col4-v2.jpg') },
];

export const collections = [
  { name: 'Material Natural', image: hyperImg('card-image-1-v2.jpg') },
  { name: 'Authority Design', image: hyperImg('card-image-2-v2.jpg') },
  { name: 'Steels Lighting', image: hyperImg('card-image-3-v2.jpg') },
  { name: 'Nightstand', image: hyperImg('card-image-4-v2.jpg') },
];

export const categories = [
  { name: 'Sofa', image: hyperImg('RaySofaBasic.jpg') },
  { name: 'Arm Chairs', image: hyperImg('ArcChair.jpg') },
  { name: 'Dining', image: hyperImg('CrossChairHeritage.jpg') },
  { name: 'Coffee Tables', image: hyperImg('CrossTableBark.jpg') },
  { name: 'Beds', image: hyperImg('favorite-prd-1-v2.jpg') },
  { name: 'Benches', image: hyperImg('PlushStool.jpg') },
  { name: 'Kids Furniture', image: hyperImg('collection-tab-2-v2.jpg') },
  { name: 'Bar Stools', image: hyperImg('TurnChairVivid.jpg') },
  { name: 'Lighting', image: hyperImg('collection-tab-3-v2.jpg') },
  { name: 'Accessories', image: hyperImg('bottlegrinder.jpg') },
];

export const lookbook = [
  { title: 'Navy blue sofa, paper floor lamp', image: hyperImg('lookbook-slider-1-v2.jpg') },
  { title: 'Terracotta kitchen with arched niche', image: hyperImg('lookbook-slider-2-v2.jpg') },
  { title: 'Sculptural wooden desk with a chair', image: hyperImg('lookbook-slider-3-v2.jpg') },
];

export const features = [
  { title: 'Comfortable', image: hyperImg('multicolumn-1-v2.jpg') },
  { title: 'Price transparency', image: hyperImg('multicolumn-2-v2.jpg') },
  { title: 'All eco-certified', image: hyperImg('multicolumn-3-v2.jpg') },
  { title: 'Sustainability', image: hyperImg('multicolumn-4-v2.jpg') },
];

export const gram = [
  hyperImg('instagram-2-v2.jpg'),
  hyperImg('instagram-3-v2.jpg'),
  hyperImg('instagram-4-v2.jpg'),
  hyperImg('instagram-5-v2.jpg'),
  hyperImg('instagram-7-v2.jpg'),
];
