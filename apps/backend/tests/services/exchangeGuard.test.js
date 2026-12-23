/**
 * Unit tests — exchange guard & entity recording (Task: Exchange Delivered Fix)
 * Covers:
 * - Rejecting exchanges for undelivered orders (with clear error code & message)
 * - Allowing exchanges for DELIVERED orders
 * - Allowing exchanges when explicit override and reason are provided
 * - Recording exchange in return_requests, return_activity_logs, and timeline without modifying original order's status
 */

const {
  validateExchangeEligibility,
  recordExchangeEntity
} = require('../../services/exchangeService');

describe('exchange guard — validateExchangeEligibility', () => {
  it('rejects exchange when original order is missing', () => {
    const verdict = validateExchangeEligibility({ originalOrder: null });
    expect(verdict.allowed).toBe(false);
    expect(verdict.code).toBe('ORIGINAL_ORDER_REQUIRED');
    expect(verdict.message).toContain('طلب الاستبدال يتطلب تحديد الطلب الأصلي');
  });

  it('rejects exchange when original order is SHIPPED (not yet delivered)', () => {
    const original = {
      id: 'orig-1',
      orderNumber: 'ORD-343110-470',
      status: 'SHIPPED',
      turboShipmentStatus: 'out_for_delivery'
    };

    const verdict = validateExchangeEligibility({ originalOrder: original });
    expect(verdict.allowed).toBe(false);
    expect(verdict.code).toBe('ORIGINAL_ORDER_NOT_DELIVERED');
    expect(verdict.message).toContain('لا يمكن إنشاء طلب استبدال لأوردر لم يتم تسليمه بعد');
    expect(verdict.message).toContain('SHIPPED');
  });

  it('rejects exchange when original order is PROCESSING, CONFIRMED, or PENDING_PREPARATION', () => {
    const statuses = ['PROCESSING', 'CONFIRMED', 'PENDING_PREPARATION', 'READY_TO_SHIP'];
    for (const st of statuses) {
      const original = {
        id: 'orig-x',
        orderNumber: 'ORD-000000-001',
        status: st,
        turboShipmentStatus: null
      };
      const verdict = validateExchangeEligibility({ originalOrder: original });
      expect(verdict.allowed).toBe(false);
      expect(verdict.code).toBe('ORIGINAL_ORDER_NOT_DELIVERED');
    }
  });

  it('allows exchange when original order status is DELIVERED', () => {
    const original = {
      id: 'orig-2',
      orderNumber: 'ORD-123456-789',
      status: 'DELIVERED',
      turboShipmentStatus: 'delivered'
    };

    const verdict = validateExchangeEligibility({ originalOrder: original });
    expect(verdict.allowed).toBe(true);
    expect(verdict.code).toBeNull();
    expect(verdict.isDelivered).toBe(true);
  });

  it('allows exchange when original order turboShipmentStatus is delivered or remitted', () => {
    const original = {
      id: 'orig-3',
      orderNumber: 'ORD-987654-321',
      status: 'SHIPPED', // status not yet flipped, but turbo is delivered
      turboShipmentStatus: 'delivered'
    };

    const verdict = validateExchangeEligibility({ originalOrder: original });
    expect(verdict.allowed).toBe(true);
    expect(verdict.isDelivered).toBe(true);
  });

  it('allows undelivered exchange only when explicit override and non-empty reason are provided', () => {
    const original = {
      id: 'orig-4',
      orderNumber: 'ORD-111111-222',
      status: 'SHIPPED',
      turboShipmentStatus: 'processing'
    };

    // Override without reason -> rejected
    const verdictNoReason = validateExchangeEligibility({
      originalOrder: original,
      allowUndeliveredOverride: true,
      exchangeReason: ''
    });
    expect(verdictNoReason.allowed).toBe(false);

    // Override with valid reason -> allowed
    const verdictWithReason = validateExchangeEligibility({
      originalOrder: original,
      allowUndeliveredOverride: true,
      exchangeReason: 'العميل استلم مقاس خطأ من المندوب مباشرة ويطلب بديلاً عاجلاً'
    });
    expect(verdictWithReason.allowed).toBe(true);
    expect(verdictWithReason.hasOverride).toBe(true);
    expect(verdictWithReason.overrideReason).toBe('العميل استلم مقاس خطأ من المندوب مباشرة ويطلب بديلاً عاجلاً');
  });
});

describe('exchange recording — recordExchangeEntity', () => {
  it('creates return_requests row, returnActivityLog, timeline entry, and does NOT change original order status to EXCHANGED', async () => {
    const originalOrder = {
      id: 'orig-100',
      orderNumber: 'ORD-343110-470',
      customerId: 'cust-100',
      status: 'DELIVERED',
      turboShipmentStatus: 'delivered',
      metadata: JSON.stringify({ note: 'test' })
    };

    const newOrder = {
      id: 'new-200',
      orderNumber: 'ORD-019497-940',
      status: 'PENDING_PREPARATION'
    };

    const mockPrisma = {
      order: {
        findFirst: jest.fn().mockResolvedValue(originalOrder),
        update: jest.fn().mockResolvedValue(originalOrder)
      },
      returnRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'ret-req-1' }),
        update: jest.fn()
      },
      returnType: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'rtype-exchange-1', shippingCompanyId: 'ship-turbo-1', name: 'استبدال', code: 'EXCHANGE' }),
        update: jest.fn()
      },
      shippingCompany: {
        findFirst: jest.fn().mockResolvedValue({ id: 'ship-turbo-1' })
      },
      returnActivityLog: {
        create: jest.fn().mockResolvedValue({ id: 'act-log-1' })
      },
      orderStatusHistory: {
        create: jest.fn().mockResolvedValue({ id: 'hist-1' })
      },
      activityLog: {
        create: jest.fn().mockResolvedValue({ id: 'main-act-1' })
      }
    };

    const result = await recordExchangeEntity({
      prisma: mockPrisma,
      companyId: 'comp-swan',
      originalOrder,
      newOrder,
      user: { id: 'user-heba', firstName: 'Heba', lastName: 'Hosney' },
      exchangeReason: 'استبدال مقاس'
    });

    expect(result.success).toBe(true);
    expect(result.returnRequestId).toBe('ret-req-1');

    // 1. returnRequest created with original order ID, customer ID, and EXCHANGE returnTypeId
    expect(mockPrisma.returnType.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          companyId: 'comp-swan',
          name: 'استبدال',
          code: 'EXCHANGE',
          costModel: 'NONE'
        })
      })
    );
    expect(mockPrisma.returnRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          companyId: 'comp-swan',
          orderId: 'orig-100',
          customerId: 'cust-100',
          returnTypeId: 'rtype-exchange-1',
          status: 'APPROVED',
          isReviewed: true,
          reviewedBy: 'user-heba'
        })
      })
    );
    const createdData = mockPrisma.returnRequest.create.mock.calls[0][0].data;
    expect(createdData.reviewedAt).toBeInstanceOf(Date);
    expect(mockPrisma.activityLog.create).toHaveBeenCalledTimes(2);

    // 2. returnActivityLog created
    expect(mockPrisma.returnActivityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          returnRequestId: 'ret-req-1',
          action: 'EXCHANGE_CREATED'
        })
      })
    );

    // 3. OrderStatusHistory on original order keeps status DELIVERED
    expect(mockPrisma.orderStatusHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          orderId: 'orig-100',
          status: 'DELIVERED',
          oldStatus: 'DELIVERED',
          userName: 'Heba Hosney'
        })
      })
    );

    // 4. Original order status in DB is NOT changed to EXCHANGED
    expect(mockPrisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'orig-100' },
        data: expect.objectContaining({
          metadata: expect.stringContaining('"isExchanged":true')
        })
      })
    );

    // Verify status was NOT passed as EXCHANGED in update data
    const updateCall = mockPrisma.order.update.mock.calls[0][0];
    expect(updateCall.data.status).toBeUndefined();
  });

  const exchangeType = {
    id: 'rtype-exchange-1',
    shippingCompanyId: 'ship-turbo-1',
    name: 'استبدال',
    code: 'EXCHANGE',
    isActive: true
  };
  const originalDelivered = {
    id: 'orig-300',
    orderNumber: 'ORD-300',
    customerId: 'cust-300',
    status: 'DELIVERED',
    metadata: null
  };
  const replacement = {
    id: 'new-400',
    orderNumber: 'ORD-400',
    status: 'PENDING_PREPARATION'
  };

  function buildExistingReturnMock(existingReturnRequest) {
    return {
      order: {
        findFirst: jest.fn().mockResolvedValue(originalDelivered),
        update: jest.fn().mockResolvedValue(originalDelivered)
      },
      returnRequest: {
        findFirst: jest.fn().mockResolvedValue(existingReturnRequest),
        create: jest.fn().mockResolvedValue({ id: 'ret-created' }),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: existingReturnRequest.id, ...data })
        )
      },
      returnType: {
        findFirst: jest.fn().mockResolvedValue(exchangeType),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue(exchangeType)
      },
      shippingCompany: {
        findFirst: jest.fn().mockResolvedValue({ id: 'ship-turbo-1' })
      },
      returnActivityLog: { create: jest.fn().mockResolvedValue({ id: 'act-1' }) },
      orderStatusHistory: { create: jest.fn().mockResolvedValue({ id: 'hist-1' }) },
      activityLog: { create: jest.fn().mockResolvedValue({ id: 'main-act-1' }) }
    };
  }

  it('preserves an existing real return request classification, carrier, status and notes', async () => {
    const existingReturnRequest = {
      id: 'ret-real-1',
      orderId: 'orig-300',
      reasonId: 'reason-1',
      responsibleParty: 'SHIPPING',
      returnTypeId: 'rtype-sender',
      shippingCompanyId: 'ship-mega',
      status: 'PENDING',
      isReviewed: false,
      adminNotes: 'مرتجع بسبب الشحن - ملاحظة أصلية',
      customerNotes: 'ملاحظة العميل الأصلية'
    };
    const mockPrisma = buildExistingReturnMock(existingReturnRequest);

    const result = await recordExchangeEntity({
      prisma: mockPrisma,
      companyId: 'comp-swan',
      originalOrder: originalDelivered,
      newOrder: replacement,
      user: { id: 'user-1', firstName: 'User' },
      exchangeReason: 'استبدال مقاس'
    });

    expect(result.returnRequestId).toBe('ret-real-1');
    expect(mockPrisma.returnRequest.create).not.toHaveBeenCalled();
    expect(mockPrisma.returnRequest.update).toHaveBeenCalledTimes(1);
    const updateData = mockPrisma.returnRequest.update.mock.calls[0][0].data;
    expect(updateData.returnTypeId).toBeUndefined();
    expect(updateData.shippingCompanyId).toBeUndefined();
    expect(updateData.status).toBeUndefined();
    expect(updateData.isReviewed).toBeUndefined();
    expect(updateData.customerNotes).toBeUndefined();
    expect(updateData.adminNotes).toContain('مرتجع بسبب الشحن - ملاحظة أصلية');
    expect(updateData.adminNotes).toContain('ORD-400');
  });

  it('marks an existing system exchange row as reviewed instead of leaving it pending', async () => {
    const existingExchangeRow = {
      id: 'ret-ex-1',
      orderId: 'orig-300',
      reasonId: null,
      responsibleParty: null,
      returnTypeId: 'rtype-exchange-1',
      shippingCompanyId: 'ship-turbo-1',
      status: 'APPROVED',
      isReviewed: false,
      adminNotes: JSON.stringify({ type: 'exchange', originalOrderNumber: 'ORD-300' }),
      customerNotes: 'طلب استبدال قديم'
    };
    const mockPrisma = buildExistingReturnMock(existingExchangeRow);

    const result = await recordExchangeEntity({
      prisma: mockPrisma,
      companyId: 'comp-swan',
      originalOrder: originalDelivered,
      newOrder: replacement,
      user: { id: 'user-2', firstName: 'User' },
      exchangeReason: 'استبدال مقاس'
    });

    expect(result.returnRequestId).toBe('ret-ex-1');
    expect(mockPrisma.returnRequest.create).not.toHaveBeenCalled();
    const updateData = mockPrisma.returnRequest.update.mock.calls[0][0].data;
    expect(updateData.returnTypeId).toBe('rtype-exchange-1');
    expect(updateData.isReviewed).toBe(true);
    expect(updateData.reviewedAt).toBeInstanceOf(Date);
    expect(JSON.parse(updateData.adminNotes).newOrderNumber).toBe('ORD-400');
  });
});
