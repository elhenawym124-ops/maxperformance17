'use strict';

/**
 * دفعات تمويل الإعلانات (AD_FUNDING) = أمانة عند الوكالة، مش سداد فاتورة:
 * 1. بتتقبل وتتحفظ بنوعها الصح (من غير ما تتحول لـ INVOICE).
 * 2. ما بتدخلش في paidAmount / حالة سداد الفاتورة.
 * 3. بتظهر في كشف الحساب كأمانة (funded / spent / balance).
 * 4. خزينة أمانات الإعلانات لازم تكون نشطة وتابعة لنفس الشركة.
 */

const store = { settings: {} };
const ledger = { posted: [], reversed: [] };
const prisma = {
  $transaction: async (fn) => fn(prisma),
  company: {
    findUnique: async () => ({
      settings: JSON.stringify(store.settings),
      installedApps: (globalThis.__COMPANY_APPS__ || []).map((slug) => ({ app: { slug } })),
    }),
    update: async ({ data }) => {
      store.settings = JSON.parse(data.settings);
      return {};
    },
  },
  accountingSettings: {
    findUnique: async () => globalThis.__ACCOUNTING_SETTINGS__ || null,
  },
  treasuryAccount: {
    findFirst: async ({ where = {}, orderBy } = {}) => {
      const list = globalThis.__TREASURY_ACCOUNTS__;
      if (!Array.isArray(list)) return globalThis.__ADS_ACCOUNT__ || null;
      let rows = list.filter((acc) => {
        if (where.id && acc.id !== where.id) return false;
        if (where.companyId && acc.companyId !== where.companyId) return false;
        if (where.isActive !== undefined && Boolean(acc.isActive) !== Boolean(where.isActive)) return false;
        if (where.isDefault !== undefined && Boolean(acc.isDefault) !== Boolean(where.isDefault)) return false;
        return true;
      });
      if (orderBy?.createdAt === 'asc') {
        rows = rows.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      }
      return rows[0] || null;
    },
    findMany: async ({ where = {} } = {}) => {
      const list = globalThis.__TREASURY_ACCOUNTS__;
      if (!Array.isArray(list)) return [];
      return list.filter(
        (acc) =>
          (!where.companyId || acc.companyId === where.companyId) &&
          (where.isActive === undefined || Boolean(acc.isActive) === Boolean(where.isActive)),
      );
    },
    update: async ({ where, data }) => {
      const list = globalThis.__TREASURY_ACCOUNTS__;
      const acc = Array.isArray(list)
        ? list.find((item) => item.id === where.id)
        : globalThis.__ADS_ACCOUNT__ || { id: where.id, balance: 0 };
      if (!acc) throw new Error('ACCOUNT_NOT_FOUND');
      const inc = Number(data?.balance?.increment || 0);
      const dec = Number(data?.balance?.decrement || 0);
      acc.balance = (Number(acc.balance) || 0) + inc - dec;
      if (!Array.isArray(list)) globalThis.__ADS_ACCOUNT__ = acc;
      return acc;
    },
  },
  treasuryTransaction: { create: async ({ data }) => ({ id: 'tx_1', ...data }) },
  financialPosting: {
    findMany: async () => [],
    findFirst: async () => globalThis.__POSTING__ || null,
    findUnique: async () => globalThis.__POSTING__ || null,
    count: async () => (globalThis.__POSTING_COUNT__ || 0),
    create: async ({ data }) => ({ id: 'fp_1', ...data }),
  },
};

globalThis.__PRISMA__ = prisma;

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => globalThis.__PRISMA__,
  executeWithRetry: (fn) => fn(),
}));
jest.mock('../../services/facebookAdsService', () => ({}));
jest.mock('../../services/agencyMetaSyncService', () => ({}));
jest.mock('../../services/financialPostingService', () => ({
  confirmFinancialPosting: jest.fn(async (_companyId, _postingId, opts) => ({
    posting: { treasuryAccountId: opts.treasuryAccountId || 'acc_default' },
    treasuryTransaction: { runningBalance: 0 },
  })),
}));
jest.mock('../../services/accountingAutoPostingService', () => ({
  postAgencyCollection: jest.fn(async (companyId, paymentId) => {
    globalThis.__LEDGER__.posted.push({ companyId, paymentId });
    return { success: true, posted: true };
  }),
  reverseDocument: jest.fn(async (companyId, sourceType, sourceId) => {
    globalThis.__LEDGER__.reversed.push({ companyId, sourceType, sourceId });
    return { success: true, reversed: true };
  }),
}));

jest.mock('../../services/notificationService', () => ({
  createNotification: jest.fn(async () => null),
}));

globalThis.__LEDGER__ = ledger;

const agencyController = require('../../controller/agencyController');

const makeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

const mockReq = (params = {}, body = {}, query = {}) => ({
  user: { id: 'u1', companyId: 'comp1' },
  params,
  body,
  query,
});

const client = () => store.settings.agencyData.clients[0];
const month = '2026-12';

const seed = (payments = []) => {
  store.settings = {
    agencyData: {
      clients: [
        {
          id: 'cli_1',
          name: 'سوفي',
          pricingModel: 'RETAINER',
          monthlyRetainer: 3000,
          payments,
          extraServices: [],
          services: [],
          dailyLogs: [],
          monthlyLogs: [{ month, adSpend: 1800, salesRevenue: 9000, ordersCount: 30, isPaid: false }],
        },
      ],
    },
  };
};

beforeEach(() => {
  globalThis.__ADS_ACCOUNT__ = null;
  globalThis.__TREASURY_ACCOUNTS__ = null;
  globalThis.__POSTING__ = null;
  globalThis.__COMPANY_APPS__ = [];
  globalThis.__ACCOUNTING_SETTINGS__ = null;
  ledger.posted.length = 0;
  ledger.reversed.length = 0;
  seed();
});

const financePolicy = (finance) => {
  store.settings.agencyData.settings = { finance };
};

describe('logClientPerformance · استهلاك يومي', () => {
  it('تسجيل إنفاق يوم بيخصم من خزينة الأمانات ويسجل حركة', async () => {
    globalThis.__ADS_ACCOUNT__ = { id: 'acc_ads', companyId: 'comp1', type: 'BANK', balance: 0, isActive: true };
    financePolicy({ mode: 'OFF', adsTreasuryAccountId: 'acc_ads' });

    const res = makeRes();
    await agencyController.logClientPerformance(
      mockReq({ clientId: 'cli_1' }, { type: 'daily', date: '2026-12-05', adSpend: 400 }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(globalThis.__ADS_ACCOUNT__.balance).toBe(-400);
    expect(client().dailyLogs.find((d) => d.date === '2026-12-05').adSpend).toBe(400);
  });

  it('من غير خزينة أمانات مفيش خصم (سياسة غير مهيّأة)', async () => {
    globalThis.__ADS_ACCOUNT__ = { id: 'acc_ads', companyId: 'comp1', type: 'BANK', balance: 0, isActive: true };
    financePolicy({ mode: 'OFF' });

    const res = makeRes();
    await agencyController.logClientPerformance(
      mockReq({ clientId: 'cli_1' }, { type: 'daily', date: '2026-12-06', adSpend: 250 }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(globalThis.__ADS_ACCOUNT__.balance).toBe(0);
  });
});

describe('addClientPayment · idempotency', () => {
  it('نفس clientRequestId ما بيسجلش دفعتين (دبل كليك)', async () => {
    const body = { month, amount: 1500, kind: 'INVOICE', clientRequestId: 'req-123' };

    const first = makeRes();
    await agencyController.addClientPayment(mockReq({ clientId: 'cli_1' }, body), first);
    const second = makeRes();
    await agencyController.addClientPayment(mockReq({ clientId: 'cli_1' }, body), second);

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.body.duplicate).toBe(true);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(client().payments).toHaveLength(1);
    expect(client().payments[0].clientRequestId).toBe('req-123');
  });

  it('مفتاح مختلف = دفعة جديدة (سلوك طبيعي)', async () => {
    const a = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 100, kind: 'INVOICE', clientRequestId: 'k1' }),
      a,
    );
    const b = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 100, kind: 'INVOICE', clientRequestId: 'k2' }),
      b,
    );

    expect(client().payments).toHaveLength(2);
  });

  it('من غير مفتاح يفضل يشتغل عادي (توافق خلفي)', async () => {
    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 700, kind: 'INVOICE' }),
      res,
    );

    expect(res.statusCode).toBe(201);
    expect(client().payments).toHaveLength(1);
    expect(client().payments[0].clientRequestId).toBeUndefined();
  });
});

describe('addClientPayment · اختيار الخزينة', () => {
  const accounts = () => [
    {
      id: 'acc_cash',
      companyId: 'comp1',
      name: 'الخزينة الرئيسية',
      type: 'CASH',
      balance: 1000,
      isActive: true,
      isDefault: true,
      createdAt: '2026-01-01',
    },
    {
      id: 'acc_bank',
      companyId: 'comp1',
      name: 'البنك',
      type: 'BANK',
      balance: 500,
      isActive: true,
      isDefault: false,
      createdAt: '2026-01-02',
    },
  ];

  it('بينزل الدفعة على الخزينة المختارة مش الافتراضية', async () => {
    globalThis.__TREASURY_ACCOUNTS__ = accounts();
    financePolicy({
      mode: 'AUTO_CONFIRM',
      autoPostEnabledAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    });

    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 250, kind: 'ADVANCE', treasuryAccountId: 'acc_bank' }),
      res,
    );

    expect(res.statusCode).toBe(201);
    expect(res.body.treasury.status).toBe('POSTED');
    expect(res.body.treasury.treasuryAccountId).toBe('acc_bank');
    expect(globalThis.__TREASURY_ACCOUNTS__.find((a) => a.id === 'acc_bank').balance).toBe(750);
    expect(globalThis.__TREASURY_ACCOUNTS__.find((a) => a.id === 'acc_cash').balance).toBe(1000);
    expect(client().payments[0].treasuryAccountId).toBe('acc_bank');
    expect(ledger.posted).toHaveLength(1);
  });

  it('بيرفض خزينة مش تابعة للشركة أو غير نشطة من غير ما يحفظ الدفعة', async () => {
    globalThis.__TREASURY_ACCOUNTS__ = [
      ...accounts(),
      {
        id: 'acc_foreign',
        companyId: 'comp2',
        name: 'خزينة شركة تانية',
        type: 'CASH',
        balance: 0,
        isActive: true,
        isDefault: false,
        createdAt: '2026-01-03',
      },
      {
        id: 'acc_off',
        companyId: 'comp1',
        name: 'خزينة مقفولة',
        type: 'CASH',
        balance: 0,
        isActive: false,
        isDefault: false,
        createdAt: '2026-01-04',
      },
    ];
    financePolicy({ mode: 'AUTO_CONFIRM' });

    for (const treasuryAccountId of ['acc_foreign', 'acc_off']) {
      const res = makeRes();
      await agencyController.addClientPayment(
        mockReq({ clientId: 'cli_1' }, { month, amount: 250, kind: 'ADVANCE', treasuryAccountId }),
        res,
      );
      expect(res.statusCode).toBe(400);
      expect(res.body.code).toBe('TREASURY_ACCOUNT_NOT_FOUND');
    }
    expect(client().payments).toHaveLength(0);
  });

  it('من غير اختيار: الخزينة الافتراضية هي اللي بتنزل', async () => {
    globalThis.__TREASURY_ACCOUNTS__ = accounts();
    financePolicy({
      mode: 'AUTO_CONFIRM',
      autoPostEnabledAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    });

    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 250, kind: 'ADVANCE' }),
      res,
    );

    expect(res.statusCode).toBe(201);
    expect(res.body.treasury.treasuryAccountId).toBe('acc_cash');
    expect(globalThis.__TREASURY_ACCOUNTS__.find((a) => a.id === 'acc_cash').balance).toBe(1250);
  });
});

describe('getFinancePolicy · بوابة المحاسبة', () => {
  it('بدون تطبيق محاسبة: glPostingActive=false و accountingAppActive=false', async () => {
    globalThis.__COMPANY_APPS__ = ['marketing-agency-pro', 'treasury-expenses-pro'];
    globalThis.__ACCOUNTING_SETTINGS__ = { autoPostingEnabled: true };

    const res = makeRes();
    await agencyController.getFinancePolicy(mockReq({}, {}, {}), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.accountingAppActive).toBe(false);
    expect(res.body.data.autoPostingEnabled).toBe(true);
    expect(res.body.data.glPostingActive).toBe(false);
  });

  it('تطبيق المحاسبة موجود لكن الترحيل التلقائي مقفول', async () => {
    globalThis.__COMPANY_APPS__ = ['accounting'];
    globalThis.__ACCOUNTING_SETTINGS__ = { autoPostingEnabled: false };

    const res = makeRes();
    await agencyController.getFinancePolicy(mockReq({}, {}, {}), res);

    expect(res.body.data.accountingAppActive).toBe(true);
    expect(res.body.data.glPostingActive).toBe(false);
  });

  it('البوابة مفتوحة: glPostingActive=true', async () => {
    globalThis.__COMPANY_APPS__ = ['accounting-app'];
    globalThis.__ACCOUNTING_SETTINGS__ = { autoPostingEnabled: true };

    const res = makeRes();
    await agencyController.getFinancePolicy(mockReq({}, {}, {}), res);

    expect(res.body.data.glPostingActive).toBe(true);
  });
});

describe('addClientPayment · kind AD_FUNDING', () => {
  it('بيتحفظ كنوعه (أمانة) مش كتحصيل فاتورة', async () => {
    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 5000, kind: 'AD_FUNDING', method: 'BANK' }),
      res,
    );

    expect(res.statusCode).toBe(201);
    expect(client().payments).toHaveLength(1);
    expect(client().payments[0].kind).toBe('AD_FUNDING');
    expect(client().payments[0].amount).toBe(5000);
  });

  it('بيحفظ رابط إيصال التحويل مع الدفعة', async () => {
    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, {
        month,
        amount: 500,
        kind: 'INVOICE',
        receiptUrl: 'https://cdn.example.com/receipts/r1.pdf',
      }),
      res,
    );

    expect(client().payments[0].receiptUrl).toBe('https://cdn.example.com/receipts/r1.pdf');
  });

  it('بيرفض تمويل الإعلانات لو العميل بيدفع لميتا مباشرة (موديل CLIENT_DIRECT)', async () => {
    financePolicy({ mode: 'AUTO_CONFIRM', adSpendModel: 'CLIENT_DIRECT', adsTreasuryAccountId: 'acc_ads' });

    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 5000, kind: 'AD_FUNDING' }),
      res,
    );

    expect(res.statusCode).toBe(201);
    expect(res.body.treasury.guard).toBe('AD_MODEL_CLIENT_DIRECT');
    expect(ledger.posted).toHaveLength(0);
  });

  it('بيمشي دفعة الإعلانات وينزلها خزينة الأمانات + قيد اليومية في موديل AGENCY_PAID', async () => {
    globalThis.__ADS_ACCOUNT__ = { id: 'acc_ads', companyId: 'comp1', type: 'CUSTODY', balance: 0 };
    financePolicy({
      mode: 'AUTO_CONFIRM',
      adSpendModel: 'AGENCY_PAID',
      adsTreasuryAccountId: 'acc_ads',
      autoPostEnabledAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    });

    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 5000, kind: 'AD_FUNDING' }),
      res,
    );

    expect(res.statusCode).toBe(201);
    expect(res.body.treasury.status).toBe('POSTED');
    expect(res.body.treasury.fundType).toBe('AD_CUSTODY');
    expect(ledger.posted).toHaveLength(1);
    expect(ledger.posted[0].paymentId).toBe(client().payments[0].id);
  });

  it('أي نوع غير مسموح بيرجع INVOICE زي الأول (مفيش نوع جديد بيتهرب)', async () => {
    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 100, kind: 'HACKED' }),
      res,
    );

    expect(client().payments[0].kind).toBe('INVOICE');
  });

  it('بيطلق تنبيه نفاد الأمانة لما الرصيد يقل عن الحد', async () => {
    globalThis.__ADS_ACCOUNT__ = { id: 'acc_ads', companyId: 'comp1', type: 'CUSTODY', balance: 0 };
    financePolicy({
      mode: 'AUTO_CONFIRM',
      adSpendModel: 'AGENCY_PAID',
      adsTreasuryAccountId: 'acc_ads',
      adCustodyAlertThreshold: 1000,
      autoPostEnabledAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    });

    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 2000, kind: 'AD_FUNDING' }),
      res,
    );

    const notificationService = require('../../services/notificationService');
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ dedupeKey: 'agency_custody_low_cli_1', metadata: expect.objectContaining({ kind: 'AGENCY_AD_CUSTODY_LOW' }) }),
    );
  });

  it('ما بيطلقش تنبيه أمانة على دفعة أتعاب عادية', async () => {
    financePolicy({ mode: 'AUTO_CONFIRM', adCustodyAlertThreshold: 1000 });
    require('../../services/notificationService').createNotification.mockClear();

    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 500, kind: 'INVOICE' }),
      res,
    );

    const notificationService = require('../../services/notificationService');
    expect(notificationService.createNotification).not.toHaveBeenCalled();
  });
});

describe('buildClientStatement · فصل الأمانة عن الأتعاب', () => {
  it('دفعة تمويل إعلانات ما بتخليش الفاتورة مسددة وبتظهر كأمانة', async () => {
    seed([
      { id: 'p_fee', month, amount: 1000, kind: 'INVOICE', method: 'CASH', date: '2026-12-02' },
      { id: 'p_ads', month, amount: 5000, kind: 'AD_FUNDING', method: 'BANK', date: '2026-12-03' },
    ]);

    const res = makeRes();
    await agencyController.getInvoices(mockReq({}, {}, { month }), res);

    const statement = res.body.data.statements[0];
    expect(statement.paidAmount).toBe(1000);
    expect(statement.remainingAmount).toBe(2000);
    expect(statement.paymentStatus).toBe('partial');
    expect(statement.adFunding).toEqual({ funded: 5000, spent: 1800, balance: 3200, paymentsCount: 1 });
    // الدفعتين لسه ظاهرين في الكشف — بس بوضوح مين أمانة ومين أتعاب
    expect(statement.payments).toHaveLength(2);
  });

  it('تحصيل الأتعاب الكامل بيسدّد الفاتورة مهما كان حجم أمانة الإعلانات', async () => {
    seed([
      { id: 'p_fee', month, amount: 3000, kind: 'INVOICE', method: 'CASH', date: '2026-12-02' },
      { id: 'p_ads', month, amount: 9000, kind: 'AD_FUNDING', method: 'BANK', date: '2026-12-03' },
    ]);

    const res = makeRes();
    await agencyController.getInvoices(mockReq({}, {}, { month }), res);

    const statement = res.body.data.statements[0];
    expect(statement.paymentStatus).toBe('paid');
    expect(statement.paidAmount).toBe(3000);
    expect(statement.adFunding.funded).toBe(9000);
  });
});

describe('updateFinancePolicy · خزينة أمانات الإعلانات', () => {
  it('بترفض خزينة مش تابعة للشركة أو غير نشطة', async () => {
    globalThis.__ADS_ACCOUNT__ = null;

    const res = makeRes();
    await agencyController.updateFinancePolicy(mockReq({}, { adsTreasuryAccountId: 'acc_foreign' }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('ADS_TREASURY_NOT_FOUND');
    expect(store.settings.agencyData.settings?.finance?.adsTreasuryAccountId).toBeUndefined();
  });

  it('بتحفظ الخزينة الصحيحة في السياسة', async () => {
    globalThis.__ADS_ACCOUNT__ = { id: 'acc_ads' };

    const res = makeRes();
    await agencyController.updateFinancePolicy(mockReq({}, { adsTreasuryAccountId: 'acc_ads' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.policy.adsTreasuryAccountId).toBe('acc_ads');
    expect(store.settings.agencyData.settings.finance.adsTreasuryAccountId).toBe('acc_ads');
  });
});

describe('confirmCollection · قيد أمانة معلّق', () => {
  const adPosting = { id: 'fp_1', status: 'PENDING_CONFIRM', treasuryAccountId: null, metadata: { fundType: 'AD_CUSTODY' } };

  it('بيرفض تأكيد أمانة إعلانات من غير خزينة أمانات (ماينزلش على خزينة الأتعاب)', async () => {
    globalThis.__POSTING__ = adPosting;
    seed();

    const res = makeRes();
    await agencyController.confirmCollection(mockReq({ paymentId: 'p_ads' }), res);

    expect(res.statusCode).toBe(422);
    expect(res.body.code).toBe('NO_ADS_TREASURY');
  });

  it('بيأكد القيد على خزينة الأمانات حتى لو القيد اتسجل من غير حساب', async () => {
    globalThis.__POSTING__ = adPosting;
    seed();
    store.settings.agencyData.settings = { finance: { adsTreasuryAccountId: 'acc_ads' } };

    const res = makeRes();
    await agencyController.confirmCollection(mockReq({ paymentId: 'p_ads' }), res);

    const service = require('../../services/financialPostingService');
    expect(res.statusCode).toBe(200);
    expect(service.confirmFinancialPosting).toHaveBeenCalledWith(
      'comp1',
      'fp_1',
      expect.objectContaining({ treasuryAccountId: 'acc_ads' }),
    );
  });
});

describe('adCustody · رصيد الأمانة عبر الشهور + تنبيه النفاد', () => {
  it('بيحسب الرصيد التراكمي ويعلّم lowBalance حسب حد السياسة', async () => {
    seed([
      { id: 'p_ads_nov', month: '2026-11', amount: 4000, kind: 'AD_FUNDING', date: '2026-11-02' },
      { id: 'p_ads_dec', month, amount: 1000, kind: 'AD_FUNDING', date: '2026-12-03' },
    ]);
    const c = client();
    c.monthlyLogs = [
      { month: '2026-11', adSpend: 3000 },
      { month: '2026-12', adSpend: 1500 },
    ];
    financePolicy({ adCustodyAlertThreshold: 1000 });

    const res = makeRes();
    await agencyController.getInvoices(mockReq({}, {}, { month }), res);

    const statement = res.body.data.statements[0];
    expect(statement.adCustody).toMatchObject({
      funded: 5000,
      spent: 4500,
      balance: 500,
      threshold: 1000,
      lowBalance: true,
    });
    expect(res.body.data.summary.adCustody).toMatchObject({ funded: 5000, balance: 500, lowBalanceCount: 1 });
  });

  it('ما بيعلّمش تنبيه على عميل ملوش تاريخ أمانة', async () => {
    seed([{ id: 'p_fee', month, amount: 3000, kind: 'INVOICE', date: '2026-12-02' }]);
    financePolicy({ adCustodyAlertThreshold: 1000 });

    const res = makeRes();
    await agencyController.getInvoices(mockReq({}, {}, { month }), res);

    expect(res.body.data.statements[0].adCustody.lowBalance).toBe(false);
    expect(res.body.data.summary.adCustody.lowBalanceCount).toBe(0);
  });
});

describe('retryCollection · إعادة محاولة ترحيل فاشل', () => {
  it('بيرجع 404 لدفعة مش موجودة', async () => {
    const res = makeRes();
    await agencyController.retryCollection(mockReq({ paymentId: 'missing' }), res);

    expect(res.statusCode).toBe(404);
    expect(res.body.code).toBe('PAYMENT_NOT_FOUND');
  });

  it('بيعيد الترحيل idempotent ويسجل قيد اليومية بعد النجاح', async () => {
    globalThis.__ADS_ACCOUNT__ = { id: 'acc_ads', companyId: 'comp1', type: 'CUSTODY', balance: 0 };
    seed([{ id: 'p_retry', month, amount: 2000, kind: 'AD_FUNDING', date: '2026-12-05' }]);
    financePolicy({
      mode: 'AUTO_CONFIRM',
      adSpendModel: 'AGENCY_PAID',
      adsTreasuryAccountId: 'acc_ads',
      autoPostEnabledAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    });

    const res = makeRes();
    await agencyController.retryCollection(mockReq({ paymentId: 'p_retry' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('POSTED');
    expect(res.body.data.fundType).toBe('AD_CUSTODY');
    expect(ledger.posted).toHaveLength(1);
    expect(ledger.posted[0].paymentId).toBe('p_retry');
  });

  it('ما بيحركش فلوس لو موديل الدفع CLIENT_DIRECT', async () => {
    globalThis.__ADS_ACCOUNT__ = { id: 'acc_ads', companyId: 'comp1', type: 'CUSTODY', balance: 0 };
    seed([{ id: 'p_retry2', month, amount: 2000, kind: 'AD_FUNDING', date: '2026-12-05' }]);
    financePolicy({ mode: 'AUTO_CONFIRM', adSpendModel: 'CLIENT_DIRECT', adsTreasuryAccountId: 'acc_ads' });

    const res = makeRes();
    await agencyController.retryCollection(mockReq({ paymentId: 'p_retry2' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('BLOCKED');
    expect(res.body.data.guard).toBe('AD_MODEL_CLIENT_DIRECT');
    expect(ledger.posted).toHaveLength(0);
  });
});

describe('esc_615da3fb8adc / esc_534b4d216625 · AD_CUSTODY alias, paymentStatus & deleteClientPayment', () => {
  it('normalizes AD_CUSTODY -> AD_FUNDING and BANK_TRANSFER -> BANK and updates adCustody balance', async () => {
    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 4000, kind: 'AD_CUSTODY', method: 'BANK_TRANSFER' }),
      res,
    );

    expect(res.statusCode).toBe(201);
    expect(res.body.data.kind).toBe('AD_FUNDING');
    expect(res.body.data.method).toBe('BANK');
    expect(client().payments[0].kind).toBe('AD_FUNDING');

    const invRes = makeRes();
    await agencyController.getInvoices(mockReq({}, {}, { month }), invRes);
    const statement = invRes.body.data.statements[0];
    expect(statement.paidAmount).toBe(0);
    expect(statement.adFunding).toEqual({ funded: 4000, spent: 1800, balance: 2200, paymentsCount: 1 });
    expect(statement.adCustody).toMatchObject({ funded: 4000, spent: 1800, balance: 2200, paymentsCount: 1 });
  });

  it('derives paymentStatus = paid (never partial) when totalAmount = 0 and paidAmount > 0', async () => {
    seed([{ id: 'p_extra', month, amount: 8000, kind: 'INVOICE', method: 'CASH', date: '2026-12-02' }]);
    client().monthlyRetainer = 0;

    const invRes = makeRes();
    await agencyController.getInvoices(mockReq({}, {}, { month }), invRes);
    const statement = invRes.body.data.statements[0];
    expect(statement.totalAmount).toBe(0);
    expect(statement.paidAmount).toBe(8000);
    expect(statement.remainingAmount).toBe(0);
    expect(statement.paymentStatus).toBe('paid');
    expect(statement.isPaid).toBe(true);

    // Zero totalAmount with zero paidAmount remains unpaid
    seed([]);
    client().monthlyRetainer = 0;
    const unpaidRes = makeRes();
    await agencyController.getInvoices(mockReq({}, {}, { month }), unpaidRes);
    expect(unpaidRes.body.data.statements[0].paymentStatus).toBe('unpaid');
  });

  it('deleteClientPayment reverses/removes existing payment and returns 404 when missing', async () => {
    seed([
      { id: 'p_wrong', month, amount: 4000, kind: 'INVOICE', method: 'OTHER', date: '2026-12-02' },
    ]);

    const missingRes = makeRes();
    await agencyController.deleteClientPayment(
      mockReq({ clientId: 'cli_1', paymentId: 'p_missing' }),
      missingRes,
    );
    expect(missingRes.statusCode).toBe(404);
    expect(missingRes.body.code).toBe('PAYMENT_NOT_FOUND');

    const delRes = makeRes();
    await agencyController.deleteClientPayment(
      mockReq(
        { clientId: 'cli_1', paymentId: 'p_wrong' },
        { reason: 'سُجلت كفاتورة بالخطأ بدلاً من عهدة إعلانية' },
      ),
      delRes,
    );
    expect(delRes.statusCode).toBe(200);
    expect(delRes.body.success).toBe(true);
    expect(delRes.body.deletedPayment).toMatchObject({ id: 'p_wrong', amount: 4000, kind: 'INVOICE' });
    expect(client().payments).toHaveLength(0);
  });
});
