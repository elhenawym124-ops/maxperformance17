/**
 * Regression tests for Turbo partial-return duplicate rows.
 *
 * Production webhook payload for a partial return uses:
 *   code: 39302808            (original shipment)
 *   order_number: "39302808R" (return shipment)
 * The previous code checked payload.code first, so isPartialReturn was false,
 * the original order got the R tracking code and duplicate shipment rows were
 * created. These tests pin the corrected behaviour.
 */

const mockPrisma = {
  $transaction: jest.fn(async (callback) => callback(mockPrisma)),
  company: { findUnique: jest.fn() },
  order: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  guestOrder: {
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  },
  shipment: {
    findFirst: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue({}),
    create: jest.fn().mockResolvedValue({ id: 'ship-created' }),
  },
  shippingCompany: {
    findFirst: jest.fn().mockResolvedValue({ id: 'carrier-turbo' }),
  },
  orderStatusHistory: {
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: async (fn) => fn(),
}));

jest.mock('../../services/orderService', () => ({
  updateOrderStatus: jest.fn().mockResolvedValue(undefined),
  updateGuestOrderStatus: jest.fn().mockResolvedValue(undefined),
}));

const mockEnsureReturnOrder = jest.fn();
jest.mock('../../services/partialReturnService', () => ({
  ensureReturnOrder: (...args) => mockEnsureReturnOrder(...args),
}));

jest.mock('../../services/socketService', () => ({
  getIO: () => null,
}));

jest.mock('../../services/orderEventLogger', () => ({
  logOrderEvent: jest.fn().mockResolvedValue(true),
  ORDER_EVENT_ACTIONS: { ORDER_UPDATED: 'ORDER_UPDATED' },
}));

const {
  syncTurboStatusToOrder,
  getPartialReturnCode,
  isReturnOrderNumber,
  stripReturnSuffix,
} = require('../../services/turboStatusSyncService');

const baseOriginalOrder = {
  id: 'orig-1',
  orderNumber: 'ORD-895446-341',
  companyId: 'swan-id',
  status: 'DELIVERED',
  paymentStatus: 'COMPLETED',
  turboShipmentStatus: 'delivered',
  turboTrackingNumber: '39302808',
  turboShipmentId: '39302808',
  turboMetadata: null,
  metadata: null,
  deliveredAt: new Date('2026-12-06T15:00:00.000Z'),
};

const baseReturnOrder = {
  id: 'ret-1',
  orderNumber: 'R-ORD-895446-341',
  companyId: 'swan-id',
  status: 'RETURNED',
  paymentStatus: 'PENDING',
  turboShipmentStatus: 'returned_received',
  turboTrackingNumber: '39302808R',
  turboShipmentId: '39302808R',
  turboMetadata: null,
  metadata: null,
};

describe('Turbo partial-return duplicate protection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.findUnique.mockResolvedValue({ settings: '{}' });
    mockPrisma.order.update.mockImplementation(async ({ where }) => ({
      ...(where?.id === 'ret-1' ? baseReturnOrder : baseOriginalOrder),
    }));
  });

  test('helpers detect R code from order_number even when code is numeric', () => {
    expect(
      getPartialReturnCode({
        code: 39302808,
        bar_code: 39302808,
        order_number: '39302808R',
        isWebhook: true,
      })
    ).toBe('39302808R');
    expect(getPartialReturnCode({ code: '39302808', bar_code: '39302808' })).toBeNull();
    expect(isReturnOrderNumber('R-ORD-895446-341')).toBe(true);
    expect(isReturnOrderNumber('ORD-895446-341')).toBe(false);
    expect(stripReturnSuffix('39302808R')).toBe('39302808');
  });

  test('webhook with code=39302808 + order_number=39302808R syncs R-ORD only and leaves original untouched', async () => {
    mockPrisma.order.findFirst
      .mockResolvedValueOnce({ ...baseOriginalOrder })
      .mockResolvedValueOnce({ ...baseReturnOrder });
    mockEnsureReturnOrder.mockResolvedValue({ ...baseReturnOrder });

    const res = await syncTurboStatusToOrder({
      orderId: '39302808R',
      orderNumber: '39302808R',
      companyId: 'swan-id',
      rawStatus: '5',
      payload: {
        code: 39302808,
        bar_code: 39302808,
        order_number: '39302808R',
        invoice_number: 'ORD-895446-341',
        status: '5',
        status_text: 'مرتجعات وصلتني',
        isWebhook: true,
        source: 'webhook',
      },
    });

    expect(res.success).toBe(true);
    expect(res.isPartialReturn).toBe(true);
    expect(res.returnOrderNumber).toBe('R-ORD-895446-341');
    expect(mockEnsureReturnOrder).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'orig-1' }),
      '39302808R',
      expect.any(String)
    );

    // The original order must NOT be updated with the return tracking code.
    const updatedIds = mockPrisma.order.update.mock.calls.map(([arg]) => arg.where.id);
    expect(updatedIds).toEqual(['ret-1']);
    const returnUpdate = mockPrisma.order.update.mock.calls[0][0].data;
    expect(returnUpdate.turboTrackingNumber).toBeUndefined();
    expect(returnUpdate.turboShipmentId).toBeUndefined();

    // Shipment row created only for the R-ORD order.
    expect(mockPrisma.shipment.create).toHaveBeenCalledTimes(1);
    const createdShipment = mockPrisma.shipment.create.mock.calls[0][0].data;
    expect(createdShipment.orderId).toBe('ret-1');
    expect(createdShipment.trackingNumber).toBe('39302808R');
    expect(createdShipment.externalShipmentId).toBe('39302808R');
  });

  test('still creates/syncs return order when original is not DELIVERED yet (no overwrite)', async () => {
    const pendingOriginal = { ...baseOriginalOrder, status: 'SHIPPED', paymentStatus: 'PENDING' };
    mockPrisma.order.findFirst
      .mockResolvedValueOnce(pendingOriginal)
      .mockResolvedValueOnce({ ...baseReturnOrder });
    mockEnsureReturnOrder.mockResolvedValue({ ...baseReturnOrder });

    const res = await syncTurboStatusToOrder({
      orderId: 'OR-1',
      orderNumber: 'ORD-895446-341',
      companyId: 'swan-id',
      rawStatus: '5',
      payload: { code: '39302808R', order_number: '39302808R', isWebhook: true, source: 'webhook' },
    });

    expect(res.isPartialReturn).toBe(true);
    expect(mockPrisma.order.update.mock.calls.map(([arg]) => arg.where.id)).toEqual(['ret-1']);
    expect(mockPrisma.order.update.mock.calls[0][0].data.turboTrackingNumber).toBeUndefined();
  });

  test('syncing an existing R-ORD order updates only its own row and never creates R-R-ORD', async () => {
    mockPrisma.order.findFirst.mockResolvedValueOnce({ ...baseReturnOrder });
    mockPrisma.shipment.findFirst.mockResolvedValueOnce({
      id: 'ret-ship-1',
      metadata: null,
      carrierType: 'TURBO',
    });

    const res = await syncTurboStatusToOrder({
      orderId: 'ret-1',
      orderNumber: 'R-ORD-895446-341',
      companyId: 'swan-id',
      rawStatus: '5',
      payload: { code: '39302808R', order_number: '39302808R', isWebhook: true, source: 'webhook' },
    });

    expect(res.success).toBe(true);
    expect(mockEnsureReturnOrder).not.toHaveBeenCalled();
    const updatedIds = mockPrisma.order.update.mock.calls.map(([arg]) => arg.where.id);
    expect(updatedIds).toEqual(['ret-1']);

    // Shipment lookup is scoped to the order itself, not by shared tracking number.
    const shipmentFindWhere = mockPrisma.shipment.findFirst.mock.calls[0][0].where;
    expect(shipmentFindWhere.orderId).toBe('ret-1');
    expect(shipmentFindWhere.OR).toBeUndefined();
    expect(mockPrisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ret-ship-1' } })
    );
    expect(mockPrisma.shipment.create).not.toHaveBeenCalled();
  });

  test('regular order sync updates its own TURBO shipment in place instead of creating a duplicate', async () => {
    mockPrisma.order.findFirst.mockResolvedValueOnce({
      ...baseOriginalOrder,
      status: 'SHIPPED',
      paymentStatus: 'PENDING',
    });
    mockPrisma.shipment.findFirst.mockResolvedValueOnce({
      id: 'orig-ship-1',
      metadata: null,
      carrierType: 'TURBO',
    });

    await syncTurboStatusToOrder({
      orderId: 'orig-1',
      orderNumber: 'ORD-895446-341',
      companyId: 'swan-id',
      rawStatus: '7',
      payload: {
        code: 39302808,
        order_number: '39302808',
        bar_code: 39302808,
        status_code: 7,
        status_name: 'تم التسليم',
        isWebhook: true,
        source: 'webhook',
      },
    });

    const shipmentFindWhere = mockPrisma.shipment.findFirst.mock.calls[0][0].where;
    expect(shipmentFindWhere).toEqual(
      expect.objectContaining({ companyId: 'swan-id', orderId: 'orig-1' })
    );
    expect(shipmentFindWhere.OR).toBeUndefined();
    expect(mockPrisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'orig-ship-1' } })
    );
    expect(mockPrisma.shipment.create).not.toHaveBeenCalled();
  });

  test('does not overwrite a non-TURBO shipment row with Turbo tracking/status', async () => {
    mockPrisma.order.findFirst.mockResolvedValueOnce({
      ...baseOriginalOrder,
      status: 'SHIPPED',
      paymentStatus: 'PENDING',
    });
    mockPrisma.shipment.findFirst.mockResolvedValueOnce({
      id: 'mega-ship-1',
      metadata: null,
      carrierType: 'MEGA',
    });

    await syncTurboStatusToOrder({
      orderId: 'orig-1',
      orderNumber: 'ORD-895446-341',
      companyId: 'swan-id',
      rawStatus: '7',
      payload: {
        code: 39302808,
        order_number: '39302808',
        status_code: 7,
        status_name: 'تم التسليم',
        isWebhook: true,
        source: 'webhook',
      },
    });

    expect(mockPrisma.shipment.update).not.toHaveBeenCalled();
    expect(mockPrisma.shipment.create).not.toHaveBeenCalled();
  });

  test('does not fabricate deliveredAt or collectedAt on delayed REMITTED backfill without carrier delivery date', async () => {
    mockPrisma.order.findFirst.mockResolvedValueOnce({
      ...baseOriginalOrder,
      status: 'SHIPPED',
      paymentStatus: 'PENDING',
      turboShipmentStatus: 'turbo_saved',
      deliveredAt: null,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    });
    mockPrisma.shipment.findFirst.mockResolvedValueOnce({
      id: 'orig-ship-remit',
      status: 'turbo_saved',
      shippingCompanyId: 'carrier-turbo',
      codAmount: 500,
      collectedAmount: null,
      collectedAt: null,
      metadata: null,
      carrierType: 'TURBO',
    });

    await syncTurboStatusToOrder({
      orderId: 'orig-1',
      orderNumber: 'ORD-895446-341',
      companyId: 'swan-id',
      rawStatus: '8',
      payload: {
        code: 39302808,
        status: 'remitted',
        status_code: '8',
      },
    });

    const orderService = require('../../services/orderService');
    expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
      'ORD-895446-341',
      'swan-id',
      'DELIVERED',
      expect.any(String),
      'SYSTEM',
      'Turbo Sync',
      null,
      true,
      expect.objectContaining({ skipAutoDeliveredAt: true })
    );
    const orderUpdateData = mockPrisma.order.update.mock.calls[0][0].data;
    expect(orderUpdateData.deliveredAt).toBeUndefined();
    const shipmentUpdateData = mockPrisma.shipment.update.mock.calls[0][0].data;
    expect(shipmentUpdateData.collectedAt).toBeUndefined();
    expect(shipmentUpdateData.status).toBe('remitted');
  });
});
