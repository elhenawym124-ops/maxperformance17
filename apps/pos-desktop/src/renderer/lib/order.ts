import type { Modifier, ModifierGroup, Product, ServiceType, Tab, TabDetails, TabLine, TabSave, Variant } from '../../shared/contract';
import { computeTotals, type Totals } from '../../shared/money';
import { discountAmount, priceOf, stockOf, type Discount } from './cart';

/** The order on screen: what the server has, plus what was changed since. */
export interface Draft extends TabDetails {
  id: string;
  /** 0 = the server has never seen it. */
  version: number;
  orderNo: string | null;
  lines: TabLine[];
  dirty: boolean;
  discount: Discount;
  /** A send to the kitchen whose answer has not come yet. */
  ticketId: string | null;
}

export const newDraft = (serviceType: ServiceType, tableName: string | null = null): Draft => ({
  id: crypto.randomUUID(), version: 0, orderNo: null, serviceType, tableName, customerName: null, customerPhone: null, customerAddress: null,
  lines: [], dirty: false, discount: null, ticketId: null,
});

export const fromTab = (tab: Tab): Draft => ({
  id: tab.id, version: tab.version, orderNo: tab.orderNo, serviceType: tab.serviceType, tableName: tab.tableName,
  customerName: tab.customerName, customerPhone: tab.customerPhone, customerAddress: tab.customerAddress, lines: tab.lines,
  // Written by the web page: the server has to check its prices before anything is paid.
  dirty: tab.lines.some((line) => !line.priced), discount: null, ticketId: null,
});

/** The server's order, keeping what was added here and it has not seen. */
export function mergeTab(tab: Tab, local: Draft): Draft {
  const added = local.lines.filter((line) => line.sentQty === 0 && !line.priced && !tab.lines.some((row) => row.lineId === line.lineId));
  const next = fromTab(tab);
  return { ...next, discount: local.discount, lines: [...tab.lines, ...added], dirty: next.dirty || added.length > 0 };
}

export const toSave = (draft: Draft, ticketId: string | null): TabSave => ({
  version: draft.version,
  tableName: draft.tableName,
  serviceType: draft.serviceType,
  customerName: draft.customerName,
  customerPhone: draft.customerPhone,
  customerAddress: draft.customerAddress,
  lines: draft.lines.map(({ lineId, productId, variantId, name, qty, modifiers, notes }) => ({
    lineId, productId, variantId, name, qty, notes, modifierIds: modifiers.map((row) => row.id),
  })),
  ...(ticketId && { ticketId }),
});

export interface Choice {
  variant: Variant | null;
  modifiers: Modifier[];
  notes: string;
  qty: number;
}

export function addLine(lines: TabLine[], product: Product, choice: Choice): TabLine[] {
  const { variant, modifiers, notes, qty } = choice;
  const price = Math.round((priceOf(product, variant) + modifiers.reduce((sum, row) => sum + row.additionalPrice, 0)) * 100) / 100;
  const key = (line: Pick<TabLine, 'productId' | 'variantId' | 'modifiers' | 'notes' | 'price'>) =>
    JSON.stringify([line.productId, line.variantId, line.modifiers.map((row) => row.id).sort(), line.notes, line.price]);
  const line: TabLine = {
    lineId: crypto.randomUUID(), productId: product.id, variantId: variant?.id ?? null,
    name: variant ? `${product.name} - ${variant.name}` : product.name,
    price, qty, sentQty: 0, modifiers, notes, categoryId: product.category?.id ?? null, priced: false,
  };
  const same = lines.find((row) => key(row) === key(line));
  return same ? lines.map((row) => (row === same ? { ...row, qty: row.qty + qty } : row)) : [...lines, line];
}

export const groupsFor = (groups: ModifierGroup[], product: Product): ModifierGroup[] =>
  groups.filter((group) => group.options.length > 0 && (
    (!group.productIds.length && !group.categoryIds.length)
    || group.productIds.includes(product.id)
    || (product.category !== null && group.categoryIds.includes(product.category.id))));

/** Why these extras cannot be ordered, or null. */
export function choiceProblem(groups: ModifierGroup[], chosen: Set<string>): string | null {
  for (const group of groups) {
    const count = group.options.filter((option) => chosen.has(option.id)).length;
    const least = group.isRequired ? Math.max(1, group.minSelection) : 0;
    if (count < least) return `اختار ${group.name}`;
    if (group.selectionType === 'MULTIPLE' && group.maxSelection > 0 && count > group.maxSelection) return `${group.name}: ${group.maxSelection} بالكتير`;
  }
  return null;
}

/** How many more of this can be ordered. null = not counted. */
export function stockLeft(lines: TabLine[], product: Product, variant: Variant | null): number | null {
  const stock = stockOf(product, variant);
  if (stock === null) return null;
  return stock - lines.filter((line) => line.productId === product.id && (!variant?.trackInventory || line.variantId === variant.id))
    .reduce((sum, line) => sum + line.qty, 0);
}

export const unsentCount = (lines: TabLine[]): number => lines.reduce((sum, line) => sum + line.qty - line.sentQty, 0);

export const orderTotals = (
  lines: { price: number; qty: number }[], discount: Discount, serviceType: ServiceType,
  settings: { taxRate: number; pricesIncludeTax: boolean; serviceChargeRate: number },
): Totals => computeTotals(lines, discountAmount(lines, discount), {
  ...settings, serviceChargeRate: serviceType === 'DINE_IN' ? settings.serviceChargeRate : 0,
});
