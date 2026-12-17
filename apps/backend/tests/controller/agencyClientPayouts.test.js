'use strict';

/**
 * الحركات الصادرة من شاشة الوكالة (كانت ناقصة — الاتجاه OUT من غير جسر):
 * 1. شحن حساب إعلاني من أمانة العميل (AD_TOPUP) — بيتصرف من خزينة الإعلانات.
 * 2. رد أمانة للعميل (AD_REFUND) — بيتصرف من الخزينة الافتراضية ومابيعديش رصيد الأمانة.
 * 3. مصروف مدفوع من الخزينة (EXPENSE + paidFromTreasury) — قيد OUT حقيقي.
 * 4. الحذف بيعكس الفلوس قبل ما يمسح السجل.
 */

const state = {
  settings: {},
  accounts: [],
  postings: [],
  txs: [],
  seq: 1,
};

const prisma = {
  $transaction: async (fn) => fn(prisma),
  company: {
    findUnique: async () => ({ settings: JSON.stringify(state.settings) }),
    update: async ({ data }) => {
      state.settings = JSON.parse(data.settings);
      return {};
    },
  },
  treasuryAccount: {
    findFirst: async ({ where = {} } = {}) =>
      state.accounts.find((a) => Object.entries(where).every(([key, value]) => a[key] === value)) || null,
    findUnique: async ({ where }) => state.accounts.find((a) => a.id === where.id) || null,
    update: async ({ where, data }) => {
      const account = state.accounts.find((a) => a.id === where.id);
      if (data?.balance?.increment) account.balance += data.balance.increment;
      if (data?.balance?.decrement) account.balance -= data.balance.decrement;
      return account;
    },
  },
  treasuryTransaction: {
    create: async ({ data }) => {
      const tx = { id: `tx_${state.seq++}`, ...data };
      state.txs.push(tx);
      return tx;
    },
    update: async ({ where, data }) => {
      const tx = state.txs.find((t) => t.id === where.id);
      if (tx) Object.assign(tx, data);
      return tx || null;
    },
  },
  financialPosting: {
    findUnique: async ({ where }) => {
      const key = where.companyId_sourceType_sourceId;
      return (
        state.postings.find(
          (p) => p.companyId === key.companyId && p.sourceType === key.sourceType && p.sourceId === key.sourceId,
        ) || null
      );
    },
    findMany: async () => state.postings,
    create: async ({ data }) => {
      const posting = { id: `fp_${state.seq++}`, ...data };
      state.postings.push(posting);
      return posting;
    },
  },
};

const accounting = {
  postAgencyDisbursement: jest.fn(async () => ({ success: true, posted: true })),
  reverseDocument: jest.fn(async () => ({ success: true, reversed: true })),
};

const financialPosting = {
  confirmFinancialPosting: jest.fn(async (companyId, postingId, opts) => {
    const posting = state.postings.find((p) => p.id === postingId);
    const account = state.accounts.find((a) => a.id === opts.treasuryAccountId);
    account.balance -= Number(posting.amount);
    posting.status = 'POSTED';
    posting.treasuryAccountId = account.id;
    return {
      posting: { ...posting, treasuryAccount: { type: account.type } },
      treasuryTransaction: { runningBalance: account.balance },
    };
  }),
  voidFinancialPosting: jest.fn(async () => ({ posting: null })),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => prisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));

jest.mock('../../services/accountingAutoPostingService', () => accounting);
jest.mock('../../services/financialPostingService', () => financialPosting);

const controller = require('../../controller/agencyClientExpensesController');

const COMPANY = 'comp1';
const TEN_DAYS_AGO = new Date(Date.now() - 10 * 86400000).toISOString();

function clientFixture(overrides = {}) {
  return {
    id: 'cli_1',
    name: 'Codrabs',
    status: 'active',
    payments: [{ id: 'pay_1', kind: 'AD_FUNDING', amount: 10000, month: '2026-12', date: '2026-12-01' }],
    monthlyLogs: [{ month: '2026-12', adSpend: 3000 }],
    expenses: [],
    ...overrides,
  };
}

function setup({ finance = {}, client = clientFixture(), accounts } = {}) {
  state.postings = [];
  state.txs = [];
  state.seq = 1;
  state.settings = {
    theme: 'light',
    agencyData: {
      clients: [client],
      approvals: [],
      services: [{ id: 'srv_1', name: 'إدارة حملات', price: 5000, billing: 'MONTHLY' }],
      settings: {
        finance: {
          mode: 'AUTO_CONFIRM',
          autoPostEnabledAt: TEN_DAYS_AGO,
          adSpendModel: 'AGENCY_PAID',
          adsTreasuryAccountId: 'acc_ads',
          defaultTreasuryAccountId: 'acc_fees',
          ...finance,
        },
      },
    },
  };
  state.accounts = accounts || [
    { id: 'acc_fees', companyId: COMPANY, name: 'الخزينة', type: 'CASH', balance: 50000, isActive: true, isDefault: true },
    { id: 'acc_ads', companyId: COMPANY, name: 'أمانات إعلانات', type: 'CASH', balance: 20000, isActive: true, isDefault: false },
  ];
}

function res() {
  const out = { statusCode: 200, body: null };
  out.status = (code) => {
    out.statusCode = code;
    return out;
  };
  out.json = (body) => {
    out.body = body;
    return out;
  };
  return out;
}

function req(body = {}, params = { clientId: 'cli_1' }) {
  return { body, params, user: { id: 'u1', companyId: COMPANY } };
}

const acc = (id) => state.accounts.find((a) => a.id === id);

beforeEach(() => {
  jest.clearAllMocks();
  setup();
});

describe('agency payouts · AD_TOPUP', () => {
  it('بيسجّل شحن الإعلانات ويرحّله لخزينة الأمانات حتى مع CLIENT_DIRECT', async () => {
    setup({ finance: { adSpendModel: 'CLIENT_DIRECT' } });
    const response = res();

    await controller.addClientExpense(
      req({ kind: 'AD_TOPUP', title: 'شحن حساب', amount: 2000, date: '2026-12-05' }),
      response,
    );

    expect(response.statusCode).toBe(201);
    expect(response.body.treasury.status).toBe('POSTED');
    expect(acc('acc_ads').balance).toBe(18000);
    expect(state.settings.agencyData.clients[0].expenses).toHaveLength(1);
  });

  it('بيخصم من خزينة أمانات الإعلانات ويترحّل كقيد OUT', async () => {
    const response = res();

    await controller.addClientExpense(
      req({ kind: 'AD_TOPUP', title: 'شحن حساب ميتا', amount: 2000, date: '2026-12-05' }),
      response,
    );

    expect(response.statusCode).toBe(201);
    expect(response.body.treasury.status).toBe('POSTED');
    expect(acc('acc_ads').balance).toBe(18000);
    expect(acc('acc_fees').balance).toBe(50000);

    const posting = state.postings[0];
    expect(posting.sourceType).toBe('AGENCY_AD_TOPUP');
    expect(posting.direction).toBe('OUT');
    expect(posting.status).toBe('POSTED');
    expect(posting.metadata.fundType).toBe('AD_CUSTODY');

    expect(state.settings.agencyData.clients[0].expenses[0].treasuryStatus).toBe('POSTED');
    expect(accounting.postAgencyDisbursement).toHaveBeenCalledWith(
      COMPANY,
      expect.any(String),
      expect.objectContaining({ expenseData: expect.objectContaining({ kind: 'AD_TOPUP', fundType: 'AD_CUSTODY' }) }),
    );
  });

  it('من غير خزينة أمانات: القيد بيفضل معلّق والفلوس ما بتتحركش', async () => {
    setup({ finance: { adsTreasuryAccountId: null } });
    const response = res();

    await controller.addClientExpense(
      req({ kind: 'AD_TOPUP', title: 'شحن حساب ميتا', amount: 2000, date: '2026-12-05' }),
      response,
    );

    expect(response.statusCode).toBe(201);
    expect(response.body.treasury.status).toBe('PENDING_CONFIRM');
    expect(response.body.treasury.guard).toBe('NO_ADS_TREASURY');
    expect(acc('acc_ads').balance).toBe(20000);
    expect(acc('acc_fees').balance).toBe(50000);
    expect(accounting.postAgencyDisbursement).not.toHaveBeenCalled();
  });

  it('مايخليش رصيد الخزينة يبقى سالب', async () => {
    setup({
      accounts: [
        { id: 'acc_fees', companyId: COMPANY, name: 'الخزينة', type: 'CASH', balance: 50000, isActive: true, isDefault: true },
        { id: 'acc_ads', companyId: COMPANY, name: 'أمانات', type: 'CASH', balance: 500, isActive: true, isDefault: false },
      ],
    });
    const response = res();

    await controller.addClientExpense(
      req({ kind: 'AD_TOPUP', title: 'شحن حساب ميتا', amount: 2000, date: '2026-12-05' }),
      response,
    );

    expect(response.body.treasury.status).toBe('PENDING_CONFIRM');
    expect(acc('acc_ads').balance).toBe(500);
    expect(state.txs).toHaveLength(0);
  });
});

describe('agency payouts · AD_REFUND', () => {
  it('مايردش أكتر من رصيد الأمانة', async () => {
    const response = res();

    await controller.addClientExpense(
      req({ kind: 'AD_REFUND', title: 'رد أمانة', amount: 8000, date: '2026-12-06' }),
      response,
    );

    expect(response.statusCode).toBe(400);
    expect(response.body.code).toBe('REFUND_EXCEEDS_CUSTODY');
    expect(state.settings.agencyData.clients[0].expenses).toHaveLength(0);
  });

  it('بيرد من رصيد المحفظة الموحّدة (شحن المحفظة) مش AD_FUNDING بس', async () => {
    setup({
      client: clientFixture({
        payments: [{ id: 'pay_wallet', kind: 'ADVANCE', amount: 5000, month: '2026-12', date: '2026-12-01' }],
        monthlyLogs: [{ month: '2026-12', adSpend: 3000 }],
      }),
    });
    const response = res();

    await controller.addClientExpense(
      req({ kind: 'AD_REFUND', title: 'رد أمانة', amount: 2000, date: '2026-12-06' }),
      response,
    );

    expect(response.statusCode).toBe(201);
    expect(response.body.treasury.status).toBe('POSTED');
    expect(state.settings.agencyData.clients[0].expenses).toHaveLength(1);
  });

  it('بيرد من الخزينة الافتراضية ويقلل أمانة العميل', async () => {
    const response = res();

    await controller.addClientExpense(
      req({ kind: 'AD_REFUND', title: 'رد أمانة', amount: 2000, date: '2026-12-06' }),
      response,
    );

    expect(response.statusCode).toBe(201);
    expect(response.body.treasury.status).toBe('POSTED');
    expect(acc('acc_fees').balance).toBe(48000);
    expect(state.postings[0].sourceType).toBe('AGENCY_CLIENT_REFUND');

    const summary = require('../../services/agencyFinanceBridgeService').summarizeCustody(
      state.settings.agencyData.clients[0],
      0,
    );
    expect(summary.balance).toBe(5000);
    expect(summary.refunded).toBe(2000);
  });
});

describe('agency payouts · EXPENSE مدفوع من الخزينة', () => {
  it('بيترحّل كصرف حقيقي لما يتحدد مدفوع من الخزينة', async () => {
    const response = res();

    await controller.addClientExpense(
      req({
        kind: 'EXPENSE',
        title: 'مونتاج ٤ ريلز',
        amount: 1500,
        category: 'FREELANCER',
        paidFromTreasury: true,
        fundType: 'FEES',
        date: '2026-12-07',
      }),
      response,
    );

    expect(response.statusCode).toBe(201);
    expect(acc('acc_fees').balance).toBe(48500);
    expect(state.postings[0].sourceType).toBe('AGENCY_EXTRA_EXPENSE');
    expect(state.postings[0].direction).toBe('OUT');
    expect(state.postings[0].metadata.fundType).toBe('FEES');
  });

  it('مصروف من غير خزينة مايحركش أي فلوس', async () => {
    const response = res();

    await controller.addClientExpense(
      req({ kind: 'EXPENSE', title: 'اشتراك أدوات', amount: 900, category: 'TOOLS', date: '2026-12-07' }),
      response,
    );

    expect(response.statusCode).toBe(201);
    expect(response.body.treasury.status).toBe('OFF');
    expect(state.postings).toHaveLength(0);
    expect(acc('acc_fees').balance).toBe(50000);
  });
});

describe('agency payouts · تأكيد الترحيل المعلّق', () => {
  it('بيحوّل القيد المعلّق لمدفوع ويخصم من الخزينة مرة واحدة', async () => {
    setup({ finance: { mode: 'SUGGEST' } });

    const created = res();
    await controller.addClientExpense(
      req({ kind: 'AD_TOPUP', title: 'شحن حساب ميتا', amount: 2000, date: '2026-12-05' }),
      created,
    );
    expect(created.body.treasury.status).toBe('PENDING_CONFIRM');
    expect(acc('acc_ads').balance).toBe(20000);

    const confirmed = res();
    await controller.confirmClientExpense(
      req({}, { clientId: 'cli_1', expenseId: created.body.data.id }),
      confirmed,
    );

    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.body.data.status).toBe('POSTED');
    expect(acc('acc_ads').balance).toBe(18000);
    expect(state.postings[0].status).toBe('POSTED');
    expect(state.settings.agencyData.clients[0].expenses[0].treasuryStatus).toBe('POSTED');
    expect(accounting.postAgencyDisbursement).toHaveBeenCalled();
  });

  it('مايأكدش حركة مُرحّلة بالفعل', async () => {
    const created = res();
    await controller.addClientExpense(
      req({ kind: 'AD_TOPUP', title: 'شحن حساب ميتا', amount: 2000, date: '2026-12-05' }),
      created,
    );

    const again = res();
    await controller.confirmClientExpense(
      req({}, { clientId: 'cli_1', expenseId: created.body.data.id }),
      again,
    );

    expect(again.statusCode).toBe(409);
    expect(again.body.code).toBe('ALREADY_POSTED');
    expect(acc('acc_ads').balance).toBe(18000);
  });
});

describe('agency payouts · الحذف بيعكس المال', () => {
  it('بيرجّع المبلغ للخزينة ويمسح الحركة', async () => {
    const created = res();
    await controller.addClientExpense(
      req({ kind: 'AD_TOPUP', title: 'شحن حساب ميتا', amount: 2000, date: '2026-12-05' }),
      created,
    );
    const expenseId = created.body.data.id;
    expect(acc('acc_ads').balance).toBe(18000);

    const removed = res();
    await controller.deleteClientExpense(
      req({}, { clientId: 'cli_1', expenseId }),
      removed,
    );

    expect(removed.statusCode).toBe(200);
    expect(acc('acc_ads').balance).toBe(20000);
    expect(state.postings.some((p) => p.sourceType === 'AGENCY_PAYOUT_REVERSAL')).toBe(true);
    expect(state.settings.agencyData.clients[0].expenses).toHaveLength(0);
    expect(accounting.reverseDocument).toHaveBeenCalledWith(
      COMPANY,
      'AGENCY_CLIENT_EXPENSE',
      expect.any(String),
      expect.any(Object),
    );
  });
});
