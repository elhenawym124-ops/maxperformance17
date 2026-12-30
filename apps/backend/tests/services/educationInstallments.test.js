const { describe, it } = require('node:test');
const assert = require('node:assert');
const { settleInstallments, installmentDue } = require('../../services/educationInstallments');

const plan = (...rows) => rows.map(([amount, status = 'PENDING'], i) => ({ installmentNumber: i + 1, amount, status }));
const states = (list) => list.map((i) => i.status);
const settle = (installments, finalAmount, amountPaid, options) => settleInstallments({ installments, finalAmount, amountPaid }, options);

describe('installments against what is still owed', () => {
  it('settles what is covered in order and leaves the rest', () => {
    const list = settle(plan([500], [500], [500], [500]), 2000, 1000, { paidAt: new Date('2026-12-30T10:00:00Z') });
    assert.deepStrictEqual(states(list), ['PAID', 'PAID', 'PENDING', 'PENDING']);
    assert.strictEqual(list[1].paidAt, '2026-12-30T10:00:00.000Z');
    assert.strictEqual(installmentDue(list[2]), 500);
  });

  it('asks only for the rest of an installment covered in part', () => {
    const list = settle(plan([500, 'PAID'], [500], [500]), 1500, 800);
    assert.deepStrictEqual(states(list), ['PAID', 'PENDING', 'PENDING']);
    assert.strictEqual(installmentDue(list[1]), 200);
    assert.strictEqual(installmentDue(list[2]), 500);
  });

  it('a later installment paid first does not settle an earlier one', () => {
    assert.deepStrictEqual(states(settle(plan([500], [500, 'PAID'], [500]), 1500, 500)), ['PENDING', 'PAID', 'PENDING']);
  });

  it('a discount after the plan was made lowers what is asked for', () => {
    const list = settle(plan([500, 'PAID'], [500], [500]), 1400, 500);
    assert.strictEqual(installmentDue(list[1]) + installmentDue(list[2]), 900);
  });

  it('opens again only for a reversed payment', () => {
    const paid = plan([500, 'PAID'], [500, 'PAID'], [500]);
    assert.deepStrictEqual(states(settle(paid, 1500, 500)), ['PAID', 'PAID', 'PENDING']);
    assert.deepStrictEqual(states(settle(paid, 1500, 500, { reopen: true })), ['PAID', 'PENDING', 'PENDING']);
    assert.deepStrictEqual(states(settle(paid, 1500, 950, { reopen: true })), ['PAID', 'PAID', 'PENDING']);
  });

  it('leaves the plan alone without a total, and reads saved text', () => {
    assert.deepStrictEqual(states(settle(plan([500]), 0, 500)), ['PENDING']);
    assert.strictEqual(settle(JSON.stringify(plan([500])), 500, 500)[0].status, 'PAID');
    assert.deepStrictEqual(settle('not json', 500, 0), []);
    assert.deepStrictEqual(settle(null, 500, 0), []);
  });
});
