// Cairo is UTC+2 in December, which is all these cases need from the date library.
const OFFSET = 2 * 60 * 60 * 1000;
jest.mock('date-fns-tz', () => ({
  fromZonedTime: (text) => new Date(Date.parse(`${text}Z`) - 2 * 60 * 60 * 1000),
  formatInTimeZone: (date, zone, format) => {
    const iso = new Date(date.getTime() + 2 * 60 * 60 * 1000).toISOString();
    return format === 'HH' ? iso.slice(11, 13) : format === 'yyyy-MM' ? iso.slice(0, 7) : iso.slice(0, 10);
  },
}));
const metrics = require('../../services/companyDashboardMetrics');

const now = new Date('2026-12-29T18:00:00Z');
const period = (startDate, endDate) =>
  metrics.resolvePeriod({ startDate, endDate, timeZone: 'Africa/Cairo', now });
const row = (over) => ({
  bucket: '10', status: 'PENDING', systemStatus: 'PENDING', orders: 1, confirmed: 0,
  sales: 100, items: 1, costedSales: 0, cost: 0, ...over,
});

describe('resolvePeriod', () => {
  it('compares a running day with the same hours of the day before', () => {
    const today = period('2026-12-29', '2026-12-29');
    expect(today.start.getTime()).toBe(Date.parse('2026-12-29T00:00:00Z') - OFFSET);
    expect(today.previousStart.toISOString()).toBe('2026-12-27T22:00:00.000Z');
    expect(today.previousEnd.toISOString()).toBe('2026-12-28T18:00:00.000Z');
    expect(today.unit).toBe('hour');
  });

  it('compares a finished period with all of the one before it', () => {
    const week = period('2026-12-15', '2026-12-21');
    expect(week.previousFrom).toBe('2026-12-08');
    expect(week.previousEnd).toEqual(week.start);
    expect(week.days).toBe(7);
  });

  it('falls back to the last seven days and puts reversed dates in order', () => {
    expect(period()).toMatchObject({ from: '2026-12-23', to: '2026-12-29' });
    expect(period('2026-12-20', '2026-12-10')).toMatchObject({ from: '2026-12-10', to: '2026-12-20' });
    expect(period("2026-12-01'; --", '2026-12-29').from).toBe('2026-12-23');
  });
});

describe('summarizeOrders', () => {
  it('keeps cancelled and returned orders out of sales but in the order count', () => {
    const { totals, stages } = metrics.summarizeOrders([
      row({ sales: 300, costedSales: 200, cost: 120 }),
      row({ status: 'RETURNED', systemStatus: 'RETURNED', sales: 500 }),
      row({ status: 'CANCELLED', systemStatus: 'CANCELLED', sales: 900 }),
    ]);
    expect(totals).toMatchObject({ orders: 3, sales: 300, soldOrders: 1, costedSales: 200, cost: 120, returned: 1, cancelled: 1 });
    expect(stages.find((s) => s.stage === 'lost').orders).toBe(2);
  });

  it('places a custom status by the system status behind it', () => {
    const { stages } = metrics.summarizeOrders([row({ status: 'DELAYED_WITH_CAPTAIN', systemStatus: 'SHIPPED' })]);
    expect(stages.find((s) => s.stage === 'shipping')).toMatchObject({ orders: 1, statuses: ['DELAYED_WITH_CAPTAIN'] });
  });

  it('treats final shortage and shipping-lost orders as lost, not preparing', () => {
    const { totals, stages } = metrics.summarizeOrders([
      row({ status: 'SHORTAGE_FAILED', systemStatus: 'SHORTAGE_FAILED', sales: 300 }),
      row({ status: 'LOST', systemStatus: 'LOST', sales: 400 }),
    ]);
    expect(stages.find((s) => s.stage === 'lost').orders).toBe(2);
    expect(stages.find((s) => s.stage === 'preparing').orders).toBe(0);
    expect(totals).toMatchObject({ orders: 2, sales: 0, soldOrders: 0 });
  });
});

describe('buildTimeline', () => {
  it('fills quiet hours with zero and leaves the hours still ahead empty', () => {
    const today = period('2026-12-29', '2026-12-29');
    const line = metrics.buildTimeline(today, metrics.summarizeOrders([row({ bucket: '10' })]), metrics.summarizeOrders([]));
    expect(line).toHaveLength(24);
    expect(line[10]).toMatchObject({ orders: 1, sales: 100, previousOrders: 0 });
    expect(line[20].orders).toBe(0);
    expect(line[21].orders).toBeNull();
  });

  it('lays the earlier days over the current ones by position', () => {
    const week = period('2026-12-15', '2026-12-21');
    const line = metrics.buildTimeline(
      week, metrics.summarizeOrders([]), metrics.summarizeOrders([row({ bucket: '2026-12-09', sales: 70 })])
    );
    expect(line[1]).toMatchObject({ key: '2026-12-16', previousOrders: 1, previousSales: 70 });
  });

  it('uses months for long periods', () => {
    const year = period('2026-01-01', '2026-12-29');
    expect(metrics.buildTimeline(year, metrics.summarizeOrders([]), metrics.summarizeOrders([]))).toHaveLength(12);
  });
});

describe('loadOrderRows', () => {
  const load = (query) => metrics.loadOrderRows({ $queryRawUnsafe: query }, { companyId: 'c', ...period(), timeZone: 'Africa/Cairo' });

  it('still answers when an order holds broken JSON', async () => {
    const query = jest.fn().mockRejectedValueOnce(new Error('invalid input syntax for type json')).mockResolvedValueOnce([]);
    await expect(load(query)).resolves.toEqual([]);
    expect(query.mock.calls[0][0]).toContain('::jsonb');
    expect(query.mock.calls[1][0]).not.toContain('::jsonb');
  });

  it('does not hide other failures', async () => {
    await expect(load(jest.fn().mockRejectedValue(new Error('connection lost')))).rejects.toThrow('connection lost');
  });
});
