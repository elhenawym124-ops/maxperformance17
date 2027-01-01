'use strict';

/**
 * تدفّق الأرشيف على مستوى الكونترولر: حذف => أرشفة => استرجاع/حذف نهائي.
 * الـ Prisma مت mocked (تخزين settings في الميموري) — مفيش داتابيز ولا سيرفر.
 */

const store = { settings: { agencyData: {} } };

globalThis.__AGENCY_TEST_STORE__ = store;

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    company: {
      findUnique: async () => ({ settings: JSON.stringify(globalThis.__AGENCY_TEST_STORE__.settings) }),
      update: async ({ data }) => {
        globalThis.__AGENCY_TEST_STORE__.settings = JSON.parse(data.settings);
        return {};
      },
    },
  }),
  executeWithRetry: (fn) => fn(),
}));

jest.mock('../../services/facebookAdsService', () => ({}));
jest.mock('../../services/agencyMetaSyncService', () => ({}));
jest.mock('../../services/agencyFinanceBridgeService', () => ({
  getPolicy: () => ({ mode: 'OFF' }),
  getPaymentStatusMap: async () => new Map(),
  withAgencyLock: async (prisma, _companyId, fn) => fn(prisma),
  reverseCollection: async () => ({ reversed: false }),
  recordCollection: async () => ({ status: 'OFF' }),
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

const req = (params = {}, body = {}) => ({
  user: { id: 'u1', companyId: 'comp1', firstName: 'منى', lastName: 'سالم' },
  params,
  body,
  query: {},
});

const agencyData = () => store.settings.agencyData;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  store.settings = {
    agencyData: {
      clients: [
        {
          id: 'cli_1',
          name: 'سوفي',
          monthlyRetainer: 3000,
          dailyLogs: [{ id: 'dl_1', date: '2026-11-02', month: '2026-11', adSpend: 100, salesRevenue: 500 }],
          extraServices: [{ id: 'ex_1', month: '2026-11', title: 'لوجو', amount: 2000 }],
          services: [{ serviceId: 'svc_1', name: 'إدارة سوشيال', price: 3000, status: 'active', billing: 'MONTHLY' }],
        },
        { id: 'cli_2', name: 'سوان' },
      ],
      approvals: [{ id: 'apr_1', title: 'بوست رمضان', clientId: 'cli_2' }],
      services: [{ id: 'svc_1', name: 'إدارة سوشيال', price: 3000, billing: 'MONTHLY' }],
      proposals: [{ id: 'prop_1', clientName: 'CodeTreps' }],
      settings: {},
    },
  };
});

test('حذف العميل بيأرشفه: بيختفي من القايمة وبيظهر في الأرشيف لمدة 30 يوم', async () => {
  const res = makeRes();
  await agencyController.deleteClient(req({ clientId: 'cli_1' }), res);

  expect(res.statusCode).toBe(200);
  expect(res.body.success).toBe(true);
  expect(res.body.message).toContain('أرشفة');
  expect(agencyData().clients.map((c) => c.id)).toEqual(['cli_2']);
  expect(agencyData().archive).toHaveLength(1);
  expect(agencyData().archive[0]).toMatchObject({ type: 'client', name: 'سوفي' });

  const archRes = makeRes();
  await agencyController.getArchive(req(), archRes);
  expect(archRes.body.data.items).toHaveLength(1);
  expect(archRes.body.data.items[0].daysLeft).toBe(30);
  expect(archRes.body.data.retentionDays).toBe(30);
});

test('الاسترجاع بيرجّع العميل بكل بياناته (سجلات الأداء والبنود والخدمات)', async () => {
  const delRes = makeRes();
  await agencyController.deleteClient(req({ clientId: 'cli_1' }), delRes);
  const archiveId = delRes.body.data.archiveId;

  const res = makeRes();
  await agencyController.restoreArchived(req({ entryId: archiveId }), res);

  expect(res.statusCode).toBe(200);
  expect(res.body.success).toBe(true);
  const client = agencyData().clients.find((c) => c.id === 'cli_1');
  expect(client.dailyLogs).toHaveLength(1);
  expect(client.extraServices).toHaveLength(1);
  expect(client.services).toHaveLength(1);
  expect(agencyData().archive).toHaveLength(0);
});

test('الحذف النهائي بيشيل السجل من الأرشيف نهائي', async () => {
  const delRes = makeRes();
  await agencyController.deleteClient(req({ clientId: 'cli_1' }), delRes);

  const res = makeRes();
  await agencyController.purgeArchived(req({ entryId: delRes.body.data.archiveId }), res);

  expect(res.statusCode).toBe(200);
  expect(res.body.success).toBe(true);
  expect(agencyData().archive).toHaveLength(0);
  expect(agencyData().clients.map((c) => c.id)).toEqual(['cli_2']);
});

test('التقليم التلقائي بيحذف الأرشيف اللي عدّى 30 يوم على القراءة', async () => {
  agencyData().archive = [
    {
      id: 'arc_old',
      type: 'approval',
      typeLabel: 'موافقة',
      name: 'قديمة',
      archivedAt: new Date(Date.now() - 31 * DAY).toISOString(),
      data: { id: 'apr_old', title: 'قديمة' },
    },
  ];

  const res = makeRes();
  await agencyController.getArchive(req(), res);

  expect(res.statusCode).toBe(200);
  expect(res.body.data.items).toHaveLength(0);
  expect(agencyData().archive).toHaveLength(0);
});

test('أرشفة موافقة وخدمة من الكتالوج (مع فصل اشتراكات العملاء)', async () => {
  const apprRes = makeRes();
  await agencyController.deleteApproval(req({ approvalId: 'apr_1' }), apprRes);
  expect(apprRes.body.message).toContain('أرشفة');
  expect(agencyData().approvals).toHaveLength(0);

  const svcRes = makeRes();
  await agencyController.deleteAgencyService(req({ serviceId: 'svc_1' }), svcRes);
  expect(svcRes.body.message).toContain('أرشفة');
  expect(agencyData().services).toHaveLength(0);
  expect(agencyData().clients.find((c) => c.id === 'cli_1').services).toHaveLength(0);

  const archRes = makeRes();
  await agencyController.getArchive(req(), archRes);
  const types = archRes.body.data.items.map((i) => i.type).sort();
  expect(types).toEqual(['approval', 'service']);
});

test('أرشفة سجل أداء وبنود إضافية بتحتفظ باسم العميل وتسترجع', async () => {
  const dayRes = makeRes();
  await agencyController.deleteDailyLog(req({ clientId: 'cli_1', date: '2026-11-02' }), dayRes);
  expect(dayRes.body.message).toContain('أرشفة');
  expect(agencyData().clients[0].dailyLogs).toHaveLength(0);

  const extraRes = makeRes();
  await agencyController.deleteExtraService(req({ clientId: 'cli_1', serviceId: 'ex_1' }), extraRes);
  expect(extraRes.body.message).toContain('أرشفة');

  const archRes = makeRes();
  await agencyController.getArchive(req(), archRes);
  const items = archRes.body.data.items;
  expect(items).toHaveLength(2);
  expect(items.every((i) => i.parentName === 'سوفي')).toBe(true);

  const dayEntry = items.find((i) => i.type === 'dailyLog');
  const restoreRes = makeRes();
  await agencyController.restoreArchived(req({ entryId: dayEntry.id }), restoreRes);
  expect(restoreRes.body.success).toBe(true);
  expect(agencyData().clients[0].dailyLogs).toHaveLength(1);
  expect(agencyData().clients[0].monthlyLogs.find((l) => l.month === '2026-11').adSpend).toBe(100);
});

test('استرجاع سجل مش موجود بيرجع 404 برسالة واضحة', async () => {
  const res = makeRes();
  await agencyController.restoreArchived(req({ entryId: 'arc_missing' }), res);

  expect(res.statusCode).toBe(404);
  expect(res.body.success).toBe(false);
  expect(res.body.message).toContain('الأرشيف');
});

test('parseAgencyData بيحافظ على proposals وvisualIdentity مع أي حفظ', async () => {
  agencyData().visualIdentity = { primaryColor: '#000000' };
  agencyData().proposals = [{ id: 'prop_1', clientName: 'CodeTreps' }];

  const res = makeRes();
  await agencyController.deleteClient(req({ clientId: 'cli_2' }), res);

  expect(agencyData().proposals).toHaveLength(1);
  expect(agencyData().visualIdentity).toEqual({ primaryColor: '#000000' });
});

test('esc_b3375e9015a6: restoreClient يرجع عميل مؤرشف بالـ clientId مع دفعاته وشراكته النشطة', async () => {
  agencyData().clients.push({
    id: 'cli_tiger',
    name: 'سنتر النمر',
    status: 'ACTIVE',
    partnershipId: 'part_active_1',
    linkedCompanyId: 'comp_tiger',
    payments: [
      { id: 'pay_1', amount: 2500, month: '2026-12' },
      { id: 'pay_2', amount: 1500, month: '2026-12' },
    ],
  });
  agencyData().partnerships = [
    { id: 'part_active_1', status: 'ACTIVE', clientCompanyId: 'comp_tiger', clientId: null },
  ];

  const delRes = makeRes();
  await agencyController.deleteClient(req({ clientId: 'cli_tiger' }), delRes);
  expect(delRes.statusCode).toBe(200);
  expect(agencyData().clients.some((c) => c.id === 'cli_tiger')).toBe(false);

  const archRes = makeRes();
  await agencyController.getArchive(req(), archRes);
  const archivedTiger = archRes.body.data.items.find((i) => i.targetId === 'cli_tiger');
  expect(archivedTiger).toMatchObject({
    type: 'client',
    targetId: 'cli_tiger',
    name: 'سنتر النمر',
    partnershipId: 'part_active_1',
    paymentsCount: 2,
    paymentsTotal: 4000,
  });

  const restoreRes = makeRes();
  await agencyController.restoreClient(req({}, { clientId: 'cli_tiger' }), restoreRes);

  expect(restoreRes.statusCode).toBe(200);
  expect(restoreRes.body.success).toBe(true);
  expect(restoreRes.body.data).toMatchObject({
    clientId: 'cli_tiger',
    name: 'سنتر النمر',
    partnershipId: 'part_active_1',
    partnershipStatus: 'ACTIVE',
    linkedCompanyId: 'comp_tiger',
    paymentsCount: 2,
    paymentsTotal: 4000,
  });

  const restored = agencyData().clients.find((c) => c.id === 'cli_tiger');
  expect(restored).toBeDefined();
  expect(restored.payments).toHaveLength(2);
  expect(agencyData().partnerships[0].clientId).toBe('cli_tiger');
  expect(agencyData().archive.some((e) => e.targetId === 'cli_tiger')).toBe(false);
});

test('esc_b3375e9015a6: restoreClient يرفض الطلب الفاضي بـ 400 والعميل النشط بـ 409 والمفقود بـ 404', async () => {
  const emptyRes = makeRes();
  await agencyController.restoreClient(req({}, {}), emptyRes);
  expect(emptyRes.statusCode).toBe(400);
  expect(emptyRes.body.code).toBe('CLIENT_IDENTIFIER_REQUIRED');

  const activeRes = makeRes();
  await agencyController.restoreClient(req({}, { clientId: 'cli_1' }), activeRes);
  expect(activeRes.statusCode).toBe(409);
  expect(activeRes.body.code).toBe('ALREADY_EXISTS');

  const missingRes = makeRes();
  await agencyController.restoreClient(req({}, { clientId: 'cli_missing' }), missingRes);
  expect(missingRes.statusCode).toBe(404);
  expect(missingRes.body.code).toBe('ARCHIVED_CLIENT_NOT_FOUND');
});

test('esc_b3375e9015a6: agencyApprovalPolicy + agencyActivityRecorder يدعمان agency_client_restore', async () => {
  const { AGENCY_APPROVAL_ACTION_DEFS } = require('../../services/agencyApprovalPolicy');
  const def = AGENCY_APPROVAL_ACTION_DEFS.find((d) => d.actionType === 'agency_client_restore');
  expect(def).toBeDefined();
  expect(def.defaultMode).toBe('HUMAN');
  expect(def.category).toBe('portfolio');

  const { logAgencyActivity } = require('../../services/agencyActivityLogService');
  const createdLogs = [];
  const fakePrisma = {
    activityLog: {
      create: async ({ data }) => {
        createdLogs.push(data);
        return data;
      },
    },
  };
  await logAgencyActivity({
    prisma: fakePrisma,
    companyId: 'comp1',
    userId: 'ai-service',
    userName: 'AI Service',
    action: 'ARCHIVE_RESTORED',
    clientId: 'cli_tiger',
    clientName: 'سنتر النمر',
    description: 'استرجاع من الأرشيف: سنتر النمر',
  });
  expect(createdLogs).toHaveLength(1);
  expect(createdLogs[0].userId).toBeNull();
  expect(createdLogs[0].targetId).toBe('cli_tiger');
  expect(createdLogs[0].action).toBe('ARCHIVE_RESTORED');
});
