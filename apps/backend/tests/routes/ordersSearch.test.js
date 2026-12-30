// The orders list search: the ids are found first, then the list and its total are limited to them.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-orders-search-0123456789';

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const mockTables = {};
const mockTable = (name) => (mockTables[name] ||= new Proxy({}, {
  get: (methods, method) => (methods[method] ||= jest.fn(async () => (
    method === 'findMany' ? [] : ['count', 'updateMany', 'deleteMany'].includes(method) ? 0 : null
  ))),
}));
const mockPrisma = new Proxy({}, {
  get: (_t, name) => {
    if (typeof name !== 'string' || name === 'then') return undefined;
    if (name.startsWith('$')) return async () => [];
    return mockTable(name);
  },
});

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  initializeSharedDatabase: async () => mockPrisma,
  executeWithRetry: (fn) => fn(),
  safeQuery: (fn) => fn(),
}));
jest.mock('../../middleware/checkAppAccess', () => ({ checkAppAccess: () => (_req, _res, next) => next() }));
jest.mock('../../services/socketService', () => ({ getIO: () => null }));

const { getJwtSecret } = require('../../utils/jwtSecret');
const { MAX_SEARCH_IDS } = require('../../utils/orderSearchWhere');

const app = express();
app.use('/api/v1/orders-new', require('../../routes/orders'));
const auth = `Bearer ${jwt.sign({ userId: 'staff', role: 'AGENT', companyId: 'c1' }, getJwtSecret())}`;

const contains = (value) => ({ contains: value, mode: 'insensitive' });
const isIdLookup = ({ select }) => Boolean(select) && Object.keys(select).join() === 'id';

/** Runs a search and returns the id lookups plus the filter used by the list and by its total. */
const search = async (text, { byOrder = [], byCustomer = [] } = {}, query = {}) => {
  mockPrisma.order.count.mockClear();
  mockPrisma.order.findMany.mockReset().mockImplementation(async (args) => {
    if (!isIdLookup(args)) return [];
    return (args.where.customer ? byCustomer : byOrder).map((id) => ({ id }));
  });
  const res = await request(app).get('/api/v1/orders-new/simple').set('Authorization', auth)
    .query({ page: 1, limit: 20, search: text, ...query });
  expect(res.status).toBe(200);
  const calls = mockPrisma.order.findMany.mock.calls.map(([args]) => args);
  const list = calls.find((args) => args.orderBy && args.include);
  expect(mockPrisma.order.count.mock.calls[0][0].where).toEqual(list.where);
  return { lookups: calls.filter(isIdLookup), where: list.where };
};

beforeAll(() => {
  ['log', 'warn', 'error', 'debug'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  mockPrisma.user.findUnique.mockResolvedValue({ id: 'staff', role: 'AGENT', companyId: 'c1', isActive: true });
  mockPrisma.userCompany.count.mockResolvedValue(1);
  mockPrisma.userCompany.findUnique.mockResolvedValue({
    role: 'AGENT', isActive: true, roleId: 'r1', roleRef: { key: 'AGENT', permissions: [{ permission: { key: 'orders.view' } }] },
  });
});

describe('orders list search', () => {
  it('limits the list and its total to the orders found by an order field or a customer field', async () => {
    const { lookups, where } = await search('01012345678', { byOrder: ['o1', 'o2'], byCustomer: ['o2', 'o3'] });

    expect(lookups).toHaveLength(2);
    lookups.forEach((args) => expect(args.where.companyId).toBe('c1'));
    expect(where.companyId).toBe('c1');
    expect(where.AND).toContainEqual({ id: { in: ['o1', 'o2', 'o3'] } });
  });

  it('searches the same fields and phone spellings as before', async () => {
    const { lookups: [own, linked] } = await search('01012345678');
    const phones = ['01012345678', '1012345678', '+201012345678', '201012345678',
      '٠١٠١٢٣٤٥٦٧٨', '١٠١٢٣٤٥٦٧٨', '+٢٠١٠١٢٣٤٥٦٧٨', '٢٠١٠١٢٣٤٥٦٧٨'];
    const text = contains('01012345678');

    expect(own.where.OR).toEqual([
      { orderNumber: text }, { turboTrackingNumber: text }, { turboShipmentId: text }, { customerEmail: text },
      ...phones.map((phone) => ({ customerPhone: contains(phone) })),
      { customerName: text },
    ]);
    expect(linked.where.customer.OR).toEqual([
      ...phones.map((phone) => ({ phone: contains(phone) })),
      { firstName: text }, { lastName: text },
    ]);
  });

  it('matches two words against the first and last name in either order', async () => {
    const { lookups: [, linked] } = await search('Ahmed Ali');
    expect(linked.where.customer.OR).toEqual([
      { firstName: contains('Ahmed'), lastName: contains('Ali') },
      { firstName: contains('Ali'), lastName: contains('Ahmed') },
    ]);
  });

  it('keeps the other filters next to the search', async () => {
    const { where } = await search('Ahmed', { byOrder: ['o1'] }, { paymentStatus: 'PENDING', createdBy: 'u1' });
    expect(where).toMatchObject({ companyId: 'c1', paymentStatus: 'PENDING', createdBy: 'u1', AND: [{ id: { in: ['o1'] } }] });
  });

  it('shows nothing when nothing matches', async () => {
    const { where } = await search('nobody');
    expect(where.AND).toContainEqual({ id: { in: [] } });
  });

  it('uses the full condition, with one customer join, when too many orders match', async () => {
    // Neither side alone is over the limit; together they are.
    const ids = (prefix) => Array.from({ length: MAX_SEARCH_IDS / 2 + 1 }, (_, i) => `${prefix}${i}`);
    const { where } = await search('Ahmed', { byOrder: ids('o'), byCustomer: ids('c') });
    const [{ OR }] = where.AND;
    expect(OR).toContainEqual({ customerName: contains('Ahmed') });
    expect(OR.filter((condition) => condition.customer)).toEqual([
      { customer: { OR: [{ firstName: contains('Ahmed') }, { lastName: contains('Ahmed') }] } },
    ]);
  });

  it('does not look for ids when the text is too short for the indexes', async () => {
    const { lookups, where } = await search('Ah');
    expect(lookups).toHaveLength(0);
    expect(where.AND[0].OR).toContainEqual({ orderNumber: contains('Ah') });
  });
});
