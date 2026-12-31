jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const financial = require('../../controller/dentalFinancialController');
const policy = require('../../controller/dentalPolicyController');

const call = (handler, { params = {}, body = {} } = {}) =>
  new Promise((resolve) => {
    let code = 200;
    const res = {
      status: (s) => {
        code = s;
        return res;
      },
      json: (payload) => resolve({ code, ...payload }),
    };
    handler({ params, body, query: {}, user: { id: 'user-1', companyId: 'company-1' } }, res);
  });

const matches = (row, where) =>
  Object.entries(where).every(([key, want]) => (want && want.in ? want.in.includes(row[key]) : row[key] === want));

describe('dental financial postings and settings', () => {
  let db;
  let prisma;

  beforeEach(() => {
    db = {
      postings: [
        {
          id: 'post-1', companyId: 'company-1', sourceType: 'CASE_INVOICE', sourceId: 'pay-1', direction: 'IN', amount: '10',
          status: 'PENDING_CONFIRM', treasuryAccountId: 'cash', reference: 'تحصيل فاتورة INV-1', metadata: { invoiceId: 'inv-1' },
        },
        {
          id: 'post-2', companyId: 'company-1', sourceType: 'SUPPLIER_PAYMENT', sourceId: 'sp-1', direction: 'OUT', amount: '40',
          status: 'PENDING_CONFIRM', treasuryAccountId: 'bank', metadata: { supplierName: 'مورد الزيركون' },
        },
        { id: 'post-3', companyId: 'company-2', sourceType: 'CASE_INVOICE', direction: 'IN', amount: '99', status: 'PENDING_CONFIRM' },
      ],
      accounts: [
        { id: 'cash', companyId: 'company-1', isActive: true, isDefault: true, balance: 100 },
        { id: 'bank', companyId: 'company-1', isActive: true, isDefault: false, balance: 500 },
      ],
      moves: [],
      setting: null,
    };
    prisma = {
      financialPosting: {
        findMany: async ({ where }) => db.postings.filter((p) => matches(p, where)),
        findFirst: async ({ where }) => {
          const row = db.postings.find((p) => matches(p, where));
          return row ? { ...row } : null;
        },
        update: async ({ where, data }) => {
          const row = db.postings.find((p) => matches(p, where));
          if (!row) throw Object.assign(new Error('No record was found'), { code: 'P2025' });
          return { ...Object.assign(row, data) };
        },
        updateMany: async ({ where, data }) => {
          const rows = db.postings.filter((p) => matches(p, where));
          rows.forEach((row) => Object.assign(row, data));
          return { count: rows.length };
        },
      },
      treasuryAccount: {
        findFirst: async ({ where }) => db.accounts.find((a) => matches(a, where)) || null,
        findUnique: async ({ where }) => ({ ...db.accounts.find((a) => a.id === where.id) }),
        update: async ({ where, data }) => Object.assign(db.accounts.find((a) => a.id === where.id), data),
        findMany: async ({ where }) => db.accounts.filter((a) => matches(a, where)),
        count: async ({ where }) => db.accounts.filter((a) => matches(a, where)).length,
      },
      treasuryTransaction: { create: async ({ data }) => (db.moves.push(data), data) },
      dentalInvoice: {
        findMany: async ({ where }) => [{ id: 'inv-1', companyId: 'company-1', doctorName: 'د. سعد' }].filter((i) => matches(i, where)),
      },
      dentalSetting: {
        findFirst: async () => db.setting && { value: db.setting },
        upsert: async ({ create, update }) => (db.setting = db.setting ? update.value : create.value),
      },
      $transaction: (fn) => fn(prisma),
    };
    getSharedPrismaClient.mockReturnValue(prisma);
  });

  const balance = (id) => db.accounts.find((a) => a.id === id).balance;

  test('lists the waiting entries of this company with the name of the party', async () => {
    const { data } = await call(financial.getPendingPostings);
    expect(data.items.map((p) => [p.id, p.partyName])).toEqual([
      ['post-1', 'د. سعد'],
      ['post-2', 'مورد الزيركون'],
    ]);
    expect(data).toMatchObject({ totalCount: 2, totalAmount: 50 });
  });

  test('confirming adds the amount to the treasury of the entry and takes it off the list', async () => {
    const paid = await call(financial.confirmPosting, { params: { id: 'post-1' } });
    expect(paid.data.treasuryTransaction).toMatchObject({ treasuryAccountId: 'cash', type: 'DEPOSIT', runningBalance: 110 });
    await call(financial.confirmPosting, { params: { id: 'post-2' } });
    expect([balance('cash'), balance('bank')]).toEqual([110, 460]);
    expect((await call(financial.getPendingPostings)).data.items).toEqual([]);
  });

  test('two people confirming the same entry together add it once', async () => {
    const results = await Promise.all([1, 2].map(() => call(financial.confirmPosting, { params: { id: 'post-1' } })));
    expect(results.map((r) => r.code)).toEqual([200, 200]);
    expect(balance('cash')).toBe(110);
    expect(db.moves).toHaveLength(1);
  });

  test('an entry voided a moment earlier is refused without touching the treasury', async () => {
    const [voided, confirmed] = await Promise.all([
      call(financial.voidPosting, { params: { id: 'post-1' } }),
      call(financial.confirmPosting, { params: { id: 'post-1' } }),
    ]);
    expect([voided.code, confirmed.code]).toEqual([200, 400]);
    expect(balance('cash')).toBe(100);
  });

  test('refuses an entry of another company', async () => {
    expect((await call(financial.confirmPosting, { params: { id: 'post-3' } })).code).toBe(404);
    expect((await call(financial.voidPosting, { params: { id: 'post-3' } })).code).toBe(404);
  });

  test('settings saved from the financial screen come back on the next read and leave the other settings alone', async () => {
    await call(policy.updatePolicies, { body: { escalation: { afterHoursInStage: 36 }, dueDate: { urgentRule: 'FIXED_DAYS', urgentValue: 2 } } });
    const saved = await call(policy.updatePolicies, {
      body: { finance: { caseInvoicePosting: 'AUTO', supplierPaymentPosting: 'MANUAL', defaultTreasuryAccountId: 'bank' } },
    });
    expect(saved.data.finance.autoEnabledAt).toBeTruthy();

    const { policies, treasuryAccounts } = (await call(policy.getPolicies)).data;
    expect(policies.finance).toMatchObject({
      caseInvoicePosting: 'AUTO',
      supplierPaymentPosting: 'MANUAL',
      technicianPayoutPosting: 'CONFIRM',
      defaultTreasuryAccountId: 'bank',
      autoEnabledAt: saved.data.finance.autoEnabledAt,
    });
    expect(policies.escalation.afterHoursInStage).toBe(36);
    expect(policies.dueDate).toMatchObject({ urgentRule: 'FIXED_DAYS', urgentValue: 2 });
    expect(treasuryAccounts.map((a) => a.id)).toEqual(['cash', 'bank']);
  });
});
