import type { Product } from '../../shared/contract';
import { findByCode, physicalKey, searchProducts } from './catalog';
import { addToCart, cartTotals, priceLines, receiptNumber } from './cart';
import { likelyCash } from '../components/SaleDialogs';

const base: Product = {
  id: 'p1', name: 'قميص أزرق', sku: 'SH', barcode: '100', price: 250, stock: 5, trackInventory: true, mainImage: null, category: null,
  removed: false, variants: [
    { id: 'm', name: 'M', sku: 'SH-M', barcode: '101', price: null, stock: 2, trackInventory: true },
    { id: 'l', name: 'L', sku: null, barcode: null, price: 280, stock: 3, trackInventory: true },
  ],
};
const other: Product = { ...base, id: 'p2', name: 'شنطة', sku: '101', barcode: null, variants: [] };
const products = new Map([[other.id, other], [base.id, base]]);

test('a size barcode wins over another product with the same SKU', () => {
  expect(findByCode(products.values(), ' ١٠١ ')?.variant?.id).toBe('m');
  expect(findByCode(products.values(), 'sh')).toMatchObject({ product: { id: 'p1' }, variant: null });
  expect(findByCode(products.values(), '')).toBeNull();
});

test('search ignores alef and ta marbuta spelling, in any word order', () => {
  expect(searchProducts(products.values(), 'ازرق قميص', null).map((row) => row.id)).toEqual(['p1']);
  expect(searchProducts(products.values(), 'شنطه', null).map((row) => row.id)).toEqual(['p2']);
});

test('the physical key says what a scanner sent', () => {
  expect(physicalKey({ code: 'KeyA', shiftKey: true })).toBe('A');
  expect(physicalKey({ code: 'Numpad7', shiftKey: false })).toBe('7');
  expect(physicalKey({ code: 'ShiftLeft', shiftKey: true })).toBe('');
});

test('an open cart follows price changes and notices a deleted size', () => {
  const lines = addToCart(addToCart([], base, base.variants[0]), base, base.variants[0]);
  expect(lines).toHaveLength(1);
  const cheaper = new Map([['p1', { ...base, price: 200 }]]);
  const rules = { taxRate: 0, pricesIncludeTax: false } as Parameters<typeof cartTotals>[2];
  expect(cartTotals(priceLines(lines, cheaper), { kind: 'PERCENT', value: 10 }, rules).total).toBe(360);
  expect(priceLines(lines, new Map([['p1', { ...base, variants: [] }]]))[0].missing).toBe(true);
});

test('receipt number and suggested cash', () => {
  expect(receiptNumber('K1', new Date(2026, 11, 7, 9, 5, 3))).toBe('K1-261207-090503');
  expect(likelyCash(686.91)).toEqual([690, 700, 800]);
});
