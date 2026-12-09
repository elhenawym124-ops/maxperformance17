'use strict';

/**
 * دفعات تمويل الإعلانات (AD_FUNDING) = أمانة عند الوكالة، مش سداد فاتورة:
 * 1. بتتقبل وتتحفظ بنوعها الصح (من غير ما تتحول لـ INVOICE).
 * 2. ما بتدخلش في paidAmount / حالة سداد الفاتورة.
 * 3. بتظهر في كشف الحساب كأمانة (funded / spent / balance).
 * 4. خزينة أمانات الإعلانات لازم تكون نشطة وتابعة لنفس الشركة.
 */

const store = { settings: {} };
const prisma = {
  $transaction: async (fn) => fn(prisma),
  company: {
    findUnique: async () => ({ settings: JSON.stringify(store.settings) }),
    update: async ({ data }) => {
      store.settings = JSON.parse(data.settings);
      return {};
    },
  },
  treasuryAccount: {
    findFirst: async () => globalThis.__ADS_ACCOUNT__ || null,
  },
  financialPosting: {
    findMany: async () => [],
    findFirst: async () => globalThis.__POSTING__ || null,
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
  seed();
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

  it('أي نوع غير مسموح بيرجع INVOICE زي الأول (مفيش نوع جديد بيتهرب)', async () => {
    const res = makeRes();
    await agencyController.addClientPayment(
      mockReq({ clientId: 'cli_1' }, { month, amount: 100, kind: 'HACKED' }),
      res,
    );

    expect(client().payments[0].kind).toBe('INVOICE');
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
