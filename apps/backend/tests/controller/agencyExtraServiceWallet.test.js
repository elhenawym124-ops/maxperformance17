/**
 * Agency — البنود الإضافية لازم تخصم من محفظة العميل فورًا.
 * الاختبار بيمشي على الكونترولر الحقيقي + خدمة المحفظة الحقيقية وPrisma في الميموري.
 */

const accounts = new Map();
const entries = new Map();
let entrySeq = 0;
let state = { settings: null };

const accountKey = (where) => {
  const { companyId, clientId, account } = where.companyId_clientId_account;
  return `${companyId}|${clientId}|${account}`;
};

const mockPrisma = {
  company: {
    findUnique: async () => ({ settings: JSON.stringify(state.settings) }),
    update: async ({ data }) => {
      state.settings = JSON.parse(data.settings);
      return {};
    },
  },
  agencyClientAccount: {
    upsert: async ({ where, create, update }) => {
      const k = accountKey(where);
      if (!accounts.has(k)) accounts.set(k, { ...create });
      Object.assign(accounts.get(k), update || {});
      return accounts.get(k);
    },
    update: async ({ where, data }) => {
      const k = accountKey(where);
      Object.assign(accounts.get(k), data);
      return accounts.get(k);
    },
    findMany: async ({ where }) =>
      [...accounts.values()].filter(
        (row) => row.companyId === where.companyId && (!where.clientId || row.clientId === where.clientId),
      ),
    deleteMany: async () => ({ count: 0 }),
  },
  agencyClientLedgerEntry: {
    create: async ({ data }) => {
      const k = `${data.companyId}|${data.idempotencyKey}`;
      if (entries.has(k)) {
        const error = new Error('Unique constraint failed');
        error.code = 'P2002';
        throw error;
      }
      const row = { id: `entry_${(entrySeq += 1)}`, ...data };
      entries.set(k, row);
      return row;
    },
    findMany: async ({ where }) =>
      [...entries.values()].filter(
        (row) => row.companyId === where.companyId && (!where.clientId || row.clientId === where.clientId),
      ),
    update: async ({ where, data }) => {
      const row = [...entries.values()].find((item) => item.id === where.id);
      if (row) Object.assign(row, data);
      return row;
    },
    delete: async ({ where }) => {
      for (const [k, row] of entries.entries()) {
        if (row.id === where.id) {
          entries.delete(k);
          return row;
        }
      }
      return null;
    },
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));
jest.mock('../../services/facebookAdsService', () => jest.fn());
jest.mock('../../services/agencyMetaSyncService', () => ({}));
jest.mock('../../services/agencyFinanceBridgeService', () => ({
  getPolicy: () => ({ mode: 'OFF' }),
  withAgencyLock: async (_prisma, _companyId, fn) => fn(mockPrisma),
  getPaymentStatusMap: async () => new Map(),
  summarizeCustody: () => ({ funded: 0, spent: 0, balance: 0, lowBalance: false }),
}));

const agencyController = require('../../controller/agencyController');
const agencyClientAccount = require('../../services/agencyClientAccountService');

const MONTH = new Date().toISOString().slice(0, 7);
const COMPANY_ID = 'comp_1';

function seed() {
  accounts.clear();
  entries.clear();
  entrySeq = 0;
  state = {
    settings: {
      agencyData: {
        clients: [
          {
            id: 'cli_1',
            name: 'سوفي',
            pricingModel: 'RETAINER',
            baseRetainer: 1000,
            createdAt: `${MONTH}-01T00:00:00.000Z`,
            monthlyLogs: [],
            dailyLogs: [],
            extraServices: [],
            expenses: [],
            payments: [
              {
                id: 'pay_1',
                month: MONTH,
                amount: 5000,
                kind: 'INVOICE',
                method: 'CASH',
                date: `${MONTH}-05`,
                createdAt: `${MONTH}-05T00:00:00.000Z`,
              },
            ],
          },
        ],
        approvals: [],
        services: [],
        settings: { billing: { currency: 'EGP' } },
      },
    },
  };
}

const req = (params = {}, body = {}) => ({
  user: { id: 'user_1', companyId: COMPANY_ID },
  params,
  body,
  query: {},
});

const makeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
  seed();
});

test('إضافة بند إضافي بأي مبلغ تخصم من المحفظة فورًا، وحذفه يرجّع المبلغ', async () => {
  const client = state.settings.agencyData.clients[0];
  expect(
    await agencyClientAccount.syncClientAccounts(mockPrisma, COMPANY_ID, client, 'EGP'),
  ).toEqual({ WALLET: 4000 });

  const addRes = makeRes();
  await agencyController.addExtraService(
    req({ clientId: 'cli_1' }, { month: MONTH, title: 'تصميم لوجو', amount: 2000, category: 'OTHER' }),
    addRes,
  );
  expect(addRes.statusCode).toBe(201);
  expect(accounts.get(`${COMPANY_ID}|cli_1|WALLET`).balance).toBe(2000);

  let current = state.settings.agencyData.clients[0];
  let fee = [...entries.values()].find((row) => row.idempotencyKey === `fee:cli_1:${MONTH}`);
  expect(Number(fee.amount)).toBe(-3000);
  let reconciled = agencyClientAccount.reconcile(
    current,
    (await agencyClientAccount.getBalancesMap(mockPrisma, COMPANY_ID)).get('cli_1'),
    { currency: 'EGP' },
  );
  expect(reconciled.drift).toEqual({ WALLET: 0 });
  expect(reconciled.expected).toEqual({ WALLET: 2000 });

  const delRes = makeRes();
  await agencyController.deleteExtraService(
    req({ clientId: 'cli_1', serviceId: addRes.body.data.id }),
    delRes,
  );
  expect(delRes.statusCode).toBe(200);
  expect(accounts.get(`${COMPANY_ID}|cli_1|WALLET`).balance).toBe(4000);
  expect([...entries.values()].filter((row) => row.kind === 'FEE')).toHaveLength(1);

  current = state.settings.agencyData.clients[0];
  expect(current.extraServices).toHaveLength(0);
  reconciled = agencyClientAccount.reconcile(
    current,
    (await agencyClientAccount.getBalancesMap(mockPrisma, COMPANY_ID)).get('cli_1'),
    { currency: 'EGP' },
  );
  expect(reconciled.drift).toEqual({ WALLET: 0 });
  expect(reconciled.expected).toEqual({ WALLET: 4000 });
});
