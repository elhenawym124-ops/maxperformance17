const mockPrisma = {
  shippingCompany: {
    findMany: jest.fn(),
  },
  shipment: {
    groupBy: jest.fn(),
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
};

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    req.user = { ...mockUser };
    next();
  },
  requireRole: (allowedRoles) => (req, res, next) => {
    if (!allowedRoles.includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'غير مصرح' });
    }
    next();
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
    };
  });

  it('aggregates shipments and delivery speed by shipping company', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([
      { id: 'carrier-turbo', name: 'تربو', providerKey: 'TURBO', isActive: true },
      { id: 'carrier-bosta', name: 'بوسطة', providerKey: 'BOSTA', isActive: true },
      { id: 'carrier-qp', name: 'QP Express', providerKey: 'QP_EXPRESS', isActive: false },
    ]);

    mockPrisma.shipment.groupBy.mockResolvedValueOnce([
      { shippingCompanyId: 'carrier-turbo', status: 'DELIVERED', _count: { _all: 8 }, _sum: { collectedAmount: 3000, codAmount: 3200 } },
      { shippingCompanyId: 'carrier-turbo', status: 'REMITTED', _count: { _all: 2 }, _sum: { collectedAmount: 500, codAmount: 500 } },
      { shippingCompanyId: 'carrier-turbo', status: 'RETURNED', _count: { _all: 2 }, _sum: { collectedAmount: 0, codAmount: 200 } },
      { shippingCompanyId: 'carrier-bosta', status: 'DELIVERED', _count: { _all: 5 }, _sum: { collectedAmount: 1500, codAmount: 1500 } },
      { shippingCompanyId: 'carrier-bosta', status: 'PARTIALLY_DELIVERED', _count: { _all: 1 }, _sum: { collectedAmount: null, codAmount: 700 } },
      { shippingCompanyId: 'carrier-bosta', status: 'RETURNED_AT_COMPANY', _count: { _all: 2 }, _sum: { collectedAmount: null, codAmount: null } },
      { shippingCompanyId: 'carrier-bosta', status: 'RETURNED', _count: { _all: 1 }, _sum: { collectedAmount: 0, codAmount: 0 } },
      { shippingCompanyId: 'carrier-bosta', status: 'OUT_FOR_DELIVERY', _count: { _all: 2 }, _sum: { collectedAmount: null, codAmount: null } },
      { shippingCompanyId: 'carrier-bosta', status: 'CANCELLED', _count: { _all: 1 }, _sum: { collectedAmount: null, codAmount: null } },
    ]);

    mockPrisma.shipmentEvent.findMany.mockResolvedValueOnce([
      { shipmentId: 's1', createdAt: '2026-11-01T10:00:00Z', shipment: { shippingCompanyId: 'carrier-turbo', createdAt: '2026-11-01T00:00:00Z' } },
      { shipmentId: 's1', createdAt: '2026-11-01T20:00:00Z', shipment: { shippingCompanyId: 'carrier-turbo', createdAt: '2026-11-01T00:00:00Z' } },
      { shipmentId: 's2', createdAt: '2026-11-02T20:00:00Z', shipment: { shippingCompanyId: 'carrier-turbo', createdAt: '2026-11-02T00:00:00Z' } },
      { shipmentId: 's3', createdAt: '2026-11-03T12:00:00Z', shipment: { shippingCompanyId: 'carrier-bosta', createdAt: '2026-11-03T00:00:00Z' } },
      { shipmentId: 's4', createdAt: '2026-11-01T00:00:00Z', shipment: { shippingCompanyId: 'carrier-bosta', createdAt: '2026-11-04T00:00:00Z' } },
    ]);

    mockPrisma.shipment.findMany.mockResolvedValueOnce([
      { id: 's1', shippingCompanyId: 'carrier-turbo', orderId: 'o1', createdAt: '2026-11-01T00:00:00Z', order: { deliveredAt: '2026-11-03T00:00:00Z', shipping: 80 } },
      { id: 's5', shippingCompanyId: 'carrier-turbo', orderId: 'o5', createdAt: '2026-11-05T00:00:00Z', order: { deliveredAt: '2026-11-06T06:00:00Z', shipping: 70 } },
      { id: 's6', shippingCompanyId: 'carrier-turbo', orderId: 'o6', createdAt: '2026-11-07T00:00:00Z', order: { deliveredAt: '2026-11-08T16:00:00Z', shipping: 90 } },
      { id: 's7', shippingCompanyId: 'carrier-bosta', orderId: 'o7', createdAt: '2026-11-05T00:00:00Z', order: { deliveredAt: '2026-11-05T18:00:00Z', shipping: 60 } },
      { id: 's8', shippingCompanyId: 'carrier-bosta', orderId: 'o8', createdAt: '2026-11-05T00:00:00Z', order: { deliveredAt: null, shipping: 60 } },
    ]);

    mockPrisma.order.findMany.mockResolvedValueOnce([
      { id: 'o1', turboMetadata: JSON.stringify({ actualShippingCost: 60 }) },
      { id: 'o5', turboMetadata: JSON.stringify({ actualShippingCost: '65' }) },
      { id: 'o6', turboMetadata: JSON.stringify({ shipping_cost: '70' }) },
    ]);

    const res = await request(app).get(
      '/api/v1/shipping-reports/by-shipping-company?from=2026-11-01&to=2026-11-30',
    );

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.rows).toHaveLength(3);

    const [turbo, bosta, qp] = res.body.rows;
    expect(turbo).toMatchObject({
      shippingCompanyId: 'carrier-turbo',
      name: 'تربو',
      providerKey: 'TURBO',
      shipments: 12,
      delivered: 10,
      returned: 2,
      deliveryRate: 83.3,
      returnRate: 16.7,
      avgDeliveryHours: 25,
      avgDeliverySamples: 4,
      avgDeliveryCoveragePct: 40,
      avgActualCost: 65,
      avgShippingCharge: 80,
      shippingMarginPerShipment: 15,
      costSamples: 3,
      costCoveragePct: 30,
      codCollected: 3500,
    });
    expect(bosta).toMatchObject({
      shippingCompanyId: 'carrier-bosta',
      shipments: 12,
      delivered: 6,
      returned: 3,
      cancelled: 1,
      inProgress: 2,
      deliveryRate: 50,
      returnRate: 25,
      avgDeliveryHours: 15,
      avgDeliverySamples: 2,
      avgDeliveryCoveragePct: 33.3,
      avgActualCost: null,
      avgShippingCharge: null,
      shippingMarginPerShipment: null,
      costSamples: 0,
      costCoveragePct: 0,
      codCollected: 2200,
    });
    expect(qp).toMatchObject({
      shippingCompanyId: 'carrier-qp',
      isActive: false,
      shipments: 0,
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
      totalShipments: 24,
      delivered: 16,
      returned: 5,
      failed: 0,
      cancelled: 1,
      inProgress: 2,
      codCollected: 5700,
      deliveryRate: 66.7,
      returnRate: 20.8,
      avgDeliveryHours: 21.7,
      avgDeliverySamples: 6,
      avgDeliveryCoveragePct: 37.5,
      avgActualCost: 65,
      avgShippingCharge: 80,
      shippingMarginPerShipment: 15,
      costSamples: 3,
      costCoveragePct: 18.8,
    });

    expect(mockPrisma.shippingCompany.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: 'company-a' },
    }));
    expect(mockPrisma.shipment.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        companyId: 'company-a',
        shippingCompanyId: { not: null },
        createdAt: { gte: new Date('2026-11-01'), lte: expect.any(Date) },
      }),
    }));
    expect(mockPrisma.shipmentEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        companyId: 'company-a',
        shipment: expect.objectContaining({ companyId: 'company-a', shippingCompanyId: { not: null } }),
      }),
    }));
    expect(mockPrisma.shipment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        companyId: 'company-a',
        shippingCompanyId: { not: null },
        status: { in: ['DELIVERED', 'PARTIALLY_DELIVERED', 'REMITTED'], mode: 'insensitive' },
      }),
      select: expect.objectContaining({
        orderId: true,
        order: { select: { deliveredAt: true, shipping: true } },
      }),
    }));
    expect(mockPrisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: 'company-a', id: { in: expect.arrayContaining(['o1', 'o5', 'o6']) } },
      select: { id: true, turboMetadata: true },
    }));
  });

  it('returns empty rows and zero totals when no carriers exist', async () => {
    mockPrisma.shippingCompany.findMany.mockResolvedValueOnce([]);
    mockPrisma.shipment.groupBy.mockResolvedValueOnce([]);
    mockPrisma.shipmentEvent.findMany.mockResolvedValueOnce([]);
    mockPrisma.shipment.findMany.mockResolvedValueOnce([]);

    const res = await request(app).get('/api/v1/shipping-reports/by-shipping-company');

    expect(res.status).toBe(200);
    expect(res.body.rows).toEqual([]);
    expect(res.body.totals).toMatchObject({
      totalShipments: 0,
      deliveryRate: 0,
      returnRate: 0,
      avgDeliveryHours: 0,
      codCollected: 0,
    });
  });

  it('blocks unauthorized roles', async () => {
    mockUser.role = 'AGENT';

    const res = await request(app).get('/api/v1/shipping-reports/by-shipping-company');

    expect(res.status).toBe(403);
    expect(mockPrisma.shippingCompany.findMany).not.toHaveBeenCalled();
  });
});
