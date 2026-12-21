/**
 * Regression test: turbo auto-sync (webhook / sync-status / refresh) must route
 * order.status changes through orderService.updateOrderStatus / updateGuestOrderStatus
 * so WhatsApp notifications + statusHistory fire — exactly like the manual button.
 * See PRODUCTION-FIX (turbo-notification-gap) in turboStatusSyncService.js.
 */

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
    findUnique: jest.fn(),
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
    create: jest.fn(),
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

const { syncTurboStatusToOrder, getCompanyTurboMapping } = require('../../services/turboStatusSyncService');
const orderService = require('../../services/orderService');

// Swan-like custom mapping: turbo `processing` (code 3) → SHIPPED
const swanLikeSettings = JSON.stringify({
  turboStatusMapping: {
    processing: { orderStatus: 'SHIPPED' },
  },
});

const baseOrder = {
  id: 'order-1',
  orderNumber: 'ORD-100',
  companyId: 'company-1',
  status: 'PENDING',
  turboShipmentStatus: 'turbo_sent',
  turboMetadata: null,
  turboShipmentId: 'SHIP-1',
  turboTrackingNumber: 'SHIP-1',
  turboCaptainName: null,
  turboCaptainPhone: null,
  turboBranchName: null,
  turboBranchPhone: null,
  turboDelayReason: null,
  turboReturnReason: null,
  turboExpectedBranch: null,
};

describe('turboStatusSyncService auto status change → notification routing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.findUnique.mockResolvedValue({ settings: swanLikeSettings });
    mockPrisma.order.findFirst.mockResolvedValue({ ...baseOrder });
    mockPrisma.order.update.mockResolvedValue({ ...baseOrder, status: 'SHIPPED' });
  });

  test('routes a status change through orderService.updateOrderStatus (so WhatsApp + history fire)', async () => {
    await syncTurboStatusToOrder({
      orderId: 'order-1',
      orderNumber: 'ORD-100',
      companyId: 'company-1',
      rawStatus: '3', // turbo processing → custom mapping SHIPPED
      payload: { code: 'ORD-100', isWebhook: true, source: 'webhook' },
      isGuestOrder: false,
    });

    expect(orderService.updateOrderStatus).toHaveBeenCalledTimes(1);
    const [orderNumber, companyId, status, notes, userId, userName, existing, isOverride, options] =
      orderService.updateOrderStatus.mock.calls[0];
    expect(orderNumber).toBe('ORD-100');
    expect(companyId).toBe('company-1');
    expect(status).toBe('SHIPPED');
    expect(userId).toBe('SYSTEM');
    expect(isOverride).toBe(true);
    expect(options).toEqual(expect.objectContaining({ skipCallAttemptGuard: true, skipTransitionValidation: true }));
    expect(String(notes)).toContain('تربو');

    // Direct turbo-metadata update must still happen
    expect(mockPrisma.order.update).toHaveBeenCalledTimes(1);
    const updateData = mockPrisma.order.update.mock.calls[0][0].data;
    expect(updateData.turboShipmentStatus).toBe('processing');
  });

  test('does NOT call updateOrderStatus when the order status is already the target', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({ ...baseOrder, status: 'SHIPPED' });

    await syncTurboStatusToOrder({
      orderId: 'order-1',
      orderNumber: 'ORD-100',
      companyId: 'company-1',
      rawStatus: '3',
      payload: { code: 'ORD-100', isWebhook: true, source: 'webhook' },
      isGuestOrder: false,
    });

    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    expect(mockPrisma.order.update).toHaveBeenCalledTimes(1);
  });

  test('routes guest order status changes through updateGuestOrderStatus', async () => {
    mockPrisma.guestOrder.findFirst.mockResolvedValue({
      id: 'guest-1',
      orderNumber: 'GORD-200',
      companyId: 'company-1',
      status: 'PENDING',
      metadata: null,
      turboShipmentStatus: 'turbo_sent',
    });
    mockPrisma.guestOrder.update.mockResolvedValue({ id: 'guest-1', status: 'SHIPPED' });

    await syncTurboStatusToOrder({
      orderId: 'guest-1',
      orderNumber: 'GORD-200',
      companyId: 'company-1',
      rawStatus: '3',
      payload: { code: 'GORD-200', isWebhook: true, source: 'webhook' },
      isGuestOrder: true,
    });

    expect(orderService.updateGuestOrderStatus).toHaveBeenCalledTimes(1);
    const [orderNumber, companyId, status, , , , existing, options] =
      orderService.updateGuestOrderStatus.mock.calls[0];
    expect(orderNumber).toBe('GORD-200');
    expect(companyId).toBe('company-1');
    expect(status).toBe('SHIPPED');
    expect(options).toEqual({ skipCallAttemptGuard: true, skipTransitionValidation: true });
    expect(mockPrisma.guestOrder.update).toHaveBeenCalledTimes(1);
  });

  test('status note shows the Arabic turbo label instead of the raw canonical code', async () => {
    mockPrisma.order.update.mockResolvedValue({ ...baseOrder, status: 'RETURNED' });

    await syncTurboStatusToOrder({
      orderId: 'order-1',
      orderNumber: 'ORD-100',
      companyId: 'company-1',
      rawStatus: '5', // returned_to_company
      payload: { code: 'ORD-100', isWebhook: true, source: 'webhook', return_reason: 'رفض الاستلام' },
      isGuestOrder: false,
    });

    expect(orderService.updateOrderStatus).toHaveBeenCalledTimes(1);
    const notes = orderService.updateOrderStatus.mock.calls[0][3];
    expect(notes).toBe('رفض الاستلام (تحديث تلقائي من تربو - مرتجعات بالشركة)');
    // Canonical code is still what gets stored.
    expect(mockPrisma.order.update.mock.calls[0][0].data.turboShipmentStatus).toBe('returned_to_company');
  });

  test('status note omits unknown canonical codes', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({ turboStatusMapping: { mystery_code: { orderStatus: 'SHIPPED' } } }),
    });

    await syncTurboStatusToOrder({
      orderId: 'order-1',
      orderNumber: 'ORD-100',
      companyId: 'company-1',
      rawStatus: 'mystery_code',
      payload: { code: 'ORD-100', isWebhook: true, source: 'webhook' },
      isGuestOrder: false,
    });

    expect(orderService.updateOrderStatus).toHaveBeenCalledTimes(1);
    expect(orderService.updateOrderStatus.mock.calls[0][3]).toBe('تحديث تلقائي من تربو');
  });

  test('keeps working (does not throw) when orderService update fails — falls back to direct status write', async () => {
    orderService.updateOrderStatus.mockRejectedValue(new Error('transition blocked'));

    const result = await syncTurboStatusToOrder({
      orderId: 'order-1',
      orderNumber: 'ORD-100',
      companyId: 'company-1',
      rawStatus: '3',
      payload: { code: 'ORD-100', isWebhook: true, source: 'webhook' },
      isGuestOrder: false,
    });

    expect(result.success).toBe(true);
    // direct update still applied the status (previous behavior preserved)
    const updateData = mockPrisma.order.update.mock.calls[0][0].data;
    expect(updateData.status).toBe('SHIPPED');
  });
});

describe('turboStatusSyncService per-account mapping resolution', () => {
  const accountSettings = JSON.stringify({
    carrierStatusMappings: {
      TURBO: {
        mapping: {
          PROCESSING: { orderStatus: 'SHIPPED', paymentStatus: null },
        },
      },
    },
    carrierStatusAccountMappings: {
      'turbo-account-2': {
        providerKey: 'TURBO',
        mapping: {
          PROCESSING: { orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' },
        },
      },
    },
  });

  beforeEach(() => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: accountSettings });
    mockPrisma.order.findFirst.mockReset();
    mockPrisma.order.findUnique.mockReset();
    mockPrisma.order.findUnique.mockResolvedValue(null);
    mockPrisma.shipment.findFirst.mockReset();
    mockPrisma.shipment.findFirst.mockResolvedValue(null);
  });

  test('resolves the override from the TURBO shipment when orderId is the order number', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-real-1',
      orderNumber: 'ORD-900',
      shippingCompanyId: null,
      shipments: [
        { id: 'shipment-turbo-2', carrierType: 'TURBO', shippingCompanyId: 'turbo-account-2' },
      ],
    });

    const mapping = await getCompanyTurboMapping('company-1', 'ORD-900');

    expect(mapping?.processing).toEqual({ orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' });
    expect(mockPrisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'company-1',
          OR: expect.arrayContaining([{ id: 'ORD-900' }, { orderNumber: 'ORD-900' }]),
        }),
      }),
    );
  });

  test('resolves the override from the TURBO shipment when orderId is a real order id', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-real-2',
      orderNumber: 'ORD-901',
      shippingCompanyId: null,
      shipments: [
        { id: 'shipment-turbo-2', carrierType: 'TURBO', shippingCompanyId: 'turbo-account-2' },
      ],
    });
    mockPrisma.order.findUnique.mockResolvedValue({
      id: 'order-real-2',
      companyId: 'company-1',
      shippingCompanyId: null,
    });

    const mapping = await getCompanyTurboMapping('company-1', 'order-real-2');

    expect(mapping?.processing).toEqual({ orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' });
  });

  test('falls back to the Turbo shipment code when no order id or number matches', async () => {
    mockPrisma.order.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
      shippingCompanyId: null,
      shipments: [{ shippingCompanyId: 'turbo-account-2' }],
    });

    const mapping = await getCompanyTurboMapping('company-1', '7788990');

    expect(mapping?.processing).toEqual({ orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' });
    expect(mockPrisma.order.findFirst.mock.calls[1][0].where).toMatchObject({
      companyId: 'company-1',
      OR: expect.arrayContaining([{ turboTrackingNumber: '7788990' }]),
    });
  });

  test('uses the shipment the event names, not the latest one, after a re-ship', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      shippingCompanyId: null,
      shipments: [
        { shippingCompanyId: 'turbo-account-1', trackingNumber: '2002', externalShipmentId: null },
        { shippingCompanyId: 'turbo-account-2', trackingNumber: '1001', externalShipmentId: null },
      ],
    });

    const old = await getCompanyTurboMapping('company-1', 'ORD-900', { order_number: 1001 });
    const partialReturn = await getCompanyTurboMapping('company-1', 'ORD-900', { order_number: '1001R' });
    const latest = await getCompanyTurboMapping('company-1', 'ORD-900', {});

    expect(old?.processing.orderStatus).toBe('DELIVERED');
    expect(partialReturn?.processing.orderStatus).toBe('DELIVERED');
    expect(latest?.processing.orderStatus).toBe('SHIPPED');
  });

  test('keeps the provider mapping when the account lookup fails', async () => {
    mockPrisma.order.findFirst.mockRejectedValue(new Error('db down'));

    const mapping = await getCompanyTurboMapping('company-1', 'ORD-900');

    expect(mapping?.processing).toEqual({ orderStatus: 'SHIPPED', paymentStatus: null });
  });

  test('skips the order lookup entirely when the company has no account mappings', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({
        carrierStatusMappings: {
          TURBO: {
            mapping: {
              PROCESSING: { orderStatus: 'SHIPPED', paymentStatus: null },
            },
          },
        },
      }),
    });

    const mapping = await getCompanyTurboMapping('company-1', 'ORD-900');

    expect(mapping?.processing).toEqual({ orderStatus: 'SHIPPED', paymentStatus: null });
    expect(mockPrisma.order.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.order.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.shipment.findFirst).not.toHaveBeenCalled();
  });
});
