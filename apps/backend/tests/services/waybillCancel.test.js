const mockCancelAtProvider = jest.fn();
jest.mock('../../services/shipping/multiCarrierDispatchService', () => ({ cancelAtProvider: (...args) => mockCancelAtProvider(...args) }));
jest.mock('../../services/shipping/shipmentEventService', () => ({ recordShipmentEvent: jest.fn() }));

const { cancelOrderWaybill, isDeletedWaybillEvent } = require('../../services/shipping/waybillCancel');
const { recordShipmentEvent } = require('../../services/shipping/shipmentEventService');

const shipment = (over = {}) => ({ id: 's1', status: 'turbo_sent', trackingNumber: '39', externalShipmentId: '39', metadata: '{"note":"x"}', ...over });
const order = (over = {}) => ({ id: 'o1', orderNumber: 'ORD-1', turboShipmentId: '39', turboTrackingNumber: '39', turboShipmentStatus: 'turbo_sent', shipments: [shipment()], ...over });
const prismaWith = (found) => ({
  order: { findFirst: jest.fn().mockResolvedValue(found), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  guestOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  shipment: { update: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
});
const cancel = (prisma) => cancelOrderWaybill(prisma, { companyId: 'c1', orderId: 'o1', reason: 'العميل لغى', actor: { id: 'u1', name: 'منى' } });

describe('cancelOrderWaybill', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCancelAtProvider.mockResolvedValue({ ok: true, mode: 'provider' });
  });

  it('remembers a confirmed cancel and takes the dead code off the order, the twin and the row', async () => {
    const prisma = prismaWith(order());
    expect(await cancel(prisma)).toEqual({ ok: true, state: 'confirmed', error: null });
    const { data } = prisma.shipment.update.mock.calls[0][0];
    expect(data).toMatchObject({ status: 'CANCELLED', trackingNumber: null, externalShipmentId: null });
    expect(JSON.parse(data.metadata)).toMatchObject({ note: 'x', deletedCodes: ['39'], cancelledBy: 'منى', providerCancelledAt: expect.any(String) });
    expect(prisma.order.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 'o1', companyId: 'c1' }, data: { turboShipmentId: null, turboTrackingNumber: null } });
    expect(prisma.guestOrder.updateMany.mock.calls[0][0].where.companyId).toBe('c1');
    expect(recordShipmentEvent).toHaveBeenCalledTimes(1);
  });

  it('also cancels a row our own order cancel already marked CANCELLED', async () => {
    expect(await cancel(prismaWith(order({ shipments: [shipment({ status: 'CANCELLED' })] })))).toMatchObject({ state: 'confirmed' });
  });

  it.each([
    ['PROVIDER_CANCEL_UNSUPPORTED', 'by_hand'],
    ['WAYBILL_MOVED', 'too_late'],
    ['WAYBILL_NOT_FOUND', 'failed'],
    ['PROVIDER_CANCEL_FAILED', 'failed'],
  ])('%s is never a success and changes nothing', async (code, state) => {
    mockCancelAtProvider.mockResolvedValue({ ok: false, code, error: 'سبب' });
    const prisma = prismaWith(order());
    expect(await cancel(prisma)).toEqual({ ok: false, state, error: 'سبب' });
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
  });

  it('does not ask the carrier about a parcel that left, came back or has no code', async () => {
    expect(await cancel(prismaWith(order({ shipments: [shipment({ status: 'processing' })] })))).toMatchObject({ ok: false, state: 'too_late' });
    expect(await cancel(prismaWith(order({ turboShipmentId: null, turboTrackingNumber: null, shipments: [] })))).toMatchObject({ ok: true, state: 'none' });
    expect(await cancel(prismaWith(order({ shipments: [shipment({ status: 'returned_to_company' })] })))).toMatchObject({ state: 'none' });
    expect(mockCancelAtProvider).not.toHaveBeenCalled();
  });

  it('is safe to call twice: the second call finds nothing', async () => {
    const done = shipment({ status: 'CANCELLED', trackingNumber: null, externalShipmentId: null, metadata: { providerCancelledAt: 'x', deletedCodes: ['39'] } });
    expect(await cancel(prismaWith(order({ turboShipmentId: null, turboTrackingNumber: null, shipments: [done] })))).toMatchObject({ ok: true, state: 'none' });
    expect(mockCancelAtProvider).not.toHaveBeenCalled();
  });

  it('cancels an old order whose code is only on the order itself', async () => {
    const prisma = prismaWith(order({ shipments: [] }));
    expect(await cancel(prisma)).toMatchObject({ state: 'confirmed' });
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(prisma.order.updateMany).toHaveBeenCalled();
  });
});

describe('isDeletedWaybillEvent', () => {
  const prisma = prismaWith(null);
  const ask = (codes, status, current = {}) => isDeletedWaybillEvent(prisma, { id: 'o1', ...current }, codes, status);
  beforeEach(() => prisma.shipment.findMany.mockResolvedValue([{ metadata: { providerCancelledAt: 'x', deletedCodes: ['39'] } }]));

  it('ignores "waiting" for a deleted waybill, and lets a parcel that left anyway through', async () => {
    expect(await ask(['39'], 'turbo_sent')).toBe(true);
    expect(await ask(['39'], 'processing')).toBe(false);
  });

  it('ignores the old parcel once the order has a new waybill, and never the new one', async () => {
    expect(await ask(['39'], 'processing', { turboTrackingNumber: '40' })).toBe(true);
    expect(await ask(['40'], 'turbo_sent', { turboTrackingNumber: '40' })).toBe(false);
  });
});
