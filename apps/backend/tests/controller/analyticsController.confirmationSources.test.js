jest.mock('../../services/analyticsService', () => ({}));
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { getDeliveryReturnsLogisticsAnalytics } = require('../../controller/analyticsController');

const AI_USER = 'cmbridge00000000000000001';
const STAFF = 'cmstaff000000000000000001';
const order = (id, status, extra = {}) => ({
  id, orderNumber: id, status, total: '300', subtotal: '250', shipping: '50', governorate: 'القاهرة',
  createdAt: new Date('2026-12-10'), orderItems: [], returnRequests: [], shipments: [], ...extra,
});

const run = async (orders, history = []) => {
  const prisma = {
    order: { findMany: jest.fn().mockResolvedValue(orders) },
    orderStatusHistory: { findMany: jest.fn().mockResolvedValue(history) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: AI_USER }) },
  };
  getSharedPrismaClient.mockReturnValue(prisma);
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await getDeliveryReturnsLogisticsAnalytics(
    { user: { id: 'u1', companyId: 'comp_1', role: 'OWNER' }, query: { startDate: '2026-12-01', endDate: '2026-12-31' } },
    res,
  );
  expect(res.status).not.toHaveBeenCalled();
  return { prisma, data: res.json.mock.calls[0][0].data };
};

test('compares delivery and returns per source and agrees with the page totals', async () => {
  const { prisma, data } = await run(
    [
      order('w1', 'DELIVERED', { confirmedBy: 'SYSTEM_WHATSAPP' }),
      order('w2', 'RETURNED', { confirmedBy: STAFF }), // WhatsApp first, changed by staff afterwards
      order('s1', 'DELIVERED', { confirmationSource: 'EMPLOYEE', confirmedBy: STAFF }),
      order('p1', 'RETURNED', { confirmationSource: 'UNCONFIRMED', confirmedBy: STAFF, shipping: '0' }),
      order('p2', 'SHIPPED'),
      order('a1', 'DELIVERED', { confirmedBy: AI_USER }),
      order('x1', 'PENDING'),
      order('x2', 'CANCELLED'),
      order('x3', 'CANCELLED', { confirmationSource: 'EMPLOYEE' }),
    ],
    [
      { orderId: 'w2', oldStatus: 'PENDING', changedBy: 'SYSTEM_WHATSAPP' },
      { orderId: 'w2', oldStatus: 'PROCESSING', changedBy: STAFF },
    ],
  );

  const rows = Object.fromEntries(data.confirmationSources.map((row) => [row.key, row]));
  expect(rows.CUSTOMER_WHATSAPP).toMatchObject({ totalOrders: 2, delivered: 1, returned: 1, deliveryRate: 50, returnRate: 50, codCollected: 300, lostShipping: 50 });
  expect(rows.EMPLOYEE).toMatchObject({ totalOrders: 2, cancelledBeforeShipping: 1, totalShipped: 1, deliveryRate: 100 });
  expect(rows.UNCONFIRMED).toMatchObject({ totalShipped: 2, returned: 1, inTransit: 1, returnRate: 100, lostShipping: 45 });
  expect(rows.AI_AGENT).toMatchObject({ delivered: 1 });
  expect(data.confirmationSummary).toEqual({ awaitingConfirmation: 1, cancelledBeforeConfirmation: 1 });

  const sum = (field) => data.confirmationSources.reduce((total, row) => total + row[field], 0);
  expect(sum('totalShipped')).toBe(data.summary.totalShipped);
  expect(sum('delivered')).toBe(data.summary.deliveredOrders);
  expect(sum('returned')).toBe(data.summary.returnedOrders);
  expect(sum('lostShipping')).toBe(data.summary.lostShippingCost);

  for (const call of [prisma.order.findMany.mock.calls[0][0].where, prisma.orderStatusHistory.findMany.mock.calls[0][0].where.order]) {
    expect(call.companyId).toBe('comp_1');
  }
});

test('an empty period gives no rows', async () => {
  const { data } = await run([]);
  expect(data.confirmationSources).toEqual([]);
});
