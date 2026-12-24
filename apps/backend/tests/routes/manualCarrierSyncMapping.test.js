const mockApplyCarrierStatus = jest.fn();

jest.mock('../../services/shipping/carrierStatusSync', () => ({
  applyCarrierStatus: (...args) => mockApplyCarrierStatus(...args),
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    req.user = { id: 'user-1', companyId: 'company-1', role: 'MANAGER' };
    next();
  },
}));

const mockBostaService = {
  trackShipment: jest.fn(),
  mapStatus: jest.fn((state) => (state === 'Delivered' ? 'delivered' : 'shipped')),
};
jest.mock('../../services/bostaService', () => jest.fn(() => mockBostaService));

const mockQpService = { trackShipment: jest.fn() };
jest.mock('../../services/qpExpressService', () => jest.fn(() => mockQpService));

const mockLgService = { trackShipment: jest.fn() };
jest.mock('../../services/lgService', () => jest.fn(() => mockLgService));

const mockTurboService = { trackShipment: jest.fn() };
jest.mock('../../services/turboService', () => jest.fn(() => mockTurboService));

const mockSyncTurboStatusToOrder = jest.fn();
jest.mock('../../services/turboStatusSyncService', () => ({
  syncTurboStatusToOrder: (...args) => mockSyncTurboStatusToOrder(...args),
}));

const mockPrisma = {
  shipment: { findFirst: jest.fn() },
  company: { findUnique: jest.fn().mockResolvedValue({ id: 'company-1', turboApiKey: 'key' }) },
};

const express = require('express');
const request = require('supertest');
const shipmentsRoutes = require('../../routes/shipmentsRoutes');

const app = express();
app.use(express.json());
app.use('/api/v1/shipments', shipmentsRoutes);

const makeShipment = (providerKey) => ({
  id: 'ship-1',
  companyId: 'company-1',
  orderId: 'order-1',
  status: 'SHIPPED',
  trackingNumber: 'AWB-1',
  carrierType: providerKey,
  metadata: '{}',
  shippingCompany: { id: 'carrier-1', providerKey, apiKey: 'key' },
  order: { id: 'order-1', orderNumber: 'ORD-1' },
});

describe('Manual carrier sync uses the guarded mapping funnel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApplyCarrierStatus.mockResolvedValue({ changed: true });
  });

  it('normalizes Bosta state and passes it through applyCarrierStatus', async () => {
    mockPrisma.shipment.findFirst.mockResolvedValue(makeShipment('BOSTA'));
    mockBostaService.trackShipment.mockResolvedValue({ state: 'Delivered' });

    const res = await request(app).post('/api/v1/shipments/ship-1/sync').send({});

    expect(res.status).toBe(200);
    expect(mockBostaService.mapStatus).toHaveBeenCalledWith('Delivered');
    expect(mockApplyCarrierStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKey: 'BOSTA',
        status: 'delivered',
        source: 'manual',
        shipment: expect.objectContaining({ id: 'ship-1' }),
      }),
      mockPrisma,
    );
  });

  it('passes QP Express status through applyCarrierStatus', async () => {
    mockPrisma.shipment.findFirst.mockResolvedValue(makeShipment('QP_EXPRESS'));
    mockQpService.trackShipment.mockResolvedValue({ found: true, status: 'DELIVERED' });

    const res = await request(app).post('/api/v1/shipments/ship-1/sync').send({});

    expect(res.status).toBe(200);
    expect(mockApplyCarrierStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKey: 'QP_EXPRESS',
        status: 'DELIVERED',
        source: 'manual',
      }),
      mockPrisma,
    );
  });

  it('maps LG status before sending it through applyCarrierStatus', async () => {
    mockPrisma.shipment.findFirst.mockResolvedValue(makeShipment('LG_EXPRESS'));
    mockLgService.trackShipment.mockResolvedValue({
      success: true,
      status: 'Delivered',
      raw: { status: { code: 'DTR', name: 'Delivered' } },
    });

    const res = await request(app).post('/api/v1/shipments/ship-1/sync').send({});

    expect(res.status).toBe(200);
    expect(mockApplyCarrierStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKey: 'LG_EXPRESS',
        status: 'DELIVERED',
        orderStatus: 'DELIVERED',
        source: 'manual',
      }),
      mockPrisma,
    );
  });

  it('routes Turbo manual sync through the canonical Turbo sync service', async () => {
    mockPrisma.shipment.findFirst.mockResolvedValue(makeShipment('TURBO'));
    mockTurboService.trackShipment.mockResolvedValue({
      success: true,
      data: { status: 'delivered', internalStatus: 'delivered', trackingNumber: 'AWB-1' },
    });
    mockSyncTurboStatusToOrder.mockResolvedValue({ success: true });

    const res = await request(app).post('/api/v1/shipments/ship-1/sync').send({});

    expect(res.status).toBe(200);
    expect(mockSyncTurboStatusToOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order-1',
        companyId: 'company-1',
        rawStatus: 'delivered',
      }),
    );
    expect(mockApplyCarrierStatus).not.toHaveBeenCalled();
  });
});
