// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Payment, Receipt, SaleRequest, TabSave } from '../shared/contract';

const { axiosRequest, folder } = vi.hoisted(() => ({ axiosRequest: vi.fn(), folder: { path: '' } }));
vi.mock('axios', () => ({ default: { request: axiosRequest } }));
vi.mock('electron', () => ({
  app: { getPath: () => folder.path, getVersion: () => '0' },
  safeStorage: { isEncryptionAvailable: () => false },
}));

import * as desk from './desk';
import { setReachableHandler } from './http';
import { device, initStore, pendingSale, session } from './store';

const latte = {
  id: 'latte', name: 'لاتيه', sku: null, barcode: null, price: 60, stock: 10, trackInventory: true, mainImage: null, category: { id: 'd', name: 'مشروبات' }, variants: [], removed: false,
};
const oat = { id: 'oat', name: 'شوفان', additionalPrice: '15', isDefault: false };
const settings = { taxRate: '0', serviceChargeRate: '0', maxCashierDiscountPercent: '100', allowOfflineSales: true, tableNames: [] as string[] };
let boot: Record<string, unknown>;
let arrived: { url: string; body: Record<string, any> }[];
/** up · down: nothing leaves · lost: it arrives, the answer does not. */
let line: 'up' | 'down' | 'lost';
let refuse: ((url: string) => { status: number; data: object } | null) | null;
let serverTabs: object[];

function server(url: string, body: Record<string, any>) {
  if (url.endsWith('/bootstrap')) return boot;
  if (url.endsWith('/catalog')) return { products: [latte], nextCursor: null, serverTime: '2026-12-27T10:00:00.000Z' };
  if (url.endsWith('/shifts/current')) return null;
  if (url.endsWith('/tabs')) return serverTabs;
  if (url.endsWith('/orders')) return { sale: { receiptNumber: body.receiptNumber, soldAt: 'server', orderNo: 'B1-9', kitchenTicket: null } };
  if (url.endsWith('/sync')) return { tab: { id: 't', version: 1 }, merged: false };
  if (/\/tabs\/\w+$/.test(url)) return { tab: { ...body, id: url.split('/').pop(), version: body.version + 1, createdAt: '', total: 0 }, ticket: null };
  if (url.endsWith('/shifts') || url.endsWith('/close')) return { id: 'srv', clientShiftId: 's', status: 'OPEN', openingCash: '0' };
  return {};
}
const wire = async ({ method, url, data = {} }: { method: string; url: string; data?: Record<string, any> }) => {
  if (line === 'down') throw { code: 'ENOTFOUND' };
  if (method !== 'GET') arrived.push({ url, body: data });
  if (line === 'lost') throw { code: 'ECONNRESET' };
  const refused = refuse?.(url);
  if (refused) throw { response: refused };
  return { data: { data: server(url, data) } };
};

const start = () => {
  initStore();
  desk.initDesk(() => {});
  setReachableHandler(desk.setReachable);
  session.start('t', 'r', { id: 'sara', name: 'سارة', email: 'e', companyId: 'c1' }, 'https://maxp.online');
};
const sent = () => arrived.map(({ url }) => url.replace(/.*\/pos\//, ''));
const cash = (amount: number): Payment[] => [{ method: 'CASH', amount }];
const sale = (id: string, over: Partial<SaleRequest> = {}): [SaleRequest, Receipt] => [
  { clientSaleId: id, registerId: 'r1', clientShiftId: 's', receiptNumber: `B1-${id}`, discount: 0, total: 60, payments: cash(60), cashReceived: null,
    cart: [{ productId: 'latte', variantId: null, name: 'لاتيه', qty: 1, price: 60 }], ...over },
  { soldAt: '2026-12-27T12:00:00.000Z', taxRate: 0, pricesIncludeTax: false } as Receipt,
];
const order = (lines: TabSave['lines'], over: Partial<TabSave> = {}): TabSave => ({
  version: 0, tableName: 'ط1', serviceType: 'DINE_IN', customerName: null, customerPhone: null, customerAddress: null, lines, ...over,
});
const item = (lineId: string, qty: number) => ({ lineId, productId: 'latte', variantId: null, name: 'لاتيه', qty, modifierIds: ['oat'], notes: '' });

beforeEach(async () => {
  folder.path = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-'));
  boot = {
    company: { id: 'c1', name: 'ك' }, settings, canManage: false, treasuryAccounts: [], mode: 'CAFE', modes: ['CAFE', 'RETAIL'], register: null,
    registers: [{ id: 'r1', name: 'بار', code: 'B1', mode: 'CAFE' }], modifierGroups: [{ id: 'g', name: 'لبن', productIds: [], categoryIds: [], options: [oat] }],
  };
  arrived = [];
  line = 'up';
  refuse = null;
  serverTabs = [];
  axiosRequest.mockReset().mockImplementation(wire);
  start();
  device.set({ registerId: 'r1' });
  await desk.bootstrap();
  await desk.catalog({});
});
afterEach(() => fs.rmSync(folder.path, { recursive: true, force: true }));

test('a whole day without a line, a restart in the middle, then everything in order', async () => {
  line = 'down';
  const shift = await desk.openShift({ clientShiftId: 's', openingCash: 100 });
  expect(shift).toMatchObject({ status: 'OPEN', cashierName: 'سارة' });
  await desk.sell(...sale('one'));
  start(); // the program was closed and opened again
  expect(await desk.bootstrap()).toMatchObject({ mode: 'CAFE', register: { id: 'r1' } });
  expect((await desk.currentShift())?.totals).toMatchObject({ salesCount: 1, payments: { CASH: 60 } });
  expect((await desk.catalog({})).products[0].stock).toBe(9);
  await desk.moveCash(shift.id, { clientMovementId: 'm', type: 'OUT', amount: 10, reason: 'شاي' });
  await desk.sell(...sale('two', { payments: [{ method: 'CARD', amount: 60 }] }));
  const closed = await desk.closeShift(shift.id, { countedCash: 145, notes: '' });
  expect(closed).toMatchObject({ expectedCash: 150, difference: -5, totals: { salesCount: 2, salesTotal: 120 } });
  expect(desk.status()).toMatchObject({ online: false, queued: 5 });

  line = 'up';
  await desk.tick();
  await desk.flush();
  expect(sent()).toEqual(['shifts', 'orders', 'shifts/s/cash-movements', 'orders', 'shifts/s/close']);
  expect(arrived[1].body).toMatchObject({ clientSaleId: 'one', soldOffline: true, soldAt: '2026-12-27T12:00:00.000Z', cashierId: 'sara', taxRate: 0 });
  expect(arrived[4].body).toMatchObject({ countedCash: 145, closedOffline: true });
  expect(desk.status()).toEqual({ online: true, queued: 0, parked: [], blocked: null });
});

test('an answer lost on the way: sold here at once, sent again with the same id', async () => {
  line = 'lost';
  await expect(desk.sell(...sale('one'))).resolves.toMatchObject({ receiptNumber: 'B1-one' });
  expect(desk.status()).toMatchObject({ online: false, queued: 1 });
  // While it waits, nothing else tries the line: the next customer does not wait.
  await desk.sell(...sale('two'));
  expect(sent()).toEqual(['orders']);
  line = 'up';
  await desk.flush();
  expect(arrived.map(({ body }) => body.clientSaleId)).toEqual(['one', 'one', 'two']);
});

test('the power goes while a sale is on its way: it is still known, and finished under the same id', async () => {
  let atSending: string | undefined;
  axiosRequest.mockImplementation(async (config) => {
    atSending ??= JSON.parse(fs.readFileSync(path.join(folder.path, 'cashier.json'), 'utf8')).pendingSale?.request.clientSaleId;
    return wire(config);
  });
  await desk.sell(...sale('one'));
  expect(atSending).toBe('one');
  expect(pendingSale.get()).toBeNull();
  // As the disk was at that moment.
  const [request, receipt] = sale('two');
  pendingSale.set({ companyId: 'c1', request, receipt });
  start();
  expect(pendingSale.get()?.request.clientSaleId).toBe('two');
  await desk.sell(request, receipt);
  expect(arrived.map(({ body }) => body.clientSaleId)).toEqual(['one', 'two']);
  expect(pendingSale.get()).toBeNull();
  refuse = () => ({ status: 409, data: { message: 'خلص', code: 'OUT_OF_STOCK' } });
  await expect(desk.sell(...sale('three'))).rejects.toMatchObject({ code: 'OUT_OF_STOCK' });
  expect(pendingSale.get()).toBeNull();
});

test('a sign-in page of some wifi is not our server', async () => {
  axiosRequest.mockResolvedValue({ data: '<html>Welcome</html>' });
  await desk.sell(...sale('one'));
  await desk.flush();
  expect(desk.status()).toMatchObject({ online: false, queued: 1 });
});

test('something refused is set aside, the rest goes on, and it can be tried again', async () => {
  line = 'down';
  await desk.sell(...sale('bad'));
  await desk.sell(...sale('good'));
  line = 'up';
  refuse = (url) => (url.endsWith('/orders') && arrived[arrived.length - 1].body.clientSaleId === 'bad' ? { status: 400, data: { message: 'مرفوض', code: 'X' } } : null);
  await desk.flush();
  expect(desk.status()).toMatchObject({ queued: 0, parked: [{ id: 'bad', message: 'مرفوض', label: 'B1-bad · 60.00' }] });
  start();
  expect(desk.status().parked).toHaveLength(1);
  refuse = null;
  expect(await desk.syncNow()).toMatchObject({ queued: 0, parked: [] });
});

test('a stopped subscription or a server fault holds the queue without losing it', async () => {
  line = 'down';
  await desk.sell(...sale('one'));
  await desk.sell(...sale('two'));
  line = 'up';
  refuse = (url) => (url.endsWith('/orders') ? { status: 403, data: { message: 'الاشتراك انتهى' } } : null);
  await desk.flush();
  expect(desk.status()).toMatchObject({ queued: 2, blocked: 'الاشتراك انتهى' });
  refuse = (url) => (url.endsWith('/orders') ? { status: 500, data: { message: 'حدث خطأ' } } : null);
  for (let i = 0; i < 5; i += 1) await desk.flush();
  // The fifth failure lets the next one through to try its own luck.
  expect(desk.status()).toMatchObject({ queued: 1, parked: [{ id: 'one' }] });
});

test('without offline selling everything behaves as before', async () => {
  boot = { ...boot, settings: { ...settings, allowOfflineSales: false } };
  await desk.bootstrap();
  line = 'down';
  await expect(desk.openShift({ clientShiftId: 's', openingCash: 0 })).rejects.toMatchObject({ status: 0 });
  await expect(desk.bootstrap()).rejects.toMatchObject({ status: 0 });
  expect(desk.status().queued).toBe(0);
});

test('a real refusal while online is the cashier\'s to see, not the queue\'s', async () => {
  refuse = (url) => (url.endsWith('/orders') ? { status: 409, data: { message: 'خلص', code: 'OUT_OF_STOCK' } } : null);
  await expect(desk.sell(...sale('one'))).rejects.toMatchObject({ code: 'OUT_OF_STOCK' });
  expect(desk.status().queued).toBe(0);
});

test('signing out is refused without a line, and another company never sees this one\'s work', async () => {
  line = 'down';
  await desk.sell(...sale('one'));
  expect(() => desk.logout()).toThrow('مفيش نت');
  session.start('t2', 'r', { id: 'x', name: 'x', email: 'x', companyId: 'c2' }, 'https://maxp.online');
  expect(desk.status().queued).toBe(0);
  await expect(desk.bootstrap()).rejects.toMatchObject({ status: 0 });
  line = 'up';
  await desk.flush();
  expect(sent()).toEqual([]);
  session.start('t', 'r', { id: 'sara', name: 'سارة', email: 'e', companyId: 'c1' }, 'https://maxp.online');
  expect(desk.status().queued).toBe(1);
});

test('restaurant: only the new goes to the kitchen, and one change per order is sent', async () => {
  line = 'down';
  const a = await desk.saveTab('t', order([item('l1', 2)], { ticketId: 'k1' }));
  expect(a).toMatchObject({ ticket: { orderNo: 'B1-X1', lines: [{ qty: 2, modifiers: ['شوفان'] }] }, tab: { version: 1, total: 150, lines: [{ price: 75, sentQty: 2 }] } });
  const b = await desk.saveTab('t', order([item('l1', 3), item('l2', 1)], { version: 1, ticketId: 'k2' }));
  expect(b.ticket?.lines.map((row) => row.qty)).toEqual([1, 1]);
  await expect(desk.saveTab('t', order([item('l1', 1), item('l2', 1)], { version: 1 }))).rejects.toMatchObject({ code: 'ITEM_SENT' });
  await expect(desk.saveTab('u', order([item('x1', 1)]))).rejects.toMatchObject({ code: 'TABLE_BUSY' });
  await expect(desk.voidLine('t', { version: 1, lineId: 'l1', quantity: 1, reason: 'x', ticketId: 'k3' })).rejects.toMatchObject({ code: 'VOID_NOT_ALLOWED' });
  line = 'up';
  await desk.flush();
  expect(sent()).toEqual(['tabs/t/sync']);
  expect(arrived[0].body).toMatchObject({ orderNo: 'B1-X1', cashierId: 'sara', changes: [{ qty: 3, sent: 3, line: { lineId: 'l1', price: 75 } }, { qty: 1, sent: 1 }] });
});

test('restaurant: part paid offline, then more ordered; each step is sent once and in order', async () => {
  line = 'down';
  await desk.saveTab('t', order([item('l1', 2)], { ticketId: 'k1' }));
  const [request, receipt] = sale('one', { tab: { id: 't', version: 1, lines: [{ lineId: 'l1', qty: 1 }] } });
  const result = await desk.sell(request, { ...receipt, serviceType: 'DINE_IN', tableName: 'ط1' });
  expect(result).toMatchObject({ orderNo: 'B1-X1', kitchenTicket: null });
  expect((await desk.tabs())[0].lines).toMatchObject([{ qty: 1, sentQty: 1 }]);
  await desk.saveTab('t', order([item('l1', 1), item('l2', 1)], { version: 1, ticketId: 'k2' }));
  line = 'up';
  await desk.flush();
  expect(sent()).toEqual(['tabs/t/sync', 'orders', 'tabs/t/sync']);
  expect(arrived[1].body).toMatchObject({ orderNo: 'B1-X1', tableName: 'ط1', tab: { lines: [{ lineId: 'l1', qty: 1 }] } });
  expect(arrived[2].body.changes).toMatchObject([{ qty: 1, sent: 1, line: { lineId: 'l2' } }]);
});

test('restaurant: a save whose answer was lost is sent again under the same name', async () => {
  line = 'lost';
  const saved = await desk.saveTab('t', order([item('l1', 1)]));
  expect(saved.tab.lines).toHaveLength(1);
  line = 'down';
  await desk.saveTab('t', order([item('l1', 2)], { version: 1 }));
  line = 'up';
  await desk.flush();
  expect(sent()).toEqual(['tabs/t', 'tabs/t/sync', 'tabs/t/sync']);
  expect(arrived[1].body.opId).toBe(arrived[0].body.opId);
  expect(arrived[2].body.changes).toMatchObject([{ qty: 1 }]);
});

test('restaurant: back online, an order only we changed is saved under its new version', async () => {
  line = 'down';
  const { tab } = await desk.saveTab('t', order([item('l1', 1)], { ticketId: 'k1' }));
  serverTabs = [{ ...tab, version: 4 }];
  line = 'up';
  await desk.flush();
  await desk.saveTab('t', order([item('l1', 2)], { version: 1 })).catch(() => {});
  expect(arrived[arrived.length - 1].body.version).toBe(4);
  // Somebody else's change is not hidden: the old version goes out and the server says so.
  line = 'down';
  await desk.saveTab('v', order([item('l1', 1)], { tableName: 'ط9' }));
  serverTabs = [{ ...tab, id: 'v', tableName: 'ط9', version: 7, lines: [{ ...tab.lines[0], qty: 5 }] }];
  line = 'up';
  await desk.flush();
  await desk.saveTab('v', order([item('l1', 1)], { version: 1, tableName: 'ط9' })).catch(() => {});
  expect(arrived[arrived.length - 1].body.version).toBe(1);
});

test('a broken queue file is kept aside, never overwritten', () => {
  fs.writeFileSync(path.join(folder.path, 'outbox.json'), '[{"cut');
  start();
  expect(fs.readdirSync(folder.path).some((name) => name.startsWith('outbox.json.') && name.endsWith('.bad'))).toBe(true);
});
