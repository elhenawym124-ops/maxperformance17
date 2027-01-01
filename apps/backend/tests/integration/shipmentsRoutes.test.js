const mockPrisma = {
  shipment: {
    count: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    groupBy: jest.fn(),
    aggregate: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  shipmentEvent: {
    create: jest.fn().mockResolvedValue({ id: 'event-1' }),
  },
  order: {
    findFirst: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
    groupBy: jest.fn().mockResolvedValue([]),
  },
  shippingCompany: {
    findFirst: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    req.user = { id: 'test-user-1', companyId: 'test-company-1', role: 'MANAGER' };
    next();
  },
}));

const express = require('express');
const request = require('supertest');

const shipmentsRoutes = require('../../routes/shipmentsRoutes');

const app = express();
app.use(express.json());
app.use('/api/v1/shipments', shipmentsRoutes);

describe('Unified Shipments Routes (/api/v1/shipments)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/shipments', () => {
    it('returns paginated shipments and status metrics summary', async () => {
      mockPrisma.shipment.count.mockResolvedValue(42);
      mockPrisma.shipment.findMany.mockResolvedValue([
        {
          id: 'ship-1',
          trackingNumber: 'AWB-1001',
          status: 'IN_TRANSIT',
          carrierType: 'TURBO',
          shippingCompany: { id: 'c-1', name: 'Turbo' },
          order: { id: 'o-1', orderNumber: 'ORD-1001', total: 500, customer: { name: 'Ali' } },
        },
      ]);
      mockPrisma.shipment.groupBy.mockResolvedValue([
        { status: 'IN_TRANSIT', _count: { id: 10 } },
        { status: 'DELIVERED', _count: { id: 30 } },
        { status: 'RETURNED', _count: { id: 2 } },
      ]);
      mockPrisma.shipment.aggregate.mockResolvedValue({
        _sum: { cost: 1200 },
      });

      const res = await request(app)
        .get('/api/v1/shipments')
        .query({ page: 1, limit: 10 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(1);
      expect(res.body.pagination).toEqual({
        total: 42,
        page: 1,
        limit: 10,
        totalPages: 5,
      });
      // Stage counters are derived from the same complete status groupBy the list
      // summary uses. IN_TRANSIT is delivered to the courier stage for every carrier.
      expect(res.body.summary).toEqual(
        expect.objectContaining({
          totalShipments: 42,
          inTransit: 10,
          delivered: 30,
          returned: 2,
          pendingRemittanceAmount: 1200,
          statusCounts: {
            IN_TRANSIT: 10,
            DELIVERED: 30,
            RETURNED: 2,
          },
          carrierStatusCounts: expect.objectContaining({
            all: 42,
            out_for_delivery: 10,
            delivered: 30,
            returned_to_company: 2,
          }),
        })
      );
      // Stage counters are now built from the groupBy, not from a sampled row list.
      expect(mockPrisma.shipment.findMany).toHaveBeenCalledTimes(1);
    });

    it('filters shipments by shippingCompanyId', async () => {
      mockPrisma.shipment.count.mockResolvedValue(5);
      mockPrisma.shipment.findMany.mockResolvedValue([]);
      mockPrisma.shipment.groupBy.mockResolvedValue([]);
      mockPrisma.shipment.aggregate.mockResolvedValue({ _sum: { cost: 0 } });

      const res = await request(app)
        .get('/api/v1/shipments')
        .query({ shippingCompanyId: 'comp-xyz' });

      expect(res.status).toBe(200);
      expect(mockPrisma.shipment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              { companyId: 'test-company-1' },
              { shippingCompanyId: 'comp-xyz' },
            ]),
          }),
        }),
      );
    });

    it('counts Mega statuses with the shared classifier and filters by those same candidates', async () => {
      mockPrisma.shipment.count.mockResolvedValue(11);
      mockPrisma.shipment.findMany.mockResolvedValue([]);
      mockPrisma.shipment.groupBy.mockResolvedValue([
        { status: 'CREATED', _count: { id: 3 } },
        { status: 'PENDING', _count: { id: 1 } },
        { status: 'PROCESSING', _count: { id: 2 } },
        { status: 'PARTIALLY_DELIVERED', _count: { id: 1 } },
        { status: 'OUT_FOR_DELIVERY', _count: { id: 2 } },
        { status: 'ON_HOLD', _count: { id: 1 } },
        { status: 'CANCELLED', _count: { id: 1 } },
      ]);
      mockPrisma.shipment.aggregate.mockResolvedValue({ _sum: { cost: 0 } });

      const countsRes = await request(app)
        .get('/api/v1/shipments')
        .query({ carrierType: 'MEGA' });

      expect(countsRes.status).toBe(200);
      expect(countsRes.body.summary.totalShipments).toBe(11);
      expect(countsRes.body.summary.carrierStatusCounts).toEqual(
        expect.objectContaining({
          all: 11,
          turbo_sent: 4,
          processing: 2,
          out_for_delivery: 2,
          delayed: 1,
          delivered: 1,
          cancelled: 1,
        }),
      );

      const filteredRes = await request(app)
        .get('/api/v1/shipments')
        .query({ carrierType: 'MEGA', status: 'turbo_sent' });

      expect(filteredRes.status).toBe(200);
      const filteredWhere = mockPrisma.shipment.findMany.mock.calls.at(-1)[0].where;
      expect(filteredWhere.AND).toContainEqual({
        status: { in: expect.arrayContaining(['CREATED', 'PENDING', 'created', 'pending']) },
      });
      // Stage filtering must not mix the order lifecycle (or the Turbo-only field)
      // into the shipment status filter.
      expect(JSON.stringify(filteredWhere)).not.toContain('"order":{"status"');
      expect(JSON.stringify(filteredWhere)).not.toContain('turboShipmentStatus');
    });

    it('builds a valid fallback filter for the incomplete stage', async () => {
      mockPrisma.shipment.count.mockResolvedValue(2);
      mockPrisma.shipment.findMany.mockResolvedValue([]);
      mockPrisma.shipment.groupBy.mockResolvedValue([
        { status: 'incomplete', _count: { id: 1 } },
        { status: 'status_77', _count: { id: 1 } },
      ]);
      mockPrisma.shipment.aggregate.mockResolvedValue({ _sum: { cost: 0 } });

      const res = await request(app)
        .get('/api/v1/shipments')
        .query({ status: 'incomplete' });

      expect(res.status).toBe(200);
      expect(res.body.summary.carrierStatusCounts).toEqual(
        expect.objectContaining({ all: 2, incomplete: 2 }),
      );
      const where = mockPrisma.shipment.findMany.mock.calls.at(-1)[0].where;
      expect(JSON.stringify(where)).not.toContain('"status":null');
      expect(where.AND).toContainEqual({
        OR: expect.arrayContaining([
          { status: '' },
          { status: { startsWith: 'status_', mode: 'insensitive' } },
        ]),
      });
    });
  });

  describe('POST /api/v1/shipments/create', () => {
    it('creates a new shipment for an order', async () => {
      mockPrisma.order.findFirst.mockResolvedValue({
        id: 'ord-123',
        companyId: 'test-company-1',
        total: 600,
        shippingCost: 50,
      });
      mockPrisma.shippingCompany.findFirst.mockResolvedValue({
        id: 'carrier-1',
        providerKey: 'MANUAL',
        integrationMode: 'MANUAL',
      });
      mockPrisma.shipment.findFirst.mockResolvedValue(null);
      mockPrisma.shipment.create.mockResolvedValue({
        id: 'new-ship-1',
        orderId: 'ord-123',
        shippingCompanyId: 'carrier-1',
        trackingNumber: 'TRK-MANUAL-1',
        carrierType: 'MANUAL',
        status: 'PENDING',
      });

      const res = await request(app)
        .post('/api/v1/shipments/create')
        .send({
          orderId: 'ord-123',
          shippingCompanyId: 'carrier-1',
          trackingNumber: 'TRK-MANUAL-1',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockPrisma.shipment.create).toHaveBeenCalled();
    });
  });

  describe('POST /api/v1/shipments/:id/cancel', () => {
    it('cancels shipment and records metadata', async () => {
      mockPrisma.shipment.findFirst.mockResolvedValue({
        id: 'ship-to-cancel',
        companyId: 'test-company-1',
        carrierType: 'MANUAL',
        metadata: '{}',
      });
      mockPrisma.shipment.update.mockResolvedValue({
        id: 'ship-to-cancel',
        status: 'CANCELLED',
      });

      const res = await request(app)
        .post('/api/v1/shipments/ship-to-cancel/cancel')
        .send({ reason: 'Out of stock' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockPrisma.shipment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ship-to-cancel' },
          data: expect.objectContaining({ status: 'CANCELLED' }),
        }),
      );
    });

    it('rejects local cancel for MEGA because Mega has no cancel API', async () => {
      mockPrisma.shipment.findFirst.mockResolvedValue({
        id: 'ship-mega-1',
        companyId: 'test-company-1',
        carrierType: 'MEGA',
        metadata: '{}',
        shippingCompany: { providerKey: 'MEGA' },
      });

      const res = await request(app)
        .post('/api/v1/shipments/ship-mega-1/cancel')
        .send({ reason: 'Test' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MEGA_CANCEL_UNSUPPORTED');
      expect(mockPrisma.shipment.update).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/v1/shipments/create after a cancelled shipment', () => {
    it('gives the order a new shipment and keeps the cancelled one', async () => {
      mockPrisma.shipment.findFirst.mockImplementation(async ({ where }) =>
        where.status?.notIn?.includes('CANCELLED') ? null : { id: 'old', status: 'CANCELLED', trackingNumber: 'A-1' });
      mockPrisma.order.findFirst.mockResolvedValue({ id: 'o-1', orderNumber: 'ORD-1', shipping: 50 });
      mockPrisma.shipment.create.mockImplementation(async ({ data }) => ({ id: 'new', ...data }));

      const res = await request(app)
        .post('/api/v1/shipments/create')
        .send({ orderId: 'o-1', shippingCompanyId: null, trackingNumber: 'A-2', manualDeliveryNotes: 'المندوب أحمد' });

      expect(res.body.success).toBe(true);
      expect(mockPrisma.shipment.update).not.toHaveBeenCalled();
      expect(mockPrisma.shipment.create.mock.calls[0][0].data).toEqual(
        expect.objectContaining({ orderId: 'o-1', status: 'PENDING', trackingNumber: 'A-2', metadata: JSON.stringify({ notes: 'المندوب أحمد' }) }),
      );
    });
  });
});
