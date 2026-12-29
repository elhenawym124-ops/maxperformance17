/** Same arithmetic as the server (apps/backend/services/pos/posMoney.js), in piasters. */

export const toCents = (value: number): number => Math.round(value * 100);

export interface TaxRules {
  taxRate: number;
  pricesIncludeTax: boolean;
  serviceChargeRate?: number;
}

export interface Totals {
  subtotal: number;
  discount: number;
  serviceCharge: number;
  tax: number;
  total: number;
}

export function computeTotals(lines: { price: number; qty: number }[], discount: number, rules: TaxRules): Totals {
  const subtotal = lines.reduce((sum, line) => sum + toCents(line.price) * line.qty, 0);
  const off = Math.min(Math.max(toCents(discount), 0), subtotal);
  const net = subtotal - off;
  const service = Math.round((net * (rules.serviceChargeRate ?? 0)) / 100);
  const base = net + service;
  const tax = rules.pricesIncludeTax
    ? Math.round((base * rules.taxRate) / (100 + rules.taxRate))
    : Math.round((base * rules.taxRate) / 100);
  return {
    subtotal: subtotal / 100,
    discount: off / 100,
    serviceCharge: service / 100,
    tax: tax / 100,
    total: (rules.pricesIncludeTax ? base : base + tax) / 100,
  };
}

/** What the server will give back for these goods: the same share of what was really paid. */
export function refundFor(sale: { subtotal: number; total: number; items: { id: string; price: number; returned: number }[] }, picked: Record<string, number>): number {
  const subtotal = toCents(sale.subtotal);
  if (subtotal <= 0) return 0;
  const share = (cents: number) => Math.round((toCents(sale.total) * cents) / subtotal);
  const before = sale.items.reduce((sum, item) => sum + toCents(item.price) * item.returned, 0);
  const now = sale.items.reduce((sum, item) => sum + toCents(item.price) * (picked[item.id] ?? 0), 0);
  return (share(before + now) - share(before)) / 100;
}

const formatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (value: number): string => formatter.format(value);

/** Reads what a cashier typed, Arabic digits included. NaN when it is not an amount. */
export function parseAmount(text: string): number {
  const latin = latinDigits(text).replace(/٫/g, '.').replace(/[٬,\s]/g, '');
  // Longer than any amount: a barcode that landed in the box.
  return /^\d{1,10}(\.\d{1,2})?$/.test(latin) ? Number(latin) : NaN;
}

export const latinDigits = (text: string): string =>
  text.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
