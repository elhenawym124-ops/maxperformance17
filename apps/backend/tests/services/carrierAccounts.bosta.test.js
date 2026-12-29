/** Several Bosta accounts per company: the parcel stays on the account that shipped it. */
const mockPrisma = {
  company: { findUnique: jest.fn(async () => ({ bostaApiKey: 'KEY-B' })) },
  shippingCompany: { findMany: jest.fn(), findFirst: jest.fn() },
  shipment: { findFirst: jest.fn() },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: async (run) => run(),
}));

const BostaService = require('../../services/bostaService');
const { selectCarrierForOrder } = require('../../services/shipping/carrierRoutingService');
const { bostaServiceForShipped, isReplacedBostaParcel } = require('../../services/shipping/bostaAccounts');

const row = (id, apiKey, settings, extra = {}) => ({
  id, apiKey, name: id, providerKey: 'BOSTA', isActive: true, createdAt: '2026-01-01', settings: JSON.stringify(settings), ...extra,
});
const two = () => [
  row('A', 'KEY-A', { accountRole: 'primary', isDefaultAccount: false }),
  row('B', 'KEY-B', { accountRole: 'extra', isDefaultAccount: true }),
];
const keyFor = async (ref) => (await bostaServiceForShipped(mockPrisma, { companyId: 'c1', ...ref })).getApiKey();

describe('Bosta accounts', () => {
  beforeEach(() => jest.clearAllMocks());

  test('with one account the first active row answers, as before', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValue([row('A', 'KEY-A', {})]);
    mockPrisma.shippingCompany.findFirst.mockResolvedValue(row('A', 'KEY-A', {}));
    expect(await keyFor({ code: '1' })).toBe('KEY-A');
    expect(mockPrisma.shipment.findFirst).not.toHaveBeenCalled();
  });

  test('new work uses the default, a parcel uses the account that holds it', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValue(two());
    expect(await new BostaService(null, 'c1').getApiKey()).toBe('KEY-B');
    expect(await keyFor({ shipment: { shippingCompanyId: 'A' } })).toBe('KEY-A');
    mockPrisma.shipment.findFirst.mockResolvedValueOnce({ shippingCompanyId: 'B' });
    expect(await keyFor({ code: '2' })).toBe('KEY-B');
    // Shipped before the second account existed.
    mockPrisma.shipment.findFirst.mockResolvedValueOnce(null);
    expect(await keyFor({ code: '3' })).toBe('KEY-A');
  });

  test('the default of one carrier is never picked for another', () => {
    const turbo = { ...row('T', 'K', { accountRole: 'primary', isDefaultAccount: false }), providerKey: 'TURBO', createdAt: '2025-01-01' };
    const pick = (carriers) => selectCarrierForOrder({ order: { total: 100 }, carriers }).carrier.id;
    expect(pick([turbo, ...two()])).toBe('T');
    expect(pick(two())).toBe('B');
  });

  test('a cancelled parcel is ignored once its order shipped again', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValue(two());
    const parcel = { id: 's1', companyId: 'c1', orderId: 'o1', createdAt: new Date(), status: 'CANCELLED' };
    mockPrisma.shipment.findFirst.mockResolvedValue({ id: 's2' });
    expect(await isReplacedBostaParcel(mockPrisma, parcel)).toBe(true);
    expect(await isReplacedBostaParcel(mockPrisma, { ...parcel, status: 'CREATED' })).toBe(false);
  });
});
