const mockPrisma = {
  company: {
    findUnique: jest.fn(),
  },
  shippingCompany: {
    findMany: jest.fn(),
  },
  shipment: {
    findMany: jest.fn(),
  },
  shipmentEvent: {
    findMany: jest.fn(),
  },
  order: {
    findMany: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
}));

let mockUser = {
  id: 'user-ops-1',
  companyId: 'company-a',
  role: 'OPERATIONS',
  name: 'Operations Manager',
  userPermissions: [],
};

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    req.user = { ...mockUser };
    next();
  },
  requireRole: (allowedRoles, fallbackPermission) => (req, res, next) => {
    if (allowedRoles.includes(req.user?.role)) {
      return next();
    }
    if (fallbackPermission && Array.isArray(req.user?.userPermissions) && req.user.userPermissions.includes(fallbackPermission)) {
      return next();
    }
    return res.status(403).json({ success: false, message: 'غير مصرح' });
  },
}));

const express = require('express');
const request = require('supertest');
const shippingReportsRoutes = require('../../routes/shippingReportsRoutes');

const app = express();
app.use(express.json());
app.use('/api/v1/shipping-reports', shippingReportsRoutes);

describe('Shipping Companies Comparison Report', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = {
      id: 'user-ops-1',
      companyId: 'company-a',
      role: 'OPERATIONS',
      name: 'Operations Manager',
      userPermissions: [],
    };
    mockPrisma.company.findUnique.mockResolvedValue({ timezone: 'Africa/Cairo', currency: 'EGP' });
    mockPrisma.order.findMany.mockResolvedValue([]);
    mockPrisma.shipmentEvent.findMany.mockResolvedValue([]);
  });

  it('keeps a stopped Turbo account separate, and never sends account settings', async () => {
    const turbo = (id, isActive, settings) => ({ id, name: id, providerKey: 'TURBO', isActive, createdAt: '2026-10-01T00:00:00Z', settings: JSON.stringify({ apiKey: 'HIDDEN', ...settings }) });
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([
      turbo('first', false, { turboAccount: 'primary', isDefaultAccount: false }),
      turbo('second', true, { turboAccount: 'extra', isDefaultAccount: true }),
    ]);
    const shipment = (id, shippingCompanyId) => ({
      id, orderId: id, shippingCompanyId, carrierType: 'TURBO', status: 'delivered', codAmount: 100, createdAt: '2026-11-01T00:00:00Z',
      order: { id, status: 'DELIVERED', total: 100, shipping: 50, deliveredAt: '2026-11-01T15:00:00Z', createdAt: '2026-11-01T00:00:00Z' },
    });
    mockPrisma.shipment.findMany.mockResolvedValueOnce([shipment('s1', 'first'), shipment('s2', 'second'), shipment('s3', null)]);

    const { getByShippingCompanyReport } = require('../../services/shippingReportsService');
    const report = await getByShippingCompanyReport('company-a', {});
    const counts = Object.fromEntries(report.rows.map((row) => [row.shippingCompanyId, row.shipments]));
    expect(counts).toEqual({ first: 2, second: 1 });
    expect(JSON.stringify(report)).not.toContain('HIDDEN');
  });

  it('aggregates shipments, per-row COD fallback, delivery speed, cost margin, and resolved rates accurately', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([
      { id: 'carrier-turbo', name: 'تربو', providerKey: 'TURBO', isActive: true, createdAt: '2026-10-01T00:00:00Z' },
      { id: 'carrier-turbo-old', name: 'Turbo Legacy', providerKey: 'TURBO', isActive: false, createdAt: '2026-09-01T00:00:00Z' },
      { id: 'carrier-bosta', name: 'بوسطة', providerKey: 'BOSTA', isActive: true, createdAt: '2026-10-01T00:00:00Z' },
      { id: 'carrier-qp', name: 'QP Express', providerKey: 'QP_EXPRESS', isActive: false, createdAt: '2026-10-01T00:00:00Z' },
    ]);

    mockPrisma.shipment.findMany.mockResolvedValueOnce([
      {
        id: 's1', orderId: 'o1', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'delivered', collectedAmount: 300, codAmount: 350, collectedAt: null,
        createdAt: '2026-11-01T00:00:00Z',
        order: {
          id: 'o1', status: 'DELIVERED', total: 350, shipping: 80, paymentMethod: 'CASH', paymentStatus: 'COMPLETED',
          deliveredAt: '2026-11-01T15:00:00Z', createdAt: '2026-11-01T00:00:00Z',
          turboMetadata: JSON.stringify({ actualShippingCost: 60 }),
        },
      },
      {
        id: 's2', orderId: 'o2', shippingCompanyId: 'carrier-turbo-old', carrierType: 'TURBO',
        status: 'remitted', collectedAmount: null, codAmount: null, collectedAt: null,
        createdAt: '2026-11-02T00:00:00Z',
        order: {
          id: 'o2', status: 'DELIVERED', total: 500, shipping: 80, paymentMethod: 'CASH', paymentStatus: 'COMPLETED',
          codDepositPaid: true, codDepositAmount: 100,
          deliveredAt: '2026-11-02T20:00:00Z', createdAt: '2026-11-02T00:00:00Z',
          turboMetadata: JSON.stringify({ shipping_cost: '70' }),
        },
      },
      {
        id: 's3', orderId: 'o3', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'delivered', collectedAmount: null, codAmount: null, collectedAt: '2026-11-03T12:00:00Z',
        createdAt: '2026-11-03T00:00:00Z',
        order: {
          id: 'o3', status: 'DELIVERED', total: 600, shipping: 80, paymentMethod: 'INSTAPAY', paymentStatus: 'COMPLETED',
          deliveredAt: '2026-11-03T12:00:00Z', createdAt: '2026-11-03T00:00:00Z',
          turboMetadata: null,
        },
      },
      {
        id: 's4', orderId: 'o4', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'returned_missing', collectedAmount: 0, codAmount: 200, collectedAt: null,
        createdAt: '2026-11-04T00:00:00Z', order: null,
      },
      {
        id: 's5', orderId: 'o5', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'returned_destroyed', collectedAmount: null, codAmount: 200, collectedAt: null,
        createdAt: '2026-11-04T00:00:00Z', order: null,
      },
      {
        id: 's6', orderId: 'o6', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'archived', collectedAmount: null, codAmount: null, collectedAt: null,
        createdAt: '2026-11-04T00:00:00Z', order: null,
      },
      {
        id: 's7', orderId: 'o7', shippingCompanyId: null, carrierType: 'BOSTA',
        status: 'DELIVERED', collectedAmount: 500, codAmount: 500, collectedAt: null,
        createdAt: '2026-11-05T00:00:00Z', order: null,
      },
      {
        id: 's8', orderId: 'o8', shippingCompanyId: 'carrier-bosta', carrierType: 'BOSTA',
        status: 'PARTIALLY_DELIVERED', collectedAmount: null, codAmount: 700, collectedAt: '2026-11-05T12:00:00Z',
        createdAt: '2026-11-05T00:00:00Z', order: null,
      },
      {
        id: 's9', orderId: 'o9', shippingCompanyId: 'carrier-bosta', carrierType: 'BOSTA',
        status: 'OUT_FOR_DELIVERY', collectedAmount: null, codAmount: null, collectedAt: null,
        createdAt: '2026-11-06T00:00:00Z', order: null,
      },
      {
        id: 's10', orderId: 'o10', shippingCompanyId: 'carrier-bosta', carrierType: 'BOSTA',
        status: 'CANCELLED', collectedAmount: null, codAmount: null, collectedAt: null,
        createdAt: '2026-11-06T00:00:00Z', order: null,
      },
      {
        id: 's11', orderId: 'o11', shippingCompanyId: 'carrier-bosta', carrierType: 'BOSTA',
        status: 'RETURNED_AT_COMPANY', collectedAmount: null, codAmount: null, collectedAt: null,
        createdAt: '2026-11-06T00:00:00Z', order: null,
      },
    ]);

    mockPrisma.order.findMany.mockResolvedValueOnce([
      {
        id: 'o-unsynced-1',
        shippingCompanyId: null,
        providerKey: null,
        status: 'DELIVERED',
        turboShipmentId: 'TRB-999',
        turboTrackingNumber: 'TRB-999',
        turboShipmentStatus: 'delivered',
        turboMetadata: JSON.stringify({ actualShippingCost: '65' }),
        total: 800,
        shipping: 80,
        paymentMethod: 'CASH',
        paymentStatus: 'COMPLETED',
        codDepositPaid: false,
        codDepositAmount: null,
        createdAt: '2026-11-07T00:00:00Z',
        deliveredAt: '2026-11-07T18:00:00Z',
      },
    ]);

    mockPrisma.shipmentEvent.findMany.mockResolvedValueOnce([
      { shipmentId: 's1', createdAt: '2026-11-01T10:00:00Z' },
      { shipmentId: 's1', createdAt: '2026-11-01T20:00:00Z' },
      { shipmentId: 's7', createdAt: '2026-11-05T12:00:00Z' },
    ]);

    const res = await request(app).get(
      '/api/v1/shipping-reports/by-shipping-company?from=2026-11-01&to=2026-11-30',
    );

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.currency).toBe('EGP');
    expect(res.body.rows).toHaveLength(3);

    const [turbo, bosta, qp] = res.body.rows;
    expect(turbo).toMatchObject({
      shippingCompanyId: 'carrier-turbo',
      name: 'تربو',
      providerKey: 'TURBO',
      shipments: 7,
      delivered: 4,
      returned: 2,
      failed: 0,
      cancelled: 1,
      inProgress: 0,
      resolvedCount: 6,
      deliveryRate: 66.7,
      returnRate: 33.3,
      avgDeliveryHours: 15,
      avgDeliverySamples: 4,
      avgDeliveryCoveragePct: 100,
      avgActualCost: 65,
      avgShippingCharge: 80,
      shippingMarginPerShipment: 15,
      costSamples: 3,
      costCoveragePct: 75,
      codCollected: 1500,
    });
    expect(bosta).toMatchObject({
      shippingCompanyId: 'carrier-bosta',
      shipments: 5,
      delivered: 2,
      returned: 1,
      failed: 0,
      cancelled: 1,
      inProgress: 1,
      resolvedCount: 3,
      deliveryRate: 66.7,
      returnRate: 33.3,
      avgDeliveryHours: 12,
      avgDeliverySamples: 2,
      avgDeliveryCoveragePct: 100,
      avgActualCost: null,
      avgShippingCharge: null,
      shippingMarginPerShipment: null,
      costSamples: 0,
      costCoveragePct: 0,
      codCollected: 1200,
    });
    expect(qp).toMatchObject({
      shippingCompanyId: 'carrier-qp',
      isActive: false,
      shipments: 0,
      resolvedCount: 0,
      deliveryRate: 0,
      returnRate: 0,
      avgDeliveryHours: 0,
      avgDeliverySamples: 0,
      avgDeliveryCoveragePct: 0,
      avgActualCost: null,
      avgShippingCharge: null,
      shippingMarginPerShipment: null,
      costSamples: 0,
      costCoveragePct: 0,
      codCollected: 0,
    });
    expect(res.body.totals).toEqual({
      totalShipments: 12,
      delivered: 6,
      returned: 3,
      failed: 0,
      cancelled: 2,
      inProgress: 1,
      awaitingPickup: 0,
      resolvedCount: 9,
      codCollected: 2700,
      deliveryRate: 66.7,
      returnRate: 33.3,
      avgDeliveryHours: 14,
      avgDeliverySamples: 6,
      avgDeliveryCoveragePct: 100,
      avgActualCost: 65,
      avgShippingCharge: 80,
      shippingMarginPerShipment: 15,
      costSamples: 3,
      costCoveragePct: 50,
    });

    expect(mockPrisma.shipment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        companyId: 'company-a',
        createdAt: {
          gte: new Date('2026-10-31T22:00:00.000Z'),
          lte: new Date('2026-11-30T21:59:59.999Z'),
        },
      }),
    }));
  });

  it('returns empty rows and zero totals when no carriers exist', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([]);
    mockPrisma.shipment.findMany.mockResolvedValueOnce([]);
    mockPrisma.order.findMany.mockResolvedValueOnce([]);
    mockPrisma.shipmentEvent.findMany.mockResolvedValueOnce([]);

    const res = await request(app).get('/api/v1/shipping-reports/by-shipping-company');

    expect(res.status).toBe(200);
    expect(res.body.rows).toEqual([]);
    expect(res.body.totals).toMatchObject({
      totalShipments: 0,
      resolvedCount: 0,
      deliveryRate: 0,
      returnRate: 0,
      avgDeliveryHours: 0,
      codCollected: 0,
    });
  });

  it('allows non-admin roles with orders.shipping.view permission and blocks others', async () => {
    mockUser.role = 'AGENT';
    mockUser.userPermissions = [];

    const blocked = await request(app).get('/api/v1/shipping-reports/by-shipping-company');
    expect(blocked.status).toBe(403);
    expect(mockPrisma.shippingCompany.findMany).not.toHaveBeenCalled();

    mockUser.userPermissions = ['orders.shipping.view'];
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([]);
    mockPrisma.shipment.findMany.mockResolvedValueOnce([]);
    mockPrisma.order.findMany.mockResolvedValueOnce([]);
    mockPrisma.shipmentEvent.findMany.mockResolvedValueOnce([]);

    const allowed = await request(app).get('/api/v1/shipping-reports/by-shipping-company');
    expect(allowed.status).toBe(200);
  });

  it('reclassifies orphaned ON_CONFIRM cancelled/shortage waybills, stale metadata, and carrier-returned processing rows out of inProgress', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([
      { id: 'carrier-turbo', name: 'Turbo', providerKey: 'TURBO', isActive: true, createdAt: '2026-10-01T00:00:00Z' },
    ]);

    mockPrisma.shipment.findMany.mockResolvedValueOnce([
      // 1. Orphaned turbo_sent waybill for CANCELLED order -> cancelled
      {
        id: 'x1', orderId: 'ox1', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'turbo_sent', collectedAmount: null, codAmount: 500, collectedAt: null,
        createdAt: '2026-11-27T08:00:00Z', metadata: null,
        order: { id: 'ox1', status: 'CANCELLED', total: 500, shipping: 70, paymentMethod: 'CASH', paymentStatus: 'PENDING', returnRequests: [] },
      },
      // 2. Orphaned turbo_sent waybill for SHORTAGE_FAILED (عجز نهائي) order -> cancelled
      {
        id: 'x2', orderId: 'ox2', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'turbo_sent', collectedAmount: null, codAmount: 450, collectedAt: null,
        createdAt: '2026-12-03T08:00:00Z', metadata: null,
        order: { id: 'ox2', status: 'SHORTAGE_FAILED', total: 450, shipping: 70, paymentMethod: 'CASH', paymentStatus: 'PENDING', returnRequests: [] },
      },
      // 3. Stale turbo_saved row whose metadata has statusCode="5", statusText="returned_to_company" -> returned
      {
        id: 'x3', orderId: 'ox3', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'turbo_saved', collectedAmount: null, codAmount: 400, collectedAt: null,
        createdAt: '2026-11-28T08:00:00Z',
        metadata: JSON.stringify({ statusCode: '5', statusText: 'returned_to_company' }),
        order: { id: 'ox3', status: 'SHIPPED', total: 400, shipping: 70, paymentMethod: 'CASH', paymentStatus: 'PENDING', returnRequests: [] },
      },
      // 4. Stale processing row whose order has a Turbo carrier ReturnRequest -> returned
      {
        id: 'x4', orderId: 'ox4', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'processing', collectedAmount: null, codAmount: 600, collectedAt: null,
        createdAt: '2026-11-27T08:00:00Z', metadata: null,
        order: {
          id: 'ox4', status: 'SHIPPED', total: 600, shipping: 70, paymentMethod: 'CASH', paymentStatus: 'PENDING',
          returnRequests: [{ id: 'ret-1', status: 'PENDING', adminNotes: 'تم إنشاء هذا الطلب تلقائياً عند تغيير حالة الطلب الأصلي إلى: returned_to_company' }],
        },
      },
      // 5. Stale turbo_saved row whose order is already DELIVERED -> delivered + COD counted
      {
        id: 'x5', orderId: 'ox5', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'turbo_saved', collectedAmount: null, codAmount: null, collectedAt: null,
        createdAt: '2026-12-10T00:00:00Z', metadata: null,
        order: {
          id: 'ox5', status: 'DELIVERED', total: 750, shipping: 75, paymentMethod: 'CASH', paymentStatus: 'COMPLETED',
          deliveredAt: '2026-12-12T00:00:00Z', createdAt: '2026-12-10T00:00:00Z', returnRequests: [],
        },
      },
      // 6. Genuine active processing order (no return, order=SHIPPED) -> stays inProgress
      {
        id: 'x6', orderId: 'ox6', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'processing', collectedAmount: null, codAmount: 550, collectedAt: null,
        createdAt: '2026-12-24T08:00:00Z', metadata: null,
        order: { id: 'ox6', status: 'SHIPPED', total: 550, shipping: 70, paymentMethod: 'CASH', paymentStatus: 'PENDING', returnRequests: [] },
      },
    ]);

    const res = await request(app).get('/api/v1/shipping-reports/by-shipping-company?from=2026-11-27&to=2026-12-26');
    expect(res.status).toBe(200);
    expect(res.body.rows).toHaveLength(1);
    expect(res.body.rows[0]).toMatchObject({
      shipments: 6,
      delivered: 1,
      returned: 2,
      cancelled: 2,
      inProgress: 1,
      failed: 0,
      resolvedCount: 3,
      deliveryRate: 33.3,
      returnRate: 66.7,
      codCollected: 750,
      avgDeliveryHours: 48,
    });
  });

  it('excludes synthetic REMITTED backfill timestamps from avgDeliveryHours while honoring explicit carrier delivery dates', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([
      { id: 'carrier-turbo', name: 'Turbo', providerKey: 'TURBO', isActive: true, createdAt: '2026-10-01T00:00:00Z' },
    ]);

    mockPrisma.shipment.findMany.mockResolvedValueOnce([
      // 1. Normal delivered shipment (48h)
      {
        id: 'r1', orderId: 'or1', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'delivered', collectedAmount: 500, codAmount: 500, collectedAt: '2026-12-03T00:00:00Z',
        createdAt: '2026-12-01T00:00:00Z', metadata: null,
        order: {
          id: 'or1', status: 'DELIVERED', total: 500, shipping: 70, paymentMethod: 'CASH', paymentStatus: 'COMPLETED',
          deliveredAt: '2026-12-03T00:00:00Z', createdAt: '2026-12-01T00:00:00Z', turboShipmentStatus: 'delivered', turboMetadata: null, returnRequests: [],
        },
      },
      // 2. Backfilled REMITTED shipment stamped 20 days later at sync updatedAt -> excluded from avgDeliveryHours, still counted in delivered & COD
      {
        id: 'r2', orderId: 'or2', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'remitted', collectedAmount: 600, codAmount: 600, collectedAt: '2026-12-26T04:10:00Z',
        createdAt: '2026-12-05T00:00:00Z',
        metadata: JSON.stringify({ statusCode: '8', statusText: 'remitted', updatedAt: '2026-12-26T04:10:02Z' }),
        order: {
          id: 'or2', status: 'DELIVERED', total: 600, shipping: 70, paymentMethod: 'CASH', paymentStatus: 'COMPLETED',
          deliveredAt: '2026-12-26T04:10:00Z', createdAt: '2026-12-05T00:00:00Z', turboShipmentStatus: 'remitted',
          turboMetadata: JSON.stringify({ statusCode: '8', statusText: 'remitted', updatedAt: '2026-12-26T04:10:02Z' }),
          returnRequests: [],
        },
      },
      // 3. REMITTED shipment WITH explicit carrier delivery_date (72h) -> included accurately at 72h
      {
        id: 'r3', orderId: 'or3', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        status: 'remitted', collectedAmount: 400, codAmount: 400, collectedAt: '2026-12-26T04:10:00Z',
        createdAt: '2026-12-10T00:00:00Z',
        metadata: JSON.stringify({ statusCode: '8', statusText: 'remitted', delivery_date: '2026-12-13T00:00:00Z', updatedAt: '2026-12-26T04:10:02Z' }),
        order: {
          id: 'or3', status: 'DELIVERED', total: 400, shipping: 70, paymentMethod: 'CASH', paymentStatus: 'COMPLETED',
          deliveredAt: '2026-12-26T04:10:00Z', createdAt: '2026-12-10T00:00:00Z', turboShipmentStatus: 'remitted',
          turboMetadata: JSON.stringify({ statusCode: '8', statusText: 'remitted', delivery_date: '2026-12-13T00:00:00Z', updatedAt: '2026-12-26T04:10:02Z' }),
          returnRequests: [],
        },
      },
    ]);

    // ShipmentEvent with deliveryDateEstimated=true must be ignored
    mockPrisma.shipmentEvent.findMany.mockResolvedValueOnce([
      { shipmentId: 'r2', createdAt: '2026-12-26T04:10:00Z', metadata: JSON.stringify({ deliveryDateEstimated: true }) },
    ]);

    const res = await request(app).get('/api/v1/shipping-reports/by-shipping-company?from=2026-11-27&to=2026-12-26');
    expect(res.status).toBe(200);
    expect(res.body.rows[0]).toMatchObject({
      shipments: 3,
      delivered: 3,
      codCollected: 1500,
      avgDeliveryHours: 60,        // average of 48h (r1) and 72h (r3); r2 (508h synthetic) excluded
      avgDeliverySamples: 2,
      avgDeliveryCoveragePct: 66.7,
    });
    // Ensure REMITTED is not queried as a delivery event status
    expect(mockPrisma.shipmentEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        toStatus: { in: ['DELIVERED', 'PARTIALLY_DELIVERED', 'delivered', 'partially_delivered'] },
      }),
    }));
  });

  it('splits awaitingPickup from inProgress, deduplicates same-carrier order rows, and suppresses carrier-switched incomplete rows', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([
      { id: 'carrier-turbo', name: 'Turbo', providerKey: 'TURBO', isActive: true, createdAt: '2026-10-01T00:00:00Z' },
      { id: 'carrier-mega', name: 'Mega', providerKey: 'MEGA', isActive: true, createdAt: '2026-10-01T00:00:00Z' },
    ]);

    mockPrisma.shipment.findMany.mockResolvedValueOnce([
      // 1a & 1b. Same-carrier duplicate rows for the same orderId (e.g. 39518642): processing + duplicate turbo_sent -> counted ONCE as inProgress
      {
        id: 'dup-1', orderId: 'o-dup', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        trackingNumber: '39518642', externalShipmentId: '39518642', status: 'processing',
        createdAt: '2026-12-19T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z', metadata: null,
        order: { id: 'o-dup', status: 'SHIPPED', customStatusCode: null, returnRequests: [], shipments: [] },
      },
      {
        id: 'dup-2', orderId: 'o-dup', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        trackingNumber: '39518642', externalShipmentId: '39518642', status: 'turbo_sent',
        createdAt: '2026-12-24T10:00:00Z', updatedAt: '2026-12-24T10:00:00Z', metadata: null,
        order: { id: 'o-dup', status: 'SHIPPED', customStatusCode: null, returnRequests: [], shipments: [] },
      },
      // 2. Genuine awaitingPickup waybill (ON_CONFIRM turbo_sent, order still PROCESSING) -> awaitingPickup (NOT inProgress)
      {
        id: 'aw-1', orderId: 'o-aw1', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        trackingNumber: '39520001', externalShipmentId: '39520001', status: 'turbo_sent',
        createdAt: '2026-12-25T10:00:00Z', updatedAt: '2026-12-25T10:00:00Z', metadata: null,
        order: { id: 'o-aw1', status: 'PROCESSING', customStatusCode: null, returnRequests: [], shipments: [] },
      },
      // 3a & 3b. Cross-carrier switch (ORD-277258-691): Turbo incomplete row superseded by live Mega shipment -> Turbo row dropped, Mega row counted
      {
        id: 'sw-turbo', orderId: 'o-switch', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        trackingNumber: '39456578', externalShipmentId: '39456578', status: 'incomplete',
        createdAt: '2026-12-19T11:25:00Z', updatedAt: '2026-12-19T11:25:00Z', metadata: null,
        order: { id: 'o-switch', status: 'SHIPPED', customStatusCode: null, returnRequests: [], shipments: [] },
      },
      {
        id: 'sw-mega', orderId: 'o-switch', shippingCompanyId: 'carrier-mega', carrierType: 'MEGA',
        trackingNumber: 'HZ6003187', externalShipmentId: 'HZ6003187', status: 'OUT_FOR_DELIVERY',
        createdAt: '2026-12-19T14:00:00Z', updatedAt: '2026-12-20T14:00:00Z', metadata: null,
        order: { id: 'o-switch', status: 'SHIPPED', customStatusCode: null, returnRequests: [], shipments: [] },
      },
      // 4. Custom-status duplicate order still sitting in turbo_sent -> cancelled
      {
        id: 'cust-dup', orderId: 'o-cust-dup', shippingCompanyId: 'carrier-turbo', carrierType: 'TURBO',
        trackingNumber: '39441051', externalShipmentId: '39441051', status: 'turbo_sent',
        createdAt: '2026-12-17T11:49:00Z', updatedAt: '2026-12-17T11:49:00Z', metadata: null,
        order: { id: 'o-cust-dup', status: 'PENDING', customStatusCode: 'DUPLICATE_ORDER', returnRequests: [], shipments: [] },
      },
    ]);

    const res = await request(app).get('/api/v1/shipping-reports/by-shipping-company?from=2026-11-27&to=2026-12-26');
    expect(res.status).toBe(200);
    const turboRow = res.body.rows.find((r) => r.providerKey === 'TURBO');
    const megaRow = res.body.rows.find((r) => r.providerKey === 'MEGA');

    expect(turboRow).toMatchObject({
      shipments: 3,       // o-dup (1) + o-aw1 (1) + o-cust-dup (1); duplicate dup-2 & switched sw-turbo excluded
      inProgress: 1,      // o-dup only
      awaitingPickup: 1,  // o-aw1 only
      cancelled: 1,       // o-cust-dup
      delivered: 0,
      returned: 0,
    });
    expect(megaRow).toMatchObject({
      shipments: 1,
      inProgress: 1,
      awaitingPickup: 0,
    });
    expect(res.body.totals).toMatchObject({
      totalShipments: 4,
      inProgress: 2,
      awaitingPickup: 1,
      cancelled: 1,
    });
  });
});
