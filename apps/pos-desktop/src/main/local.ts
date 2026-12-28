/** What the server would have done, worked out on this machine. No files, no network. */
import type {
  Bootstrap, KitchenTicket, Product, SaleRequest, Shift, ShiftTotals, Tab, TabAnswer, TabLine, TabSave,
} from '../shared/contract';
import { computeTotals, toCents } from '../shared/money';
import { ApiError } from './http';

export interface LocalContext {
  settings: Bootstrap['settings'];
  groups: Bootstrap['modifierGroups'];
  products: Map<string, Product>;
  /** Asked only when a number is needed. */
  orderNo: () => string;
  by: string;
  now: string;
}

const ticketLine = (line: TabLine, qty: number) => ({
  name: line.name, qty, modifiers: line.modifiers.map((row) => row.name), notes: line.notes, categoryId: line.categoryId,
});

function ticket(kind: KitchenTicket['kind'], id: string, tab: Pick<Tab, 'orderNo' | 'tableName' | 'serviceType' | 'customerName'>,
  context: LocalContext, lines: KitchenTicket['lines']): KitchenTicket {
  const { orderNo, tableName, serviceType, customerName } = tab;
  return { id, kind, orderNo, tableName, serviceType, customerName, by: context.by, at: context.now, lines };
}

const totalOf = (lines: TabLine[], tab: Pick<Tab, 'serviceType'>, { settings }: LocalContext): number =>
  computeTotals(lines, 0, { ...settings, serviceChargeRate: tab.serviceType === 'DINE_IN' ? settings.serviceChargeRate : 0 }).total;

/** Same rules as saveTab on the server: known lines keep their price, sent ones cannot shrink. */
export function saveLocal(id: string, tab: Tab | null, others: Tab[], save: TabSave, context: LocalContext): TabAnswer {
  const { serviceType } = save;
  if (serviceType === 'DINE_IN' && others.some((row) => row.id !== id && row.serviceType === 'DINE_IN' && row.tableName === save.tableName)
    && tab?.tableName !== save.tableName) {
    throw new ApiError(`${save.tableName} عليها طلب مفتوح`, 409, 'TABLE_BUSY');
  }
  const known = new Map((tab?.lines ?? []).map((line) => [line.lineId, line]));
  const lines = save.lines.map((line): TabLine => {
    const before = known.get(line.lineId);
    known.delete(line.lineId);
    if (before) {
      if (line.qty < before.sentQty) throw new ApiError(`${before.name} اتبعت للمطبخ، إلغاؤه بسبب`, 409, 'ITEM_SENT');
      return { ...before, qty: line.qty, notes: before.sentQty ? before.notes : line.notes };
    }
    const product = context.products.get(line.productId);
    if (!product) throw new ApiError(`المنتج ${line.name} غير موجود أو تم حذفه`, 400, 'PRODUCT_NOT_FOUND');
    const variant = product.variants.find((row) => row.id === line.variantId) ?? null;
    const modifiers = context.groups.flatMap((group) => group.options).filter((option) => line.modifierIds.includes(option.id))
      .map(({ id: optionId, name, additionalPrice }) => ({ id: optionId, name, additionalPrice }));
    const cents = toCents(variant?.price ?? product.price) + modifiers.reduce((sum, row) => sum + toCents(row.additionalPrice), 0);
    return {
      lineId: line.lineId, productId: product.id, variantId: variant?.id ?? null, name: variant ? `${product.name} - ${variant.name}` : product.name,
      price: cents / 100, qty: line.qty, sentQty: 0, modifiers, notes: line.notes, categoryId: product.category?.id ?? null, priced: true,
    };
  });
  const lost = [...known.values()].find((line) => line.sentQty > 0);
  if (lost) throw new ApiError(`${lost.name} اتبعت للمطبخ، إلغاؤه بسبب`, 409, 'ITEM_SENT');

  const next: Tab = {
    // 1 is what the server gives an order when it first arrives.
    id, version: tab?.version ?? 1, orderNo: tab?.orderNo ?? context.orderNo(), createdAt: tab?.createdAt ?? context.now, serviceType,
    tableName: serviceType === 'DINE_IN' ? save.tableName : serviceType === 'DELIVERY' ? 'دليفري' : 'تيك أواي',
    customerName: save.customerName, customerPhone: save.customerPhone, customerAddress: save.customerAddress, lines, total: 0,
  };
  const fresh = lines.filter((line) => line.qty > line.sentQty);
  const sent = save.ticketId && fresh.length
    ? ticket('NEW', save.ticketId, next, context, fresh.map((line) => ticketLine(line, line.qty - line.sentQty))) : null;
  if (sent) next.lines = lines.map((line) => ({ ...line, sentQty: line.qty }));
  next.total = totalOf(next.lines, next, context);
  return { tab: next, ticket: sent };
}

export function voidLocal(tab: Tab, input: { lineId: string; quantity: number; reason: string; ticketId: string }, context: LocalContext): TabAnswer {
  const line = tab.lines.find((row) => row.lineId === input.lineId);
  if (!line || input.quantity < 1 || input.quantity > line.sentQty) throw new ApiError('كمية الإلغاء غير صحيحة', 400, 'INVALID_QUANTITY');
  const lines = tab.lines
    .map((row) => (row === line ? { ...row, qty: row.qty - input.quantity, sentQty: row.sentQty - input.quantity } : row))
    .filter((row) => row.qty > 0);
  return {
    tab: { ...tab, lines, total: totalOf(lines, tab, context) },
    ticket: ticket('VOID', input.ticketId, tab, context, [{ ...ticketLine(line, input.quantity), notes: input.reason }]),
  };
}

/** Takes the paid part off an order; what the kitchen never got goes on a ticket. */
export function payLocal(tab: Tab, paid: { lineId: string; qty: number }[], context: LocalContext): { left: Tab; unsent: KitchenTicket['lines'] } {
  const unsent: KitchenTicket['lines'] = [];
  const lines = tab.lines.flatMap((line) => {
    const qty = Math.min(paid.find((row) => row.lineId === line.lineId)?.qty ?? 0, line.qty);
    const fresh = Math.max(0, qty - line.sentQty);
    if (fresh) unsent.push(ticketLine(line, fresh));
    return line.qty > qty ? [{ ...line, qty: line.qty - qty, sentQty: Math.max(0, line.sentQty - qty) }] : [];
  });
  return { left: { ...tab, lines, total: totalOf(lines, tab, context) }, unsent };
}

/** A sale that was never an open order: everything on it is for the kitchen. */
export const cartTicketLines = (request: SaleRequest, context: LocalContext): KitchenTicket['lines'] => request.cart.map((line) => ({
  name: line.name, qty: line.qty, notes: line.itemNotes ?? '',
  modifiers: context.groups.flatMap((group) => group.options).filter((option) => line.selectedModifiers?.some((row) => row.id === option.id)).map((option) => option.name),
  categoryId: context.products.get(line.productId)?.category?.id ?? null,
}));

export const buildTicket = ticket;

export interface TabChange {
  line: TabLine;
  qty: number;
  sent: number;
}

/** From one state of an order to another, as "how many more, how many fewer". */
export function difference(base: Tab | null, target: Tab): TabChange[] {
  const before = new Map((base?.lines ?? []).map((line) => [line.lineId, line]));
  const changes = target.lines.map((line) => {
    const was = before.get(line.lineId);
    before.delete(line.lineId);
    return { line, qty: line.qty - (was?.qty ?? 0), sent: line.sentQty - (was?.sentQty ?? 0) };
  });
  for (const line of before.values()) changes.push({ line, qty: -line.qty, sent: -line.sentQty });
  return changes.filter((change) => change.qty !== 0 || change.sent !== 0);
}

export const sameContent = (a: Tab, b: Tab): boolean =>
  a.tableName === b.tableName && a.serviceType === b.serviceType && a.lines.length === b.lines.length && difference(a, b).length === 0;

export const noTotals = (): ShiftTotals => ({ salesCount: 0, salesTotal: 0, discountTotal: 0, payments: {}, refunds: {}, cashIn: 0, cashOut: 0 });

const plus = (a: number | undefined, b: number) => (toCents(a ?? 0) + toCents(b)) / 100;

export function addSale(shift: Shift, sale: SaleRequest): Shift {
  const totals = shift.totals ?? noTotals();
  const payments = { ...totals.payments };
  for (const { method, amount } of sale.payments) payments[method] = plus(payments[method], amount);
  return {
    ...shift,
    totals: {
      ...totals, payments, salesCount: totals.salesCount + 1, salesTotal: plus(totals.salesTotal, sale.total), discountTotal: plus(totals.discountTotal, sale.discount),
    },
  };
}

export function addRefund(shift: Shift, method: string, amount: number): Shift {
  const totals = shift.totals ?? noTotals();
  return { ...shift, totals: { ...totals, refunds: { ...totals.refunds, [method]: plus(totals.refunds[method], amount) } } };
}

export function addCash(shift: Shift, type: 'IN' | 'OUT', amount: number): Shift {
  const totals = shift.totals ?? noTotals();
  return { ...shift, totals: type === 'IN' ? { ...totals, cashIn: plus(totals.cashIn, amount) } : { ...totals, cashOut: plus(totals.cashOut, amount) } };
}

export function closeLocal(shift: Shift, countedCash: number, closedAt: string): Shift {
  const totals = shift.totals ?? noTotals();
  const expected = [shift.openingCash, totals.payments.CASH ?? 0, -(totals.refunds.CASH ?? 0), totals.cashIn, -totals.cashOut]
    .reduce((sum, value) => sum + toCents(value), 0);
  return { ...shift, status: 'CLOSED', closedAt, totals, countedCash, expectedCash: expected / 100, difference: (toCents(countedCash) - expected) / 100 };
}
