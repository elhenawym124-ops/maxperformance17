export const loadSoftGracefulBuybox = () => import('./buyboxes/SoftGracefulBuybox');
export const loadAtelierBuybox = () => import('./buyboxes/AtelierBuybox');
export const loadBoutiqueLedgerBuybox = () => import('./buyboxes/BoutiqueLedgerBuybox');
export const loadGearLoadoutBuybox = () => import('./buyboxes/GearLoadoutBuybox');
export const loadButcherAtelierBuybox = () => import('./buyboxes/ButcherAtelierBuybox');
export const loadFarmisonBuybox = () => import('./buyboxes/FarmisonBuybox');
export const loadWoodMartOrganicBuybox = () => import('./buyboxes/WoodMartOrganicBuybox');
export const loadZenOrganicBuybox = () => import('./buyboxes/ZenOrganicBuybox');
export const loadPlayfulStoryBuybox = () => import('./buyboxes/PlayfulStoryBuybox');
export const loadIntruderNftBuybox = () => import('./buyboxes/IntruderNftBuybox');
export const loadElessiBagBuybox = () => import('./buyboxes/ElessiBagBuybox');
export const loadElessiPlantBuybox = () => import('./buyboxes/ElessiPlantBuybox');
export const loadElessiOrganicBuybox = () => import('./buyboxes/ElessiOrganicBuybox');
export const loadElessiBikeBuybox = () => import('./buyboxes/ElessiBikeBuybox');
export const loadElessiSpecialtyBuybox = () => import('./buyboxes/ElessiSpecialtyBuybox');
export const loadElessiDigitalBuybox = () => import('./buyboxes/ElessiDigitalBuybox');
export const loadElessiMainBuybox = () => import('./buyboxes/ElessiMainBuybox');
export const loadMarketplaceBuybox = () => import('./buyboxes/MarketplaceBuybox');
export const loadStandardBuybox = () => import('./buyboxes/StandardBuybox');
export const loadImpactPdpBuybox = () => import('./buyboxes/ImpactPdpBuybox');
export const loadShofyBuybox = () => import('./buyboxes/ShofyBuybox');

// Hint only: ProductInfo.tsx alone decides which buy box renders (some are chosen
// by theme id), so a wrong hint costs one wasted request and nothing else.
export const preloadBuyboxForVariant = (variant?: string | null): void => {
  let loader: () => Promise<unknown>;

  switch (variant) {
    case 'atelier-buybox':
      loader = loadAtelierBuybox;
      break;
    case 'boutique-ledger':
      loader = loadBoutiqueLedgerBuybox;
      break;
    case 'gear-loadout':
      loader = loadGearLoadoutBuybox;
      break;
    case 'shofy-buybox':
      loader = loadShofyBuybox;
      break;
    case 'woodmart-organic-buybox':
      loader = loadWoodMartOrganicBuybox;
      break;
    case 'playful-story':
      loader = loadPlayfulStoryBuybox;
      break;
    case 'farmison-buybox':
      loader = loadFarmisonBuybox;
      break;
    case 'butcher-atelier':
    case 'butcher-atelier-buybox':
      loader = loadButcherAtelierBuybox;
      break;
    case 'marketplace-bazaar':
      loader = loadMarketplaceBuybox;
      break;
    case 'elessi-bag-buybox':
      loader = loadElessiBagBuybox;
      break;
    case 'elessi-plant-buybox':
      loader = loadElessiPlantBuybox;
      break;
    case 'elessi-organic-buybox':
      loader = loadElessiOrganicBuybox;
      break;
    case 'elessi-bike-buybox':
      loader = loadElessiBikeBuybox;
      break;
    case 'elessi-digital-buybox':
      loader = loadElessiDigitalBuybox;
      break;
    case 'elessi-gift-buybox':
    case 'elessi-pet-buybox':
    case 'elessi-watch-buybox':
    case 'elessi-garage-buybox':
      loader = loadElessiSpecialtyBuybox;
      break;
    case 'elessi-buybox':
    case 'elessi-spec-buybox':
    case 'elessi-care-buybox':
      loader = loadElessiMainBuybox;
      break;
    default:
      loader = loadStandardBuybox;
      break;
  }

  void loader().catch(() => undefined);
};
