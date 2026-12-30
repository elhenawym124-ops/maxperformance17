const { describe, it } = require('node:test');
const assert = require('node:assert');
const { settleInstallments, installmentDue, carriedTotal, renewTerm } = require('../../services/educationInstallments');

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
    const part = settle(paid, 1500, 950, { reopen: true });
    assert.deepStrictEqual(states(part), ['PAID', 'PENDING', 'PENDING']);
    assert.strictEqual(installmentDue(part[1]), 50);
    assert.strictEqual(installmentDue(settle(part, 1500, 950)[1]), 50);
    assert.strictEqual(installmentDue(settle(paid, 1500, 300, { reopen: true })[0]), 200);
  });

  it('leaves the plan alone without a total, and reads saved text', () => {
    assert.deepStrictEqual(states(settle(plan([500]), 0, 500)), ['PENDING']);
    assert.strictEqual(settle(JSON.stringify(plan([500])), 500, 500)[0].status, 'PAID');
    assert.deepStrictEqual(settle('not json', 500, 0), []);
    assert.deepStrictEqual(settle(null, 500, 0), []);
  });
});

describe('renewing with money still owed', () => {
  const owed = (term, paid) => Math.round((term.finalAmount - paid) * 100) / 100;
  const openSum = (list) => list.filter((i) => i.status !== 'PAID').reduce((sum, i) => sum + installmentDue(i), 0);

  it('a term paid in full renews at the same price with nothing carried', () => {
    assert.deepStrictEqual(renewTerm({ finalAmount: 2000, amountPaid: 2000, installments: plan([2000, 'PAID']) }, { amountPaid: 2000 }), {
      price: 2000, carried: 0, finalAmount: 2000, installments: [],
    });
  });

  it('carries the open installments with their numbers and dates, and collects them first', () => {
    const installments = plan([500, 'PAID'], [500, 'PAID'], [500], [500]).map((i) => ({ ...i, dueDate: `2027-0${i.installmentNumber}-01` }));
    const term = renewTerm({ finalAmount: 2000, amountPaid: 1200, installments }, { amountPaid: 1000 });
    assert.deepStrictEqual([term.price, term.carried, term.finalAmount], [2000, 800, 2800]);
    assert.deepStrictEqual(term.installments.map((i) => [i.installmentNumber, i.amount, i.dueDate, Boolean(i.carried), i.status]), [
      [3, 300, '2027-03-01', true, 'PAID'],
      [4, 500, '2027-04-01', true, 'PAID'],
      [5, 2000, null, false, 'PENDING'],
    ]);
    assert.strictEqual(openSum(term.installments), owed(term, 1000));
  });

  it('carries a debt that never had installments, without a due date', () => {
    const term = renewTerm({ finalAmount: 600, amountPaid: 250, installments: [] }, { amountPaid: 100 });
    assert.deepStrictEqual(term.installments.map((i) => [i.installmentNumber, i.amount, i.dueDate]), [[1, 350, null], [2, 600, null]]);
    assert.strictEqual(installmentDue(term.installments[0]), 250);
    assert.strictEqual(openSum(term.installments), owed(term, 100));
  });

  it('the price stays the same however many times the debt is carried', () => {
    let enrollment = { finalAmount: 600, amountPaid: 100, installments: [] };
    for (const debt of [500, 1000, 1500]) {
      const term = renewTerm(enrollment, { amountPaid: 100 });
      assert.deepStrictEqual([term.price, term.carried], [600, debt]);
      enrollment = { finalAmount: term.finalAmount, amountPaid: 100, installments: term.installments };
    }
    const last = renewTerm({ ...enrollment, amountPaid: enrollment.finalAmount }, { amountPaid: 600 });
    assert.deepStrictEqual([last.price, last.carried, last.installments], [600, 0, []]);
    assert.strictEqual(carriedTotal(enrollment.installments), 1500);
  });

  it('a subscription saved without a total carries nothing', () => {
    assert.deepStrictEqual(renewTerm({ finalAmount: null, amountPaid: 0, installments: null, package: { price: 700 } }), {
      price: 700, carried: 0, finalAmount: 700, installments: [],
    });
  });
});
