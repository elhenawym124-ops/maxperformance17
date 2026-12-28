import { createRequire } from 'node:module';
import path from 'node:path';
import { computeTotals, latinDigits, money, parseAmount, refundFor } from './money';
import { receiptHtml, splitTicket, ticketHtml } from './receipt';
import type { KitchenTicket, Receipt, Station } from './contract';

const server = createRequire(import.meta.url)(path.resolve(__dirname, '../../../backend/services/pos/posMoney.js'));

test('the totals on screen are the ones the server will accept', () => {
  let seed = 7;
  const random = (max: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % max;
  };
  for (let i = 0; i < 3000; i += 1) {
    const lines = Array.from({ length: 1 + random(5) }, () => ({ price: random(100000) / 100, qty: 1 + random(9) }));
    const discount = random(50000) / 100;
    const rules = { taxRate: [0, 5, 14, 12.5][random(4)], pricesIncludeTax: random(2) === 1, serviceChargeRate: [0, 12][random(2)] };
    const theirs = server.computeTotals({
      lines: lines.map((line) => ({ unitCents: server.toCents(line.price), quantity: line.qty })),
      discountCents: server.toCents(discount), ...rules,
    });
    const ours = computeTotals(lines, discount, rules);
    expect([ours.subtotal, ours.discount, ours.serviceCharge, ours.tax, ours.total].map(server.toCents))
      .toEqual([theirs.subtotal, theirs.discount, theirs.serviceCharge, theirs.tax, theirs.total]);
  }
});

test('typed amounts', () => {
  expect(parseAmount('١٢٥٫٥')).toBe(125.5);
  expect(parseAmount('1,250.75')).toBe(1250.75);
  for (const bad of ['', '-5', '1.234', 'abc', '1e3']) expect(parseAmount(bad)).toBeNaN();
  expect(latinDigits('كود ٩٨')).toBe('كود 98');
  expect(money(1234.5)).toBe('1,234.50');
});

const receipt: Receipt = {
  company: '<img src=x onerror=alert(1)>', header: null, footer: null, receiptNumber: 'K1-1', soldAt: '2026-12-27T10:00:00Z', cashier: 'س',
  lines: [{ name: '"><script>x</script>', qty: 1, price: 10 }], subtotal: 10, discount: 0, serviceCharge: 0, tax: 0, taxRate: 0, pricesIncludeTax: false,
  total: 10, payments: [{ method: 'CASH', amount: 10 }], cashReceived: 20, change: 10,
};

test('a product name cannot put markup on the receipt', () => {
  const html = receiptHtml(receipt, 58);
  expect(html).not.toMatch(/<img|<script/);
  expect(html).toContain('width:48mm');
  expect(html).toContain('الباقي');
});

const ticket: KitchenTicket = {
  id: 't', kind: 'NEW', orderNo: 'B1-7', tableName: 'طاولة 3', serviceType: 'DINE_IN', customerName: null, by: 'كريم', at: '2026-12-27T10:00:00Z',
  lines: [
    { name: 'لاتيه', qty: 2, modifiers: ['<b>شوفان'], notes: 'سخن', categoryId: 'drinks' },
    { name: 'برجر', qty: 1, modifiers: [], notes: '', categoryId: 'food' },
    { name: 'كيكة', qty: 1, modifiers: [], notes: '', categoryId: null },
  ],
};
const station = (name: string, categoryIds: string[]): Station => ({ name, printerName: name, paperWidth: 80, categoryIds });

test('each item goes to its station, and nothing is left out', () => {
  const names = (stations: Station[]) => splitTicket(ticket, stations).map((part) => [part.station.name, part.ticket.lines.map((line) => line.name)]);
  expect(names([station('مطبخ', []), station('بار', ['drinks'])])).toEqual([['مطبخ', ['برجر', 'كيكة']], ['بار', ['لاتيه']]]);
  // No station takes "the rest": the first one gets it rather than nobody.
  expect(names([station('بار', ['drinks']), station('شواية', ['food'])])).toEqual([['بار', ['لاتيه', 'كيكة']], ['شواية', ['برجر']]]);
});

test('a kitchen ticket says what is cancelled and escapes names', () => {
  expect(ticketHtml(ticket, 80, 'بار')).not.toContain('<b>شوفان');
  expect(ticketHtml({ ...ticket, kind: 'VOID' }, 80, 'بار')).toContain('إلغاء');
  expect(ticketHtml(ticket, 80, 'بار')).not.toContain('إلغاء');
});

test('the refund on screen is the one the server gives, piece by piece down to nothing', () => {
  const sale = { subtotal: 349.97, total: 372.87, items: [{ id: 'a', price: 99.99, returned: 0 }, { id: 'b', price: 50, returned: 0 }] };
  let given = 0;
  for (const picked of [{ a: 1 }, { b: 1 }, { a: 2 }] as Record<string, number>[]) {
    const before = sale.items.reduce((sum, item) => sum + server.toCents(item.price) * item.returned, 0);
    const now = sale.items.reduce((sum, item) => sum + server.toCents(item.price) * (picked[item.id] ?? 0), 0);
    const refund = refundFor(sale, picked);
    expect(server.toCents(refund)).toBe(server.refundCents({ total: 37287, subtotal: 34997, before, after: before + now }));
    given += server.toCents(refund);
    sale.items.forEach((item) => {
      item.returned += picked[item.id] ?? 0;
    });
  }
  expect(given).toBe(37287);
  expect(refundFor({ subtotal: 0, total: 0, items: [] }, {})).toBe(0);
});
