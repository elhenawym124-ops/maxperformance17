const {
  confirmOnlineOrderPayment,
  revokePendingOnlineDiscount,
} = require('../../services/onlineDiscountLifecycleService');

describe('Online Discount Lifecycle Service', () => {
  const createMockPrisma = (initialOrder, initialGuest = null) => {
    let orderState = { ...initialOrder };
    let guestState = initialGuest ? { ...initialGuest } : null;
    const notes = [];
    const history = [];
    const notifications = [];
    const invoiceUpdates = [];

    const tx = {
      order: {
        findFirst: jest.fn(async () => orderState),
        findUnique: jest.fn(async () => orderState),
        update: jest.fn(async ({ data }) => {
          orderState = { ...orderState, ...data };
          return orderState;
        }),
      },
      guestOrder: {
        findFirst: jest.fn(async () => guestState),
        update: jest.fn(async ({ data }) => {
          guestState = { ...guestState, ...data };
          return guestState;
        }),
      },
      orderInvoice: {
        updateMany: jest.fn(async (args) => {
          invoiceUpdates.push(args);
          return { count: 1 };
        }),
      },
      orderNote: {
        create: jest.fn(async ({ data }) => {
          notes.push(data);
          return data;
        }),
      },
      orderStatusHistory: {
        create: jest.fn(async ({ data }) => {
          history.push(data);
          return data;
        }),
      },
      notification: {
        create: jest.fn(async ({ data }) => {
          notifications.push(data);
          return data;
        }),
      },
    };

    return {
      ...tx,
      $transaction: jest.fn(async (fn) => fn(tx)),
      _getState: () => ({ orderState, guestState, notes, history, notifications, invoiceUpdates }),
    };
  };

  test('confirmOnlineOrderPayment applies deferred 10% discount, syncs OrderInvoice & GuestOrder, and promotes PENDING -> CONFIRMED', async () => {
    const prisma = createMockPrisma(
      {
        id: 'ord-1',
        orderNumber: 'ORD-1001',
        companyId: 'cmleybpf70028juo2wwpmp8rt',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        paymentMethod: 'CREDIT_CARD',
        subtotal: 1100,
        shipping: 75,
        tax: 0,
        discount: 0,
        onlineDiscountAmount: 110,
        total: 1175,
        discountStatus: 'PENDING',
        discountSource: 'SYSTEM',
        metadata: JSON.stringify({
          walletDiscount: {
            percent: 10,
            discountAmount: 110,
            status: 'PENDING',
            appliedToTotal: false,
            payableOnlineAmount: 1065,
          },
          kashierSessionId: 'sess-1',
        }),
      },
      { id: 'g-1', orderNumber: 'ORD-1001', companyId: 'cmleybpf70028juo2wwpmp8rt' },
    );

    const res = await confirmOnlineOrderPayment({
      prisma,
      orderId: 'ord-1',
      companyId: 'cmleybpf70028juo2wwpmp8rt',
      sessionId: 'sess-1',
      resolvedPaymentMethod: 'CREDIT_CARD',
      source: 'KASHIER_WEBHOOK',
    });

    expect(res.found).toBe(true);
    expect(res.alreadyCompleted).toBe(false);
    expect(res.promotedToConfirmed).toBe(true);
    expect(res.discountApplied).toBe(110);
    expect(Number(res.order.discount)).toBe(110);
    expect(Number(res.order.total)).toBe(1065);
    expect(res.order.paymentStatus).toBe('COMPLETED');
    expect(res.order.status).toBe('CONFIRMED');
    expect(res.order.discountStatus).toBe('CONFIRMED');
    expect(res.order.discountApprovalStatus).toBe('AUTO_APPROVED_PAID');

    const { invoiceUpdates, guestState } = prisma._getState();
    expect(invoiceUpdates).toHaveLength(1);
    expect(invoiceUpdates[0].data.totalAmount).toBe(1065);
    expect(invoiceUpdates[0].data.paymentStatus).toBe('PAID');
    expect(guestState.finalTotal).toBe(1065);
    expect(guestState.discountStatus).toBe('CONFIRMED');
  });

  test('confirmOnlineOrderPayment is idempotent and never downgrades PROCESSING back to CONFIRMED', async () => {
    const prisma = createMockPrisma({
      id: 'ord-2',
      orderNumber: 'ORD-1002',
      companyId: 'cmleybpf70028juo2wwpmp8rt',
      status: 'PROCESSING',
      paymentStatus: 'COMPLETED',
      paymentMethod: 'CREDIT_CARD',
      subtotal: 1000,
      shipping: 50,
      tax: 0,
      discount: 100,
      onlineDiscountAmount: 100,
      total: 950,
      discountStatus: 'CONFIRMED',
      metadata: JSON.stringify({
        walletDiscount: { percent: 10, discountAmount: 100, status: 'CONFIRMED', appliedToTotal: true },
      }),
    });

    const res = await confirmOnlineOrderPayment({
      prisma,
      orderId: 'ord-2',
      companyId: 'cmleybpf70028juo2wwpmp8rt',
      source: 'KASHIER_WEBHOOK',
    });

    expect(res.alreadyCompleted).toBe(true);
    expect(res.order.status).toBe('PROCESSING');
  });

  test('revokePendingOnlineDiscount keeps status PENDING, marks FAILED + بدون خصم, invalidates sessionUrl, and notifies team', async () => {
    const prisma = createMockPrisma(
      {
        id: 'ord-3',
        orderNumber: 'ORD-1003',
        companyId: 'cmleybpf70028juo2wwpmp8rt',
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
        metadata: JSON.stringify({
          walletDiscount: {
            percent: 10,
            discountAmount: 70,
            status: 'PENDING',
            appliedToTotal: false,
            payableOnlineAmount: 700,
          },
          kashierSessionId: 'sess-3',
          kashierSessionUrl: 'https://payments.kashier.io/sess-3',
        }),
      },
      { id: 'g-3', orderNumber: 'ORD-1003', companyId: 'cmleybpf70028juo2wwpmp8rt' },
    );

    const res = await revokePendingOnlineDiscount({
      prisma,
      orderId: 'ord-3',
      companyId: 'cmleybpf70028juo2wwpmp8rt',
      reason: 'انتهاء مهلة الدفع الإلكتروني (60 دقيقة)',
      triggeredBy: 'CRON',
      markPaymentFailed: true,
      notifyTeam: true,
    });

    expect(res.skipped).toBe(false);
    expect(Number(res.order.discount)).toBe(0);
    expect(Number(res.order.total)).toBe(770);
    expect(res.order.status).toBe('PENDING');
    expect(res.order.paymentStatus).toBe('FAILED');
    expect(res.order.discountStatus).toBe('CANCELLED');
    expect(res.order.discountReason).toBe('بدون خصم');

    const { notifications, guestState, invoiceUpdates } = prisma._getState();
    expect(notifications).toHaveLength(1);
    expect(guestState.discountReason).toBe('بدون خصم');
    expect(invoiceUpdates[0].data.paymentStatus).toBe('CANCELLED');
  });
});
