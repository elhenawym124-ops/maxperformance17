const mockCheck = jest.fn();
jest.mock('../../services/permissionService', () => ({ canViewCompanyFinancials: mockCheck }));
const { hideFinancials, requireFinancials, withoutMoney } = require('../../middleware/financialAccess');

const run = async (middleware, body, user = { id: 'u', role: 'AGENT', companyId: 'c' }) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json: jest.fn(function send(data) { this.body = data; return this; }) };
  const next = jest.fn(() => res.json(body));
  await middleware({ user }, res, next);
  return { res, next };
};
const decimal = { toJSON: () => '12.50' };

beforeEach(() => { mockCheck.mockReset(); jest.spyOn(console, 'error').mockImplementation(() => {}); });

describe('withoutMoney', () => {
  it('empties money and keeps counts, rates, names and dates', () => {
    const at = new Date('2026-12-30T00:00:00Z');
    expect(withoutMoney({
      totalOrders: 9, deliveryRate: 71.5, quantity: 4, sales: 4, codOrders: 3, avgTimeSpent: 6, orderBreakdown: { REFUNDED: 2 },
      totalRevenue: 900, netProfit: decimal, profitMargin: 12.1, totalLostRevenue: '55.10', averageOrderValue: 100,
      codCollected: 40, returnedInventoryValue: 5, avgReturnValue: 3, lostShippingCost: 8, totalSpent: 70,
      revenueByDay: [{ date: at, amount: 5 }], items: [{ name: 'A', revenue: 10, orders: 2 }], createdAt: at,
    })).toEqual({
      totalOrders: 9, deliveryRate: 71.5, quantity: 4, sales: 4, codOrders: 3, avgTimeSpent: 6, orderBreakdown: { REFUNDED: 2 },
      totalRevenue: null, netProfit: null, profitMargin: null, totalLostRevenue: null, averageOrderValue: null,
      codCollected: null, returnedInventoryValue: null, avgReturnValue: null, lostShippingCost: null, totalSpent: null,
      revenueByDay: [{ date: at, amount: null }], items: [{ name: 'A', revenue: null, orders: 2 }], createdAt: at,
    });
  });

  it('does not change the object it was given, which may sit in a cache', () => {
    const body = { data: { totalRevenue: 5 } };
    withoutMoney(body);
    expect(body.data.totalRevenue).toBe(5);
  });
});

describe('who sees the money', () => {
  const body = { success: true, data: { totalOrders: 2, totalRevenue: 50 } };

  it('leaves the answer alone for those allowed and for the agents service', async () => {
    mockCheck.mockResolvedValue(true);
    expect((await run(hideFinancials, body)).res.body).toBe(body);
    mockCheck.mockResolvedValue(false);
    expect((await run(hideFinancials, body, { id: 'ai-service', role: 'AI_SERVICE', companyId: 'c', service: true })).res.body).toBe(body);
  });

  it('empties it for other staff, also when the check itself fails', async () => {
    const hidden = { success: true, data: { totalOrders: 2, totalRevenue: null }, financialsHidden: true };
    mockCheck.mockResolvedValue(false);
    expect((await run(hideFinancials, body)).res.body).toEqual(hidden);
    mockCheck.mockRejectedValue(new Error('db down'));
    expect((await run(hideFinancials, body)).res.body).toEqual(hidden);
  });

  it('refuses reports that are only money', async () => {
    mockCheck.mockResolvedValue(false);
    const { res, next } = await run(requireFinancials, body);
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('FINANCIALS_NOT_ALLOWED');
    expect(next).not.toHaveBeenCalled();
    mockCheck.mockResolvedValue(true);
    expect((await run(requireFinancials, body)).next).toHaveBeenCalled();
  });
});
