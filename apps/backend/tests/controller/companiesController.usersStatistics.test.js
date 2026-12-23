const fs = require('fs');
const path = require('path');

const mockPrisma = {
  company: { findUnique: jest.fn().mockResolvedValue({ id: 'comp-1', timezone: 'Africa/Cairo' }) },
  userCompany: { findMany: jest.fn() },
  user: { findMany: jest.fn().mockResolvedValue([]) },
  $queryRaw: jest.fn(),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock(
  '../../prisma/generated/postgresql_v2',
  () => ({ Prisma: { sql: (strings, ...values) => ({ strings, values }), empty: { strings: [''], values: [] } } }),
  { virtual: true }
);

const { getUsersStatistics } = require('../../controller/companiesController');

// Flatten a Prisma tagged template (including nested Prisma.sql fragments) into text + params
const flatten = (strings, values) => {
  let text = strings[0];
  const params = [];
  values.forEach((value, i) => {
    if (value && Array.isArray(value.strings)) {
      const inner = flatten(value.strings, value.values);
      text += inner.text;
      params.push(...inner.params);
    } else {
      text += '?';
      params.push(value);
    }
    text += strings[i + 1];
  });
  return { text, params };
};

const member = (id, firstName) => ({
  role: 'AGENT',
  user: { id, firstName, lastName: '', email: `${id}@example.com`, avatar: null },
});

let queries;
let rows;

const run = async (query) => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await getUsersStatistics(
    { params: { companyId: 'comp-1' }, query, user: { id: 'owner-1', role: 'OWNER' } },
    res
  );
  const body = res.json.mock.calls[0][0];
  expect(body.success).toBe(true);
  return body.data;
};

describe('companiesController.getUsersStatistics', () => {
  beforeEach(() => {
    queries = {};
    rows = { messages: [], orders: [], exchanges: [] };
    mockPrisma.userCompany.findMany.mockResolvedValue([member('chat', 'Chat'), member('phone', 'Phone'), member('idle', 'Idle')]);
    mockPrisma.$queryRaw.mockImplementation(async (strings, ...values) => {
      const q = flatten(strings, values);
      const name = q.text.includes('"messagesCount"') ? 'messages'
        : q.text.includes('"ordersCount"') ? 'orders'
        : 'exchanges';
      queries[name] = q;
      return rows[name];
    });
  });

  const dates = (name) => queries[name].params.filter((p) => p instanceof Date);

  it('applies no date bounds when period=all', async () => {
    await run({ period: 'all' });
    ['messages', 'orders', 'exchanges'].forEach((name) => expect(dates(name)).toHaveLength(0));
  });

  it('still defaults to today when neither dates nor period are sent', async () => {
    await run({});
    expect(dates('messages')).toHaveLength(2);
  });

  it('uses Cairo day boundaries for an explicit range', async () => {
    await run({ startDate: '2026-12-10', endDate: '2026-12-10' });
    expect(dates('messages').map((d) => d.toISOString())).toEqual(['2026-12-09T22:00:00.000Z', '2026-12-10T21:59:59.999Z']);
  });

  it('keeps employees who only registered orders, and drops idle ones', async () => {
    rows.messages = [{ userId: 'chat', conversationsCount: 10, messagesCount: 40 }];
    rows.orders = [
      { userId: 'chat', ordersCount: 4, piecesCount: 5, convertedConversations: 3, totalRevenue: 2000 },
      { userId: 'phone', ordersCount: 6, piecesCount: 9, convertedConversations: 0, totalRevenue: 3000 },
    ];
    const { statistics } = await run({ activeOnly: 'true' });
    expect(statistics.map((s) => [s.userId, s.ordersCount, s.totalRevenue, s.conversionRate])).toEqual([
      ['chat', 4, 2000, 30],
      ['phone', 6, 3000, 0],
    ]);
  });

  it('excludes broadcasts and auto confirmations from replies and conversion', async () => {
    await run({});
    ['messages', 'orders'].forEach((name) => {
      expect(queries[name].text).toContain(`NOT LIKE '%"isBroadcast":true%'`);
      expect(queries[name].text).toContain(`NOT LIKE '%"isOrderConfirmation":true%'`);
    });
  });

  it('reads replies of the team members only and returns the unique conversations total', async () => {
    rows.messages = [
      { userId: 'chat', conversationsCount: 10, messagesCount: 40, totalConversations: 12 },
      { userId: 'phone', conversationsCount: 5, messagesCount: 9, totalConversations: 12 },
    ];
    const data = await run({ period: 'all' });
    expect(queries.messages.params[0]).toEqual(['chat', 'phone', 'idle']);
    expect(data.totalUniqueConversations).toBe(12);
  });

  it('keeps the reply filter identical to the deploy index predicate, or Postgres ignores the index', async () => {
    await run({ period: 'all' });
    const script = fs.readFileSync(path.join(__dirname, '../../../../scripts/deploy-remote.sh'), 'utf8');
    const predicate = script.match(/idx_messages_staff_replies ON messages[^;]*?WHERE ([^;]+);/)[1];
    const normalize = (sql) => sql.replace(/\bm\./g, '').replace(/\s+/g, ' ').trim();
    predicate.split(/\sAND\s/).forEach((clause) => {
      expect(normalize(queries.messages.text)).toContain(normalize(clause));
    });
  });

  it('counts exchanges by their replacement order', async () => {
    rows.orders = [{ userId: 'phone', ordersCount: 2 }];
    rows.exchanges = [{ userId: 'phone', exchangedOrdersCount: 2 }];
    const { statistics } = await run({ activeOnly: 'true' });
    expect(statistics[0].exchangedOrdersCount).toBe(2);
    expect(queries.exchanges.text).toContain(`o."requestType" = 'exchange'`);
  });
});
