/**
 * P0.5 — Agency Sync Merge: مزامنة الأداء ما بتمسحش دفعات/خدمات/أعلام سداد.
 *
 * السيناريو اللي بنحميه: المستخدم سجّل دفعة أثناء نداء ميتا (ثواني)،
 * والمزامنة رجعت بنسخة قديمة وكتبت فوقها. بعد الدمج: الدفعة تفضل + أرقام الأداء تتحدّث.
 */

const { mergeSyncIntoClient } = require('../services/agencySyncMergeService');

function staleClient() {
  // النسخة القديمة اللي المزامنة قرأتها قبل الدفعة
  return {
    id: 'cli_1',
    name: 'عميل',
    pricingModel: 'RETAINER',
    baseRetainer: 1000,
    monthlyBudget: 5000,
    currentSpend: 100,
    monthlySales: 0,
    monthlyOrders: 0,
    monthlyUnits: 0,
    payments: [],
    extraServices: [],
    services: [],
    expenses: [],
    monthlyLogs: [{ month: '2026-12', adSpend: 100, salesRevenue: 0, ordersCount: 0, unitsSold: 0, isPaid: false }],
    dailyLogs: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function freshClientWithPayment() {
  // النسخة الطازجة من DB بعد ما المستخدم سجّل دفعة + قيّم الشهر + خدمة
  const client = staleClient();
  client.payments = [{ id: 'pay_1', month: '2026-12', amount: 400, method: 'CASH', createdAt: '2026-12-10T10:00:00.000Z' }];
  client.extraServices = [{ id: 'srv_1', month: '2026-12', title: 'ريزر', amount: 1500 }];
  client.services = [{ serviceId: 'svc_1', name: 'إدارة', price: 500, status: 'active' }];
  client.expenses = [{ id: 'exp_1', category: 'ADS', amount: 250 }];
  client.monthlyLogs = [
    { month: '2026-12', adSpend: 100, salesRevenue: 0, ordersCount: 0, unitsSold: 0, isPaid: true, paidAt: '2026-12-10T11:00:00.000Z' },
  ];
  client.dailyLogs = [
    { id: 'dlog_manual', date: '2026-12-09', adSpend: 100, salesRevenue: 0, ordersCount: 0, unitsSold: 0, notes: 'إدخال يدوي' },
  ];
  return client;
}

function syncedClientAfterMeta() {
  const client = staleClient();
  client.currentSpend = 900;
  client.monthlySales = 4000;
  client.monthlyOrders = 30;
  client.monthlyUnits = 35;
  client.dataSource = 'META';
  client.lastSyncedAt = '2026-12-10T12:00:00.000Z';
  client.lastSyncSource = 'META';
  client.lastSyncPeriod = { from: '2026-12-01', to: '2026-12-10' };
  client.lastSyncSummary = { spend: 900 };
  client.updatedAt = '2026-12-10T12:00:00.000Z';
  client.monthlyLogs = [{ month: '2026-12', adSpend: 900, salesRevenue: 4000, ordersCount: 30, unitsSold: 35 }];
  client.dailyLogs = [
    { id: 'dlog_sync_10', date: '2026-12-10', adSpend: 800, salesRevenue: 4000, ordersCount: 30, unitsSold: 35, source: 'META' },
    { id: 'dlog_sync_09', date: '2026-12-09', adSpend: 100, salesRevenue: 0, ordersCount: 0, unitsSold: 0, source: 'META' },
  ];
  return client;
}

describe('agencySyncMergeService · P0.5 sync vs payment race', () => {
  test('payments recorded during the sync window are preserved', () => {
    const fresh = freshClientWithPayment();
    const merged = mergeSyncIntoClient(fresh, syncedClientAfterMeta());
    expect(merged.payments).toHaveLength(1);
    expect(merged.payments[0].id).toBe('pay_1');
  });

  test('stale snapshot payments never overwrite fresh ones', () => {
    const fresh = freshClientWithPayment();
    const stale = syncedClientAfterMeta();
    stale.payments = [{ id: 'pay_old', amount: 10 }];
    const merged = mergeSyncIntoClient(fresh, stale);
    expect(merged.payments.map((p) => p.id)).toEqual(['pay_1']);
  });

  test('extra services, subscriptions and expenses are untouched', () => {
    const fresh = freshClientWithPayment();
    const merged = mergeSyncIntoClient(fresh, syncedClientAfterMeta());
    expect(merged.extraServices).toHaveLength(1);
    expect(merged.services).toHaveLength(1);
    expect(merged.expenses).toHaveLength(1);
  });

  test('performance fields are updated from the sync', () => {
    const fresh = freshClientWithPayment();
    const merged = mergeSyncIntoClient(fresh, syncedClientAfterMeta());
    expect(merged.currentSpend).toBe(900);
    expect(merged.monthlySales).toBe(4000);
    expect(merged.monthlyOrders).toBe(30);
    expect(merged.monthlyUnits).toBe(35);
    expect(merged.dataSource).toBe('META');
    expect(merged.lastSyncSummary).toEqual({ spend: 900 });
  });

  test('monthly isPaid / paidAt survive the rollup merge', () => {
    const fresh = freshClientWithPayment();
    const merged = mergeSyncIntoClient(fresh, syncedClientAfterMeta());
    const dec = merged.monthlyLogs.find((m) => m.month === '2026-12');
    expect(dec.adSpend).toBe(900);
    expect(dec.isPaid).toBe(true);
    expect(dec.paidAt).toBe('2026-12-10T11:00:00.000Z');
  });

  test('manual daily notes survive while synced metrics apply', () => {
    const fresh = freshClientWithPayment();
    const merged = mergeSyncIntoClient(fresh, syncedClientAfterMeta());
    const day9 = merged.dailyLogs.find((d) => d.date === '2026-12-09');
    expect(day9.notes).toBe('إدخال يدوي');
    expect(day9.source).toBe('META');
    const day10 = merged.dailyLogs.find((d) => d.date === '2026-12-10');
    expect(day10.adSpend).toBe(800);
    expect(merged.dailyLogs[0].date).toBe('2026-12-10');
  });

  test('months/days only in the fresh copy stay untouched', () => {
    const fresh = freshClientWithPayment();
    fresh.monthlyLogs.push({ month: '2026-11', adSpend: 55, isPaid: true });
    fresh.dailyLogs.push({ id: 'dlog_old', date: '2026-11-30', adSpend: 55 });
    const merged = mergeSyncIntoClient(fresh, syncedClientAfterMeta());
    expect(merged.monthlyLogs.find((m) => m.month === '2026-11').adSpend).toBe(55);
    expect(merged.dailyLogs.find((d) => d.date === '2026-11-30').adSpend).toBe(55);
  });

  test('undefined sync fields never erase fresh numbers', () => {
    const fresh = freshClientWithPayment();
    const partial = { currentSpend: 700 }; // مزامنة ناقصة
    const merged = mergeSyncIntoClient(fresh, partial);
    expect(merged.currentSpend).toBe(700);
    expect(merged.monthlySales).toBe(0);
    expect(merged.payments).toHaveLength(1);
  });

  test('is idempotent (double merge gives the same result)', () => {
    const fresh = freshClientWithPayment();
    const synced = syncedClientAfterMeta();
    mergeSyncIntoClient(fresh, synced);
    const first = JSON.stringify(fresh);
    mergeSyncIntoClient(fresh, synced);
    expect(JSON.stringify(fresh)).toBe(first);
  });

  test('handles missing/garbage inputs without throwing', () => {
    expect(() => mergeSyncIntoClient(null, syncedClientAfterMeta())).not.toThrow();
    expect(() => mergeSyncIntoClient(freshClientWithPayment(), null)).not.toThrow();
    const fresh = freshClientWithPayment();
    mergeSyncIntoClient(fresh, { dailyLogs: 'not-array', monthlyLogs: null });
    expect(fresh.payments).toHaveLength(1);
  });
});
