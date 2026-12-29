'use strict';

const {
  resolvePageKind,
  saveWebVital,
  findRegressions,
  runDailyStoreSpeedReport,
} = require('../../services/storefrontSpeedService');

describe('storefrontSpeedService', () => {
  describe('resolvePageKind', () => {
    it.each([
      ['/product/123', 'product'],
      ['/products/blue-shirt', 'product'],
      ['/shop/products/abc', 'product'],
      ['/store/product/123', 'product'],
      ['/store/products/blue-shirt?ref=ad', 'product'],
      ['/store/shop/products/abc/', 'product'],
      ['/checkout', 'checkout'],
      ['/cart', 'checkout'],
      ['/order-offer', 'checkout'],
      ['/thank-you', 'checkout'],
      ['/store/checkout', 'checkout'],
      ['/shop', 'shop'],
      ['/sale', 'shop'],
      ['/collections/summer', 'shop'],
      ['/collections-vip', 'shop'],
      ['/store/shop', 'shop'],
      ['/', 'home'],
      ['/store', 'home'],
      ['/store/', 'home'],
      ['/about', 'other'],
      ['/contact-us', 'other'],
    ])('maps %s to %s', (input, expected) => {
      expect(resolvePageKind(input)).toBe(expected);
    });
  });

  describe('saveWebVital', () => {
    it('maps names case-insensitively, rounds to integers, and drops invalid values', async () => {
      const prisma = {
        storefrontWebVital: {
          create: jest.fn().mockResolvedValue({ id: 'v1' }),
        },
      };

      await saveWebVital(prisma, {
        companyId: 'co_1',
        path: '/store/products/shoe',
        metrics: [
          { name: 'LCP', value: 2345.6 },
          { name: 'fvp', value: 1120.2 },
          { name: 'Inp', value: 180 },
          { name: 'ttfb', value: 320 },
          { name: 'CLS', value: 45.4 },
          { name: 'lcp', value: 2345.6 },
          { name: 'FVP_BAD', value: 100 },
        ],
      });

      expect(prisma.storefrontWebVital.create).toHaveBeenCalledTimes(1);
      expect(prisma.storefrontWebVital.create).toHaveBeenCalledWith({
        data: {
          companyId: 'co_1',
          pageKind: 'product',
          lcp: 2346,
          fvp: 1120,
          inp: 180,
          ttfb: 320,
          cls: 45,
        },
      });
    });

    it('drops out-of-range and non-finite values and skips insert when empty', async () => {
      const prisma = {
        storefrontWebVital: {
          create: jest.fn(),
        },
      };

      const result = await saveWebVital(prisma, {
        companyId: 'co_1',
        path: '/products/x',
        metrics: [
          { name: 'LCP', value: -5 },
          { name: 'FVP', value: 600001 },
          { name: 'INP', value: Number.NaN },
          { name: 'TTFB', value: Number.POSITIVE_INFINITY },
          { name: 'CLS', value: 'bad' },
        ],
      });

      expect(result).toBeNull();
      expect(prisma.storefrontWebVital.create).not.toHaveBeenCalled();
    });

    it('never throws when create rejects and warns at most once per process', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const prisma = {
        storefrontWebVital: {
          create: jest.fn().mockRejectedValue(new Error('relation does not exist')),
        },
      };

      const first = await saveWebVital(prisma, {
        companyId: 'co_1',
        path: '/',
        metrics: [{ name: 'LCP', value: 1500 }],
      });
      const second = await saveWebVital(prisma, {
        companyId: 'co_1',
        path: '/',
        metrics: [{ name: 'LCP', value: 1600 }],
      });

      expect(first).toBeNull();
      expect(second).toBeNull();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      warnSpy.mockRestore();
    });
  });

  describe('findRegressions', () => {
    it('detects a regression when value >= baseline * 1.3 and diff >= 400', () => {
      const rows = [
        { companyId: 'co_1', day: '2026-12-28', samples: 612, fvpP75: 3200, lcpP75: 3500 },
        { companyId: 'co_1', day: '2026-12-27', samples: 500, fvpP75: 1400, lcpP75: 1700 },
        { companyId: 'co_1', day: '2026-12-26', samples: 510, fvpP75: 1300, lcpP75: 1600 },
        { companyId: 'co_1', day: '2026-12-25', samples: 490, fvpP75: 1500, lcpP75: 1800 },
      ];

      expect(findRegressions(rows, '2026-12-28')).toEqual([
        {
          companyId: 'co_1',
          metric: 'fvp',
          value: 3200,
          baseline: 1400,
          samples: 612,
        },
      ]);
    });

    it('ignores small changes below the 1.3x or +400ms threshold', () => {
      const rows = [
        // Fails >= 400ms (1000 -> 1350 = 1.35x, +350ms)
        { companyId: 'co_small_diff', day: '2026-12-28', samples: 100, fvpP75: 1350 },
        { companyId: 'co_small_diff', day: '2026-12-27', samples: 100, fvpP75: 1000 },
        { companyId: 'co_small_diff', day: '2026-12-26', samples: 100, fvpP75: 1000 },
        { companyId: 'co_small_diff', day: '2026-12-25', samples: 100, fvpP75: 1000 },
        // Fails >= 1.3x (2000 -> 2500 = 1.25x, +500ms)
        { companyId: 'co_small_ratio', day: '2026-12-28', samples: 100, fvpP75: 2500 },
        { companyId: 'co_small_ratio', day: '2026-12-27', samples: 100, fvpP75: 2000 },
        { companyId: 'co_small_ratio', day: '2026-12-26', samples: 100, fvpP75: 2000 },
        { companyId: 'co_small_ratio', day: '2026-12-25', samples: 100, fvpP75: 2000 },
      ];

      expect(findRegressions(rows, '2026-12-28')).toEqual([]);
    });

    it('ignores companies with fewer than 3 earlier days', () => {
      const rows = [
        { companyId: 'co_1', day: '2026-12-28', samples: 100, fvpP75: 4000 },
        { companyId: 'co_1', day: '2026-12-27', samples: 100, fvpP75: 1200 },
        { companyId: 'co_1', day: '2026-12-26', samples: 100, fvpP75: 1200 },
      ];

      expect(findRegressions(rows, '2026-12-28')).toEqual([]);
    });

    it('falls back to lcpP75 when fvpP75 is missing on the target day', () => {
      const rows = [
        { companyId: 'co_1', day: '2026-12-28', samples: 200, fvpP75: null, lcpP75: 3000 },
        { companyId: 'co_1', day: '2026-12-27', samples: 200, fvpP75: 1000, lcpP75: 1500 },
        { companyId: 'co_1', day: '2026-12-26', samples: 200, fvpP75: 1000, lcpP75: 1500 },
        { companyId: 'co_1', day: '2026-12-25', samples: 200, fvpP75: 1000, lcpP75: 1500 },
      ];

      expect(findRegressions(rows, '2026-12-28')).toEqual([
        {
          companyId: 'co_1',
          metric: 'lcp',
          value: 3000,
          baseline: 1500,
          samples: 200,
        },
      ]);
    });
  });

  describe('runDailyStoreSpeedReport', () => {
    it('creates one HIGH ActivityLog per regression with store name and prunes old rows', async () => {
      const now = new Date('2026-12-29T04:20:00Z');
      const prisma = {
        $queryRaw: jest.fn().mockResolvedValue([
          { companyId: 'co_swan', day: '2026-12-28', samples: 612, fvpP50: 2100, fvpP75: 3200, lcpP50: 2400, lcpP75: 3500, inpP75: 120, ttfbP75: 300 },
          { companyId: 'co_swan', day: '2026-12-27', samples: 500, fvpP50: 900, fvpP75: 1400, lcpP50: 1200, lcpP75: 1700, inpP75: 100, ttfbP75: 250 },
          { companyId: 'co_swan', day: '2026-12-26', samples: 510, fvpP50: 900, fvpP75: 1400, lcpP50: 1200, lcpP75: 1700, inpP75: 100, ttfbP75: 250 },
          { companyId: 'co_swan', day: '2026-12-25', samples: 490, fvpP50: 900, fvpP75: 1400, lcpP50: 1200, lcpP75: 1700, inpP75: 100, ttfbP75: 250 },
        ]),
        company: {
          findMany: jest.fn().mockResolvedValue([{ id: 'co_swan', name: 'Swan' }]),
        },
        activityLog: {
          create: jest.fn().mockResolvedValue({ id: 'log_1' }),
        },
        storefrontWebVital: {
          deleteMany: jest.fn().mockResolvedValue({ count: 12 }),
        },
      };

      const result = await runDailyStoreSpeedReport(prisma, now);

      expect(result.day).toBe('2026-12-28');
      expect(result.stores).toBe(1);
      expect(result.regressions).toHaveLength(1);
      expect(prisma.company.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.activityLog.create).toHaveBeenCalledTimes(1);

      const createArg = prisma.activityLog.create.mock.calls[0][0];
      expect(createArg.data.severity).toBe('HIGH');
      expect(createArg.data.companyId).toBe('co_swan');
      expect(createArg.data.description).toContain('Swan');
      expect(createArg.data.description).toContain('3.2');
      expect(createArg.data.description).toContain('1.4');
      expect(createArg.data.description).toContain('612');

      expect(prisma.storefrontWebVital.deleteMany).toHaveBeenCalledTimes(1);
      const cutoff = prisma.storefrontWebVital.deleteMany.mock.calls[0][0].where.createdAt.lt;
      const diffDays = (now.getTime() - cutoff.getTime()) / (24 * 60 * 60 * 1000);
      expect(diffDays).toBe(60);
    });

    it('returns { error } instead of throwing when the query fails', async () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const prisma = {
        $queryRaw: jest.fn().mockRejectedValue(new Error('db unavailable')),
        company: { findMany: jest.fn() },
        activityLog: { create: jest.fn() },
        storefrontWebVital: { deleteMany: jest.fn() },
      };

      const result = await runDailyStoreSpeedReport(prisma, new Date('2026-12-29T04:20:00Z'));

      expect(result).toEqual({ error: 'db unavailable' });
      expect(prisma.activityLog.create).not.toHaveBeenCalled();
      expect(prisma.storefrontWebVital.deleteMany).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });
  });
});
