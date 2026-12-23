const {
  planCompanyCleanup,
  stripReturnSuffix,
  endsReturnCode,
  isReturnOrderNumber,
} = require('../../scripts/one-off/dedupe-turbo-return-shipments');

const d = (iso) => new Date(iso);

describe('dedupe-turbo-return-shipments planner', () => {
  test('helpers detect and strip R return suffix', () => {
    expect(endsReturnCode('39302808R')).toBe(true);
    expect(endsReturnCode('39302808')).toBe(false);
    expect(stripReturnSuffix('39302808R')).toBe('39302808');
    expect(isReturnOrderNumber('R-ORD-895446-341')).toBe(true);
    expect(isReturnOrderNumber('ORD-895446-341')).toBe(false);
  });

  test('restores original tracking and removes return duplicate rows on original order', () => {
    const orders = [
      {
        id: 'orig-1',
        orderNumber: 'ORD-895446-341',
        turboTrackingNumber: '39302808R',
        turboShipmentId: '39302808R',
        turboShipmentStatus: 'delivered',
        status: 'DELIVERED',
      },
      {
        id: 'ret-1',
        orderNumber: 'R-ORD-895446-341',
        turboTrackingNumber: '39302808R',
        turboShipmentId: '39302808R',
        turboShipmentStatus: 'returned_to_company',
        status: 'RETURNED',
        metadata: JSON.stringify({ isPartialReturn: true, rTurboCode: '39302808R' }),
      },
    ];
    const shipments = [
      {
        id: 's-orig-old', orderId: 'orig-1', carrierType: 'TURBO', status: 'delivered',
        trackingNumber: '39302808', externalShipmentId: '39302808',
        metadata: '{}', createdAt: d('2026-12-04T22:39:00Z'), updatedAt: d('2026-12-06T00:00:00Z'),
      },
      {
        id: 's-orig-dup', orderId: 'orig-1', carrierType: 'TURBO', status: 'delivered',
        trackingNumber: '39302808R', externalShipmentId: '39302808R',
        metadata: JSON.stringify({ isPartialReturn: true }), createdAt: d('2026-12-06T19:07:00Z'), updatedAt: d('2026-12-09T00:00:00Z'),
      },
      {
        id: 's-ret-1', orderId: 'ret-1', carrierType: 'TURBO', status: 'returned_to_company',
        trackingNumber: '39302808R', externalShipmentId: '39302808R',
        metadata: JSON.stringify({ isPartialReturn: true }), createdAt: d('2026-12-06T19:07:00Z'), updatedAt: d('2026-12-11T00:00:00Z'),
      },
    ];

    const plan = planCompanyCleanup({ orders, shipments });
    const orderUpdate = plan.orderUpdates.find(u => u.id === 'orig-1');
    expect(orderUpdate.data).toEqual({ turboTrackingNumber: '39302808', turboShipmentId: '39302808' });
    expect(plan.shipmentDeletes.map(x => x.id)).toEqual(['s-orig-dup']);
    expect(plan.shipmentUpdates).toEqual([]);
  });

  test('collapses R-ORD duplicate rows keeping the canonical R tracking row', () => {
    const orders = [{
      id: 'ret-2',
      orderNumber: 'R-ORD-413063-167',
      turboTrackingNumber: '39248331',
      turboShipmentId: '39248331',
      turboShipmentStatus: 'turbo_saved',
      status: 'RETURNED',
      metadata: JSON.stringify({ isPartialReturn: true, rTurboCode: '39248331R' }),
    }];
    const shipments = [
      {
        id: 's-wrong', orderId: 'ret-2', carrierType: 'TURBO', status: 'turbo_saved',
        trackingNumber: '39248331', externalShipmentId: '39248331',
        metadata: '{}', createdAt: d('2026-12-01T08:03:27Z'), updatedAt: d('2026-12-06T22:06:00Z'),
      },
      {
        id: 's-right', orderId: 'ret-2', carrierType: 'TURBO', status: 'returned_to_company',
        trackingNumber: '39248331R', externalShipmentId: '39248331R',
        metadata: '{}', createdAt: d('2026-12-01T08:03:27Z'), updatedAt: d('2026-12-03T06:29:00Z'),
      },
    ];
    const plan = planCompanyCleanup({ orders, shipments });
    expect(plan.orderUpdates[0].data).toEqual({ turboTrackingNumber: '39248331R', turboShipmentId: '39248331R' });
    expect(plan.shipmentDeletes.map(x => x.id)).toEqual(['s-wrong']);
    expect(plan.shipmentUpdates).toEqual([]);
  });

  test('cleans legacy duplicate rows for cancelled orders and equivalent Arabic statuses', () => {
    const orders = [
      { id: 'ord-cancelled', orderNumber: 'ORD-105695-607', status: 'CANCELLED', turboTrackingNumber: '39185936', turboShipmentId: '39185936', turboShipmentStatus: 'turbo_sent' },
      { id: 'ord-remitted', orderNumber: 'ORD-627727-415', status: 'DELIVERED', turboTrackingNumber: '38070562', turboShipmentId: '38070562', turboShipmentStatus: 'remitted' },
    ];
    const shipments = [
      { id: 'c1', orderId: 'ord-cancelled', carrierType: 'TURBO', status: 'turbo_sent', trackingNumber: '39185936', externalShipmentId: '39185936', metadata: '{}', createdAt: d('2026-11-23T10:19:04Z'), updatedAt: d('2026-11-23T10:19:04Z') },
      { id: 'c2', orderId: 'ord-cancelled', carrierType: 'TURBO', status: 'turbo_sent', trackingNumber: '39185938', externalShipmentId: '39185938', metadata: '{}', createdAt: d('2026-11-23T10:19:04Z'), updatedAt: d('2026-11-23T10:19:04Z') },
      { id: 'r1', orderId: 'ord-remitted', carrierType: 'TURBO', status: 'remitted', trackingNumber: '38070562', externalShipmentId: '38070562', metadata: '{}', createdAt: d('2026-07-16T08:38:00Z'), updatedAt: d('2026-10-18T08:37:00Z') },
      { id: 'r2', orderId: 'ord-remitted', carrierType: 'TURBO', status: 'تم التوريد', trackingNumber: '38070562', externalShipmentId: '38070562', metadata: '{}', createdAt: d('2026-07-21T12:40:00Z'), updatedAt: d('2026-09-13T12:26:00Z') },
    ];
    const plan = planCompanyCleanup({ orders, shipments });
    expect(plan.shipmentDeletes.map(x => x.id).sort()).toEqual(['c2', 'r2']);
  });

  test('collapses failed no-waybill retry rows and skips settlement-referenced deletes', () => {
    const orders = [{
      id: 'ord-mega', orderNumber: 'ORD-160178-782',
      turboTrackingNumber: null, turboShipmentId: null, turboShipmentStatus: null, status: 'PENDING',
    }];
    const shipments = [
      {
        id: 'm1', orderId: 'ord-mega', carrierType: 'MEGA', status: 'CANCELLED',
        trackingNumber: null, externalShipmentId: null,
        metadata: '{}', createdAt: d('2026-12-22T13:40:00Z'), updatedAt: d('2026-12-22T13:40:00Z'),
      },
      {
        id: 'm2', orderId: 'ord-mega', carrierType: 'MEGA', status: 'FAILED',
        trackingNumber: null, externalShipmentId: null,
        metadata: '{}', createdAt: d('2026-12-23T15:34:00Z'), updatedAt: d('2026-12-23T15:34:00Z'),
      },
    ];
    const plan = planCompanyCleanup({ orders, shipments, referencedShipmentIds: new Set(['m1']) });
    // m1 is referenced by a settlement line, so planner refuses to delete it.
    expect(plan.shipmentDeletes).toEqual([]);
    expect(plan.skipped).toEqual(expect.arrayContaining([expect.objectContaining({ shipmentId: 'm1', reason: 'SETTLEMENT_REFERENCED' })]));
  });
});
