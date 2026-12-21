const {
  buildOrderDispatchLockKeys,
  acquireDispatchLock,
  releaseDispatchLock,
  syncTurboShipmentRecord,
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
});
