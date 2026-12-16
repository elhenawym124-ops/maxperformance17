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

/** عميل + مصروف واحد — مساعد للاختبار. */
function buildWithExpense(baseClient, expense) {
  return { ...baseClient, expenses: [expense] };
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
        entries.set(k, { id: `entry_${entries.size + 1}`, ...data });
        return entries.get(k);
      },
      findMany: async ({ where, orderBy }) => {
        const rows = [...entries.values()].filter(
          (entry) =>
            entry.companyId === where.companyId &&
            (!where.clientId || entry.clientId === where.clientId),
        );
        if (Array.isArray(orderBy)) {
          rows.sort((a, b) => {
            for (const clause of orderBy) {
              const [field, direction] = Object.entries(clause)[0];
              const av = new Date(a[field] || 0).getTime();
              const bv = new Date(b[field] || 0).getTime();
              if (av !== bv) return av < bv ? (direction === 'desc' ? 1 : -1) : direction === 'desc' ? -1 : 1;
            }
            return 0;
          });
        }
        return rows;
      },
      update: async ({ where, data }) => {
        const target = [...entries.values()].find((entry) => entry.id === where.id);
        if (target) Object.assign(target, data);
        return target;
      },
      delete: async ({ where }) => {
        for (const [k, entry] of entries.entries()) {
          if (entry.id === where.id) {
            entries.delete(k);
            return entry;
          }
        }
        return null;
      },
      count: async () => entries.size,
      keys: async () => [...entries.keys()],
    },
    _entries: entries,
    _accounts: accounts,
  };
}

describe('agencyClientAccountService · بناء الحركات', () => {
  test('كل الدفعات (أتعاب أو تمويل) بتدخل نفس حساب المحفظة WALLET', () => {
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

    expect(ad.account).toBe(service.ACCOUNTS.WALLET);
    expect(ad.amount).toBe(5000);
    expect(fee.account).toBe(service.ACCOUNTS.WALLET);
    expect(fee.amount).toBe(4000);
    expect(service.summarizeExpected(entries)).toEqual({ WALLET: 9000 });
  });

  test('رد الرصيد والإنفاق الشهري بيخصموا من المحفظة', () => {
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
    expect(service.summarizeExpected(entries).WALLET).toBe(4000);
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

    expect(first).toEqual({ WALLET: 8500 });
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

    expect(result.expected).toEqual({ WALLET: 5500 });
    expect(result.ledger).toEqual({ WALLET: 5500 });
    expect(result.drift).toEqual({ WALLET: 0 });
  });

  test('reconcile: بيكشف الانحراف ويقول null لو الدفتر لسه ما اتبناش', () => {
    const subject = client({ payments: [{ id: 'pay_1', amount: 1000, kind: 'INVOICE' }] });

    const drifted = service.reconcile(subject, { WALLET: 700 }, { currency: 'EGP' });
    expect(drifted.drift.WALLET).toBe(-300);

    const missing = service.reconcile(subject, undefined, { currency: 'EGP' });
    expect(missing.ledger.WALLET).toBeNull();
    expect(missing.drift.WALLET).toBeNull();
  });

  test('حذف دفعة بيعمل قيد سداد في الدفتر (مفيش حذف صامت)', async () => {
    const prisma = fakePrisma();
    const withPayment = client({ payments: [{ id: 'pay_1', amount: 3000, kind: 'INVOICE' }] });

    await service.syncClientAccounts(prisma, 'co_1', withPayment, 'EGP');
    const afterDelete = await service.syncClientAccounts(prisma, 'co_1', client({ payments: [] }), 'EGP');

    expect(afterDelete.WALLET).toBe(0);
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
      .filter((row) => row.account === service.ACCOUNTS.WALLET)
      .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime())
      .map((row) => Number(row.balanceAfter));

    // 01: +5000 → 5000 / 01 (spend الشهر) → 4000 / 05: +3000 → 7000
    expect(custody.at(-1)).toBe(7000);
    expect(custody.every((value) => Number.isFinite(value))).toBe(true);
    expect(Math.max(...custody)).toBe(7000);
  });

  test('عميل بلا أي حركة: حسابين برصيد صفر', async () => {
    const prisma = fakePrisma();
    const totals = await service.syncClientAccounts(prisma, 'co_1', client(), 'EGP');
    expect(totals).toEqual({ WALLET: 0 });
  });
});

  test('مصروف من فلوس العميل يخصم من المحفظة، ومصروف الوكالة ما يخصمش', () => {
    const base = client({
      payments: [{ id: 'pay_1', amount: 10000, kind: 'ADVANCE' }],
    });

    const fromClient = buildWithExpense(base, {
      id: 'exp_client',
      kind: 'EXPENSE',
      amount: 1500,
      paidFromTreasury: true,
      fundType: 'AD_CUSTODY',
    });
    expect(service.summarizeExpected(service.buildExpectedEntries(fromClient)).WALLET).toBe(8500);

    const fromAgency = buildWithExpense(base, {
      id: 'exp_agency',
      kind: 'EXPENSE',
      amount: 1500,
      paidFromTreasury: true,
      fundType: 'FEES',
    });
    expect(service.summarizeExpected(service.buildExpectedEntries(fromAgency)).WALLET).toBe(10000);
  });
describe('agencyClientAccountService · فواتير الشهور (FEE)', () => {
  const withInvoice = (overrides = {}) =>
    client({
      createdAt: '2026-11-01T00:00:00.000Z',
      pricingModel: 'RETAINER',
      baseRetainer: 1000,
      ...overrides,
    });

  test('فاتورة كل شهر بتتخصم من المحفظة، والدفع الزيادة يفضل رصيد دائن', () => {
    const subject = withInvoice({
      payments: [
        { id: 'p_nov', amount: 1500, kind: 'INVOICE', month: '2026-11', createdAt: '2026-11-05T00:00:00.000Z' },
        { id: 'p_dec', amount: 1500, kind: 'INVOICE', month: '2026-12', createdAt: '2026-12-05T00:00:00.000Z' },
      ],
    });
    const entries = service.buildExpectedEntries(subject, 'EGP', { nowMonth: '2026-12' });
    const fees = entries.filter((e) => e.kind === service.KINDS.FEE);
    expect(fees).toHaveLength(2);
    expect(fees.map((e) => e.amount)).toEqual([-1000, -1000]);
    // 3,000 دفعات − 2,000 فواتير = 1,000
    expect(service.summarizeExpected(entries).WALLET).toBe(1000);
  });

  test('قيد الفاتورة بتاريخ أول الشهر قبل الدفعة', () => {
    const entries = service.buildExpectedEntries(withInvoice(), 'EGP', { nowMonth: '2026-11' });
    const nov = entries.find((e) => e.idempotencyKey === 'fee:cli_1:2026-11');
    expect(nov.occurredAt).toBe('2026-11-01T00:00:00.000Z');
    expect(nov.sourceType).toBe('AGENCY_CLIENT_INVOICE');
    expect(nov.amount).toBe(-1000);
  });

  test('دفعة كبيرة واحدة بتغطي فواتير كل الشهور = رصيد دائن', () => {
    const subject = withInvoice({
      payments: [{ id: 'p1', amount: 5000, kind: 'INVOICE', month: '2026-12', createdAt: '2026-12-05T00:00:00.000Z' }],
    });
    // 5,000 − (نوفمبر 1,000 + ديسمبر 1,000) = 3,000
    expect(
      service.summarizeExpected(service.buildExpectedEntries(subject, 'EGP', { nowMonth: '2026-12' })).WALLET,
    ).toBe(3000);
  });

  test('عميل من غير createdAt: مفيش فواتير متخيّلة', () => {
    const entries = service.buildExpectedEntries(
      client({ payments: [{ id: 'p', amount: 500, kind: 'INVOICE' }] }),
      'EGP',
      { nowMonth: '2026-12' },
    );
    expect(entries.filter((e) => e.kind === service.KINDS.FEE)).toHaveLength(0);
  });

  test('الفاتورة بتشمل الخدمات الشهرية والبنود الإضافية', () => {
    const subject = withInvoice({
      services: [{ serviceId: 's1', name: 'SEO', price: 2000, billing: 'MONTHLY', status: 'active' }],
      extraServices: [{ id: 'ex1', month: '2026-11', title: 'لوجو', amount: 500 }],
    });
    const entries = service.buildExpectedEntries(subject, 'EGP', { nowMonth: '2026-11' });
    const fee = entries.find((e) => e.kind === service.KINDS.FEE);
    // 1,000 اشتراك + 2,000 خدمات + 500 بند إضافي = 3,500
    expect(fee.amount).toBe(-3500);
  });

  test('syncClientAccounts بيعمل قيود الفواتير مرة واحدة بس', async () => {
    const prisma = fakePrisma();
    const subject = withInvoice({ payments: [{ id: 'p1', amount: 2000, kind: 'INVOICE', month: '2026-12' }] });
    const first = await service.syncClientAccounts(prisma, 'co_1', subject, 'EGP', { nowMonth: '2026-12' });
    const firstCount = await prisma.agencyClientLedgerEntry.count();
    const second = await service.syncClientAccounts(prisma, 'co_1', subject, 'EGP', { nowMonth: '2026-12' });
    expect(second).toEqual(first);
    expect(await prisma.agencyClientLedgerEntry.count()).toBe(firstCount);
  });

  test('إضافة بند إضافي بعد قيد الفاتورة تخصم الفرق من المحفظة وتصفّر الانحراف', async () => {
    const prisma = fakePrisma();
    const base = withInvoice({
      createdAt: '2026-12-01T00:00:00.000Z',
      payments: [
        { id: 'p1', amount: 5000, kind: 'INVOICE', month: '2026-12', createdAt: '2026-12-05T00:00:00.000Z' },
      ],
    });
    expect(
      await service.syncClientAccounts(prisma, 'co_1', base, 'EGP', { nowMonth: '2026-12' }),
    ).toEqual({ WALLET: 4000 });

    const withExtra = {
      ...base,
      extraServices: [{ id: 'ex1', month: '2026-12', title: 'تصميم لوجو', amount: 2000 }],
    };
    expect(
      await service.syncClientAccounts(prisma, 'co_1', withExtra, 'EGP', { nowMonth: '2026-12' }),
    ).toEqual({ WALLET: 2000 });

    const rows = await prisma.agencyClientLedgerEntry.findMany({
      where: { companyId: 'co_1', clientId: 'cli_1' },
    });
    const fees = rows.filter((row) => row.idempotencyKey === 'fee:cli_1:2026-12');
    expect(fees).toHaveLength(1);
    expect(Number(fees[0].amount)).toBe(-3000);

    const balances = await service.getBalancesMap(prisma, 'co_1');
    const reconciled = service.reconcile(withExtra, balances.get('cli_1'), {
      currency: 'EGP',
      nowMonth: '2026-12',
    });
    expect(reconciled.expected).toEqual({ WALLET: 2000 });
    expect(reconciled.drift).toEqual({ WALLET: 0 });
  });

  test('حذف آخر بند إضافي يعكس الفاتورة، وإضافته من جديد ترجّع الخصم مرة واحدة', async () => {
    const prisma = fakePrisma();
    const empty = withInvoice({
      baseRetainer: 0,
      payments: [
        { id: 'p1', amount: 5000, kind: 'INVOICE', month: '2026-12', createdAt: '2026-12-05T00:00:00.000Z' },
      ],
    });
    expect(
      await service.syncClientAccounts(prisma, 'co_1', empty, 'EGP', { nowMonth: '2026-12' }),
    ).toEqual({ WALLET: 5000 });

    const withExtra = {
      ...empty,
      extraServices: [{ id: 'ex1', month: '2026-12', title: 'تصميم لوجو', amount: 2000 }],
    };
    expect(
      await service.syncClientAccounts(prisma, 'co_1', withExtra, 'EGP', { nowMonth: '2026-12' }),
    ).toEqual({ WALLET: 3000 });

    expect(
      await service.syncClientAccounts(prisma, 'co_1', empty, 'EGP', { nowMonth: '2026-12' }),
    ).toEqual({ WALLET: 5000 });
    expect(await prisma.agencyClientLedgerEntry.keys()).toContain('co_1|fee:cli_1:2026-12:void');

    const reAdded = {
      ...empty,
      extraServices: [{ id: 'ex2', month: '2026-12', title: 'فيديو', amount: 3500 }],
    };
    expect(
      await service.syncClientAccounts(prisma, 'co_1', reAdded, 'EGP', { nowMonth: '2026-12' }),
    ).toEqual({ WALLET: 1500 });
    expect(await prisma.agencyClientLedgerEntry.keys()).not.toContain('co_1|fee:cli_1:2026-12:void');

    const rows = await prisma.agencyClientLedgerEntry.findMany({
      where: { companyId: 'co_1', clientId: 'cli_1' },
    });
    const fees = rows.filter((row) => row.idempotencyKey === 'fee:cli_1:2026-12');
    expect(fees).toHaveLength(1);
    expect(Number(fees[0].amount)).toBe(-3500);

    const balances = await service.getBalancesMap(prisma, 'co_1');
    const reconciled = service.reconcile(reAdded, balances.get('cli_1'), {
      currency: 'EGP',
      nowMonth: '2026-12',
    });
    expect(reconciled.drift).toEqual({ WALLET: 0 });
  });

  test('تعديل الإنفاق الإعلاني بيحدّث قيد SPEND بدل تثبيت أول قيمة', async () => {
    const prisma = fakePrisma();
    const first = client({
      createdAt: '2026-12-01T00:00:00.000Z',
      payments: [{ id: 'p1', amount: 2000, kind: 'INVOICE', month: '2026-12' }],
      monthlyLogs: [{ month: '2026-12', adSpend: 500 }],
    });
    expect(
      await service.syncClientAccounts(prisma, 'co_1', first, 'EGP', { nowMonth: '2026-12' }),
    ).toEqual({ WALLET: 1500 });

    const updated = { ...first, monthlyLogs: [{ month: '2026-12', adSpend: 800 }] };
    expect(
      await service.syncClientAccounts(prisma, 'co_1', updated, 'EGP', { nowMonth: '2026-12' }),
    ).toEqual({ WALLET: 1200 });
    const rows = await prisma.agencyClientLedgerEntry.findMany({
      where: { companyId: 'co_1', clientId: 'cli_1' },
    });
    const spend = rows.find((row) => row.idempotencyKey === 'spend:cli_1:2026-12');
    expect(Number(spend.amount)).toBe(-800);
  });
});
