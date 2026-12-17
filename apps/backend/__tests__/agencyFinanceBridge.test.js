/**
 * Agency Finance Bridge — unit tests (P0 + P1)
 *
 * يتحقق من:
 * 1. افتراضي OFF (صفر أثر على أي تينانت مش مفعّل)
 * 2. SUGGEST = سجل اقتراح بدون حركة فلوس
 * 3. AUTO_CONFIRM = حركة خزينة + رصيد + posting POSTED
 * 4. Idempotency بمفتاح payment.id
 * 5. العكس: PENDING => VOID / POSTED => حركة معاكسة
 * 6. العزل بين الشركات لنفس الـ paymentId
 */

const bridge = require('../services/agencyFinanceBridgeService');

const money = (v) => Math.round(Number(v) * 100) / 100;

function createFakePrisma({ accounts = [] } = {}) {
  let seq = 1;
  const state = {
    accounts: accounts.map((a) => ({ ...a })),
    treasuryTransactions: [],
    postings: [],
  };

  const matchAccount = (acc, where) => {
    if (where.companyId && acc.companyId !== where.companyId) return false;
    if (where.id && acc.id !== where.id) return false;
    if (where.isActive !== undefined && Boolean(acc.isActive) !== Boolean(where.isActive)) return false;
    if (where.isDefault !== undefined && Boolean(acc.isDefault) !== Boolean(where.isDefault)) return false;
    return true;
  };

  const tx = {
    $queryRawUnsafe: async () => [{ 'pg_advisory_xact_lock': null }],
    treasuryAccount: {
      findFirst: async ({ where = {}, orderBy } = {}) => {
        let rows = state.accounts.filter((a) => matchAccount(a, where));
        if (orderBy && orderBy.createdAt === 'asc') {
          rows = rows.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
        }
        return rows[0] || null;
      },
      findUnique: async ({ where }) => state.accounts.find((a) => a.id === where.id) || null,
      update: async ({ where, data }) => {
        const acc = state.accounts.find((a) => a.id === where.id);
        if (!acc) throw new Error('ACCOUNT_NOT_FOUND');
        const patch = { ...data };
        if (patch.balance && typeof patch.balance === 'object') {
          const { increment = 0, decrement = 0 } = patch.balance;
          patch.balance = money(Number(acc.balance) + Number(increment) - Number(decrement));
        }
        Object.assign(acc, patch);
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
    financialPosting: {
      findUnique: async ({ where }) => {
        const key = where.companyId_sourceType_sourceId;
        return (
          state.postings.find(
            (p) =>
              p.companyId === key.companyId &&
              p.sourceType === key.sourceType &&
              p.sourceId === String(key.sourceId),
          ) || null
        );
      },
      create: async ({ data }) => {
        const dup = state.postings.find(
          (p) =>
            p.companyId === data.companyId &&
            p.sourceType === data.sourceType &&
            p.sourceId === data.sourceId,
        );
        if (dup) {
          const err = new Error('Unique constraint failed');
          err.code = 'P2002';
          throw err;
        }
        const row = { id: `fp_${seq++}`, createdAt: new Date().toISOString(), ...data };
        state.postings.push(row);
        return row;
      },
      update: async ({ where, data }) => {
        const row = state.postings.find((p) => p.id === where.id);
        Object.assign(row, data);
        return { ...row };
      },
      findMany: async ({ where = {} } = {}) =>
        state.postings.filter((p) => {
          if (where.companyId && p.companyId !== where.companyId) return false;
          if (where.sourceType?.in && !where.sourceType.in.includes(p.sourceType)) return false;
          return true;
        }),
    },
  };

  return {
    state,
    $transaction: async (fn) => fn(tx),
    ...tx,
  };
}

const CLIENT = { id: 'cli_1', name: 'عميل تجريبي' };
const PAYMENT = {
  id: 'pay_1',
  month: '2026-12',
  amount: 5000,
  method: 'CASH',
  kind: 'INVOICE',
  date: '2026-12-05',
};

const ACTIVE_ACCOUNT = {
  id: 'acc_cash',
  companyId: 'company_a',
  name: 'الخزينة النقدية',
  type: 'CASH',
  balance: 10000,
  isActive: true,
  isDefault: true,
  createdAt: '2026-01-01',
};

describe('agencyFinanceBridge · policy', () => {
  test('defaults are OFF / CLIENT_DIRECT even with no settings at all', () => {
    const policy = bridge.getPolicy(null);
    expect(policy.mode).toBe('OFF');
    expect(policy.adSpendModel).toBe('CLIENT_DIRECT');
    expect(policy.includeExtras).toBe(true);
  });

  test('corrupted settings JSON falls back to OFF without throwing', () => {
    const policy = bridge.getPolicy('{not-json');
    expect(policy.mode).toBe('OFF');
  });

  test('unknown mode / adSpendModel are rejected (never trusted as-is)', () => {
    const policy = bridge.getPolicy(
      JSON.stringify({ agencyData: { settings: { finance: { mode: 'AUTO_LOOT', adSpendModel: 'GOD' } } } }),
    );
    expect(policy.mode).toBe('OFF');
    expect(policy.adSpendModel).toBe('CLIENT_DIRECT');
  });

  test('sanitizePolicyInput keeps only known keys', () => {
    const clean = bridge.sanitizePolicyInput({ mode: 'SUGGEST', hacked: true, includeExtras: false });
    expect(clean).toEqual({ mode: 'SUGGEST', includeExtras: false });
  });
});

describe('agencyFinanceBridge · resolveMode', () => {
  test('OFF always stays OFF', () => {
    expect(bridge.resolveMode({ mode: 'OFF' }, true).mode).toBe('OFF');
  });

  test('AUTO without active treasury downgrades to SUGGEST with guard', () => {
    const res = bridge.resolveMode({ mode: 'AUTO_CONFIRM' }, false);
    expect(res.mode).toBe('SUGGEST');
    expect(res.guard).toBe('NO_ACTIVE_TREASURY');
  });

  test('AUTO inside 7-day grace stays SUGGEST', () => {
    const res = bridge.resolveMode(
      { mode: 'AUTO_CONFIRM', autoPostEnabledAt: new Date(Date.now() - 2 * 86400000).toISOString() },
      true,
    );
    expect(res.mode).toBe('SUGGEST');
    expect(res.guard).toBe('SEVEN_DAY_GRACE');
    expect(res.daysRemaining).toBeGreaterThan(0);
  });

  test('AUTO after the grace period posts for real', () => {
    const res = bridge.resolveMode(
      { mode: 'AUTO_CONFIRM', autoPostEnabledAt: new Date(Date.now() - 9 * 86400000).toISOString() },
      true,
    );
    expect(res.mode).toBe('AUTO_CONFIRM');
    expect(res.guard).toBeNull();
  });
});

describe('agencyFinanceBridge · recordCollection', () => {
  test('mode OFF writes nothing at all (zero blast radius)', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'OFF' },
    });
    expect(res.mode).toBe('OFF');
    expect(res.posting).toBeNull();
    expect(prisma.state.postings).toHaveLength(0);
    expect(prisma.state.treasuryTransactions).toHaveLength(0);
    expect(prisma.state.accounts[0].balance).toBe(10000);
  });

  test('SUGGEST records a PENDING_CONFIRM posting without moving money', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'SUGGEST' },
    });
    expect(res.status).toBe('PENDING_CONFIRM');
    expect(prisma.state.postings).toHaveLength(1);
    expect(prisma.state.treasuryTransactions).toHaveLength(0);
    expect(prisma.state.accounts[0].balance).toBe(10000);
  });

  test('AUTO_CONFIRM posts the collection and increases the balance exactly once', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID' },
    });
    expect(res.status).toBe('POSTED');
    expect(prisma.state.accounts[0].balance).toBe(15000);
    expect(prisma.state.treasuryTransactions).toHaveLength(1);
    expect(prisma.state.treasuryTransactions[0].type).toBe('COLLECTION');
    expect(prisma.state.treasuryTransactions[0].referenceId).toBe('pay_1');
  });

  test('is idempotent: same payment id never duplicates money', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    const opts = {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM' },
    };
    await bridge.recordCollection(prisma, opts);
    const second = await bridge.recordCollection(prisma, opts);

    expect(second.isDuplicate).toBe(true);
    expect(prisma.state.postings).toHaveLength(1);
    expect(prisma.state.treasuryTransactions).toHaveLength(1);
    expect(prisma.state.accounts[0].balance).toBe(15000);
  });

  test('AUTO without any treasury account degrades to SUGGEST instead of failing', async () => {
    const prisma = createFakePrisma({ accounts: [] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID' },
    });
    expect(res.status).toBe('PENDING_CONFIRM');
    expect(res.guard).toBe('NO_ACTIVE_TREASURY');
    expect(prisma.state.treasuryTransactions).toHaveLength(0);
  });

  test('invalid or zero amounts are skipped', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: { ...PAYMENT, amount: 0 },
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID' },
    });
    expect(res.skipped).toBe('INVALID_AMOUNT');
    expect(prisma.state.postings).toHaveLength(0);
  });
});

describe('agencyFinanceBridge · manual treasury selection', () => {
  const SECOND_ACCOUNT = {
    id: 'acc_bank',
    companyId: 'company_a',
    name: 'حساب البنك',
    type: 'BANK',
    balance: 500,
    isActive: true,
    isDefault: false,
    createdAt: '2026-01-02',
  };

  test('AUTO_CONFIRM posts the collection into the selected treasury, not the default one', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, SECOND_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM' },
      treasuryAccountId: 'acc_bank',
    });

    expect(res.status).toBe('POSTED');
    expect(res.posting.treasuryAccountId).toBe('acc_bank');
    expect(res.treasuryAccountType).toBe('BANK');
    expect(prisma.state.accounts.find((a) => a.id === 'acc_bank').balance).toBe(5500);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_cash').balance).toBe(10000);
    expect(prisma.state.treasuryTransactions[0].treasuryAccountId).toBe('acc_bank');
  });

  test('SUGGEST keeps the selected treasury on the pending posting for later confirmation', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, SECOND_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'SUGGEST' },
      treasuryAccountId: 'acc_bank',
    });

    expect(res.status).toBe('PENDING_CONFIRM');
    expect(res.posting.treasuryAccountId).toBe('acc_bank');
    expect(prisma.state.treasuryTransactions).toHaveLength(0);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_bank').balance).toBe(500);
  });

  test('a selected account from another company or inactive falls back to the default treasury (tenant isolation)', async () => {
    const foreign = { ...SECOND_ACCOUNT, id: 'acc_foreign', companyId: 'company_b', balance: 0 };
    const inactive = { ...SECOND_ACCOUNT, id: 'acc_inactive', isActive: false, balance: 0 };
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, foreign, inactive] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM' },
      treasuryAccountId: 'acc_foreign',
    });

    expect(res.status).toBe('POSTED');
    expect(res.posting.treasuryAccountId).toBe('acc_cash');
    expect(prisma.state.accounts.find((a) => a.id === 'acc_foreign').balance).toBe(0);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_inactive').balance).toBe(0);
  });

  test('AD_FUNDING ignores the manual treasury selection and stays on the ads custody account', async () => {
    const adsAccount = {
      id: 'acc_ads',
      companyId: 'company_a',
      name: 'أمانات إعلانات',
      type: 'CUSTODY',
      balance: 0,
      isActive: true,
      isDefault: false,
      createdAt: '2026-02-01',
    };
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, SECOND_ACCOUNT, adsAccount] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: { ...PAYMENT, id: 'pay_ads_manual', kind: 'AD_FUNDING' },
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID', adsTreasuryAccountId: 'acc_ads' },
      treasuryAccountId: 'acc_bank',
    });

    expect(res.status).toBe('POSTED');
    expect(res.fundType).toBe(bridge.FUND_TYPES.AD_CUSTODY);
    expect(res.posting.treasuryAccountId).toBe('acc_ads');
    expect(prisma.state.accounts.find((a) => a.id === 'acc_ads').balance).toBe(5000);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_bank').balance).toBe(500);
  });
});

describe('agencyFinanceBridge · reverseCollection', () => {
  test('reversing a pending suggestion only voids it (no money movement)', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'SUGGEST' },
    });

    const res = await bridge.reverseCollection(prisma, { companyId: 'company_a', paymentId: 'pay_1' });
    expect(res.reversed).toBe(true);
    expect(res.voidedOnly).toBe(true);
    expect(prisma.state.postings[0].status).toBe('VOID');
    expect(prisma.state.accounts[0].balance).toBe(10000);
  });

  test('reversing a posted collection writes a compensating movement', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID' },
    });

    const res = await bridge.reverseCollection(prisma, { companyId: 'company_a', paymentId: 'pay_1' });

    expect(res.reversed).toBe(true);
    expect(prisma.state.accounts[0].balance).toBe(10000);
    const reversalTx = prisma.state.treasuryTransactions.find((t) => t.type === 'COLLECTION_REVERSAL');
    expect(reversalTx).toBeTruthy();
    expect(reversalTx.amount).toBe(-5000);
    // الأصل بيفضل POSTED + سجل عكس منفصل (مفيش تعديل على التاريخ)
    expect(prisma.state.postings.find((p) => p.sourceType === 'AGENCY_CLIENT_PAYMENT').status).toBe('POSTED');
    expect(prisma.state.postings.find((p) => p.sourceType === 'AGENCY_PAYMENT_REVERSAL')).toBeTruthy();
  });

  test('reversing twice is a no-op', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID' },
    });
    await bridge.reverseCollection(prisma, { companyId: 'company_a', paymentId: 'pay_1' });
    const second = await bridge.reverseCollection(prisma, { companyId: 'company_a', paymentId: 'pay_1' });

    expect(second.reversed).toBe(false);
    expect(second.reason).toBe('ALREADY_REVERSED');
    expect(prisma.state.accounts[0].balance).toBe(10000);
  });

  test('reversal of an unknown payment is safe', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    const res = await bridge.reverseCollection(prisma, { companyId: 'company_a', paymentId: 'nope' });
    expect(res.reversed).toBe(false);
    expect(res.reason).toBe('NO_POSTING');
  });
});

describe('agencyFinanceBridge · tenant isolation & listing', () => {
  test('same payment id in two companies produces two isolated postings', async () => {
    const prisma = createFakePrisma({
      accounts: [
        ACTIVE_ACCOUNT,
        { ...ACTIVE_ACCOUNT, id: 'acc_b', companyId: 'company_b', balance: 0 },
      ],
    });
    const base = { client: CLIENT, payment: PAYMENT, policy: { mode: 'AUTO_CONFIRM' } };

    await bridge.recordCollection(prisma, { ...base, companyId: 'company_a' });
    await bridge.recordCollection(prisma, { ...base, companyId: 'company_b' });

    expect(prisma.state.postings).toHaveLength(2);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_cash').balance).toBe(15000);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_b').balance).toBe(5000);
  });

  test('listCollections merges payment data with posting status', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID' },
    });

    const settingsRaw = JSON.stringify({
      agencyData: { clients: [{ ...CLIENT, payments: [PAYMENT, { ...PAYMENT, id: 'pay_2', amount: 1000 }] }] },
    });

    const res = await bridge.listCollections(prisma, { companyId: 'company_a', settingsRaw });
    expect(res.items).toHaveLength(2);
    expect(res.items.find((i) => i.paymentId === 'pay_1').status).toBe('POSTED');
    expect(res.items.find((i) => i.paymentId === 'pay_2').status).toBe('NONE');
    expect(money(res.summary.posted)).toBe(5000);
    expect(res.summary.pendingCount).toBe(0);
  });
});

describe('agencyFinanceBridge · ad custody routing', () => {
  const ADS_ACCOUNT = {
    id: 'acc_ads',
    companyId: 'company_a',
    name: 'أمانات إعلانات',
    type: 'CUSTODY',
    balance: 0,
    isActive: true,
    isDefault: false,
    createdAt: '2026-02-01',
  };
  const AD_PAYMENT = { ...PAYMENT, id: 'pay_ads_1', amount: 3000, kind: 'AD_FUNDING' };

  test('AD_FUNDING posts into the ads custody account, never the default treasury', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, ADS_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: AD_PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID', adsTreasuryAccountId: 'acc_ads' },
    });

    expect(res.status).toBe('POSTED');
    expect(res.fundType).toBe(bridge.FUND_TYPES.AD_CUSTODY);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_ads').balance).toBe(3000);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_cash').balance).toBe(10000);
    expect(prisma.state.treasuryTransactions[0].treasuryAccountId).toBe('acc_ads');
    expect(prisma.state.postings[0].metadata.fundType).toBe('AD_CUSTODY');
  });

  test('fee payments keep going to the default treasury while an ads account exists', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, ADS_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID', adsTreasuryAccountId: 'acc_ads' },
    });

    expect(res.fundType).toBe(bridge.FUND_TYPES.FEES);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_cash').balance).toBe(15000);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_ads').balance).toBe(0);
  });

  test('AD_FUNDING without an ads account never touches the fee treasury (guard NO_ADS_TREASURY)', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: AD_PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID' },
    });

    expect(res.status).toBe('PENDING_CONFIRM');
    expect(res.guard).toBe('NO_ADS_TREASURY');
    expect(prisma.state.accounts[0].balance).toBe(10000);
    expect(prisma.state.treasuryTransactions).toHaveLength(0);
    expect(prisma.state.postings[0].treasuryAccountId).toBeNull();
    expect(prisma.state.postings[0].metadata.adsAccountMissing).toBe(true);
  });

  test('an ads account id from another company is ignored (tenant isolation)', async () => {
    const foreign = { ...ADS_ACCOUNT, id: 'acc_ads_b', companyId: 'company_b' };
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, foreign] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: AD_PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID', adsTreasuryAccountId: 'acc_ads_b' },
    });

    expect(res.guard).toBe('NO_ADS_TREASURY');
    expect(prisma.state.accounts.find((a) => a.id === 'acc_ads_b').balance).toBe(0);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_cash').balance).toBe(10000);
  });

  test('OFF mode stays inert for ad funding too', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, ADS_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: AD_PAYMENT,
      policy: { mode: 'OFF', adSpendModel: 'AGENCY_PAID', adsTreasuryAccountId: 'acc_ads' },
    });

    expect(res.status).toBe('OFF');
    expect(prisma.state.postings).toHaveLength(0);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_ads').balance).toBe(0);
  });

  test('reversing a posted ad funding takes the money out of the ads account only', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, ADS_ACCOUNT] });
    await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: AD_PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID', adsTreasuryAccountId: 'acc_ads' },
    });
    await bridge.reverseCollection(prisma, { companyId: 'company_a', paymentId: 'pay_ads_1' });

    expect(prisma.state.accounts.find((a) => a.id === 'acc_ads').balance).toBe(0);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_cash').balance).toBe(10000);
  });

  test('adsTreasuryAccountId is parsed and sanitized like any other policy key', () => {
    const policy = bridge.getPolicy(
      JSON.stringify({ agencyData: { settings: { finance: { adsTreasuryAccountId: 'acc_ads' } } } }),
    );
    expect(policy.adsTreasuryAccountId).toBe('acc_ads');
    expect(bridge.getPolicy(null).adsTreasuryAccountId).toBeNull();
    expect(bridge.sanitizePolicyInput({ adsTreasuryAccountId: null }).adsTreasuryAccountId).toBeNull();
    expect(bridge.sanitizePolicyInput({ adsTreasuryAccountId: 42 })).toEqual({});
  });
});

describe('agencyFinanceBridge · custody guardrails & summary', () => {
  const ADS_ACCOUNT = {
    id: 'acc_ads',
    companyId: 'company_a',
    name: 'أمانات إعلانات',
    type: 'CUSTODY',
    balance: 0,
    isActive: true,
    isDefault: false,
    createdAt: '2026-02-01',
  };

  test('AD_FUNDING is refused while the client pays Meta directly (AD_MODEL_CLIENT_DIRECT)', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, ADS_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: { ...PAYMENT, id: 'pay_ads_blocked', kind: 'AD_FUNDING' },
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'CLIENT_DIRECT', adsTreasuryAccountId: 'acc_ads' },
    });

    expect(res.status).toBe('BLOCKED');
    expect(res.guard).toBe('AD_MODEL_CLIENT_DIRECT');
    expect(prisma.state.postings).toHaveLength(0);
    expect(prisma.state.accounts.find((a) => a.id === 'acc_ads').balance).toBe(0);
  });

  test('fee collections are unaffected by the ad-spend model', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, ADS_ACCOUNT] });
    const res = await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy: { mode: 'AUTO_CONFIRM', adSpendModel: 'CLIENT_DIRECT', adsTreasuryAccountId: 'acc_ads' },
    });

    expect(res.status).toBe('POSTED');
    expect(prisma.state.accounts.find((a) => a.id === 'acc_cash').balance).toBe(15000);
  });

  test('summarizeCustody nets lifetime funding against actual spend and flags a low balance', () => {
    const client = {
      payments: [
        { id: 'p1', kind: 'AD_FUNDING', amount: 4000, date: '2026-11-02' },
        { id: 'p2', kind: 'AD_FUNDING', amount: 1000, date: '2026-12-03' },
        { id: 'p3', kind: 'INVOICE', amount: 9000, date: '2026-12-04' },
      ],
      monthlyLogs: [
        { month: '2026-11', adSpend: 2500 },
        { month: '2026-12', adSpend: 1500 },
      ],
    };

    const summary = bridge.summarizeCustody(client, 1500);
    expect(summary).toMatchObject({
      funded: 5000,
      spent: 4000,
      balance: 1000,
      threshold: 1500,
      lowBalance: true,
      paymentsCount: 2,
      lastFundedAt: '2026-12-03',
    });
  });

  test('summarizeCustody is safe on a client with no custody history', () => {
    expect(bridge.summarizeCustody({ payments: [], monthlyLogs: [] }, 0)).toMatchObject({
      funded: 0,
      spent: 0,
      balance: 0,
      lowBalance: false,
    });
    expect(bridge.summarizeCustody(null, 500).lowBalance).toBe(false);
  });

  test('collections summary splits fees from ad custody', async () => {
    const prisma = createFakePrisma({ accounts: [ACTIVE_ACCOUNT, ADS_ACCOUNT] });
    const policy = { mode: 'AUTO_CONFIRM', adSpendModel: 'AGENCY_PAID', adsTreasuryAccountId: 'acc_ads' };

    await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: PAYMENT,
      policy,
    });
    await bridge.recordCollection(prisma, {
      companyId: 'company_a',
      client: CLIENT,
      payment: { ...PAYMENT, id: 'pay_ads_2', amount: 2000, kind: 'AD_FUNDING' },
      policy,
    });

    const settingsRaw = JSON.stringify({
      agencyData: {
        clients: [{
          ...CLIENT,
          payments: [PAYMENT, { ...PAYMENT, id: 'pay_ads_2', amount: 2000, kind: 'AD_FUNDING' }],
        }],
      },
    });

    const res = await bridge.listCollections(prisma, { companyId: 'company_a', settingsRaw });
    expect(res.summary.fees).toEqual({ collected: 5000, posted: 5000, pending: 0, count: 1 });
    expect(res.summary.adsCustody).toEqual({ collected: 2000, posted: 2000, pending: 0, count: 1 });
    expect(res.summary.collected).toBe(7000);
  });

  test('adCustodyAlertThreshold is parsed and sanitized', () => {
    const policy = bridge.getPolicy(
      JSON.stringify({ agencyData: { settings: { finance: { adCustodyAlertThreshold: '750.555' } } } }),
    );
    expect(policy.adCustodyAlertThreshold).toBe(750.56);
    expect(bridge.getPolicy(null).adCustodyAlertThreshold).toBe(0);
    expect(bridge.sanitizePolicyInput({ adCustodyAlertThreshold: 'abc' })).toEqual({});
    expect(bridge.sanitizePolicyInput({ adCustodyAlertThreshold: -50 }).adCustodyAlertThreshold).toBe(0);
  });
});

describe('agencyFinanceBridge · withAgencyLock', () => {
  test('runs the callback inside a transaction and survives a missing advisory lock', async () => {
    const prisma = createFakePrisma({ accounts: [] });
    delete prisma.$queryRawUnsafe;
    const result = await bridge.withAgencyLock(prisma, 'company_a', async (tx) => {
      return { hasTx: Boolean(tx && tx.treasuryAccount) };
    });
    expect(result.hasTx).toBe(true);
  });
});
