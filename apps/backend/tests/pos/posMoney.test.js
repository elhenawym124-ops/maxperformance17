const { computeTotals, refundCents } = require('../../services/pos/posMoney');

describe('cashier totals', () => {
  const lines = [{ unitCents: 9999, quantity: 3 }];

  test('tax is added on top of the discounted price', () => {
    expect(computeTotals({ lines, discountCents: 1000, taxRate: 14 })).toEqual({
      subtotal: 29997, discount: 1000, serviceCharge: 0, tax: 4060, total: 33057,
    });
  });

  test('tax already inside the price does not change what the customer pays', () => {
    const totals = computeTotals({ lines: [{ unitCents: 11400, quantity: 1 }], taxRate: 14, pricesIncludeTax: true });
    expect(totals).toMatchObject({ tax: 1400, total: 11400 });
  });

  test('service charge is taxed, and a discount never goes below zero', () => {
    expect(computeTotals({ lines: [{ unitCents: 10000, quantity: 1 }], taxRate: 14, serviceChargeRate: 12 }))
      .toMatchObject({ serviceCharge: 1200, tax: 1568, total: 12768 });
    expect(computeTotals({ lines, discountCents: 999999, taxRate: 14 }).total).toBe(0);
  });

  test('returning piece by piece gives back exactly what was paid', () => {
    const { total, subtotal } = computeTotals({ lines, discountCents: 1000, taxRate: 14 });
    const parts = [0, 1, 2].map((n) => refundCents({ total, subtotal, before: 9999 * n, after: 9999 * (n + 1) }));
    expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
    expect(refundCents({ total: 0, subtotal: 0, before: 0, after: 0 })).toBe(0);
  });
});
