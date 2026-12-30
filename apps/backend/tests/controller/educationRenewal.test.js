const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');

const state = {};
const stub = (path, exports) => {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};
const prisma = {
  $transaction: (fn) => fn(prisma),
  $executeRawUnsafe: async () => 0,
  educationEnrollment: {
    findFirst: async () => ({ ...state.enrollment, package: { name: 'باقة', price: 2000 }, student: { firstName: 'ليلى' } }),
    update: async ({ data }) => Object.assign(state.enrollment, data) && { ...state.enrollment, student: { firstName: 'ليلى' }, package: { name: 'باقة' } },
  },
  educationPayment: {
    findFirst: async () => state.payments[state.payments.length - 1] || null,
    create: async ({ data }) => state.payments.push(data) && data,
  },
};
stub('../../services/sharedDatabase', { getSharedPrismaClient: () => prisma });
stub('../../services/educationDailyClosingService', { assertDayOpen: async () => {} });
stub('../../services/educationFinancialIntegrationService', {
  recordEducationRevenueInTx: async (tx, row) => state.treasury.push(row),
});

const { renewEnrollment, payInstallment } = require('../../controller/educationEnrollmentsController');

const call = async (handler, params, body) => {
  const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.body = data; return this; } };
  await handler({ user: { companyId: 'c1', id: 'u1' }, params, body, headers: {} }, res);
  return res;
};

beforeEach(() => {
  Object.assign(state, {
    payments: [],
    treasury: [],
    enrollment: {
      id: 'e1', companyId: 'c1', studentId: 's1', packageId: 'p1', isActive: true, totalHours: 12,
      finalAmount: 2000, amountPaid: 1500, installments: [
        { installmentNumber: 1, amount: 1500, status: 'PAID', dueDate: '2026-11-01' },
        { installmentNumber: 2, amount: 500, status: 'PENDING', dueDate: '2026-12-01' },
      ],
    },
  });
});

describe('renewing a subscription that still owes money', () => {
  it('adds the debt to the new term and records only what was paid now', async () => {
    const res = await call(renewEnrollment, { id: 'e1' }, { months: 3, amountPaid: 100 });
    assert.strictEqual(res.code, 200);
    assert.strictEqual(res.body.meta.carried, 500);
    assert.deepStrictEqual([state.enrollment.finalAmount, state.enrollment.amountPaid, state.enrollment.paymentStatus], [2500, 100, 'PARTIALLY_PAID']);
    assert.deepStrictEqual(state.payments.map((p) => p.amount), [100]);
  });

  it('charges the term price, not the debt, when no amount is given', async () => {
    await call(renewEnrollment, { id: 'e1' }, { months: 1 });
    assert.strictEqual(state.payments[0].amount, 2000);
    assert.strictEqual(state.enrollment.paymentStatus, 'PARTIALLY_PAID');
  });

  it('puts an installment in the treasury again when it is collected a second time', async () => {
    await call(payInstallment, { id: 'e1', installmentNumber: '2' });
    state.enrollment.amountPaid = 1500;
    state.enrollment.installments[1] = { installmentNumber: 2, amount: 500, status: 'PENDING', dueDate: '2026-12-01' };
    await call(payInstallment, { id: 'e1', installmentNumber: '2' });
    const ids = state.treasury.map((row) => row.sourceId);
    assert.strictEqual(ids.length, 2);
    assert.notStrictEqual(ids[0], ids[1]);
  });
});
