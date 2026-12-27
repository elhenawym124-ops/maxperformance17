import type {
  AuthUser, Bootstrap, CatalogPage, Company, Mode, PosSettings, Receipt, RecentSale, Register, Report, ReportQuery, ReturnRequest, ReviewSale, SaleDetail, SaleRequest, SaleResult, Shift, Tab, TabAnswer, TabSave,
} from '../shared/contract';
import { ApiError, request, toApiError } from './http';
import { device, pendingSale, session, useCompany } from './store';

type Json = Record<string, any>;
const POS = '/api/v1/pos';
const data = async <T = any>(...args: Parameters<typeof request>): Promise<T> => (await request<Json>(...args)).data as T;

/** The database sends amounts as text. */
const toSettings = (row: Json): PosSettings => ({
  taxRate: Number(row.taxRate),
  pricesIncludeTax: Boolean(row.pricesIncludeTax),
  allowNegativeStock: Boolean(row.allowNegativeStock),
  allowOfflineSales: Boolean(row.allowOfflineSales),
  cashierCanReturn: Boolean(row.cashierCanReturn),
  maxCashierDiscountPercent: Number(row.maxCashierDiscountPercent),
  serviceChargeRate: Number(row.serviceChargeRate ?? 0),
  tableNames: row.tableNames ?? [],
  treasuryAccountId: row.treasuryAccountId ?? null,
  receiptHeader: row.receiptHeader ?? null,
  receiptFooter: row.receiptFooter ?? null,
});
const amount = (value: unknown): number | null => (value == null ? null : Number(value));
const toShift = (row: Json): Shift => ({
  id: row.id,
  clientShiftId: row.clientShiftId,
  cashierId: row.cashierId,
  cashierName: row.cashierName,
  status: row.status,
  openedAt: row.openedAt,
  closedAt: row.closedAt,
  openingCash: Number(row.openingCash),
  expectedCash: amount(row.expectedCash),
  countedCash: amount(row.countedCash),
  difference: amount(row.difference),
  totals: row.totals ?? row.live ?? null,
});
const toUser = (row: Json): AuthUser => ({
  id: String(row.id),
  name: row.name || [row.firstName, row.lastName].filter(Boolean).join(' ') || row.email || '',
  email: row.email ?? '',
  companyId: String(row.companyId ?? ''),
});

export const registerId = (): string => {
  const id = device.get().registerId;
  if (!id) throw new ApiError('اختار الكاشير الأول', 400);
  return id;
};

function checkedServerUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ApiError('عنوان السيرفر غير صحيح', 400);
  }
  // The password must never cross a network in the clear.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new ApiError('لازم اتصال آمن (https) بالسيرفر', 400);
  }
  return url.origin;
}

export async function login(input: { email: string; password: string; serverUrl: string }): Promise<AuthUser> {
  const serverUrl = checkedServerUrl(input.serverUrl);
  const answer = await request<Json>('POST', '/api/v1/auth/login', {
    serverUrl, token: null, body: { email: input.email.trim(), password: input.password },
  });
  const body = answer.token ? answer : answer.data ?? {};
  if (!body.token || !body.user) throw new ApiError('بيانات الدخول غير صحيحة', 401);
  const user = toUser(body.user);
  useCompany(user.companyId);
  session.start(body.token, body.refreshToken ?? null, user, serverUrl);
  return user;
}

export async function companies(): Promise<Company[]> {
  const rows: Json[] = (await data('GET', '/api/v1/auth/companies'))?.companies ?? [];
  return rows.filter((row) => row.isActive !== false).map((row) => ({ id: String(row.id), name: String(row.name ?? '') }));
}

export async function switchCompany(id: string): Promise<AuthUser> {
  const next = await data('POST', `/api/v1/auth/switch-company/${encodeURIComponent(id)}`);
  const current = session.user;
  if (!next?.token || !current) throw new ApiError('تعذر فتح الشركة دي', 400);
  const user = { ...current, companyId: id };
  useCompany(id);
  session.start(next.token, next.refreshToken ?? null, user, session.serverUrl);
  return user;
}

export async function bootstrap(): Promise<Bootstrap> {
  const row = await data('GET', `${POS}/bootstrap`, { query: { registerId: device.get().registerId ?? undefined } });
  const modifierGroups = (row.modifierGroups as Json[]).map((group) => ({
    ...group, options: (group.options as Json[]).map((option) => ({ ...option, additionalPrice: Number(option.additionalPrice) })),
  }));
  return { ...row, modifierGroups, settings: toSettings(row.settings) };
}

export const catalog = (query: { cursor?: string; since?: string }): Promise<CatalogPage> =>
  data('GET', `${POS}/catalog`, { query });

export const createRegister = (input: { name: string; code: string; mode: Mode }): Promise<Register> =>
  data('POST', `${POS}/registers`, { body: { name: input.name, code: input.code, mode: input.mode } });

export const tabs = (): Promise<Tab[]> => data('GET', `${POS}/tabs`);

export const saveTab = async (id: string, tab: TabSave): Promise<TabAnswer> =>
  data('PUT', `${POS}/tabs/${encodeURIComponent(id)}`, { body: { ...tab, registerId: registerId() } });

export const voidLine = (id: string, body: unknown): Promise<TabAnswer> =>
  data('POST', `${POS}/tabs/${encodeURIComponent(id)}/void`, { body });

export const saveSettings = async (patch: Partial<PosSettings>): Promise<PosSettings> =>
  toSettings(await data('PUT', `${POS}/settings`, { body: patch }));

export async function currentShift(): Promise<Shift | null> {
  const row = await data('GET', `${POS}/shifts/current`, { query: { registerId: registerId() } });
  return row ? toShift(row) : null;
}

export const openShift = async (input: { clientShiftId: string; openingCash: number }): Promise<Shift> =>
  toShift(await data('POST', `${POS}/shifts`, { body: { ...input, registerId: registerId() } }));

/** One opened offline names its own register: this machine may have been given another since. */
export const sendOpenShift = async (body: unknown): Promise<Shift> => toShift(await data('POST', `${POS}/shifts`, { body }));

/** The cheapest question that only our server can answer. */
export const probe = (): Promise<unknown> => request('GET', '/api/v1/auth/companies', { timeout: 5_000 });

export async function moveCash(shiftId: string, body: unknown): Promise<null> {
  await data('POST', `${POS}/shifts/${encodeURIComponent(shiftId)}/cash-movements`, { body });
  return null;
}

export const closeShift = async (shiftId: string, body: unknown): Promise<Shift> =>
  toShift(await data('POST', `${POS}/shifts/${encodeURIComponent(shiftId)}/close`, { body }));

/** The order as it was worked on offline, sent as differences. */
export const syncTab = (id: string, body: unknown): Promise<{ tab: Tab | null; merged: boolean }> =>
  data('POST', `${POS}/tabs/${encodeURIComponent(id)}/sync`, { body });

export async function findSale(receiptNumber: string): Promise<SaleDetail> {
  const row: Json = await data('GET', `${POS}/sales/receipt/${encodeURIComponent(receiptNumber.trim())}`);
  const returned = new Map<string, number>();
  for (const item of (row.returns as Json[]).flatMap((entry) => entry.items as Json[])) {
    returned.set(item.orderItemId, (returned.get(item.orderItemId) ?? 0) + item.quantity);
  }
  return {
    id: row.id,
    receiptNumber: row.receiptNumber,
    orderNo: row.orderNo ?? null,
    soldAt: row.soldAt,
    subtotal: Number(row.subtotal),
    total: Number(row.total),
    payments: (row.payments as Json[]).map((payment) => ({ method: payment.method, amount: Number(payment.amount) })),
    items: (row.order.orderItems as Json[]).map((item) => ({
      id: item.id, name: item.productName ?? '', price: Number(item.price), qty: item.quantity, returned: returned.get(item.id) ?? 0,
    })),
  };
}

export const recentSales = (): Promise<RecentSale[]> => data('GET', `${POS}/sales/recent`, { query: { registerId: registerId() } });

export async function createReturn(input: ReturnRequest): Promise<{ amount: number }> {
  const row: Json = await data('POST', `${POS}/returns`, { body: { ...input, registerId: registerId() } });
  return { amount: Number(row.amount) };
}

export async function report(query: ReportQuery): Promise<Report> {
  const row: Json = await data('GET', `${POS}/report`, { query: { ...query }, timeout: 30_000 });
  return { ...row, shifts: (row.shifts as Json[]).map((shift) => ({ ...toShift(shift), register: shift.register?.name ?? '' })) } as Report;
}

export async function salesToReview(): Promise<ReviewSale[]> {
  const rows: Json[] = await data('GET', `${POS}/sales/review`);
  return rows.map((row) => ({
    id: row.id, receiptNumber: row.receiptNumber, total: Number(row.total), soldAt: row.soldAt, reasons: row.reviewReasons,
  }));
}

export async function markReviewed(id: string): Promise<null> {
  await data('POST', `${POS}/sales/${encodeURIComponent(id)}/reviewed`);
  return null;
}

/** One try, short enough for a customer to wait through. */
export async function sendSale(sale: SaleRequest): Promise<SaleResult> {
  const { sale: row } = await data<Json>('POST', `${POS}/orders`, { body: sale, timeout: 8_000 });
  return { receiptNumber: row.receiptNumber, soldAt: row.soldAt, orderNo: row.orderNo ?? null, kitchenTicket: row.kitchenTicket ?? null };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const RETRY_DELAYS_MS = [700, 2000];

/**
 * Written to disk before it is sent and kept until the server gives a definite answer, so a
 * lost connection or a power cut never leaves anyone guessing. The id makes repeats harmless.
 */
export async function sell(sale: SaleRequest, receipt: Receipt, delays = RETRY_DELAYS_MS): Promise<SaleResult> {
  const waiting = pendingSale.get();
  // A repeat of a sale that was already in doubt stays in doubt until the server answers.
  let uncertain = waiting?.request.clientSaleId === sale.clientSaleId;
  if (waiting && !uncertain) throw new ApiError('فيه بيعة لسه ما اتأكدتش، خلصها الأول', 409);
  if (!waiting) pendingSale.set({ companyId: session.user?.companyId ?? '', request: sale, receipt });
  for (let attempt = 0; ; attempt += 1) {
    try {
      const result = await sendSale(sale);
      pendingSale.set(null);
      return result;
    } catch (err) {
      const error = toApiError(err);
      uncertain ||= error.uncertain;
      const answered = error.status > 0 && !error.uncertain && error.status !== 401;
      if (answered || (!uncertain && attempt >= delays.length)) {
        pendingSale.set(null);
        throw new ApiError(error.message, error.status, error.code, false, error.details);
      }
      if (attempt >= delays.length || error.status === 401) {
        if (!uncertain) pendingSale.set(null);
        throw new ApiError(error.message, error.status, error.code, uncertain);
      }
      await wait(delays[attempt]);
    }
  }
}
