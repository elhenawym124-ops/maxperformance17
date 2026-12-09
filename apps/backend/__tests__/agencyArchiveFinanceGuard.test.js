/**
 * Guard tests: الحذف النهائي لأرشيف الوكالة ممنوع يمسح سجل دفعة لسه ليها فلوس
 * في الخزينة. (حماية من "فلوس بلا مصدر" بعد الـ 30 يوم.)
 */

const agencyArchive = require('../services/agencyArchiveService');
const { collectProtectedPaymentIds, purgeExpiredSafely } = require('../services/agencyArchiveFinanceGuard');

const DAY = 86400000;
const OLD = new Date(Date.now() - 40 * DAY).toISOString();

function archiveEntry(overrides = {}) {
  return {
    id: `arc_${Math.random().toString(36).slice(2, 8)}`,
    type: 'client',
    targetId: 'cli_1',
    name: 'عميل قديم',
    parentId: null,
    parentName: null,
    archivedAt: OLD,
    data: { id: 'cli_1', name: 'عميل قديم', payments: [{ id: 'pay_1', amount: 400 }] },
    ...overrides,
  };
}

function agencyDataWith(...entries) {
  return { clients: [], archive: entries };
}

describe('agencyArchiveService · purgeExpired finance guard', () => {
  test('expired entry without protection is purged (existing behaviour preserved)', () => {
    const data = agencyDataWith(archiveEntry());
    const removed = agencyArchive.purgeExpired(data);
    expect(removed).toBe(1);
    expect(data.archive).toHaveLength(0);
  });

  test('expired entry carrying a protected payment is kept', () => {
    const data = agencyDataWith(archiveEntry());
    const removed = agencyArchive.purgeExpired(data, Date.now(), new Set(['pay_1']));
    expect(removed).toBe(0);
    expect(data.archive).toHaveLength(1);
    expect(data.archive[0].data.payments[0].id).toBe('pay_1');
  });

  test('kept entry survives while another unprotected expired entry is purged', () => {
    const keep = archiveEntry();
    const drop = archiveEntry({
      id: 'arc_drop',
      targetId: 'cli_2',
      data: { id: 'cli_2', name: 'عميل تاني', payments: [{ id: 'pay_2', amount: 100 }] },
    });
    const data = agencyDataWith(keep, drop);
    const removed = agencyArchive.purgeExpired(data, Date.now(), new Set(['pay_1']));
    expect(removed).toBe(1);
    expect(data.archive).toHaveLength(1);
    expect(data.archive[0].data.payments[0].id).toBe('pay_1');
  });

  test('entry that is not expired is untouched', () => {
    const fresh = archiveEntry({ archivedAt: new Date(Date.now() - DAY).toISOString() });
    const data = agencyDataWith(fresh);
    expect(agencyArchive.purgeExpired(data, Date.now(), new Set())).toBe(0);
    expect(data.archive).toHaveLength(1);
  });

  test('entryPaymentIds reads both client and payment archive shapes', () => {
    expect(agencyArchive.entryPaymentIds(archiveEntry())).toEqual(['pay_1']);
    expect(
      agencyArchive.entryPaymentIds({ type: 'payment', data: { id: 'pay_9', amount: 50 } }),
    ).toEqual(['pay_9']);
    expect(agencyArchive.entryPaymentIds({ type: 'extraService', data: { id: 'srv_1' } })).toEqual([]);
    expect(agencyArchive.entryPaymentIds(null)).toEqual([]);
  });
});

describe('agencyArchiveFinanceGuard · collectProtectedPaymentIds', () => {
  const fakePrisma = (postings) => ({
    financialPosting: {
      findMany: async ({ where }) => {
        const ids = new Set(where.sourceId.in);
        return postings.filter((p) => ids.has(p.sourceId));
      },
    },
  });

  test('a posted collection with no reversal protects the payment id', async () => {
    const prisma = fakePrisma([
      { sourceType: 'AGENCY_CLIENT_PAYMENT', sourceId: 'pay_1', amount: 400 },
    ]);
    const protectedIds = await collectProtectedPaymentIds(prisma, 'c1', [archiveEntry()]);
    expect([...protectedIds]).toEqual(['pay_1']);
  });

  test('fully reversed collection does not block the purge', async () => {
    const prisma = fakePrisma([
      { sourceType: 'AGENCY_CLIENT_PAYMENT', sourceId: 'pay_1', amount: 400 },
      { sourceType: 'AGENCY_PAYMENT_REVERSAL', sourceId: 'pay_1', amount: 400 },
    ]);
    const protectedIds = await collectProtectedPaymentIds(prisma, 'c1', [archiveEntry()]);
    expect(protectedIds.size).toBe(0);
  });

  test('partial reversal keeps the remaining net protected', async () => {
    const prisma = fakePrisma([
      { sourceType: 'AGENCY_CLIENT_PAYMENT', sourceId: 'pay_1', amount: 400 },
      { sourceType: 'AGENCY_PAYMENT_REVERSAL', sourceId: 'pay_1', amount: 150 },
    ]);
    const protectedIds = await collectProtectedPaymentIds(prisma, 'c1', [archiveEntry()]);
    expect(protectedIds.has('pay_1')).toBe(true);
  });

  test('DB failure is fail-safe: everything in the archive is protected', async () => {
    const prisma = {
      financialPosting: {
        findMany: async () => {
          throw new Error('relation does not exist');
        },
      },
    };
    const protectedIds = await collectProtectedPaymentIds(prisma, 'c1', [
      archiveEntry(),
      archiveEntry({ id: 'arc_2', data: { id: 'cli_2', payments: [{ id: 'pay_2' }] } }),
    ]);
    expect(protectedIds.has('pay_1')).toBe(true);
    expect(protectedIds.has('pay_2')).toBe(true);
  });

  test('entries without payments return an empty set without querying', async () => {
    let called = false;
    const prisma = { financialPosting: { findMany: async () => { called = true; return []; } } };
    const protectedIds = await collectProtectedPaymentIds(prisma, 'c1', [
      { type: 'extraService', data: { id: 'srv_1' } },
    ]);
    expect(protectedIds.size).toBe(0);
    expect(called).toBe(false);
  });
});

describe('agencyArchiveFinanceGuard · purgeExpiredSafely (الواجهة الموحّدة)', () => {
  const prismaWith = (postings) => ({
    financialPosting: {
      findMany: async ({ where }) => {
        const ids = new Set(where.sourceId.in);
        return postings.filter((p) => ids.has(p.sourceId));
      },
    },
  });

  test('keeps protected entries and reports how many were protected', async () => {
    const prisma = prismaWith([{ sourceType: 'AGENCY_CLIENT_PAYMENT', sourceId: 'pay_1', amount: 400 }]);
    const data = agencyDataWith(archiveEntry());
    const result = await purgeExpiredSafely(prisma, 'c1', data);
    expect(result).toEqual({ removed: 0, protectedCount: 1 });
    expect(data.archive).toHaveLength(1);
  });

  test('purges unprotected expired entries in the same run', async () => {
    const prisma = prismaWith([{ sourceType: 'AGENCY_CLIENT_PAYMENT', sourceId: 'pay_1', amount: 400 }]);
    const data = agencyDataWith(
      archiveEntry(),
      archiveEntry({ id: 'arc_2', data: { id: 'cli_2', payments: [{ id: 'pay_2' }] } }),
    );
    const result = await purgeExpiredSafely(prisma, 'c1', data);
    expect(result.removed).toBe(1);
    expect(result.protectedCount).toBe(1);
    expect(data.archive).toHaveLength(1);
    expect(data.archive[0].data.payments[0].id).toBe('pay_1');
  });

  test('empty archive short-circuits with no DB query', async () => {
    let called = false;
    const prisma = { financialPosting: { findMany: async () => { called = true; return []; } } };
    const data = { clients: [], archive: [] };
    expect(await purgeExpiredSafely(prisma, 'c1', data)).toEqual({ removed: 0, protectedCount: 0 });
    expect(called).toBe(false);
  });

  test('DB failure keeps everything (fail-safe, no data loss)', async () => {
    const prisma = {
      financialPosting: {
        findMany: async () => {
          throw new Error('timeout');
        },
      },
    };
    const data = agencyDataWith(archiveEntry());
    const result = await purgeExpiredSafely(prisma, 'c1', data);
    expect(result.removed).toBe(0);
    expect(result.protectedCount).toBe(1);
    expect(data.archive).toHaveLength(1);
  });
});
