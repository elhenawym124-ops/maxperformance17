const {
  buildOrderDispatchLockKeys,
  acquireDispatchLock,
  releaseDispatchLock,
  syncTurboShipmentRecord,
  sanitizeTurboTrackingNumber,
} = require('../../services/shipping/shipmentDispatchLock');

describe('shipmentDispatchLock shared order keys', () => {
  test('builds the same canonical keys for manual Mega, Turbo auto and non-Turbo auto', () => {
    expect(buildOrderDispatchLockKeys('comp_1', { id: 'ord_1', orderNumber: 'ORD-1' })).toEqual([
      'provider:comp_1:ord_1',
      'comp_1:ord_1',
      'comp_1:ORD-1',
    ]);
    expect(buildOrderDispatchLockKeys('comp_1', { id: 'ord_1' })).toEqual([
      'provider:comp_1:ord_1',
      'comp_1:ord_1',
    ]);
  });

  test('a provider lock held by Mega blocks every other carrier dispatch path for the same order', async () => {
    const megaManualKeys = buildOrderDispatchLockKeys('comp_lock', { id: 'ord_lock', orderNumber: 'ORD-LOCK' });
    const blocker = await acquireDispatchLock(megaManualKeys);
    expect(blocker.acquired).toBe(true);
    try {
      const turboKeys = buildOrderDispatchLockKeys('comp_lock', { id: 'ord_lock', orderNumber: 'ORD-LOCK' });
      const second = await acquireDispatchLock(turboKeys);
      expect(second.acquired).toBe(false);
    } finally {
      await releaseDispatchLock(blocker);
    }
    const afterRelease = await acquireDispatchLock(buildOrderDispatchLockKeys('comp_lock', { id: 'ord_lock' }));
    expect(afterRelease.acquired).toBe(true);
    await releaseDispatchLock(afterRelease);
  });
});

describe('syncTurboShipmentRecord cross-carrier protection', () => {
  test('refuses to overwrite another carrier live shipment row with Turbo tracking', async () => {
    const existing = {
      id: 'shp-mega',
      companyId: 'comp_1',
      orderId: 'ord_1',
      carrierType: 'MEGA',
      status: 'OUT_FOR_DELIVERY',
      trackingNumber: 'HZ600000001',
      externalShipmentId: '1001',
    };
    const update = jest.fn();
    const create = jest.fn();
    const prisma = {
      shippingCompany: { findFirst: jest.fn().mockResolvedValue({ id: 'carrier-turbo' }) },
      shipment: { findFirst: jest.fn().mockResolvedValue(existing), update, create },
    };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const result = await syncTurboShipmentRecord(prisma, {
        companyId: 'comp_1',
        order: { id: 'ord_1' },
        shipmentId: '39483099',
        trackingNumber: '39483099',
        status: 'turbo_sent',
      });
      expect(result).toBe(existing);
      expect(update).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Refusing to overwrite active MEGA shipment'));
    } finally {
      warn.mockRestore();
    }
  });

  test('still updates a Turbo-owned shipment row', async () => {
    const existing = {
      id: 'shp-turbo',
      companyId: 'comp_1',
      orderId: 'ord_1',
      carrierType: 'TURBO',
      status: 'PENDING',
      trackingNumber: null,
      externalShipmentId: null,
    };
    const update = jest.fn().mockResolvedValue({ ...existing, carrierType: 'TURBO', trackingNumber: '394' });
    const prisma = {
      shippingCompany: { findFirst: jest.fn().mockResolvedValue({ id: 'carrier-turbo' }) },
      shipment: { findFirst: jest.fn().mockResolvedValue(existing), update, create: jest.fn() },
    };
    const result = await syncTurboShipmentRecord(prisma, {
      companyId: 'comp_1',
      order: { id: 'ord_1' },
      shipmentId: '394',
      trackingNumber: '394',
      status: 'turbo_sent',
    });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'shp-turbo' } }));
    expect(result?.trackingNumber).toBe('394');
  });

  test('replaces phone-like trackingNumber with clean Turbo shipmentId and refuses to downgrade processing to turbo_sent', async () => {
    expect(
      sanitizeTurboTrackingNumber('1223696767', '39450178', { customerPhone: '01223696767' })
    ).toBe('39450178');
    expect(
      sanitizeTurboTrackingNumber('39450178', '39450178', { customerPhone: '01223696767' })
    ).toBe('39450178');

    const existing = {
      id: 'shp-turbo-prog',
      companyId: 'comp_1',
      orderId: 'ord_2',
      carrierType: 'TURBO',
      status: 'processing',
      trackingNumber: '1055387914',
      externalShipmentId: '39447829',
      codAmount: 500,
    };
    const update = jest.fn().mockImplementation(async ({ data }) => ({ ...existing, ...data }));
    const executeRaw = jest.fn().mockResolvedValue(1);
    const tx = {
      $executeRaw: executeRaw,
      shippingCompany: { findFirst: jest.fn().mockResolvedValue({ id: 'carrier-turbo' }) },
      shipment: { findFirst: jest.fn().mockResolvedValue(existing), update, create: jest.fn() },
    };
    const prisma = {
      ...tx,
      $transaction: jest.fn(async (cb) => cb(tx)),
    };

    const result = await syncTurboShipmentRecord(prisma, {
      companyId: 'comp_1',
      order: { id: 'ord_2', customerPhone: '01055387914' },
      shipmentId: '39447829',
      trackingNumber: '1055387914',
      status: 'turbo_sent',
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'shp-turbo-prog' },
        data: expect.objectContaining({
          trackingNumber: '39447829',
          externalShipmentId: '39447829',
          status: 'processing',
        }),
      })
    );
    expect(result?.trackingNumber).toBe('39447829');
    expect(result?.status).toBe('processing');
  });
});
