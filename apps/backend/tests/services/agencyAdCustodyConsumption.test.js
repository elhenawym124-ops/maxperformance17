'use strict';

/**
 * استهلاك أمانة الإعلانات اليومي — حركة الخزينة + القيد المزدوج.
 * كل اختبار يشتغل على prisma وهمي في الذاكرة.
 */

const service = require('../../services/agencyAdCustodyConsumptionService');

const money = (v) => Math.round((Number(v) || 0) * 100) / 100;

function createFakePrisma({ gateOpen = true, accounts = [], withTreasury = true } = {}) {
  let seq = 1;
  const state = {
    treasury: withTreasury
      ? { id: 'acc_ads', companyId: 'c1', name: 'أمانات إعلانات', type: 'BANK', balance: 0, isActive: true }
      : null,
    postings: [],
    treasuryTransactions: [],
    journalEntries: [],
  };

  const tx = {
    financialPosting: {
      create: async ({ data }) => {
        const dup = state.postings.find(
          (p) => p.companyId === data.companyId && p.sourceType === data.sourceType && p.sourceId === data.sourceId,
        );
        if (dup) {
          const err = new Error('unique');
          err.code = 'P2002';
          throw err;
        }
        const row = { id: `fp_${seq++}`, ...data };
        state.postings.push(row);
        return row;
      },
    },
    treasuryAccount: {
      update: async ({ where, data }) => {
        const acc = state.treasury;
        if (data.balance?.decrement) acc.balance = money(acc.balance - data.balance.decrement);
        if (data.balance?.increment) acc.balance = money(acc.balance + data.balance.increment);
        return { ...acc };
      },
    },
    treasuryTransaction: {
      create: async ({ data }) => {
        const row = { id: `tx_${seq++}`, ...data };
        state.treasuryTransactions.push(row);
        return row;
      },
    },
  };

  const prisma = {
    state,
    $transaction: async (fn) => fn(tx),
    financialPosting: {
      create: tx.financialPosting.create,
      findMany: async ({ where }) =>
        state.postings.filter(
          (p) =>
            p.companyId === where.companyId &&
            p.sourceType === where.sourceType &&
            (!where.sourceId?.startsWith || String(p.sourceId).startsWith(where.sourceId.startsWith)),
        ),
      count: async ({ where }) =>
        state.postings.filter(
          (p) =>
            p.companyId === where.companyId &&
            p.sourceType === where.sourceType &&
            (!where.sourceId?.startsWith || String(p.sourceId).startsWith(where.sourceId.startsWith)),
        ).length,
    },
    treasuryAccount: {
      findFirst: async () => state.treasury,
      update: tx.treasuryAccount.update,
    },
    company: {
      findUnique: async () => ({
        installedApps: gateOpen ? [{ app: { slug: 'accounting' } }] : [{ app: { slug: 'marketing-agency-pro' } }],
      }),
    },
    accountingSettings: {
      findUnique: async () => ({ autoPostingEnabled: gateOpen, defaultCashAccountId: null, defaultBankAccountId: null }),
    },
    account: {
      findFirst: async ({ where }) => {
        const found = accounts.find(
          (a) => (!where.id || a.id === where.id) && (!where.code || a.code === where.code) && (!where.type || a.type === where.type),
        );
        return found || null;
      },
    },
    journalEntry: {
      findFirst: async ({ where }) =>
        state.journalEntries.find(
          (e) => e.companyId === where.companyId && e.sourceType === where.sourceType && e.sourceId === where.sourceId,
        ) || null,
    },
  };

  return { prisma, state };
}

const ACCOUNTS = [
  { id: 'liab_210206', code: '210206', type: 'LIABILITY', isPostable: true, isActive: true },
  { id: 'cash_110201', code: '110201', type: 'ASSET', isPostable: true, isActive: true },
];

// نعترض AccountingService.createEntry عشان ما نلمسش قاعدة بيانات حقيقية
globalThis.__LEDGER_ENTRIES__ = [];

// دفتر يومية وهمي — بنحقنه بدل AccountingService الحقيقي (dependency injection)
const ledger = {
  createEntry: async (companyId, data) => {
    globalThis.__LEDGER_ENTRIES__.push({ companyId, ...data });
    return { id: `je_${globalThis.__LEDGER_ENTRIES__.length}`, ...data };
  },
};

const policy = { adsTreasuryAccountId: 'acc_ads' };

// ?? ??????????? ????? ?????? ??????
const sync = (prisma, opts) => service.syncClientConsumption(prisma, { ...opts, ledger });
const makeClient = (dailyLogs = [], monthlyLogs = []) => ({
  id: 'cli_1',
  name: 'سوفي',
  dailyLogs,
  monthlyLogs,
});

beforeEach(() => {
  globalThis.__LEDGER_ENTRIES__ = [];
});

describe('agencyAdCustodyConsumption · daily', () => {
  it('أول استهلاك ليوم: خصم من خزينة الأمانات + قيد مدين التزام / دائن نقدية', async () => {
    const { prisma, state } = createFakePrisma({ accounts: ACCOUNTS });
    const client = makeClient([{ date: '2026-12-01', adSpend: 800 }]);

    const res = await sync(prisma, {
      companyId: 'c1',
      client,
      dates: ['2026-12-01'],
      policy,
      userId: 'u1',
    });

    expect(res.changed).toBe(true);
    expect(state.treasury.balance).toBe(-800);
    expect(state.postings).toHaveLength(1);
    expect(state.postings[0]).toMatchObject({ direction: 'OUT', amount: 800, sourceId: 'cli_1:2026-12-01#1' });
    expect(state.treasuryTransactions[0]).toMatchObject({ type: 'AD_CONSUMPTION', amount: -800 });

    expect(globalThis.__LEDGER_ENTRIES__).toHaveLength(1);
    const entry = globalThis.__LEDGER_ENTRIES__[0];
    const debitLine = entry.lines.find((l) => Number(l.debit) > 0);
    const creditLine = entry.lines.find((l) => Number(l.credit) > 0);
    expect(debitLine.accountId).toBe('liab_210206');
    expect(creditLine.accountId).toBe('cash_110201');
    expect(entry.sourceType).toBe(service.SOURCE_TYPE);
    expect(entry.sourceId).toBe('cli_1:2026-12-01#1');
  });

  it('إعادة نفس المزامنة ما بتعملش حركة تانية (idempotent)', async () => {
    const { prisma, state } = createFakePrisma({ accounts: ACCOUNTS });
    const client = makeClient([{ date: '2026-12-01', adSpend: 800 }]);
    const args = { companyId: 'c1', client, dates: ['2026-12-01'], policy };

    await sync(prisma, args);
    const second = await sync(prisma, args);

    expect(second.changed).toBe(false);
    expect(state.postings).toHaveLength(1);
    expect(state.treasury.balance).toBe(-800);
  });

  it('إنفاق اليوم زاد: بيتحرك الفرق بس', async () => {
    const { prisma, state } = createFakePrisma({ accounts: ACCOUNTS });
    const client = makeClient([{ date: '2026-12-01', adSpend: 100 }]);
    await sync(prisma, { companyId: 'c1', client, dates: ['2026-12-01'], policy });

    client.dailyLogs[0].adSpend = 250;
    await sync(prisma, { companyId: 'c1', client, dates: ['2026-12-01'], policy });

    expect(state.postings).toHaveLength(2);
    expect(state.postings[1]).toMatchObject({ direction: 'OUT', amount: 150, sourceId: 'cli_1:2026-12-01#2' });
    expect(state.treasury.balance).toBe(-250);
  });

  it('حذف سجل اليوم: عكس الاستهلاك (IN) وترجيع الفلوس للخزينة', async () => {
    const { prisma, state } = createFakePrisma({ accounts: ACCOUNTS });
    const client = makeClient([{ date: '2026-12-01', adSpend: 500 }]);
    await sync(prisma, { companyId: 'c1', client, dates: ['2026-12-01'], policy });

    client.dailyLogs = [];
    await sync(prisma, { companyId: 'c1', client, dates: ['2026-12-01'], policy });

    expect(state.postings[1]).toMatchObject({ direction: 'IN', amount: 500 });
    expect(state.treasury.balance).toBe(0);
    expect(state.treasuryTransactions[1]).toMatchObject({ type: 'AD_CONSUMPTION_REVERSAL', amount: 500 });
  });

  it('من غير خزينة أمانات: مفيش أي حركة ولا قيد', async () => {
    const { prisma, state } = createFakePrisma({ accounts: ACCOUNTS });
    const client = makeClient([{ date: '2026-12-01', adSpend: 800 }]);

    const res = await sync(prisma, {
      companyId: 'c1',
      client,
      dates: ['2026-12-01'],
      policy: { adsTreasuryAccountId: null },
    });

    expect(res.skipped).toBe('NO_ADS_TREASURY');
    expect(state.postings).toHaveLength(0);
    expect(globalThis.__LEDGER_ENTRIES__).toHaveLength(0);
  });

  it('بوابة المحاسبة مقفولة: الخزينة بتتحرك من غير قيد يومية', async () => {
    const { prisma, state } = createFakePrisma({ gateOpen: false, accounts: ACCOUNTS });
    const client = makeClient([{ date: '2026-12-01', adSpend: 300 }]);

    await sync(prisma, { companyId: 'c1', client, dates: ['2026-12-01'], policy });

    expect(state.treasury.balance).toBe(-300);
    expect(globalThis.__LEDGER_ENTRIES__).toHaveLength(0);
  });

  it('إدخال شهري يدوي: الباقي (residual) بعد سجلات الأيام بيتستهلك', async () => {
    const { prisma, state } = createFakePrisma({ accounts: ACCOUNTS });
    const client = makeClient(
      [{ date: '2026-12-01', adSpend: 200 }],
      [{ month: '2026-12', adSpend: 900 }],
    );

    await sync(prisma, {
      companyId: 'c1',
      client,
      dates: ['2026-12-01'],
      months: ['2026-12'],
      policy,
    });

    const residual = state.postings.find((p) => p.sourceId === 'cli_1:2026-12:residual#1');
    expect(residual).toBeTruthy();
    expect(residual.amount).toBe(700);
    expect(state.treasury.balance).toBe(-900);
  });

  it('الشهر اللي تغطيه الأيام بالكامل ما بيعملش residual', async () => {
    const { prisma, state } = createFakePrisma({ accounts: ACCOUNTS });
    const client = makeClient(
      [{ date: '2026-12-01', adSpend: 400 }],
      [{ month: '2026-12', adSpend: 400 }],
    );

    await sync(prisma, {
      companyId: 'c1',
      client,
      dates: ['2026-12-01'],
      months: ['2026-12'],
      policy,
    });

    expect(state.postings.filter((p) => String(p.sourceId).includes('residual'))).toHaveLength(0);
  });
});
