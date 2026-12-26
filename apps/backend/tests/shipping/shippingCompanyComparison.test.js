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
});
