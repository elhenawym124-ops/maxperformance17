/**
 * Agency — مصروفات العميل المباشرة (تقرير الأرباح لكل عميل)
 * تغطية: تسجيل مصروف، التحقق من المدخلات، عزل الشركات، الحفاظ على باقي إعدادات الوكالة، والحذف.
 */

const mockPrisma = {
  $transaction: async (fn) => fn(mockPrisma),
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));

const controller = require('../../controller/agencyClientExpensesController');

const COMPANY_A = 'company_A';

function settingsWith(clientOverrides = {}, extraAgencyData = {}) {
  return JSON.stringify({
    agencyData: {
      clients: [
        {
          id: 'cli_1',
          name: 'Codrabs',
          pricingModel: 'PERCENT_SPEND',
          pricingRate: 10,
          monthlyBudget: 0,
          currentSpend: 0,
          status: 'active',
          ...clientOverrides,
        },
      ],
      approvals: [],
      settings: { agencyName: 'Test Agency' },
      services: [{ id: 'srv_1', name: 'إدارة حملات', price: 5000, billing: 'MONTHLY' }],
      proposals: [{ id: 'prop_1', title: 'خطة نمو' }],
      ...extraAgencyData,
    },
    theme: 'light',
  });
}

function response() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function request(body = {}, params = {}, user = { companyId: COMPANY_A, id: 'user_1' }) {
  return { body, params, user };
}

describe('agency client expenses', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.update.mockResolvedValue({});
  });

  it('يسجل مصروف ويحفظه على العميل مع الحفاظ على باقي المفاتيح', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: settingsWith() });
    const res = response();

    await controller.addClientExpense(
      request(
        { title: 'مونتاج ٤ ريلز', amount: 2500, category: 'FREELANCER', date: '2026-12-05', notes: 'فريلانسر' },
        { clientId: 'cli_1' },
      ),
      res,
    );

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.title).toBe('مونتاج ٤ ريلز');
    expect(res.body.data.amount).toBe(2500);
    expect(res.body.data.month).toBe('2026-12');

    const savedSettings = JSON.parse(mockPrisma.company.update.mock.calls[0][0].data.settings);
    expect(savedSettings.theme).toBe('light');
    expect(savedSettings.agencyData.proposals).toHaveLength(1);
    expect(savedSettings.agencyData.services).toHaveLength(1);
    expect(savedSettings.agencyData.clients[0].expenses).toHaveLength(1);
    expect(savedSettings.agencyData.clients[0].expenses[0].category).toBe('FREELANCER');
  });

  it('يرفض مصروف بدون اسم أو بمبلغ صفر', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: settingsWith() });

    const resNoTitle = response();
    await controller.addClientExpense(
      request({ title: '   ', amount: 100 }, { clientId: 'cli_1' }),
      resNoTitle,
    );
    expect(resNoTitle.statusCode).toBe(400);
    expect(resNoTitle.body.success).toBe(false);

    const resNoAmount = response();
    await controller.addClientExpense(
      request({ title: 'تصميم', amount: 0 }, { clientId: 'cli_1' }),
      resNoAmount,
    );
    expect(resNoAmount.statusCode).toBe(400);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  it('يحوّل التصنيف غير المعروف إلى OTHER وياخد الشهر من التاريخ', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: settingsWith() });
    const res = response();

    await controller.addClientExpense(
      request({ title: 'شحن عينات', amount: 300, category: 'BLAH', date: '2026-11-20' }, { clientId: 'cli_1' }),
      res,
    );

    expect(res.body.data.category).toBe('OTHER');
    expect(res.body.data.month).toBe('2026-11');
  });

  it('مابيسمحش بتسجيل مصروف على عميل شركة تانية', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: settingsWith() });
    const res = response();

    await controller.addClientExpense(
      request({ title: 'مصروف', amount: 100 }, { clientId: 'cli_other' }, { companyId: 'company_B', id: 'u2' }),
      res,
    );

    expect(res.statusCode).toBe(404);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  it('يحذف مصروف موجود ويرجع 404 لو مش موجود', async () => {
    const existing = {
      id: 'exp_1',
      month: '2026-12',
      date: '2026-12-03',
      category: 'TOOLS',
      title: 'اشتراك أدوات',
      amount: 900,
    };
    mockPrisma.company.findUnique.mockResolvedValue({ settings: settingsWith({ expenses: [existing] }) });

    const res = response();
    await controller.deleteClientExpense(request({}, { clientId: 'cli_1', expenseId: 'exp_1' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    const saved = JSON.parse(mockPrisma.company.update.mock.calls[0][0].data.settings);
    expect(saved.agencyData.clients[0].expenses).toHaveLength(0);

    const resMissing = response();
    await controller.deleteClientExpense(request({}, { clientId: 'cli_1', expenseId: 'nope' }), resMissing);
    expect(resMissing.statusCode).toBe(404);
  });
});
