// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  calls: [] as string[],
  failFor: null as string | null,
}));

const recordLoad = (name: string) => {
  mockState.calls.push(name);
  if (mockState.failFor === name) {
    throw new Error(`failed to load ${name}`);
  }
  return { [name]: () => null };
};

const BUYBOX_MODULES = [
  'SoftGracefulBuybox',
  'AtelierBuybox',
  'BoutiqueLedgerBuybox',
  'GearLoadoutBuybox',
  'ButcherAtelierBuybox',
  'FarmisonBuybox',
  'WoodMartOrganicBuybox',
  'ZenOrganicBuybox',
  'PlayfulStoryBuybox',
  'IntruderNftBuybox',
  'ElessiBagBuybox',
  'ElessiPlantBuybox',
  'ElessiOrganicBuybox',
  'ElessiBikeBuybox',
  'ElessiSpecialtyBuybox',
  'ElessiDigitalBuybox',
  'ElessiMainBuybox',
  'MarketplaceBuybox',
  'StandardBuybox',
  'ImpactPdpBuybox',
  'ShofyBuybox',
] as const;

vi.mock('../sections/product-info/buyboxes/SoftGracefulBuybox', () => recordLoad('SoftGracefulBuybox'));
vi.mock('../sections/product-info/buyboxes/AtelierBuybox', () => recordLoad('AtelierBuybox'));
vi.mock('../sections/product-info/buyboxes/BoutiqueLedgerBuybox', () => recordLoad('BoutiqueLedgerBuybox'));
vi.mock('../sections/product-info/buyboxes/GearLoadoutBuybox', () => recordLoad('GearLoadoutBuybox'));
vi.mock('../sections/product-info/buyboxes/ButcherAtelierBuybox', () => recordLoad('ButcherAtelierBuybox'));
vi.mock('../sections/product-info/buyboxes/FarmisonBuybox', () => recordLoad('FarmisonBuybox'));
vi.mock('../sections/product-info/buyboxes/WoodMartOrganicBuybox', () => recordLoad('WoodMartOrganicBuybox'));
vi.mock('../sections/product-info/buyboxes/ZenOrganicBuybox', () => recordLoad('ZenOrganicBuybox'));
vi.mock('../sections/product-info/buyboxes/PlayfulStoryBuybox', () => recordLoad('PlayfulStoryBuybox'));
vi.mock('../sections/product-info/buyboxes/IntruderNftBuybox', () => recordLoad('IntruderNftBuybox'));
vi.mock('../sections/product-info/buyboxes/ElessiBagBuybox', () => recordLoad('ElessiBagBuybox'));
vi.mock('../sections/product-info/buyboxes/ElessiPlantBuybox', () => recordLoad('ElessiPlantBuybox'));
vi.mock('../sections/product-info/buyboxes/ElessiOrganicBuybox', () => recordLoad('ElessiOrganicBuybox'));
vi.mock('../sections/product-info/buyboxes/ElessiBikeBuybox', () => recordLoad('ElessiBikeBuybox'));
vi.mock('../sections/product-info/buyboxes/ElessiSpecialtyBuybox', () => recordLoad('ElessiSpecialtyBuybox'));
vi.mock('../sections/product-info/buyboxes/ElessiDigitalBuybox', () => recordLoad('ElessiDigitalBuybox'));
vi.mock('../sections/product-info/buyboxes/ElessiMainBuybox', () => recordLoad('ElessiMainBuybox'));
vi.mock('../sections/product-info/buyboxes/MarketplaceBuybox', () => recordLoad('MarketplaceBuybox'));
vi.mock('../sections/product-info/buyboxes/StandardBuybox', () => recordLoad('StandardBuybox'));
vi.mock('../sections/product-info/buyboxes/ImpactPdpBuybox', () => recordLoad('ImpactPdpBuybox'));
vi.mock('../sections/product-info/buyboxes/ShofyBuybox', () => recordLoad('ShofyBuybox'));

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

const VARIANT_CASES: ReadonlyArray<readonly [string | null | undefined, string]> = [
  ['atelier-buybox', 'AtelierBuybox'],
  ['boutique-ledger', 'BoutiqueLedgerBuybox'],
  ['gear-loadout', 'GearLoadoutBuybox'],
  ['shofy-buybox', 'ShofyBuybox'],
  ['woodmart-organic-buybox', 'WoodMartOrganicBuybox'],
  ['playful-story', 'PlayfulStoryBuybox'],
  ['farmison-buybox', 'FarmisonBuybox'],
  ['butcher-atelier', 'ButcherAtelierBuybox'],
  ['butcher-atelier-buybox', 'ButcherAtelierBuybox'],
  ['marketplace-bazaar', 'MarketplaceBuybox'],
  ['elessi-bag-buybox', 'ElessiBagBuybox'],
  ['elessi-plant-buybox', 'ElessiPlantBuybox'],
  ['elessi-organic-buybox', 'ElessiOrganicBuybox'],
  ['elessi-bike-buybox', 'ElessiBikeBuybox'],
  ['elessi-digital-buybox', 'ElessiDigitalBuybox'],
  ['elessi-gift-buybox', 'ElessiSpecialtyBuybox'],
  ['elessi-pet-buybox', 'ElessiSpecialtyBuybox'],
  ['elessi-watch-buybox', 'ElessiSpecialtyBuybox'],
  ['elessi-garage-buybox', 'ElessiSpecialtyBuybox'],
  ['elessi-buybox', 'ElessiMainBuybox'],
  ['elessi-spec-buybox', 'ElessiMainBuybox'],
  ['elessi-care-buybox', 'ElessiMainBuybox'],
  ['standard', 'StandardBuybox'],
  ['accordion', 'StandardBuybox'],
  ['unknown-variant', 'StandardBuybox'],
  [undefined, 'StandardBuybox'],
  [null, 'StandardBuybox'],
];

describe('buyboxLoaders', () => {
  beforeEach(() => {
    vi.resetModules();
    mockState.calls.length = 0;
    mockState.failFor = null;
    for (const name of BUYBOX_MODULES) {
      vi.doMock(`../sections/product-info/buyboxes/${name}`, () => recordLoad(name));
    }
  });

  it.each(VARIANT_CASES)('variant %s starts only %s', async (variant, expected) => {
    const { preloadBuyboxForVariant } = await import('../sections/product-info/buyboxLoaders');

    preloadBuyboxForVariant(variant);
    await flushMicrotasks();

    expect(mockState.calls).toEqual([expected]);
  });

  it('swallows a rejected buybox import without throwing', async () => {
    mockState.failFor = 'AtelierBuybox';
    const { preloadBuyboxForVariant } = await import('../sections/product-info/buyboxLoaders');

    expect(() => preloadBuyboxForVariant('atelier-buybox')).not.toThrow();
    await flushMicrotasks();

    expect(mockState.calls).toEqual(['AtelierBuybox']);
  });
});
