/**
 * Unit tests for Turbo Webhook Delivery Recovery on Exchanged Orders
 *
 * Verifies that when carrier confirms delivery (e.g. status 7 / 'delivered')
 * for an order that was prematurely transitioned to EXCHANGED:
 * 1. Order status is restored to DELIVERED.
 * 2. deliveredAt timestamp is recorded.
 * 3. orderService.updateOrderStatus is invoked with correct companyId and timeline note.
 * 4. OrderStatusHistory and audit event logging occur.
 * 5. Non-delivery statuses (e.g. out for delivery) do NOT falsely mark it as DELIVERED.
 */

'use strict';

const mockPrisma = {
  $transaction: jest.fn(async (callback) => {
    if (typeof callback === 'function') {
      return callback(mockPrisma);
    }
    return callback;
  }),
  company: {
    findUnique: jest.fn(),
  },
  order: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  guestOrder: {
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  },
  shipment: {
    findFirst: jest.fn().mockResolvedValue(null),
    update: jest.fn(),
    create: jest.fn(),
  },
  shippingCompany: {
    findFirst: jest.fn().mockResolvedValue({ id: 'carrier-turbo' }),
  },
  orderStatusHistory: {
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({ id: 'hist-1' }),
  },
  activityLog: {
    create: jest.fn().mockResolvedValue({ id: 'act-1' }),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: async (fn) => fn(),
}));

jest.mock('../../services/orderService', () => ({
  updateOrderStatus: jest.fn(),
  updateGuestOrderStatus: jest.fn(),
}));

jest.mock('../../services/partialReturnService', () => ({
  ensureReturnOrder: jest.fn(),
}));

jest.mock('../../services/socketService', () => ({
  getIO: () => null,
}));

jest.mock('../../services/orderEventLogger', () => ({
  logOrderEvent: jest.fn().mockResolvedValue(true),
  ORDER_EVENT_ACTIONS: {
    ORDER_UPDATED: 'ORDER_UPDATED',
  },
}));

const { syncTurboStatusToOrder } = require('../../services/turboStatusSyncService');
const orderService = require('../../services/orderService');
const { logOrderEvent } = require('../../services/orderEventLogger');

describe('Turbo Webhook - Exchanged Order Delivery Recovery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.findUnique.mockResolvedValue(null);
  });

  test('recovers an EXCHANGED order to DELIVERED when carrier webhook sends status 7 / delivered', async () => {
    const existingExchangedOrder = {
      id: 'cmwxp6yd6000108l0h7q12345',
      orderNumber: 'ORD-343110-470',
      companyId: 'swan-company-id',
      status: 'EXCHANGED',
      turboShipmentStatus: 'turbo_sent',
      turboTrackingNumber: 'TRB-889900',
      turboShipmentId: 'TRB-889900',
      deliveredAt: null,
      turboMetadata: null,
    };

    mockPrisma.order.findFirst.mockResolvedValue(existingExchangedOrder);
    mockPrisma.order.update.mockResolvedValue({
      ...existingExchangedOrder,
      status: 'DELIVERED',
      turboShipmentStatus: 'delivered',
      deliveredAt: new Date('2026-11-29T16:46:00.000Z'),
    });

    const webhookPayload = {
      code: 'TRB-889900',
      order_number: 'TRB-889900',
      remote_order_id: 'ORD-343110-470',
      status_code: 7,
      status_name: 'تم التسليم',
      captain_name: 'باسم محسن',
      delivered_at: '2026-11-29T16:46:00.000Z',
      isWebhook: true,
      source: 'webhook',
    };

    const result = await syncTurboStatusToOrder({
      orderId: existingExchangedOrder.id,
      orderNumber: existingExchangedOrder.orderNumber,
      companyId: null, // Global webhook lookup
      rawStatus: 7,
      payload: webhookPayload,
    });

    expect(result.success).toBe(true);

    // 1. orderService.updateOrderStatus should be invoked with DELIVERED and fallback companyId
    expect(orderService.updateOrderStatus).toHaveBeenCalledTimes(1);
    const [orderNumber, companyId, status, notes, userId, userName, existing, isOverride, options] =
      orderService.updateOrderStatus.mock.calls[0];

    expect(orderNumber).toBe('ORD-343110-470');
    expect(companyId).toBe('swan-company-id');
    expect(status).toBe('DELIVERED');
    expect(userId).toBe('SYSTEM');
    expect(userName).toBe('Turbo Sync');
    expect(notes).toContain('باسم محسن');
    expect(notes).toContain('تحديث تلقائي من تربو بعد الاستبدال');
    expect(options).toEqual(
      expect.objectContaining({
        skipCallAttemptGuard: true,
        skipTransitionValidation: true,
        source: 'turbo_webhook',
      })
    );

    // 2. Direct database update must set status to DELIVERED and populate deliveredAt
    expect(mockPrisma.order.update).toHaveBeenCalledTimes(1);
    const updateCallData = mockPrisma.order.update.mock.calls[0][0].data;
    expect(updateCallData.status).toBe('DELIVERED');
    expect(updateCallData.turboShipmentStatus).toBe('delivered');
    expect(updateCallData.deliveredAt).toEqual(new Date('2026-11-29T16:46:00.000Z'));
    expect(updateCallData.turboCaptainName).toBe('باسم محسن');

    // 3. Status history fallback and audit event logger
    expect(logOrderEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'swan-company-id',
        orderId: existingExchangedOrder.id,
        orderNumber: existingExchangedOrder.orderNumber,
        action: 'ORDER_UPDATED',
        actorId: 'SYSTEM',
      })
    );
  });

  test('does not alter EXCHANGED status when webhook is intermediate (e.g. out for delivery)', async () => {
    const existingExchangedOrder = {
      id: 'cmwxp6yd6000108l0h7q12345',
      orderNumber: 'ORD-343110-470',
      companyId: 'swan-company-id',
      status: 'EXCHANGED',
      turboShipmentStatus: 'turbo_sent',
      turboTrackingNumber: 'TRB-889900',
      turboShipmentId: 'TRB-889900',
      deliveredAt: null,
      turboMetadata: null,
    };

    mockPrisma.order.findFirst.mockResolvedValue(existingExchangedOrder);
    mockPrisma.order.update.mockResolvedValue(existingExchangedOrder);

    const intermediatePayload = {
      code: 'TRB-889900',
      order_number: 'TRB-889900',
      remote_order_id: 'ORD-343110-470',
      status_code: 3, // processing / out with captain
      status_name: 'قيد التوصيل',
      captain_name: 'باسم محسن',
      isWebhook: true,
      source: 'webhook',
    };

    await syncTurboStatusToOrder({
      orderId: existingExchangedOrder.id,
      orderNumber: existingExchangedOrder.orderNumber,
      companyId: 'swan-company-id',
      rawStatus: 3,
      payload: intermediatePayload,
    });

    // orderService.updateOrderStatus should NOT be called to change to DELIVERED
    if (orderService.updateOrderStatus.mock.calls.length > 0) {
      const targetStatus = orderService.updateOrderStatus.mock.calls[0][2];
      expect(targetStatus).not.toBe('DELIVERED');
    }

    // Direct update must not have set status: DELIVERED
    const updateCallData = mockPrisma.order.update.mock.calls[0][0].data;
    expect(updateCallData.status).not.toBe('DELIVERED');
    expect(updateCallData.deliveredAt).toBeUndefined();
  });

  test('protects already DELIVERED order from status downgrade when receiving conflicting webhook', async () => {
    const existingDeliveredOrder = {
      id: 'order-already-delivered',
      orderNumber: 'ORD-999',
      companyId: 'swan-company-id',
      status: 'DELIVERED',
      turboShipmentStatus: 'delivered',
      deliveredAt: new Date('2026-11-20T10:00:00.000Z'),
    };

    mockPrisma.order.findFirst.mockResolvedValue(existingDeliveredOrder);
    mockPrisma.order.update.mockResolvedValue(existingDeliveredOrder);

    const delayedPayload = {
      code: 'TRB-999',
      order_number: 'TRB-999',
      remote_order_id: 'ORD-999',
      status_code: 4, // delayed
      status_name: 'مؤجل',
      isWebhook: true,
      source: 'webhook',
    };

    await syncTurboStatusToOrder({
      orderId: existingDeliveredOrder.id,
      orderNumber: existingDeliveredOrder.orderNumber,
      companyId: 'swan-company-id',
      rawStatus: 4,
      payload: delayedPayload,
    });

    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    const updateCallData = mockPrisma.order.update.mock.calls[0][0].data;
    expect(updateCallData.turboShipmentStatus).toBe('delivered');
  });
});
