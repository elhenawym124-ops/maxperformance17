jest.mock('../../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => null }));
const { monthlyCancels } = require('../../../services/preparationRequests/monthlyCancels');

const request = (status, orderStatus = 'CANCELLED', rejectCode = null) => ({ status, rejectCode, order: { status: orderStatus } });
const event = (action, targetId, metadata) => ({ action: `order.cancel.${action}`, targetId, metadata: JSON.stringify(metadata) });

const read = async ({ requests = [], events = [], month = '2027-01' } = {}) => {
  const asked = {};
  const data = await monthlyCancels({
    companyId: 'c1',
    month,
    prisma: {
      company: { findUnique: async () => ({ timezone: 'Africa/Cairo' }) },
      orderPreparationRequest: { findMany: async ({ where }) => { asked.where = where; return requests; } },
      activityLog: { findMany: async () => events },
    },
  });
  return { ...data, where: asked.where };
};

test('the parts of the cancels during preparation add up to the total', async () => {
  const { preparation } = await read({
    requests: [
      request('APPROVED'), request('APPROVED'), request('APPROVED', 'SHIPPED'), request('PENDING', 'PROCESSING'),
      request('REJECTED', 'SHIPPED', 'WITH_CARRIER'), request('REJECTED', 'SHIPPED', 'SHIPPED_MEANWHILE'), request('REJECTED', 'DELIVERED', 'WITH_CARRIER'),
    ],
  });
  expect(preparation).toEqual({
    total: 7, stopped: 2, rejected: 3, waiting: 1, shippedAnyway: 1,
    reasons: [{ label: 'الطرد اتسلّم لشركة الشحن', count: 2 }, { label: 'شركة الشحن استلمته قبل الرد', count: 1 }],
  });
});

test('each order counts once, by its last answer, and an unsent question is not a question', async () => {
  const { whatsapp } = await read({
    events: [
      event('asked', 'a', {}), event('answered', 'a', { outcome: 'NO_ANSWER' }), event('answered', 'a', { outcome: 'CHANGE' }),
      event('asked', 'b', {}), event('answered', 'b', { outcome: 'CANCELLED' }), event('reason', 'b', { reason: 'TWICE' }),
      event('asked', 'c', {}), event('answered', 'c', { outcome: 'NOT_SENT' }),
      event('asked', 'd', {}), event('answered', 'd', { outcome: 'LATER' }),
    ],
  });
  expect(whatsapp).toEqual({
    asked: 3, changed: 1, postponed: 1, kept: 0, cancelled: 1, reasons: [{ label: 'طلبت مرتين أو بالغلط', count: 1 }],
  });
});

test('a month is the Cairo month, and a wrong one falls back to this month', async () => {
  const { where } = await read({ month: '2027-02' });
  expect(where.companyId).toBe('c1');
  expect([where.createdAt.gte.toISOString(), where.createdAt.lte.toISOString()].map((at) => at.slice(0, 16)))
    .toEqual(['2027-01-31T22:00', '2027-02-28T21:59']);
  expect((await read({ month: "2027-13'; --" })).month).toMatch(/^\d{4}-\d{2}$/);
});
