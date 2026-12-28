/**
 * The cashier's desk: every action goes to the server when it can, and onto this machine's
 * queue when it cannot. The screens call these and never need to know which one happened.
 */
import type {
  Bootstrap, CatalogPage, KitchenTicket, Product, Receipt, ReturnRequest, SaleRequest, SaleResult, Shift, SyncStatus, Tab, TabAnswer, TabSave,
} from '../shared/contract';
import { money } from '../shared/money';
import * as api from './api';
import {
  allowed, companyId, context, desk, either, enqueue, announce, heldShift, heldTab, initState, isCut, keepShift, keepTab, me, nextOrderNo, now, own,
  saveCatalog, saveSnapshot, serverVersion,
} from './deskState';
import { flush } from './deskSync';
import { ApiError, toApiError } from './http';
import { addCash, addRefund, addSale, buildTicket, cartTicketLines, closeLocal, noTotals, payLocal, saveLocal, voidLocal } from './local';
import * as outbox from './outbox';
import { device, pendingSale, session } from './store';

export { setReachable, status } from './deskState';
export { flush, syncNow, tick } from './deskSync';
export const initDesk = (listener: (status: SyncStatus) => void): void => initState(listener, () => void flush());

/* ---- What the screens show ---- */

export async function bootstrap(): Promise<Bootstrap> {
  try {
    const boot = await api.bootstrap();
    own().boot = boot;
    saveSnapshot();
    return boot;
  } catch (err) {
    const { boot } = own();
    if (!isCut(toApiError(err)) || !boot?.settings.allowOfflineSales) throw err;
    const register = boot.registers.find((row) => row.id === device.get().registerId) ?? null;
    return { ...boot, register, mode: register && boot.modes.includes(register.mode) ? register.mode : boot.modes[0] };
  }
}

/** Stock less what was sold here and has not arrived there. */
function lessQueued(rows: Product[]): Product[] {
  const sold = new Map<string, number>();
  const add = (key: string, qty: number) => sold.set(key, (sold.get(key) ?? 0) + qty);
  for (const op of outbox.waiting(companyId())) {
    if (op.kind !== 'sale') continue;
    for (const line of op.request.cart) {
      add(line.productId, line.qty);
      if (line.variantId) add(line.variantId, line.qty);
    }
  }
  if (!sold.size) return rows;
  return rows.map((product) => (sold.has(product.id) ? {
    ...product,
    stock: product.stock - (sold.get(product.id) ?? 0),
    variants: product.variants.map((variant) => ({ ...variant, stock: variant.stock - (sold.get(variant.id) ?? 0) })),
  } : product));
}

export async function catalog(query: { cursor?: string; since?: string }): Promise<CatalogPage> {
  try {
    const page = await api.catalog(query);
    own();
    if (!query.cursor) desk.loading = query.since ? new Map(desk.products) : new Map();
    for (const product of page.products) {
      if (product.removed) desk.loading?.delete(product.id);
      else desk.loading?.set(product.id, product);
    }
    if (!query.cursor) desk.catalogTime = page.serverTime;
    if (!page.nextCursor && desk.loading) {
      desk.products = desk.loading;
      desk.loading = null;
      // A refresh with nothing in it is not worth writing thousands of products.
      if (page.products.length || !query.since) saveCatalog();
    }
    return { ...page, products: lessQueued(page.products) };
  } catch (err) {
    own();
    if (!isCut(toApiError(err)) || !allowed() || !desk.catalogTime) throw err;
    return { products: lessQueued([...desk.products.values()]), nextCursor: null, serverTime: desk.catalogTime };
  }
}

/* ---- Shift ---- */

export const currentShift = (): Promise<Shift | null> => either(
  async () => {
    const shift = await api.currentShift();
    keepShift(shift);
    return shift;
  },
  heldShift,
);

export const openShift = (input: { clientShiftId: string; openingCash: number }): Promise<Shift> => either(
  async () => {
    const shift = await api.openShift(input);
    keepShift({ ...shift, totals: shift.totals ?? noTotals() });
    return shift;
  },
  () => {
    const open = heldShift();
    if (open) return open;
    const shift: Shift = {
      id: input.clientShiftId, clientShiftId: input.clientShiftId, cashierId: session.user?.id ?? '', cashierName: session.user?.name ?? '',
      status: 'OPEN', openedAt: now(), closedAt: null, openingCash: input.openingCash, expectedCash: null, countedCash: null, difference: null, totals: noTotals(),
    };
    enqueue({ kind: 'openShift', body: { ...input, ...me(), registerId: api.registerId(), openedOffline: true, openedAt: shift.openedAt } }, 'فتح وردية');
    keepShift(shift);
    return shift;
  },
);

export async function moveCash(shiftId: string, input: { clientMovementId: string; type: 'IN' | 'OUT'; amount: number; reason: string }): Promise<null> {
  await either(
    () => api.moveCash(shiftId, input),
    () => {
      enqueue({ kind: 'moveCash', shiftId, body: { ...input, ...me(), offline: true, happenedAt: now() } }, `${input.reason} ${money(input.amount)}`);
      return null;
    },
  );
  const shift = heldShift();
  if (shift) keepShift(addCash(shift, input.type, input.amount));
  return null;
}

export const closeShift = (shiftId: string, input: { countedCash: number; notes: string }): Promise<Shift> => either(
  async () => {
    const shift = await api.closeShift(shiftId, input);
    keepShift(null);
    return shift;
  },
  () => {
    const shift = heldShift();
    if (!shift) throw new ApiError('الوردية غير موجودة', 404, 'SHIFT_NOT_FOUND');
    const closed = closeLocal(shift, input.countedCash, now());
    enqueue({ kind: 'closeShift', shiftId: shift.clientShiftId, body: { ...input, ...me(), closedOffline: true, closedAt: closed.closedAt } }, 'قفل وردية');
    keepShift(null);
    return closed;
  },
);

/* ---- Restaurant orders ---- */

export const tabs = (): Promise<Tab[]> => either(
  async () => {
    const rows = await api.tabs();
    own().tabs = rows;
    saveSnapshot();
    return rows;
  },
  () => own().tabs,
);

/** Joins the change still waiting for this order, or starts one. */
function enqueueTab(base: Tab | null, target: Tab, options: { id: string; doubtful: boolean; voided?: { lineId: string; reason: string } }): void {
  const voids = options.voided ? [options.voided] : [];
  const waiting = options.doubtful ? null : outbox.openChange(companyId(), target.id);
  if (waiting) {
    outbox.update(waiting.id, { target, voids: [...waiting.voids, ...voids] });
    announce();
    return;
  }
  enqueue(
    { kind: 'tab', tabId: target.id, base, target, voids, ...me() },
    [target.tableName, target.orderNo].filter(Boolean).join(' '),
    { id: options.id, attempted: options.doubtful },
  );
}

export function saveTab(id: string, input: TabSave): Promise<TabAnswer> {
  const opId = crypto.randomUUID();
  return either(
    async () => {
      const answer = await api.saveTab(id, { ...input, version: serverVersion(id, input.version), opId });
      keepTab(answer.tab);
      return answer;
    },
    (doubtful) => {
      const base = heldTab(id);
      const answer = saveLocal(id, base, own().tabs, input, context());
      enqueueTab(base, answer.tab, { id: opId, doubtful });
      keepTab(answer.tab);
      return answer;
    },
  );
}

export function voidLine(id: string, input: { version: number; lineId: string; quantity: number; reason: string; ticketId: string }): Promise<TabAnswer> {
  const opId = crypto.randomUUID();
  return either(
    async () => {
      const answer = await api.voidLine(id, { ...input, version: serverVersion(id, input.version), opId });
      keepTab(answer.tab);
      return answer;
    },
    (doubtful) => {
      const { boot } = own();
      const base = heldTab(id);
      if (!base) throw new ApiError('الطلب غير موجود', 404, 'TAB_NOT_FOUND');
      if (!boot?.canManage && !boot?.settings.cashierCanReturn) {
        throw new ApiError('إلغاء صنف اتبعت للمطبخ محتاج صلاحية مدير', 403, 'VOID_NOT_ALLOWED');
      }
      const answer = voidLocal(base, input, context());
      enqueueTab(base, answer.tab, { id: opId, doubtful, voided: { lineId: input.lineId, reason: input.reason } });
      keepTab(answer.tab);
      return answer;
    },
  );
}

/* ---- Selling ---- */

function sellLocal(sale: SaleRequest, receipt: Receipt, cashierId: string): SaleResult {
  const { settings, by } = context();
  const order = sale.tab ? heldTab(sale.tab.id) : null;
  let orderNo: string | null = null;
  let kitchenTicket: KitchenTicket | null = null;
  if (receipt.serviceType) {
    const paid = order && sale.tab ? payLocal(order, sale.tab.lines, context()) : null;
    orderNo = order?.orderNo ?? receipt.orderNo ?? nextOrderNo();
    const lines = paid ? paid.unsent : sale.tab ? [] : cartTicketLines(sale, context());
    if (lines.length) {
      kitchenTicket = buildTicket('NEW', sale.clientSaleId, {
        orderNo, tableName: receipt.tableName ?? null, serviceType: receipt.serviceType, customerName: receipt.customer?.name ?? null,
      }, { ...context(), by }, lines);
    }
    if (paid) keepTab(paid.left);
  }
  const request: SaleRequest = {
    ...sale,
    cashierId,
    soldOffline: true,
    soldAt: receipt.soldAt,
    taxRate: receipt.taxRate,
    pricesIncludeTax: receipt.pricesIncludeTax,
    serviceChargeRate: settings.serviceChargeRate,
    orderNo,
    tableName: receipt.serviceType === 'DINE_IN' ? receipt.tableName ?? null : null,
    ...(receipt.serviceType && { serviceType: receipt.serviceType }),
  };
  enqueue({ kind: 'sale', request }, `${sale.receiptNumber} · ${money(sale.total)}`, { id: sale.clientSaleId });
  return { receiptNumber: sale.receiptNumber, soldAt: receipt.soldAt, orderNo, kitchenTicket };
}

export async function sell(sale: SaleRequest, receipt: Receipt): Promise<SaleResult> {
  // Without offline selling an unanswered sale stays in doubt on screen until the server answers.
  if (!allowed()) return api.sell(sale, receipt);
  const { cashierId } = me();
  // On disk before it leaves: if the power goes now, the program asks about this very sale
  // when it opens, instead of letting the same cart be sold again under another id.
  pendingSale.set({ companyId: companyId(), request: sale, receipt });
  const result = await either(
    async () => {
      const done = await api.sendSale({ ...sale, ...(sale.tab && { tab: { ...sale.tab, version: serverVersion(sale.tab.id, sale.tab.version) } }) });
      const order = sale.tab ? heldTab(sale.tab.id) : null;
      if (order && sale.tab) keepTab(payLocal(order, sale.tab.lines, context()).left);
      return done;
    },
    () => sellLocal(sale, receipt, cashierId),
  ).catch((err: ApiError) => {
    // Signed out by the server in the middle of a sale: the customer still paid.
    if (err.status !== 401) throw err;
    return sellLocal(sale, receipt, cashierId);
  }).finally(() => pendingSale.set(null));
  const shift = heldShift();
  if (shift) keepShift(addSale(shift, sale));
  return result;
}

/** Checked against what was sold, so it waits until everything sold here has arrived. */
export async function createReturn(input: ReturnRequest): Promise<{ amount: number }> {
  if (outbox.waiting(companyId()).length) await flush();
  if (outbox.waiting(companyId()).length) throw new ApiError('المرتجع محتاج نت: فيه بيعات لسه ما اترفعتش', 0, 'OFFLINE');
  const result = await api.createReturn(input);
  const shift = heldShift();
  if (shift) keepShift(addRefund(shift, input.method, result.amount));
  return result;
}

/** Signing in needs the server, so signing out without it would lock the shop out. */
export function logout(): null {
  if (!desk.online) throw new ApiError('مفيش نت: لو خرجت مش هتقدر تدخل تاني غير لما يرجع', 0);
  session.end();
  return null;
}
