/**
 * Unit tests for Migration Runner: repair-exchanged-delivered-orders.js
 *
 * Verifies:
 * 1. Candidate SQL and Post-check SQL construction (with and without companyId).
 * 2. Dry run execution: inspected count, simulated repairs, zero mutations.
 * 3. Apply mode execution: order status restoration to DELIVERED, deliveredAt population,
 *    return_requests linkage, return_activity_logs, order_status_history audit entries,
 *    activity_logs records, and post-check verification.
 * 4. Graceful handling of company filter and error states.
 */

'use strict';

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(),
}), { virtual: true });

const {
  buildCandidateSql,
  buildPostCheckSql,
  runMigration,
  AUDIT_REASON,
  CHANGED_BY,
} = require('../../scripts/one-off/repair-exchanged-delivered-orders');

describe('Repair Exchanged Delivered Orders Migration', () => {
  describe('SQL Query Builders', () => {
    test('buildCandidateSql constructs proper SQL with and without companyId', () => {
      const globalSql = buildCandidateSql(null);
      expect(globalSql).toContain(`o."status"::text = 'EXCHANGED'`);
      expect(globalSql).toContain(`LOWER(COALESCE(o."turboShipmentStatus", '')) IN ('delivered', 'remitted')`);
      expect(globalSql).not.toContain(`AND o."companyId" = $1`);

      const companySql = buildCandidateSql('company-swan');
      expect(companySql).toContain(`AND o."companyId" = $1`);
    });

    test('buildPostCheckSql constructs count query with companyId filter', () => {
      const globalPostCheck = buildPostCheckSql(null);
      expect(globalPostCheck).toContain(`SELECT count(*)::int AS count`);
      expect(globalPostCheck).not.toContain(`AND o."companyId" = $1`);

      const companyPostCheck = buildPostCheckSql('company-swan');
      expect(companyPostCheck).toContain(`AND o."companyId" = $1`);
    });
  });

  describe('Dry Run Execution', () => {
    test('inspects candidates and simulates repairs without writing to the database', async () => {
      const mockCandidateOrders = [
        {
          id: 'cmwxp6yd6000108l0h7q12345',
          orderNumber: 'ORD-343110-470',
          companyId: 'swan-comp-id',
          customerId: 'cust-1',
          status: 'EXCHANGED',
          turboShipmentStatus: 'delivered',
          deliveredAt: null,
          createdAt: new Date('2026-11-20T10:00:00Z'),
          notes: 'Customer exchange requested',
          metadata: {
            exchangeInfo: {
              newOrderId: 'cmwxp9999000108l0h7q99999',
              newOrderNumber: 'ORD-019497-940',
            },
          },
          turboMetadata: {
            statusCode: '7',
            statusText: 'delivered',
            delivered_at: '2026-11-29T16:46:00.000Z',
            captain_name: 'باسم محسن',
          },
        },
        {
          id: 'cmwxp7777000108l0h7q77777',
          orderNumber: 'ORD-072195-597',
          companyId: 'swan-comp-id',
          customerId: 'cust-2',
          status: 'EXCHANGED',
          turboShipmentStatus: 'remitted',
          deliveredAt: null,
          createdAt: new Date('2026-11-22T10:00:00Z'),
          notes: null,
          metadata: {},
          turboMetadata: {
            statusCode: '8',
            delivered_at: '2026-11-28T14:00:00.000Z',
          },
        },
      ];

      const executedQueries = [];
      const mockPrisma = {
        company: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'swan-comp-id',
            name: 'Swan Store',
            slug: 'swan',
          }),
        },
        $queryRawUnsafe: jest.fn().mockImplementation((sql, ...params) => {
          executedQueries.push({ sql, params });
          return Promise.resolve(mockCandidateOrders);
        }),
        $executeRawUnsafe: jest.fn().mockImplementation((sql, ...params) => {
          executedQueries.push({ sql, params });
          return Promise.resolve(1);
        }),
      };

      const silentLogger = {
        log: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
      };

      const result = await runMigration(mockPrisma, {
        companySlug: 'swan',
        dryRun: true,
        logger: silentLogger,
      });

      expect(result.exitCode).toBe(0);
      expect(result.dry_run).toBe(true);
      expect(result.inspected).toBe(2);
      expect(result.repaired).toBe(2);
      expect(result.audit_rows).toBe(0); // No rows written in dry run
      expect(result.return_requests_created).toBe(0);
      expect(result.repaired_items.length).toBe(2);

      // Verify the repaired preview items
      expect(result.repaired_items[0].orderNumber).toBe('ORD-343110-470');
      expect(result.repaired_items[0].before.status).toBe('EXCHANGED');
      expect(result.repaired_items[0].after.status).toBe('DELIVERED');
      expect(result.repaired_items[0].after.deliveredAt).toEqual(
        new Date('2026-11-29T16:46:00.000Z')
      );
      expect(result.repaired_items[0].changeReason).toBe(AUDIT_REASON);

      // Verify no mutating query ($executeRawUnsafe) was executed
      expect(mockPrisma.$executeRawUnsafe).not.toHaveBeenCalled();
    });
  });

  describe('Apply Mode Execution', () => {
    test('applies repairs, creates return_requests & audit logs, and validates zero remaining', async () => {
      const mockCandidateOrders = [
        {
          id: 'cmwxp6yd6000108l0h7q12345',
          orderNumber: 'ORD-343110-470',
          companyId: 'swan-comp-id',
          customerId: 'cust-1',
          status: 'EXCHANGED',
          turboShipmentStatus: 'delivered',
          deliveredAt: null,
          createdAt: new Date('2026-11-20T10:00:00Z'),
          notes: 'Customer exchange requested',
          metadata: {
            exchangeInfo: {
              newOrderId: 'cmwxp9999000108l0h7q99999',
              newOrderNumber: 'ORD-019497-940',
            },
          },
          turboMetadata: {
            statusCode: '7',
            statusText: 'delivered',
            delivered_at: '2026-11-29T16:46:00.000Z',
            captain_name: 'باسم محسن',
          },
        },
      ];

      const updatedOrders = [];
      const createdReturnRequests = [];
      const createdStatusHistories = [];
      const createdActivityLogs = [];

      const mockPrisma = {
        company: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'swan-comp-id',
            name: 'Swan Store',
            slug: 'swan',
          }),
        },
        order: {
          findFirst: jest.fn().mockResolvedValue(null),
          update: jest.fn().mockImplementation((args) => {
            updatedOrders.push(args);
            return Promise.resolve({ id: args.where.id, ...args.data });
          }),
        },
        returnRequest: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockImplementation((args) => {
            createdReturnRequests.push(args);
            return Promise.resolve({ id: 'ret-req-1', ...args.data });
          }),
          update: jest.fn().mockResolvedValue({ id: 'ret-req-1' }),
        },
        returnType: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({
            id: 'rtype-exchange-1',
            companyId: 'swan-comp-id',
            name: 'استبدال',
            code: 'EXCHANGE',
            costModel: 'NONE',
          }),
          update: jest.fn(),
        },
        returnActivityLog: {
          create: jest.fn().mockResolvedValue({ id: 'ret-act-1' }),
        },
        orderStatusHistory: {
          create: jest.fn().mockImplementation((args) => {
            createdStatusHistories.push(args);
            return Promise.resolve({ id: 'hist-1', ...args.data });
          }),
        },
        activityLog: {
          findFirst: jest.fn().mockResolvedValue({ id: 'existing-act-1' }),
          create: jest.fn().mockImplementation((args) => {
            createdActivityLogs.push(args);
            return Promise.resolve({ id: 'act-1', ...args.data });
          }),
        },
        $transaction: jest.fn(async (callback) => {
          if (typeof callback === 'function') {
            return callback(mockPrisma);
          }
          return callback;
        }),
        $executeRawUnsafe: jest.fn().mockResolvedValue(1),
        $queryRawUnsafe: jest.fn().mockImplementation((sql, ...params) => {
          if (sql.includes('SELECT count(*)::int AS count')) {
            // Post-check returns 0 remaining conflicting orders
            return Promise.resolve([{ count: 0 }]);
          }
          if (sql.includes('FROM "OrderStatusHistory"')) {
            return Promise.resolve([]);
          }
          if (sql.includes('"metadata"::jsonb->>\'originalOrderId\'')) {
            return Promise.resolve([{
              id: 'cmwxp9999000108l0h7q99999',
              orderNumber: 'ORD-019497-940',
              status: 'PENDING_PREPARATION',
              total: 70,
            }]);
          }
          return Promise.resolve(mockCandidateOrders);
        }),
      };

      const silentLogger = {
        log: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
      };

      const result = await runMigration(mockPrisma, {
        companySlug: 'swan',
        dryRun: false,
        logger: silentLogger,
      });

      expect(result.exitCode).toBe(0);
      expect(result.dry_run).toBe(false);
      expect(result.inspected).toBe(1);
      expect(result.repaired).toBe(1);
      expect(result.audit_rows).toBeGreaterThan(0);
      expect(result.return_requests_created).toBe(1);

      // Verify the mutations that occurred:
      // 1. Order status update to DELIVERED
      expect(updatedOrders.length).toBe(1);
      expect(updatedOrders[0].where.id).toBe('cmwxp6yd6000108l0h7q12345');
      expect(updatedOrders[0].data.status).toBe('DELIVERED');
      expect(updatedOrders[0].data.deliveredAt).toEqual(new Date('2026-11-29T16:46:00.000Z'));

      // 2. OrderStatusHistory insertion
      expect(createdStatusHistories.length).toBe(1);
      expect(createdStatusHistories[0].data.orderId).toBe('cmwxp6yd6000108l0h7q12345');
      expect(createdStatusHistories[0].data.status).toBe('DELIVERED');
      expect(createdStatusHistories[0].data.oldStatus).toBe('EXCHANGED');
      expect(createdStatusHistories[0].data.changedBy).toBe(CHANGED_BY);
      expect(createdStatusHistories[0].data.reason).toBe(AUDIT_REASON);

      // 3. ReturnRequest insertion linked to EXCHANGE returnType and replacementOrder
      expect(createdReturnRequests.length).toBe(1);
      expect(createdReturnRequests[0].data.orderId).toBe('cmwxp6yd6000108l0h7q12345');
      expect(createdReturnRequests[0].data.returnTypeId).toBe('rtype-exchange-1');
      expect(createdReturnRequests[0].data.status).toBe('APPROVED');
      expect(createdReturnRequests[0].data.isReviewed).toBe(true);
      expect(createdReturnRequests[0].data.reviewedAt).toBeInstanceOf(Date);
      const adminNotes = JSON.parse(createdReturnRequests[0].data.adminNotes);
      expect(adminNotes.type).toBe('exchange');
      expect(adminNotes.originalOrderId).toBe('cmwxp6yd6000108l0h7q12345');
      expect(adminNotes.replacementOrderNumber).toBe('ORD-019497-940');

      // 4. ActivityLogs insertion
      expect(createdActivityLogs.length).toBe(1);
      expect(createdActivityLogs[0].data.action).toBe('order.updated');
      expect(createdActivityLogs[0].data.targetId).toBe('cmwxp6yd6000108l0h7q12345');
    });
  });

  describe('Edge cases and Error handling', () => {
    test('returns COMPANY_NOT_FOUND when company slug does not exist', async () => {
      const mockPrisma = {
        company: {
          findUnique: jest.fn().mockResolvedValue(null),
        },
      };

      const silentLogger = {
        log: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
      };

      const result = await runMigration(mockPrisma, {
        companySlug: 'non-existent-slug',
        dryRun: true,
        logger: silentLogger,
      });

      expect(result.exitCode).toBe(1);
      expect(result.error).toBe('COMPANY_NOT_FOUND');
    });

    test('handles zero candidate orders cleanly', async () => {
      const mockPrisma = {
        company: {
          findUnique: jest.fn().mockResolvedValue({ id: 'comp-1', name: 'Store', slug: 'store' }),
        },
        $queryRawUnsafe: jest.fn().mockResolvedValue([]),
      };

      const silentLogger = {
        log: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
      };

      const result = await runMigration(mockPrisma, {
        companySlug: 'store',
        dryRun: true,
        logger: silentLogger,
      });

      expect(result.exitCode).toBe(0);
      expect(result.inspected).toBe(0);
      expect(result.repaired).toBe(0);
    });
  });
});
