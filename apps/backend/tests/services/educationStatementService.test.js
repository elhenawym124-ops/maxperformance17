const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const { buildStatement } = require('../../services/educationStatementService');
const { buildStatementPdf, buildStatementExcel } = require('../../services/educationStatementExportService');

const state = {};

const prisma = {
  educationStudent: {
    findFirst: async () => ({
      id: 'stu-1', code: 'S-1', firstName: 'سارة', lastName: 'محمد', phone: '0100',
      customer: { firstName: 'أحمد', lastName: 'علي', phone: '0111' },
    }),
  },
  company: { findUnique: async () => ({ name: 'مركز النخبة', phone: '01000000000', address: 'القاهرة' }) },
  educationEnrollment: {
    findMany: async () => ([
      {
        id: 'enr-1', enrollmentDate: new Date('2026-10-05'), finalAmount: 900, discountAmount: 100,
        amountPaid: 400, isActive: true, package: { name: 'باقة 10 ساعات', price: 1000 },
      },
      {
        id: 'enr-2', enrollmentDate: new Date('2026-11-02'), finalAmount: null, discountAmount: 0,
        amountPaid: 600, isActive: true, package: { name: 'باقة 6 ساعات', price: 600 },
      },
    ]),
  },
  educationPayment: {
    findMany: async () => ([
      { id: 'p1', paymentNumber: 'EDU-PAY-202610-0001', amount: 400, reversedAmount: 0, method: 'CASH', paidAt: new Date('2026-10-06'), enrollmentId: 'enr-1' },
      { id: 'p2', paymentNumber: 'EDU-PAY-202611-0002', amount: 650, reversedAmount: 50, method: 'TRANSFER', paidAt: new Date('2026-11-03'), enrollmentId: 'enr-2' },
    ]),
  },
};

beforeEach(() => {
  state.statement = null;
});

describe('educationStatementService', () => {
  it('builds charges, discounts, payments and a running balance', async () => {
    const statement = await buildStatement(prisma, { companyId: 'comp-1', studentId: 'stu-1', months: 12 });

    assert.strictEqual(statement.student.name, 'سارة محمد');
    assert.strictEqual(statement.student.guardianName, 'أحمد علي');
    assert.strictEqual(statement.totals.charges, 1600);
    assert.strictEqual(statement.totals.discounts, 100);
    // p1 400 + p2 net 600
    assert.strictEqual(statement.totals.paid, 1000);
    assert.strictEqual(statement.totals.refunded, 50);
    assert.strictEqual(statement.totals.balance, 500);

    const types = statement.lines.map((line) => line.type);
    assert.deepStrictEqual(types, ['CHARGE', 'DISCOUNT', 'PAYMENT', 'CHARGE', 'PAYMENT']);

    assert.strictEqual(statement.lines[0].balance, 1000);
    assert.strictEqual(statement.lines[1].balance, 900);
    assert.strictEqual(statement.lines[2].balance, 500);
    assert.strictEqual(statement.lines[3].balance, 1100);
    assert.strictEqual(statement.lines[4].balance, 500);
  });

  it('returns null for a student outside the company', async () => {
    const missing = { ...prisma, educationStudent: { findFirst: async () => null } };
    const statement = await buildStatement(missing, { companyId: 'comp-2', studentId: 'nope' });
    assert.strictEqual(statement, null);
  });

  it('renders a valid Arabic PDF', async () => {
    const statement = await buildStatement(prisma, { companyId: 'comp-1', studentId: 'stu-1', months: 12 });
    const buffer = await buildStatementPdf(statement);

    assert.ok(Buffer.isBuffer(buffer));
    assert.strictEqual(buffer.subarray(0, 5).toString(), '%PDF-');
    assert.ok(buffer.length > 3000);
  });

  it('renders a valid Excel workbook', async () => {
    const statement = await buildStatement(prisma, { companyId: 'comp-1', studentId: 'stu-1', months: 12 });
    const buffer = await buildStatementExcel(statement);

    assert.ok(Buffer.isBuffer(buffer));
    // xlsx is a zip archive
    assert.strictEqual(buffer.subarray(0, 2).toString(), 'PK');
    assert.ok(buffer.length > 3000);
  });
});

describe('the statement balance is what the dues page asks for', () => {
  const day = (ago) => new Date(Date.now() - ago * 86400000);
  const build = (enrollments, payments, months = 12) => buildStatement({
    ...prisma,
    educationEnrollment: { findMany: async () => enrollments.map((e, i) => ({
      id: `e${i + 1}`, enrollmentDate: day(90), discountAmount: 0, isActive: true, package: { name: 'باقة', price: 600 }, ...e,
    })) },
    educationPayment: { findMany: async () => payments.map((p, i) => ({
      id: `p${i}`, paymentNumber: `P${i}`, enrollmentId: 'e1', reversedAmount: 0, source: 'ADMIN', ...p,
    })) },
  }, { companyId: 'c1', studentId: 's1', months });
  const rows = (statement) => statement.lines.map((l) => [l.type, l.debit, l.credit]);

  it('keeps the price of the earlier terms after renewals that carried a debt', async () => {
    // 600 with 300 paid, renewed with 200 paid, renewed again with nothing paid.
    const statement = await build([{
      finalAmount: 1300,
      amountPaid: 0,
      installments: [{ installmentNumber: 4, amount: 700, carried: true }, { installmentNumber: 5, amount: 600 }],
    }], [{ amount: 300, paidAt: day(80) }, { amount: 200, paidAt: day(40), source: 'RENEWAL' }]);
    assert.strictEqual(statement.totals.charges, 1800);
    assert.strictEqual(statement.totals.paid, 500);
    assert.strictEqual(statement.totals.balance, 1300);
    assert.strictEqual(statement.lines[statement.lines.length - 1].balance, 1300);
  });

  it('shows no credit after a paid renewal', async () => {
    const statement = await build([{ finalAmount: 600, amountPaid: 600 }], [
      { amount: 600, paidAt: day(80) }, { amount: 600, paidAt: day(20), source: 'RENEWAL' },
    ]);
    assert.deepStrictEqual([statement.totals.charges, statement.totals.balance], [1200, 0]);
    assert.deepStrictEqual(statement.lines.map((l) => l.balance), [600, 0, 600, 0]);
  });

  it('a stopped subscription costs only what was kept of it', async () => {
    const statement = await build([
      { finalAmount: 600, amountPaid: 200, isActive: false },
      { finalAmount: 600, amountPaid: 0, isActive: false },
    ], [{ amount: 250, reversedAmount: 50, paidAt: day(80) }]);
    assert.deepStrictEqual(rows(statement), [['CHARGE', 200, 0], ['PAYMENT', 0, 200]]);
    assert.strictEqual(statement.totals.balance, 0);
  });

  it('counts money paid before the ledger existed, and a free or unpriced subscription', async () => {
    assert.strictEqual((await build([{ finalAmount: 600, amountPaid: 500 }], [])).totals.balance, 100);
    assert.strictEqual((await build([{ finalAmount: 0, amountPaid: 0 }], [])).totals.balance, 0);
    assert.strictEqual((await build([{ finalAmount: null, amountPaid: 450, paymentStatus: 'COMPLETED' }], [])).totals.balance, 0);
  });

  it('puts what is older than the period in an opening line', async () => {
    const statement = await build([{ finalAmount: 600, amountPaid: 500, enrollmentDate: day(400) }], [
      { amount: 200, paidAt: day(390) }, { amount: 300, paidAt: day(1) },
    ], 2);
    assert.deepStrictEqual(rows(statement), [['OPENING', 400, 0], ['PAYMENT', 0, 300]]);
    assert.strictEqual(statement.lines[1].balance, 100);
    assert.strictEqual(statement.totals.balance, 100);
  });
});
