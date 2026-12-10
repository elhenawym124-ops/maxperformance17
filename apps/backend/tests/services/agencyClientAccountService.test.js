/**
 * Agency client accounts — دفتر حركات العميل (أتعاب / أمانة إعلانات).
 * تغطية: بناء الحركات من البيانات الحالية، المطابقة، ومنع التكرار عند إعادة البناء.
 */

const service = require('../../services/agencyClientAccountService');

function client(overrides = {}) {
  return {
    id: 'cli_1',
    name: 'Nour',
    payments: [],
    expenses: [],
    monthlyLogs: [],
    ...overrides,
  };
}

/** Prisma مزيف بسيط بيحاكي القيود (unique على المفتاح) عشان نختبر التكرار. */
function fakePrisma() {
  const accounts = new Map();
  const entries = new Map();
  const key = (companyId, clientId, account) => `${companyId}|${clientId}|${account}`;

  return {
    agencyClientAccount: {
      upsert: async ({ where, create }) => {
        const k = key(where.companyId_clientId_account.companyId, where.companyId_clientId_account.clientId, where.companyId_clientId_account.account);
        if (!accounts.has(k)) accounts.set(k, { ...create });
        accounts.get(k).currency = create.currency;
        return accounts.get(k);
      },
      update: async ({ where, data }) => {
        const k = key(where.companyId_clientId_account.companyId, where.companyId_clientId_account.clientId, where.companyId_clientId_account.account);
        accounts.set(k, { ...(accounts.get(k) || {}), ...data });
        return accounts.get(k);
      },
      findMany: async ({ where }) =>
        [...accounts.values()].filter((a) => a.companyId === where.companyId),
    },
    agencyClientLedgerEntry: {
      create: async ({ data }) => {
        const k = `${data.companyId}|${data.idempotencyKey}`;
        if (entries.has(k)) {
          const error = new Error('Unique constraint failed');
          error.code = 'P2002';
          throw error;
        }
        entries.set(k, { ...data });
        return entries.get(k);
      },
      findMany: async ({ where }) =>
        [...entries.values()].filter(
          (entry) =>
            entry.companyId === where.companyId &&
            (!where.clientId || entry.clientId === where.clientId),
        ),
      update: async ({ where, data }) => {
        const target = [...entries.values()].find((entry) => entry.id === where.id);
        if (target) Object.assign(target, data);
        return target;
      },
      count: async () => entries.size,
      keys: async () => [...entries.keys()],
    },
    _entries: entries,
    _accounts: accounts,
  };
}

describe('agencyClientAccountService · بناء الحركات', () => {
  test('دفعة أمانة إعلانات تروح لحساب AD_CUSTODY، ودفعة أتعاب لحساب FEES', () => {
    const entries = service.buildExpectedEntries(
      client({
        payments: [
          { id: 'pay_ad', amount: 5000, kind: 'AD_FUNDING', createdAt: '2026-12-01T10:00:00.000Z' },
          { id: 'pay_fee', amount: 4000, kind: 'ADVANCE', createdAt: '2026-12-02T10:00:00.000Z' },
        ],
      }),
    );

    const ad = entries.find((e) => e.idempotencyKey === 'payment:pay_ad');
    const fee = entries.find((e) => e.idempotencyKey === 'payment:pay_fee');

    expect(ad.account).toBe(service.ACCOUNTS.AD_CUSTODY);
    expect(ad.amount).toBe(5000);
    expect(fee.account).toBe(service.ACCOUNTS.FEES);
    expect(fee.amount).toBe(4000);
    expect(service.summarizeExpected(entries)).toEqual({ FEES: 4000, AD_CUSTODY: 5000 });
  });

  test('رد الأمانة يخصم من AD_CUSTODY، والإنفاق الشهري كمان', () => {
    const entries = service.buildExpectedEntries(
      client({
        payments: [{ id: 'pay_ad', amount: 10000, kind: 'AD_FUNDING' }],
        expenses: [{ id: 'ref_1', kind: 'AD_REFUND', amount: 2000, date: '2026-12-05' }],
        monthlyLogs: [
          { month: '2026-11', adSpend: 3000 },
          { month: '2026-12', adSpend: 1000 },
          { month: '2026-12', adSpend: 0 },
        ],
      }),
    );

    expect(entries.filter((e) => e.kind === service.KINDS.REFUND)).toHaveLength(1);
    expect(entries.filter((e) => e.kind === service.KINDS.SPEND)).toHaveLength(2);
    // 10,000 − 2,000 − 3,000 − 1,000 = 4,000
    expect(service.summarizeExpected(entries).AD_CUSTODY).toBe(4000);
  });

  test('المصروفات اللي مش AD_REFUND ما بتدخلش الدفتر', () => {
    const entries = service.buildExpectedEntries(
      client({ expenses: [{ id: 'exp_1', kind: 'EXPENSE', amount: 900 }] }),
    );
    expect(entries).toHaveLength(0);
  });

  test('مفتاح منع التكرار ثابت لنفس المصدر', () => {
    const a = service.buildExpectedEntries(client({ payments: [{ id: 'pay_1', amount: 100, kind: 'INVOICE' }] }));
    const b = service.buildExpectedEntries(client({ payments: [{ id: 'pay_1', amount: 100, kind: 'INVOICE' }] }));
    expect(a[0].idempotencyKey).toBe(b[0].idempotencyKey);
  });
});

describe('agencyClientAccountService · مزامنة ومطابقة', () => {
  test('syncClientAccounts بيبني الأرصدة، وإعادة التشغيل ما بتكررش الحركات', async () => {
    const prisma = fakePrisma();
    const subject = client({
      payments: [
        { id: 'pay_ad', amount: 8000, kind: 'AD_FUNDING' },
        { id: 'pay_fee', amount: 3000, kind: 'INVOICE' },
      ],
      monthlyLogs: [{ month: '2026-12', adSpend: 2500 }],
    });

    const first = await service.syncClientAccounts(prisma, 'co_1', subject, 'EGP');
    const afterFirst = await prisma.agencyClientLedgerEntry.count();
    const second = await service.syncClientAccounts(prisma, 'co_1', subject, 'EGP');
    const afterSecond = await prisma.agencyClientLedgerEntry.count();

    expect(first).toEqual({ FEES: 3000, AD_CUSTODY: 5500 });
    expect(second).toEqual(first);
    expect(afterSecond).toBe(afterFirst);
    expect(afterFirst).toBe(3);
  });

  test('reconcile: صفر انحراف لما الدفتر يطابق البيانات', async () => {
    const prisma = fakePrisma();
    const subject = client({
      payments: [{ id: 'pay_ad', amount: 8000, kind: 'AD_FUNDING' }],
      monthlyLogs: [{ month: '2026-12', adSpend: 2500 }],
    });
    await service.syncClientAccounts(prisma, 'co_1', subject, 'EGP');

    const balances = await service.getBalancesMap(prisma, 'co_1');
    const result = service.reconcile(subject, balances.get('cli_1'), { currency: 'EGP' });

    expect(result.expected).toEqual({ AD_CUSTODY: 5500, FEES: 0 });
    expect(result.ledger).toEqual({ AD_CUSTODY: 5500, FEES: 0 });
    expect(result.drift).toEqual({ AD_CUSTODY: 0, FEES: 0 });
  });

  test('reconcile: بيكشف الانحراف ويقول null لو الدفتر لسه ما اتبناش', () => {
    const subject = client({ payments: [{ id: 'pay_1', amount: 1000, kind: 'INVOICE' }] });

    const drifted = service.reconcile(subject, { FEES: 700 }, { currency: 'EGP' });
    expect(drifted.drift.FEES).toBe(-300);

    const missing = service.reconcile(subject, undefined, { currency: 'EGP' });
    expect(missing.ledger.FEES).toBeNull();
    expect(missing.drift.FEES).toBeNull();
  });

  test('حذف دفعة بيعمل قيد سداد في الدفتر (مفيش حذف صامت)', async () => {
    const prisma = fakePrisma();
    const withPayment = client({ payments: [{ id: 'pay_1', amount: 3000, kind: 'INVOICE' }] });

    await service.syncClientAccounts(prisma, 'co_1', withPayment, 'EGP');
    const afterDelete = await service.syncClientAccounts(prisma, 'co_1', client({ payments: [] }), 'EGP');

    expect(afterDelete.FEES).toBe(0);
    const keys = await prisma.agencyClientLedgerEntry.keys();
    expect(keys).toContain('co_1|payment:pay_1');
    expect(keys).toContain('co_1|payment:pay_1:void');
  });

  test('الرصيد بعد كل حركة (balanceAfter) بيتحسب على الترتيب الزمني', async () => {
    const prisma = fakePrisma();
    const subject = client({
      payments: [
        { id: 'pay_1', amount: 5000, kind: 'AD_FUNDING', createdAt: '2026-12-01T10:00:00.000Z' },
        { id: 'pay_2', amount: 3000, kind: 'AD_FUNDING', createdAt: '2026-12-05T10:00:00.000Z' },
      ],
      monthlyLogs: [{ month: '2026-12', adSpend: 1000 }],
    });
    await service.syncClientAccounts(prisma, 'co_1', subject, 'EGP');

    const rows = await prisma.agencyClientLedgerEntry.findMany({ where: { companyId: 'co_1', clientId: 'cli_1' } });
    const custody = rows
      .filter((row) => row.account === service.ACCOUNTS.AD_CUSTODY)
      .sort((a, b) => String(a.occurredAt).localeCompare(String(b.occurredAt)))
      .map((row) => Number(row.balanceAfter));

    // 01: +5000 → 5000 / 01 (spend الشهر) → 4000 / 05: +3000 → 7000
    expect(custody.at(-1)).toBe(7000);
    expect(custody.every((value) => Number.isFinite(value))).toBe(true);
    expect(Math.max(...custody)).toBe(7000);
  });

  test('عميل بلا أي حركة: حسابين برصيد صفر', async () => {
    const prisma = fakePrisma();
    const totals = await service.syncClientAccounts(prisma, 'co_1', client(), 'EGP');
    expect(totals).toEqual({ FEES: 0, AD_CUSTODY: 0 });
  });
});
