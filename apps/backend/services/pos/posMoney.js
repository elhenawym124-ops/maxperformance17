/** Cashier arithmetic, in whole piasters so nothing drifts. No database here. */

const toCents = (value) => Math.round(Number(value || 0) * 100);
const fromCents = (cents) => cents / 100;

class PosError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * lines: [{ unitCents, quantity }]. Rates are percentages.
 * Service charge is taxed with the goods.
 */
function computeTotals({ lines, discountCents = 0, taxRate = 0, pricesIncludeTax = false, serviceChargeRate = 0 }) {
  const subtotal = lines.reduce((sum, line) => sum + line.unitCents * line.quantity, 0);
  const discount = Math.min(Math.max(discountCents, 0), subtotal);
  const net = subtotal - discount;
  const serviceCharge = Math.round((net * serviceChargeRate) / 100);
  const base = net + serviceCharge;
  const tax = pricesIncludeTax
    ? Math.round((base * taxRate) / (100 + taxRate))
    : Math.round((base * taxRate) / 100);
  return { subtotal, discount, serviceCharge, tax, total: pricesIncludeTax ? base : base + tax };
}

/**
 * What to give back when the returned goods grow from `before` to `after` (at shelf price).
 * Worked out on the running total, so returning everything piece by piece gives back
 * exactly what was paid: discount, tax and service included.
 */
function refundCents({ total, subtotal, before, after }) {
  if (subtotal <= 0) return 0;
  return Math.round((total * after) / subtotal) - Math.round((total * before) / subtotal);
}

module.exports = { toCents, fromCents, PosError, computeTotals, refundCents };
