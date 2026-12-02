const { runKashierPendingDiscountExpiry } = require('../../cron/kashierPendingDiscountExpiryCron');

describe('kashierPendingDiscountExpiryCron', () => {
  const makePrisma = (candidates) => {
    const updates = [];
    const notifications = [];
    const tx = {
      order: {
        findMany: jest.fn(async () => candidates),
        findFirst: jest.fn(async ({ where }) => candidates.find((c) => c.id === where.id) || null),
        findUnique: jest.fn(async ({ where }) => candidates.find((c) => c.id === where.id) || null),
        update: jest.fn(async ({ where, data }) => {
          updates.push({ id: where.id, data });
          return { ...candidates.find((c) => c.id === where.id), ...data };
        }),
      },
      guestOrder: { findFirst: jest.fn(async () => null), update: jest.fn() },
      orderInvoice: { updateMany: jest.fn(async () => ({ count: 0 })) },
      orderNote: { create: jest.fn(async () => ({})) },
      orderStatusHistory: { create: jest.fn(async () => ({})) },
      notification: {
        create: jest.fn(async ({ data }) => {
          notifications.push(data);
          return data;
        }),
      },
    };
    tx.$transaction = jest.fn(async (fn) => fn(tx));
    tx._updates = updates;
    tx._notifications = notifications;
    return tx;
  };

  test('recovers missed webhook when Kashier returns SUCCESS, skips transient error, and revokes 404/unpaid', async () => {
    const expiredAt = new Date(Date.now() - 70 * 60 * 1000);
    const candidates = [
      {
        id: 'ord-paid',
        orderNumber: 'ORD-PAID-1',
        companyId: 'comp-1',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        paymentMethod: 'CREDIT_CARD',
        subtotal: 1000,
        shipping: 50,
        tax: 0,
        discount: 0,
        onlineDiscountAmount: 100,
        total: 1050,
        discountStatus: 'PENDING',
        onlineDiscountExpiresAt: expiredAt,
        metadata: JSON.stringify({
          kashierSessionId: 'sess-paid',
          kashierMode: 'live',
          walletDiscount: { percent: 10, discountAmount: 100, status: 'PENDING', appliedToTotal: false, payableOnlineAmount: 950 },
        }),
      },
      {
        id: 'ord-transient',
        orderNumber: 'ORD-TRANS-1',
        companyId: 'comp-1',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        paymentMethod: 'CREDIT_CARD',
        subtotal: 500,
        shipping: 50,
        tax: 0,
        discount: 0,
        onlineDiscountAmount: 50,
        total: 550,
        discountStatus: 'PENDING',
        onlineDiscountExpiresAt: expiredAt,
        metadata: JSON.stringify({
          kashierSessionId: 'sess-trans',
          walletDiscount: { percent: 10, discountAmount: 50, status: 'PENDING', appliedToTotal: false, payableOnlineAmount: 500 },
        }),
      },
      {
        id: 'ord-unpaid',
        orderNumber: 'ORD-UNPAID-1',
        companyId: 'comp-1',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        paymentMethod: 'CREDIT_CARD',
        subtotal: 700,
        shipping: 70,
        tax: 0,
        discount: 0,
        onlineDiscountAmount: 70,
        total: 770,
        discountStatus: 'PENDING',
        onlineDiscountExpiresAt: expiredAt,
        metadata: JSON.stringify({
          kashierSessionId: 'sess-unpaid',
          walletDiscount: { percent: 10, discountAmount: 70, status: 'PENDING', appliedToTotal: false, payableOnlineAmount: 700 },
        }),
      },
    ];

    const prisma = makePrisma(candidates);
    const kashierClient = {
      getSessionStatus: jest.fn(async (sessionId) => {
        if (sessionId === 'sess-paid') {
          return { success: true, status: 'SUCCESS', capturedAmount: 950, currency: 'EGP', method: 'card' };
        }
        if (sessionId === 'sess-trans') {
          return { success: false, httpStatus: 503, isNotFound: false, isTransientError: true, error: 'Timeout' };
        }
        return { success: false, httpStatus: 404, isNotFound: true, isTransientError: false, error: 'Not found' };
      }),
    };

    const stats = await runKashierPendingDiscountExpiry({ prismaClient: prisma, kashierClient, expiryMinutes: 60 });

    expect(stats).toEqual({ scanned: 3, confirmed: 1, expired: 1, skipped: 1, failed: 0 });
    expect(prisma._updates.find((u) => u.id === 'ord-paid').data.paymentStatus).toBe('COMPLETED');
    expect(prisma._updates.find((u) => u.id === 'ord-paid').data.discount).toBe(100);
    expect(prisma._updates.find((u) => u.id === 'ord-transient')).toBeUndefined();
    expect(prisma._updates.find((u) => u.id === 'ord-unpaid').data.paymentStatus).toBe('FAILED');
    expect(prisma._updates.find((u) => u.id === 'ord-unpaid').data.discountReason).toBe('بدون خصم');
    expect(prisma._updates.find((u) => u.id === 'ord-unpaid').data.status).toBeUndefined();
    expect(prisma._notifications).toHaveLength(1);
  });
});
