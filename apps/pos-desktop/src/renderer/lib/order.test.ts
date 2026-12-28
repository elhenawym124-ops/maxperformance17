import type { ModifierGroup, Product, Tab, TabLine } from '../../shared/contract';
import { addLine, choiceProblem, fromTab, groupsFor, mergeTab, newDraft, orderTotals, stockLeft, toSave, unsentCount } from './order';

const latte: Product = {
  id: 'latte', name: 'لاتيه', sku: null, barcode: null, price: 60, stock: 0, trackInventory: false, mainImage: null,
  category: { id: 'drinks', name: 'مشروبات' }, variants: [], removed: false,
};
const water: Product = { ...latte, id: 'water', name: 'مياه', price: 10, stock: 3, trackInventory: true, category: null };
const oat = { id: 'oat', name: 'شوفان', additionalPrice: 15 };
const plain = { variant: null, modifiers: [], notes: '', qty: 1 };
const milk: ModifierGroup = {
  id: 'milk', name: 'اللبن', selectionType: 'SINGLE', isRequired: true, minSelection: 1, maxSelection: 1, productIds: [], categoryIds: ['drinks'],
  options: [{ ...oat, isDefault: false }],
};

test('the same item twice is one line; other extras or notes make another', () => {
  let lines = addLine([], latte, plain);
  lines = addLine(lines, latte, plain);
  lines = addLine(lines, latte, { ...plain, modifiers: [oat] });
  lines = addLine(lines, latte, { ...plain, notes: 'سخن' });
  expect(lines.map((line) => [line.qty, line.price])).toEqual([[2, 60], [1, 75], [1, 60]]);
  expect(unsentCount(lines)).toBe(4);
});

test('extras show only with their products, and required ones are asked for', () => {
  expect(groupsFor([milk], latte)).toEqual([milk]);
  expect(groupsFor([milk], water)).toEqual([]);
  expect(groupsFor([{ ...milk, categoryIds: [] }], water)).toHaveLength(1);
  expect(choiceProblem([milk], new Set())).toContain('اللبن');
  expect(choiceProblem([milk], new Set(['oat']))).toBeNull();
  const many = { ...milk, selectionType: 'MULTIPLE' as const, isRequired: false, options: [{ ...oat, isDefault: false }, { ...oat, id: 'b', isDefault: false }] };
  expect(choiceProblem([many], new Set(['oat', 'b']))).toContain('1');
});

test('someone else changed the order: theirs is kept, and so is what was just added here', () => {
  const sent: TabLine = { ...addLine([], latte, plain)[0], priced: true, sentQty: 1 };
  const theirs: Tab = {
    id: 't', version: 5, orderNo: 'B1-1', tableName: 'ط', serviceType: 'DINE_IN', customerName: null, customerPhone: null, customerAddress: null,
    createdAt: '', total: 0, lines: [{ ...sent, qty: 3 }],
  };
  const mine = { ...fromTab({ ...theirs, version: 4, lines: [sent] }), dirty: true };
  mine.lines = addLine(mine.lines, water, plain);
  const merged = mergeTab(theirs, mine);
  expect(merged).toMatchObject({ version: 5, dirty: true });
  expect(merged.lines.map((line) => [line.name, line.qty])).toEqual([['لاتيه', 3], ['مياه', 1]]);
  expect(mergeTab(theirs, fromTab(theirs)).dirty).toBe(false);
});

test('service is for the hall only, and stock counts what is already on the order', () => {
  const rules = { taxRate: 14, pricesIncludeTax: false, serviceChargeRate: 12 };
  expect(orderTotals([{ price: 75, qty: 2 }], null, 'DINE_IN', rules)).toMatchObject({ serviceCharge: 18, total: 191.52 });
  expect(orderTotals([{ price: 75, qty: 2 }], null, 'TAKEAWAY', rules)).toMatchObject({ serviceCharge: 0, total: 171 });
  expect(stockLeft(addLine([], water, { ...plain, qty: 2 }), water, null)).toBe(1);
  expect(stockLeft([], latte, null)).toBeNull();
});

test('prices are not sent: the server has its own', () => {
  const draft = { ...newDraft('DINE_IN', 'ط'), lines: addLine([], latte, { ...plain, modifiers: [oat] }) };
  const [line] = toSave(draft, null).lines;
  expect(line).toMatchObject({ productId: 'latte', modifierIds: ['oat'], qty: 1 });
  expect(line).not.toHaveProperty('price');
  expect(line).not.toHaveProperty('sentQty');
});
