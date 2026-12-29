const mockTx = {
  treasuryAccount: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  companyExpense: { findFirst: jest.fn(), create: jest.fn() },
  treasuryTransaction: { create: jest.fn() },
};
const mockPrisma = {
  $transaction: jest.fn(async (cb) => cb(mockTx)),
  $executeRawUnsafe: jest.fn(async () => 0),
  $queryRawUnsafe: jest.fn(async () => []),
  treasuryAccount: { findMany: jest.fn(async () => []), count: jest.fn(async () => 1) },
  expenseCategory: { findMany: jest.fn(async () => []), count: jest.fn(async () => 1) },
  companyExpense: {
    findMany: jest.fn(async () => []),
    count: jest.fn(async () => 0),
    aggregate: jest.fn(async () => ({ _sum: { amount: 0 } })),
  },
  treasuryTransaction: { findMany: jest.fn(async () => []), count: jest.fn(async () => 0) },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn((fn) => fn()),
}));
jest.mock('../../services/accountingAutoPostingService', () => ({ postExpense: jest.fn(async () => {}) }));

const controller = require('../../controller/treasuryExpensesController');

const user = { companyId: 'comp-1', id: 'user-1' };
const call = async (handler, req) => {
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ user, query: {}, body: {}, ...req }, res);
  return res;
};

describe('treasury dates follow the Cairo day', () => {
  // 30 December 00:15 in Cairo, still 29 December in UTC
  const afterMidnight = new Date('2026-12-29T22:15:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.useFakeTimers({ now: afterMidnight, doNotFake: ['nextTick', 'setImmediate'] });
  });
  afterEach(() => jest.useRealTimers());

  test.each([
    ['getExpenses', 'companyExpense', 'paymentDate'],
    ['getLedger', 'treasuryTransaction', 'date'],
  ])('%s covers the whole Cairo day and nothing before the first of the month', async (handler, model, field) => {
    const res = await call(controller[handler], { query: { startDate: '2026-12-01', endDate: '2026-12-30' } });
    expect(res.statusCode).toBe(200);
    expect(mockPrisma[model].findMany.mock.calls.at(-1)[0].where[field]).toEqual({
      gte: new Date('2026-11-30T22:00:00.000Z'),
      lte: new Date('2026-12-30T21:59:59.999Z'),
    });

    await call(controller[handler], { query: { startDate: '2026-07-01', endDate: '2026-07-01' } });
    expect(mockPrisma[model].findMany.mock.calls.at(-1)[0].where[field]).toEqual({
      gte: new Date('2026-06-30T21:00:00.000Z'),
      lte: new Date('2026-07-01T20:59:59.999Z'),
    });
  });

  test('getExpenseStats opens the new month at Cairo midnight', async () => {
    jest.setSystemTime(new Date('2026-12-31T22:05:00.000Z'));
    const res = await call(controller.getExpenseStats, {});
    expect(res.statusCode).toBe(200);
    const [current, last] = mockPrisma.companyExpense.findMany.mock.calls.map(([args]) => args.where.paymentDate);
    expect(current).toEqual({ gte: new Date('2026-12-31T22:00:00.000Z') });
    expect(last).toEqual({ gte: new Date('2026-11-30T22:00:00.000Z'), lt: new Date('2026-12-31T22:00:00.000Z') });
  });

  test.each([
    ['2026-12-30', '2026-12-29T22:15:00.000Z'],
    ['2026-12-29', '2026-12-28T22:15:00.000Z'],
    ['2026-07-01', '2026-06-30T21:15:00.000Z'],
  ])('createExpense dated %s stays on that Cairo day', async (paymentDate, stored) => {
    const account = { id: 'acc-1', companyId: 'comp-1', name: 'cash', balance: 100, isActive: true };
    mockTx.treasuryAccount.findFirst.mockResolvedValue(account);
    mockTx.companyExpense.findFirst.mockResolvedValue(null);
    mockTx.companyExpense.create.mockResolvedValue({ id: 'exp-1' });

    await call(controller.createExpense, {
      body: { title: 'rent', amount: 10, treasuryAccountId: 'acc-1', paymentDate, status: 'PAID' },
    });
    expect(mockTx.companyExpense.create.mock.calls[0][0].data.paymentDate).toEqual(new Date(stored));
    expect(mockTx.treasuryTransaction.create.mock.calls[0][0].data.date).toEqual(new Date(stored));
  });
});
