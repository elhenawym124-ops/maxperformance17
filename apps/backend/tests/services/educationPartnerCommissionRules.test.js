const rules = require('../../services/educationPartners/commissionRules');

const DAY = 24 * 60 * 60 * 1000;
const paidAt = new Date('2026-12-01T10:00:00Z');
const partner = {
  id: 'p1', isActive: true, contractStatus: 'ACTIVE',
  commissionType: 'PERCENTAGE', commissionValue: 10, contractStart: null, contractEnd: null,
};
const student = { id: 's1', partnerId: 'p1', partnerAttributedAt: new Date('2026-11-01T00:00:00Z') };
const payment = (over = {}) => ({
  id: 'pay1', studentId: 's1', amount: 1000, reversedAmount: 0, status: 'COMPLETED', source: 'ADMIN', paidAt, ...over,
});

describe('education partner commission rules', () => {
  test('a payment of a linked student earns the partner rate, due after the hold', () => {
    const entry = rules.planPaymentEntry({ payment: payment(), student, partner, holdDays: 14 });
    expect(entry).toMatchObject({ entryType: 'EARNING', partnerId: 'p1', baseAmount: 1000, amount: 100 });
    expect(entry.availableAt.getTime()).toBe(paidAt.getTime() + 14 * DAY);
  });

  test('fixed commission is per payment and never above what was kept', () => {
    const fixed = { ...partner, commissionType: 'FIXED', commissionValue: 150 };
    expect(rules.planPaymentEntry({ payment: payment(), student, partner: fixed }).amount).toBe(150);
    expect(rules.planPaymentEntry({ payment: payment({ amount: 100 }), student, partner: fixed }).amount).toBe(100);
  });

  test('no commission for payments before the link, backfills, or outside the contract', () => {
    const before = { ...student, partnerAttributedAt: new Date('2026-12-05T00:00:00Z') };
    expect(rules.planPaymentEntry({ payment: payment(), student: before, partner })).toBeNull();
    expect(rules.planPaymentEntry({ payment: payment({ source: 'BACKFILL' }), student, partner })).toBeNull();
    expect(rules.planPaymentEntry({ payment: payment(), student, partner: { ...partner, contractStatus: 'ENDED' } })).toMatchObject({ status: 'CANCELLED', amount: 0 });
    expect(rules.planPaymentEntry({ payment: payment(), student, partner: { ...partner, isActive: false } })).toMatchObject({ status: 'CANCELLED', amount: 0 });
    expect(
      rules.planPaymentEntry({ payment: payment(), student, partner: { ...partner, contractEnd: new Date('2026-11-30') } })
    ).toBeNull();
    // The whole last day of the contract still counts.
    expect(
      rules.planPaymentEntry({ payment: payment(), student, partner: { ...partner, contractEnd: new Date('2026-12-01T00:00:00Z') } })
    ).not.toBeNull();
  });

  test('a ledger that already matches the payment needs nothing', () => {
    const earning = { partnerId: 'p1', entryType: 'EARNING', status: 'OPEN', amount: 100, baseAmount: 1000, commissionType: 'PERCENTAGE', commissionValue: 10 };
    expect(rules.planPaymentEntry({ payment: payment(), student, partner, entries: [earning] })).toBeNull();
  });

  test('a partial reversal adds a negative adjustment due at once, with the original terms', () => {
    const now = new Date('2026-12-20T00:00:00Z');
    const earning = { partnerId: 'p1', entryType: 'EARNING', status: 'PAID', amount: 100, baseAmount: 1000, commissionType: 'PERCENTAGE', commissionValue: 10 };
    const changedTerms = { ...partner, commissionValue: 50 };
    const entry = rules.planPaymentEntry({
      payment: payment({ reversedAmount: 400, status: 'PARTIALLY_REVERSED' }),
      student,
      partner: changedTerms,
      entries: [earning],
      now,
    });
    expect(entry).toMatchObject({ entryType: 'ADJUSTMENT', amount: -40, baseAmount: -400, commissionValue: 10 });
    expect(entry.availableAt.getTime()).toBe(now.getTime());
  });

  test('a deduction on an unpaid, held commission falls due with it', () => {
    const now = new Date('2026-12-05T00:00:00Z');
    const heldUntil = new Date('2026-12-15T10:00:00Z');
    const earning = { partnerId: 'p1', entryType: 'EARNING', status: 'OPEN', amount: 100, baseAmount: 1000, commissionType: 'PERCENTAGE', commissionValue: 10, availableAt: heldUntil };
    const entry = rules.planPaymentEntry({ payment: payment({ status: 'REVERSED', reversedAmount: 1000 }), student, partner, entries: [earning], now });
    expect(entry.amount).toBe(-100);
    expect(entry.availableAt.getTime()).toBe(heldUntil.getTime());
  });

  test('a full reversal brings the ledger back to zero, even after the student moved partner', () => {
    const earning = { partnerId: 'p1', entryType: 'EARNING', status: 'OPEN', amount: 100, baseAmount: 1000, commissionType: 'PERCENTAGE', commissionValue: 10 };
    const moved = { ...student, partnerId: 'p2' };
    const entry = rules.planPaymentEntry({ payment: payment({ status: 'REVERSED', reversedAmount: 1000 }), student: moved, partner: null, entries: [earning] });
    expect(entry).toMatchObject({ partnerId: 'p1', amount: -100 });
  });

  test('a payment taken while the partner is paused never earns, also after switching on again', () => {
    const paused = { ...partner, isActive: false };
    const closed = rules.planPaymentEntry({ payment: payment(), student, partner: paused });
    expect(closed).toMatchObject({ status: 'CANCELLED', amount: 0, paymentId: payment().id });
    expect(rules.planPaymentEntry({ payment: payment(), student, partner, entries: [closed] })).toBeNull();
    expect(rules.planPaymentEntry({ payment: payment(), student, partner: paused, entries: [closed] })).toBeNull();
  });

  test('pausing does not touch what a payment already earned', () => {
    const earning = { partnerId: partner.id, entryType: 'EARNING', status: 'OPEN', amount: 100, baseAmount: 1000, commissionType: 'PERCENTAGE', commissionValue: 10 };
    expect(rules.planPaymentEntry({ payment: payment(), student, partner: { ...partner, isActive: false }, entries: [earning] })).toBeNull();
  });

  test('balance splits due and waiting entries and counts payouts', () => {
    const now = new Date('2026-12-20T00:00:00Z');
    const balance = rules.summarizeBalance(
      [
        { status: 'OPEN', amount: 100, availableAt: new Date('2026-12-15') },
        { status: 'OPEN', amount: -20, availableAt: new Date('2026-12-19') },
        { status: 'OPEN', amount: 50, availableAt: new Date('2026-12-30') },
        { status: 'PAID', amount: 70, availableAt: new Date('2026-12-01') },
        { status: 'CANCELLED', amount: 999, availableAt: new Date('2026-12-01') },
      ],
      [{ amount: 70 }],
      now
    );
    expect(balance).toEqual({ due: 80, pending: 50, earned: 200, paid: 70 });
  });

  test('settings fall back to a 14 day hold and read saved values', () => {
    expect(rules.readPartnerSettings(null).holdDays).toBe(14);
    expect(rules.readPartnerSettings('{bad json').holdDays).toBe(14);
    expect(rules.readPartnerSettings(JSON.stringify({ educationSettings: { partners: { holdDays: 0 } } })).holdDays).toBe(0);
  });
});
