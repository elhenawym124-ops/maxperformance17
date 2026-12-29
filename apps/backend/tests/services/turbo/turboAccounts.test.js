/** Several Turbo accounts per company: which account ships, and which one answers for a parcel. */
const turboAccounts = require('../../../services/turbo/turboAccounts');
const carrierAccounts = require('../../../services/shipping/carrierAccounts');
const TurboApiClient = require('../../../services/turbo/apiClient');

const COMPANY = 'c1';
const matches = (row, where = {}) =>
  Object.entries(where).every(([key, want]) => {
    if (key === 'OR') return want.some((part) => matches(row, part));
    if (want && typeof want === 'object' && Array.isArray(want.in)) return want.in.includes(row[key]);
    return want === undefined || row[key] === want;
  });

function fakePrisma({ companies, carriers, shipments = [], guests = [] }) {
  const table = (rows) => ({
    findMany: jest.fn(async ({ where } = {}) => rows.filter((row) => matches(row, where))),
    findFirst: jest.fn(async ({ where } = {}) => rows.find((row) => matches(row, where)) || null),
    findUnique: jest.fn(async ({ where }) => rows.find((row) => row.id === where.id) || null),
    update: jest.fn(async ({ where, data }) => Object.assign(rows.find((row) => row.id === where.id), data)),
    create: jest.fn(async ({ data }) => {
      const row = { id: `new-${rows.length}`, ...data };
      rows.push(row);
      return row;
    }),
  });
  const prisma = {
    company: table(companies),
    shippingCompany: table(carriers),
    shipment: table(shipments),
    guestOrder: table(guests),
  };
  prisma.$transaction = (work) => work(prisma);
  return prisma;
}

const settingsOf = (row) => JSON.parse(row.settings);
const single = () => ({
  companies: [{ id: COMPANY, turboApiKey: 'KEY-A', turboMainClientCode: 111, turboSenderNumber: '0100' }],
  carriers: [
    {
      id: 'A',
      companyId: COMPANY,
      name: 'Turbo',
      providerKey: 'TURBO',
      isActive: true,
      apiKey: 'KEY-A',
      settings: JSON.stringify({ autoCreateShipments: true, shipmentCreateTrigger: 'ON_CONFIRM' }),
    },
  ],
});
const TurboService = jest.fn(function TurboService(...args) {
  this.args = args;
});
const addB = (prisma) =>
  carrierAccounts.addCarrierAccount(prisma, COMPANY, 'TURBO', { name: 'B', apiKey: 'KEY-B', mainClientCode: '222' });

describe('turboAccounts', () => {
  beforeEach(() => TurboService.mockClear());

  test('with one account nothing changes: same query, same client', async () => {
    const prisma = fakePrisma(single());
    const query = { where: { companyId: COMPANY, providerKey: 'TURBO', isActive: true }, select: { settings: true } };
    await turboAccounts.findDefaultTurboCarrier(prisma, COMPANY, query);
    expect(prisma.shippingCompany.findFirst).toHaveBeenCalledWith(query);

    await turboAccounts.turboServiceForShipped(prisma, { companyId: COMPANY, apiKey: 'KEY-A', TurboService, order: { id: 'o1' } });
    expect(TurboService.mock.calls).toEqual([['KEY-A', COMPANY]]);
    expect(await turboAccounts.resolveAccountForNewShipment(prisma, COMPANY)).toBeNull();
  });

  test('adding an account keeps the first one as the default with its own key', async () => {
    const data = single();
    const prisma = fakePrisma(data);
    const added = await addB(prisma);
    expect(data.companies[0].turboApiKey).toBe('KEY-A');
    expect(settingsOf(data.carriers[0])).toMatchObject({ accountRole: 'primary', isDefaultAccount: true, mainClientCode: 111 });
    expect(settingsOf(added)).toMatchObject({ accountRole: 'extra', isDefaultAccount: false, autoCreateShipments: true });
    await expect(addB(prisma)).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      carrierAccounts.addCarrierAccount(prisma, COMPANY, 'TURBO', { name: 'C', apiKey: 'KEY-C' }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test('a parcel stays on the account that shipped it after the default changes', async () => {
    const data = { ...single(), shipments: [], guests: [] };
    const prisma = fakePrisma(data);
    const b = await addB(prisma);
    await carrierAccounts.setDefaultCarrierAccount(prisma, COMPANY, b.id);
    expect(data.companies[0]).toMatchObject({ turboApiKey: 'KEY-B', turboMainClientCode: 222, turboEnabled: true });

    const base = { companyId: COMPANY, carrierType: 'TURBO' };
    data.shipments.push(
      { ...base, orderId: 'o1', shippingCompanyId: 'A', trackingNumber: '1' },
      { ...base, orderId: 'o2', shippingCompanyId: b.id, trackingNumber: '2' },
    );
    const holder = (ref) => turboAccounts.shippedTurboAccountId(prisma, COMPANY, ref);
    expect(await holder({ id: 'o1', turboTrackingNumber: '1' })).toBe('A');
    expect(await holder({ id: 'o2', turboTrackingNumber: '2' })).toBe(b.id);
    // Shipped before the second account existed: never the new default.
    expect(await holder({ id: 'o3', turboTrackingNumber: '3' })).toBe('A');
    expect(
      await holder({ id: 'g1', tableType: 'GuestOrder', turboMetadata: JSON.stringify({ turboAccountId: b.id }) }),
    ).toBe(b.id);
    expect((await turboAccounts.resolveAccountForNewShipment(prisma, COMPANY)).id).toBe(b.id);
    await expect(turboAccounts.resolveAccountForNewShipment(prisma, COMPANY, 'nope')).rejects.toMatchObject({ statusCode: 400 });

    const foreign = await turboAccounts.codesHeldByOtherAccounts(prisma, COMPANY, null, ['1', '2', '3']);
    expect([...foreign]).toEqual(['1', '3']);
  });

  test('the default account is suggested, not the oldest, unless a priority says otherwise', () => {
    const { selectCarrierForOrder } = require('../../../services/shipping/carrierRoutingService');
    const row = (id, createdAt, settings, providerKey = 'TURBO') => ({ id, createdAt, providerKey, settings: JSON.stringify(settings) });
    const mega = row('M', '2026-02-01', {}, 'MEGA');
    const old = row('A', '2026-01-01', { accountRole: 'primary', isDefaultAccount: false });
    const current = row('B', '2026-03-01', { accountRole: 'extra', isDefaultAccount: true });
    const pick = (carriers) => selectCarrierForOrder({ order: { total: 100 }, carriers }).carrier.id;
    expect(pick([old, mega, current])).toBe('B');
    expect(pick([{ ...old, settings: JSON.stringify({ turboAccount: 'primary', routingPriority: 1 }) }, mega, current])).toBe('A');
    expect(pick([mega, { ...current, settings: '{}' }])).toBe('M');
  });

  test('an extra account uses its own client code and sender, never the company ones', async () => {
    const client = new TurboApiClient('KEY-B', COMPANY, { id: 'B', mainClientCode: 222, senderNumber: null });
    expect(await client.getMainClientCode()).toBe(222);
    expect(await client.getSenderNumber()).toBeNull();
  });

  test('saving the edit form does not turn an account back into a duplicate row', () => {
    const row = (settings) => ({ providerKey: 'TURBO', settings });
    const keep = (stored) => JSON.parse(carrierAccounts.keepAccountMark('{"a":1}', row(stored)));
    expect(keep('{"accountRole":"extra","isDefaultAccount":true}')).toEqual({ a: 1, accountRole: 'extra', isDefaultAccount: true });
    // Marked on 29 December 2026, before other carriers had accounts.
    expect(keep('{"turboAccount":"primary"}')).toEqual({ a: 1, accountRole: 'primary', isDefaultAccount: false });
    expect(keep('{}')).toEqual({ a: 1 });
  });
});
