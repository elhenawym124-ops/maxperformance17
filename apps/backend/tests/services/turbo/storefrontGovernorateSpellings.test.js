// The storefront submits English governorate names. A spelling the backend does not know
// shows the shopper a shipping price of 0 and drops the governorate they chose.
const fs = require('fs');
const path = require('path');

let mockPrisma;
jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  getSharedPrismaClientAsync: jest.fn(async () => mockPrisma),
  executeWithRetry: jest.fn(async (operation) => operation()),
}));

const { getTurboGovernorateName } = require('../../../utils/turbo/governorateMapper');
const { resolveShippingQuoteForGovernorate } = require('../../../controller/shippingZoneController');

const readFrontend = (file) =>
  fs.readFileSync(path.resolve(__dirname, '../../../../frontend/src', file), 'utf8');

const checkoutList = [...readFrontend('storefront/sections/checkout-form/checkoutFormHelpers.ts')
  .matchAll(/\{ value: '([^']+)', label: '([^']+)' \}/g)].map(([, en, ar]) => [en, ar]);
const labels = new Set(checkoutList.map(([, ar]) => ar));
// The quick order list also has cities (6 أكتوبر، الشيخ زايد) that carriers place in their own zones.
const quickOrderList = [...readFrontend('constants/egyptGovernorates.ts')
  .matchAll(/nameAr: "([^"]+)",\s*nameEn: "([^"]+)"/g)]
  .map(([, ar, en]) => [en, ar])
  .filter(([, ar]) => labels.has(ar));

const spellings = [...new Map([...checkoutList, ...quickOrderList])];

describe('governorate names submitted by the storefront', () => {
  beforeEach(() => {
    mockPrisma = {
      governorateAlias: { findFirst: jest.fn(async () => null) },
      governorate: {
        findFirst: jest.fn(async () => null),
        findMany: jest.fn(),
        upsert: jest.fn(),
      },
      shippingZoneGovernorate: {
        findFirst: jest.fn(async ({ where }) => ({
          shippingZone: { id: `zone-${where.governorateId}`, price: 65, governorates: '[]', isActive: true },
        })),
        upsert: jest.fn(),
        deleteMany: jest.fn(),
      },
      shippingZone: { findMany: jest.fn(async () => []) },
    };
  });

  it('reads both storefront lists', () => {
    expect(checkoutList).toHaveLength(27);
    expect(quickOrderList).toHaveLength(27);
  });

  it.each(spellings)('%s is known to Turbo as %s', (en, ar) => {
    expect(getTurboGovernorateName(en)).toBe(ar);
  });

  it.each(spellings)('%s gets the shipping price of %s', async (en, ar) => {
    const quote = await resolveShippingQuoteForGovernorate('company-1', en);
    expect(quote).toMatchObject({ price: 65, governorate: ar });
  });
});
