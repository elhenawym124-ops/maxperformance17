jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { rejectCrossCarrierBulk } = require('../../middleware/rejectCrossCarrierBulk');

const makeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = jest.fn((code) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((body) => {
    res.body = body;
    return res;
  });
  return res;
};

describe('rejectCrossCarrierBulk middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('rejects when an order has an active shipment with another carrier family', async () => {
    getSharedPrismaClient.mockReturnValue({
      order: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'o1',
            orderNumber: 'ORD-1',
            shipments: [{ carrierType: 'TURBO', status: 'CREATED', trackingNumber: 'T-1' }],
          },
        ]),
      },
    });
    const req = { user: { companyId: 'c1' }, body: { orderIds: ['ORD-1'] } };
    const res = makeRes();
    const next = jest.fn();

    await rejectCrossCarrierBulk('QP_EXPRESS')(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.body).toMatchObject({
      success: false,
      code: 'ACTIVE_OTHER_CARRIER_SHIPMENT',
      orders: [expect.objectContaining({ orderNumber: 'ORD-1', carrier: 'Turbo' })],
    });
  });

  test('allows the same carrier family including demo integrations', async () => {
    getSharedPrismaClient.mockReturnValue({
      order: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'o2',
            orderNumber: 'ORD-2',
            shipments: [{ carrierType: 'BOSTA_DEMO', status: 'CREATED', trackingNumber: null }],
          },
        ]),
      },
    });
    const req = { user: { companyId: 'c1' }, body: { orderIds: ['ORD-2'] } };
    const res = makeRes();
    const next = jest.fn();

    await rejectCrossCarrierBulk('BOSTA')(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  test('passes through orders with no active shipment and empty payloads', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { id: 'o3', orderNumber: 'ORD-3', shipments: [{ carrierType: 'TURBO', status: 'CANCELLED' }] },
    ]);
    getSharedPrismaClient.mockReturnValue({ order: { findMany } });
    const next = jest.fn();

    await rejectCrossCarrierBulk('MEGA')(
      { user: { companyId: 'c1' }, body: { orderIds: ['ORD-3'] } },
      makeRes(),
      next,
    );
    expect(next).toHaveBeenCalledTimes(1);

    next.mockClear();
    await rejectCrossCarrierBulk('MEGA')({ user: { companyId: 'c1' }, body: { orderIds: [] } }, makeRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledTimes(1);
  });
});
