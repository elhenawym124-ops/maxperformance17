import { findByCode } from '../renderer/lib/catalog';
import type { Product } from './contract';
import { labelCode, labelItems, labelsHtml, sharedCodes, shopCode } from './labels';

const base: Product = {
  id: 'p1', name: 'قميص', sku: 'SHIRT-BLUE', barcode: null, price: 250, stock: 5, trackInventory: true, mainImage: null, category: null, removed: false,
  variants: [
    { id: 'm', name: 'M', sku: 'SHIRT-M', barcode: '6221033101234', price: null, stock: 2, trackInventory: true },
    { id: 'l', name: 'L', sku: 'SHIRT-BLUE', barcode: null, price: 280, stock: 3, trackInventory: false },
    { id: 'xl', name: 'XL', sku: null, barcode: null, price: null, stock: 1, trackInventory: true },
  ],
};
const plain = (id: string, sku: string | null): Product => ({ ...base, id, sku, variants: [] });
const products = [base, plain('long', 'SHIRT-COTTON-BLUE-XXL'), plain('short', '200'), plain('arabic', 'قميص-ازرق'), plain('ok', 'BAG-01'), plain('a', 'SAME-01'), plain('b', 'same-01')];
const items = labelItems(products);

test('a product with sizes gives a label for each size, at its own price', () => {
  expect(items.slice(0, 3).map(({ id, detail, price, stock }) => [id, detail, price, stock])).toEqual([['m', 'M', 250, 2], ['l', 'L', 280, null], ['xl', 'XL', 250, 1]]);
});

test('whatever is printed scans back to exactly that item', () => {
  const shared = sharedCodes(products);
  for (const size of ['38x25', '58x40'] as const) {
    for (const item of items) {
      const code = labelCode(item, shared, size);
      const found = findByCode(products, code);
      expect(found?.variant?.id ?? found?.product.id).toBe(item.id);
      expect(labelsHtml([{ ...item, code }], size)).toContain('<svg');
      expect(code.length).toBeGreaterThan(5);
    }
  }
});

test('their own code is kept when it can be', () => {
  const shared = sharedCodes(products);
  const code = (id: string, size: '38x25' | '58x40' = '38x25') => labelCode(items.find((item) => item.id === id)!, shared, size);
  expect(code('m')).toBe('6221033101234');
  expect(code('ok')).toBe('BAG-01');
  expect([code('l'), code('long'), code('short'), code('arabic'), code('a')]).toEqual(['l', 'long', 'short', 'arabic', 'a'].map(shopCode));
});

test('our codes do not meet, and never change', () => {
  const codes = new Set(Array.from({ length: 50_000 }, (_row, index) => shopCode(`cmy6kwju1000pju41r${index}`)));
  expect(codes.size).toBe(50_000);
  expect([...codes].every((code) => /^2\d{11}$/.test(code))).toBe(true);
  expect(shopCode('cmy6kwju1000pju41r4smp2e6')).toMatchInlineSnapshot(`"228812483374"`);
});

test('names are text, and the price can be left out', () => {
  const html = labelsHtml([{ name: '<b>x</b>', detail: null, code: '123456', price: null }], '38x25');
  expect(html).not.toContain('<b>x');
  expect(html).not.toContain('class="p"');
});
