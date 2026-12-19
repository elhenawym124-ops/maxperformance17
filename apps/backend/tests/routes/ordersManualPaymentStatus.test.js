const express = require('express');
const request = require('supertest');

let mockCurrentUser = {
  id: 'user-admin-1',
  companyId: 'company-1',
  role: 'COMPANY_ADMIN',
  firstName: 'Admin',
  lastName: 'User',
};

const mockPrisma = {
  order: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  guestOrder: {
    findFirst: jest.fn(),
  },
  orderStatusConfig: {
    findFirst: jest.fn().mockResolvedValue({ allowStatusEdit: true }),
    findMany: jest.fn().mockResolvedValue([]),
  },
};

const mockConfirmOnlineOrderPayment = jest.fn();
const mockRevokePendingOnlineDiscount = jest.fn();
const mockApplyCashbackForPaidOrder = jest.fn();
const mockProcessOrderAutoEnrollment = jest.fn();

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { ...mockCurrentUser };
    next();
  },
  requireCompanyAccess: (_req, _res, next) => next(),
  requireRole: () => (_req, _res, next) => next(),
}));

jest.mock('../../middleware/rbacMiddleware', () => ({
  requireDbPermission: () => (_req, _res, next) => next(),
  requirePermission: () => (_req, _res, next) => next(),
}));

jest.mock('../../middleware/checkAppAccess', () => ({
  checkAppAccess: () => (_req, _res, next) => next(),
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));

jest.mock('../../services/socketService', () => ({
  getIO: () => ({ to: () => ({ emit: jest.fn() }) }),
}));

jest.mock('../../services/onlineDiscountLifecycleService', () => ({
  confirmOnlineOrderPayment: (...args) => mockConfirmOnlineOrderPayment(...args),
  revokePendingOnlineDiscount: (...args) => mockRevokePendingOnlineDiscount(...args),
}));

jest.mock('../../services/cashbackService', () => ({
  applyCashbackForPaidOrder: (...args) => mockApplyCashbackForPaidOrder(...args),
}));

jest.mock('../../services/academyService', () => ({
  processOrderAutoEnrollment: (...args) => mockProcessOrderAutoEnrollment(...args),
}));

describe('Orders Manual Payment Status Guard — POST /orders-new/simple/:orderNumber/payment-status (ba1f9f6f)', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    const ordersRouter = require('../../routes/orders');
    app.use('/orders-new', ordersRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentUser = {
      id: 'user-admin-1',
      companyId: 'company-1',
      role: 'COMPANY_ADMIN',
      firstName: 'Admin',
      lastName: 'User',
    };
    mockPrisma.order.update.mockResolvedValue({});
    mockPrisma.guestOrder.findFirst.mockResolvedValue(null);
    mockConfirmOnlineOrderPayment.mockResolvedValue({ found: true, alreadyCompleted: false });
    mockRevokePendingOnlineDiscount.mockResolvedValue({ found: true, skipped: false });
    mockApplyCashbackForPaidOrder.mockResolvedValue({ applied: false });
    mockProcessOrderAutoEnrollment.mockResolvedValue({ enrolled: 0 });
  });

  test('manual PAID on a regular COD order records COMPLETED and statusHistory without modifying total or calling lifecycle', async () => {
    const codOrder = {
      id: 'ord-cod-1',
      orderNumber: 'ORD-COD-100',
      companyId: 'company-1',
      status: 'CONFIRMED',
      paymentMethod: 'CASH',
      paymentStatus: 'PENDING',
      subtotal: 400,
      shipping: 50,
      discount: 0,
      total: 450,
      discountStatus: null,
      onlineDiscountAmount: 0,
      metadata: '{}',
    };
    mockPrisma.order.findFirst.mockResolvedValueOnce(codOrder);

    const res = await request(app)
      .post('/orders-new/simple/ORD-COD-100/payment-status')
      .send({ paymentStatus: 'PAID', notes: 'تم التحصيل نقداً عند الاستلام' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.paymentStatus).toBe('PAID');

    expect(mockConfirmOnlineOrderPayment).not.toHaveBeenCalled();
    expect(mockRevokePendingOnlineDiscount).not.toHaveBeenCalled();
    expect(mockPrisma.order.update).toHaveBeenCalledTimes(1);

    const updateArgs = mockPrisma.order.update.mock.calls[0][0];
    expect(updateArgs.where).toEqual({ id: 'ord-cod-1' });
    expect(updateArgs.data.paymentStatus).toBe('COMPLETED');
    // The payment note goes to statusHistory only, never over the order's own notes.
    expect(updateArgs.data.notes).toBeUndefined();
    expect(updateArgs.data.statusHistory.create.reason).toContain('تم التحصيل نقداً عند الاستلام');
    expect(updateArgs.data.total).toBeUndefined();
    expect(updateArgs.data.discount).toBeUndefined();
    expect(updateArgs.data.statusHistory.create).toEqual(
      expect.objectContaining({
        status: 'CONFIRMED',
        oldStatus: 'CONFIRMED',
        changedBy: 'user-admin-1',
      }),
    );

    expect(mockApplyCashbackForPaidOrder).toHaveBeenCalledWith({
      orderId: 'ord-cod-1',
      companyId: 'company-1',
      changedBy: 'user-admin-1',
    });
  });

  test('"في انتظار الدفع" (PAYMENT_PENDING) is stored as PENDING instead of crashing', async () => {
    mockPrisma.order.findFirst.mockResolvedValueOnce({
      id: 'ord-pp-1', orderNumber: 'ORD-PP-1', companyId: 'company-1', status: 'CANCELLED',
      paymentMethod: 'CASH', paymentStatus: 'COMPLETED', discountStatus: null, onlineDiscountAmount: 0, metadata: '{}',
    });

    const res = await request(app)
      .post('/orders-new/simple/ORD-PP-1/payment-status')
      .send({ paymentStatus: 'PAYMENT_PENDING', notes: 'لم يُحصَّل' });

    expect(res.status).toBe(200);
    const updateArgs = mockPrisma.order.update.mock.calls[0][0];
    expect(updateArgs.data.paymentStatus).toBe('PENDING');
    expect(updateArgs.data.notes).toBeUndefined();
  });

  test('payment statuses the order enum cannot store are refused with 400, not a 500', async () => {
    mockPrisma.order.findFirst.mockResolvedValueOnce({
      id: 'ord-oh-1', orderNumber: 'ORD-OH-1', companyId: 'company-1', status: 'CONFIRMED',
      paymentMethod: 'CASH', paymentStatus: 'PENDING', discountStatus: null, onlineDiscountAmount: 0, metadata: '{}',
    });

    const res = await request(app)
      .post('/orders-new/simple/ORD-OH-1/payment-status')
      .send({ paymentStatus: 'ON_HOLD' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
  });

  test('manual FAILED on an order without pending online discount updates paymentStatus directly without revoking or touching total', async () => {
    const couponOrder = {
      id: 'ord-coupon-1',
      orderNumber: 'ORD-COUPON-200',
      companyId: 'company-1',
      status: 'PENDING',
      paymentMethod: 'CASH',
      paymentStatus: 'PENDING',
      subtotal: 450,
      shipping: 50,
      discount: 50,
      total: 450,
      discountStatus: 'CONFIRMED',
      onlineDiscountAmount: 0,
      metadata: JSON.stringify({ coupon: { code: 'SAVE50' } }),
    };
    mockPrisma.order.findFirst.mockResolvedValueOnce(couponOrder);

    const res = await request(app)
      .post('/orders-new/simple/ORD-COUPON-200/payment-status')
      .send({ paymentStatus: 'FAILED', notes: 'فشل التحصيل' });

    expect(res.status).toBe(200);
    expect(mockConfirmOnlineOrderPayment).not.toHaveBeenCalled();
    expect(mockRevokePendingOnlineDiscount).not.toHaveBeenCalled();
    expect(mockPrisma.order.update).toHaveBeenCalledTimes(1);

    const updateArgs = mockPrisma.order.update.mock.calls[0][0];
    expect(updateArgs.data.paymentStatus).toBe('FAILED');
    expect(updateArgs.data.total).toBeUndefined();
    expect(updateArgs.data.discount).toBeUndefined();
  });

  test('manual PAID on an order with discountStatus=PENDING invokes confirmOnlineOrderPayment', async () => {
    const pendingOrder = {
      id: 'ord-online-1',
      orderNumber: 'ORD-ONLINE-300',
      companyId: 'company-1',
      status: 'PENDING',
      paymentMethod: 'CREDIT_CARD',
      paymentStatus: 'PENDING',
      subtotal: 500,
      shipping: 50,
      discount: 0,
      total: 550,
      discountStatus: 'PENDING',
      onlineDiscountAmount: 0,
      metadata: '{}',
    };
    mockPrisma.order.findFirst.mockResolvedValueOnce(pendingOrder);

    const res = await request(app)
      .post('/orders-new/simple/ORD-ONLINE-300/payment-status')
      .send({ paymentStatus: 'PAID' });

    expect(res.status).toBe(200);
    expect(mockConfirmOnlineOrderPayment).toHaveBeenCalledTimes(1);
    expect(mockConfirmOnlineOrderPayment).toHaveBeenCalledWith({
      prisma: mockPrisma,
      orderId: 'ord-online-1',
      companyId: 'company-1',
      source: 'MANUAL_ADMIN:user-admin-1',
    });
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
  });

  test('manual COMPLETED on an order with onlineDiscountAmount > 0 invokes confirmOnlineOrderPayment', async () => {
    const onlineAmtOrder = {
      id: 'ord-online-2',
      orderNumber: 'ORD-ONLINE-301',
      companyId: 'company-1',
      status: 'PENDING',
      paymentMethod: 'CREDIT_CARD',
      paymentStatus: 'PENDING',
      discountStatus: null,
      onlineDiscountAmount: 50,
      metadata: '{}',
    };
    mockPrisma.order.findFirst.mockResolvedValueOnce(onlineAmtOrder);

    const res = await request(app)
      .post('/orders-new/simple/ORD-ONLINE-301/payment-status')
      .send({ paymentStatus: 'COMPLETED' });

    expect(res.status).toBe(200);
    expect(mockConfirmOnlineOrderPayment).toHaveBeenCalledTimes(1);
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
  });

  test('manual FAILED on an order with metadata.walletDiscount.status=PENDING invokes revokePendingOnlineDiscount', async () => {
    const metaPendingOrder = {
      id: 'ord-online-3',
      orderNumber: 'ORD-ONLINE-302',
      companyId: 'company-1',
      status: 'PENDING',
      paymentMethod: 'WALLET',
      paymentStatus: 'PENDING',
      discountStatus: null,
      onlineDiscountAmount: 0,
      metadata: JSON.stringify({
        walletDiscount: {
          percent: 10,
          discountAmount: 45,
          status: 'PENDING',
        },
      }),
    };
    mockPrisma.order.findFirst.mockResolvedValueOnce(metaPendingOrder);

    const res = await request(app)
      .post('/orders-new/simple/ORD-ONLINE-302/payment-status')
      .send({ paymentStatus: 'FAILED', notes: 'تعذّر التحويل' });

    expect(res.status).toBe(200);
    expect(mockRevokePendingOnlineDiscount).toHaveBeenCalledTimes(1);
    expect(mockRevokePendingOnlineDiscount).toHaveBeenCalledWith({
      prisma: mockPrisma,
      orderId: 'ord-online-3',
      companyId: 'company-1',
      reason: 'تعذّر التحويل',
      triggeredBy: 'user-admin-1',
      markPaymentFailed: true,
    });
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
  });
});
