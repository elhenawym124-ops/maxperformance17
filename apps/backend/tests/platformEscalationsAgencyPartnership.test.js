'use strict';

jest.mock('../services/sharedDatabase', () => {
  const mockPrisma = {
    company: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    companyApp: {
      findMany: jest.fn(),
    },
    appUsageLog: {
      groupBy: jest.fn().mockResolvedValue([]),
    },
    userCompany: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
    },
    role: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    permission: {
      findMany: jest.fn(),
    },
    rolePermission: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    activityLog: {
      create: jest.fn().mockResolvedValue({ id: 'log_1' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    notification: {
      create: jest.fn().mockResolvedValue({ id: 'notif_1' }),
    },
    $queryRawUnsafe: jest.fn().mockResolvedValue([]),
  };
  return {
    getSharedPrismaClient: () => mockPrisma,
    executeWithRetry: (fn) => fn(),
    __mockPrisma: mockPrisma,
  };
});

jest.mock('../services/agencyFinanceBridgeService', () => ({
  withAgencyLock: async (prisma, _companyId, fn) => fn(prisma),
}));

jest.mock('../services/email/EmailService', () => ({
  sendHtmlEmail: jest.fn().mockResolvedValue({ success: true, messageId: 'msg_1' }),
}));

jest.mock('../services/socketService', () => ({
  sendToUser: jest.fn(),
  sendToCompany: jest.fn(),
}));

const { __mockPrisma } = require('../services/sharedDatabase');
const EmailService = require('../services/email/EmailService');
const socketService = require('../services/socketService');
const checkAppAccess = require('../middleware/checkAppAccess');
const companyAppsController = require('../controller/companyAppsController');
const { buildCompanyResponseWithOnboarding } = require('../utils/companyOnboarding');
const partnershipService = require('../services/agencyPartnershipService');

describe('esc_c30a4436ec33: app status & isExpired consistency', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('resolveEffectiveCompanyAppStatus returns ACTIVE when DB status is EXPIRED but validUntil is in 2030', () => {
    const ca = {
      status: 'EXPIRED',
      validUntil: '2030-01-01T00:00:00.000Z',
      app: { slug: 'marketing-agency-pro', monthlyPrice: 149, pricingModel: 'SUBSCRIPTION' },
    };
    expect(checkAppAccess.isCompanyAppInstallationValid(ca, null)).toBe(true);
    expect(checkAppAccess.resolveEffectiveCompanyAppStatus(ca, null)).toBe('ACTIVE');
  });

  test('resolveEffectiveCompanyAppStatus returns EXPIRED when validUntil is in the past', () => {
    const ca = {
      status: 'EXPIRED',
      validUntil: '2020-01-01T00:00:00.000Z',
      app: { slug: 'marketing-agency-pro', monthlyPrice: 149, pricingModel: 'SUBSCRIPTION' },
    };
    expect(checkAppAccess.isCompanyAppInstallationValid(ca, null)).toBe(false);
    expect(checkAppAccess.resolveEffectiveCompanyAppStatus(ca, null)).toBe('EXPIRED');
  });

  test('getMyApps never returns status=EXPIRED alongside isExpired=false', async () => {
    __mockPrisma.companyApp.findMany.mockResolvedValue([
      {
        id: 'ca_1',
        status: 'EXPIRED',
        validUntil: '2030-01-01T00:00:00.000Z',
        activePricingModel: 'SUBSCRIPTION',
        app: { slug: 'marketing-agency-pro', name: 'إدارة وكالات التسويق', monthlyPrice: 149, pricingModel: 'SUBSCRIPTION' },
      },
    ]);
    __mockPrisma.company.findUnique.mockResolvedValue({
      id: 'h2m',
      trialModeEnabled: false,
      trialEndsAt: null,
      platformSubscription: null,
    });

    const req = { user: { companyId: 'h2m' }, query: { slim: '1' } };
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };

    await companyAppsController.getMyApps(req, res);

    expect(res.json).toHaveBeenCalledTimes(1);
    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data[0].status).toBe('ACTIVE');
    expect(payload.data[0].isExpired).toBe(false);
  });
});

describe('esc_c9fed9025d97: Agency Partnership & Managed Company', () => {
  let companySettingsStore;

  beforeEach(() => {
    jest.clearAllMocks();
    partnershipService.invalidateManagedBadgeCache();
    companySettingsStore = {
      agency_1: { agencyData: { clients: [], partnerships: [] } },
      client_1: {},
    };

    __mockPrisma.company.findUnique.mockImplementation(({ where }) => {
      const id = where.id;
      if (id === 'agency_1') {
        return Promise.resolve({
          id: 'agency_1',
          name: 'H2m Agency',
          slug: 'h2m-agency',
          logo: null,
          settings: JSON.stringify(companySettingsStore.agency_1),
        });
      }
      if (id === 'client_1') {
        return Promise.resolve({
          id: 'client_1',
          name: 'Center El-Nemr',
          slug: 'center-elnemr',
          publicCode: 'CN-101',
          settings: JSON.stringify(companySettingsStore.client_1),
        });
      }
      return Promise.resolve(null);
    });

    __mockPrisma.company.findFirst.mockImplementation(() =>
      Promise.resolve({
        id: 'client_1',
        name: 'Center El-Nemr',
        slug: 'center-elnemr',
        publicCode: 'CN-101',
        email: 'owner@elnemr.com',
        settings: JSON.stringify(companySettingsStore.client_1),
      }),
    );

    __mockPrisma.company.update.mockImplementation(({ where, data }) => {
      companySettingsStore[where.id] = JSON.parse(data.settings);
      return Promise.resolve({ id: where.id });
    });

    __mockPrisma.userCompany.findUnique.mockImplementation(({ where }) => {
      const { userId, companyId } = where.userId_companyId;
      if (userId === 'agency_owner' && companyId === 'agency_1') {
        return Promise.resolve({ isActive: true, role: 'OWNER', roleRef: { key: 'OWNER' } });
      }
      if (userId === 'client_owner' && companyId === 'client_1') {
        return Promise.resolve({ isActive: true, role: 'OWNER', roleRef: { key: 'OWNER' } });
      }
      return Promise.resolve(null);
    });
  });

  test('buildPermissionKeysForModules enforces per-module levels cleanly', () => {
    const reportOnly = partnershipService.buildPermissionKeysForModules({
      ads: 'REPORT_ONLY',
      orders_inventory: 'NONE',
      inbox: 'NONE',
      hr: 'NONE',
    });
    expect(reportOnly).toContain('analytics.view');
    expect(reportOnly).not.toContain('facebook.ads');
    expect(reportOnly).not.toContain('orders.edit');

    const fullHr = partnershipService.buildPermissionKeysForModules({
      hr: 'MANAGE_SPEND',
    });
    expect(fullHr).toContain('hr.employees');
    expect(fullHr).toContain('hr.attendance');
    expect(fullHr).toContain('hr.payroll');
  });

  test('full lifecycle: request -> client 1-click approve -> update permissions -> badge -> revoke', async () => {
    __mockPrisma.userCompany.findMany.mockResolvedValue([{ userId: 'agency_owner' }]);
    __mockPrisma.permission.findMany.mockImplementation(({ where }) =>
      Promise.resolve((where.key.in || []).map((k, idx) => ({ id: `perm_${idx}`, key: k }))),
    );
    __mockPrisma.role.findFirst.mockResolvedValue(null);
    __mockPrisma.role.create.mockResolvedValue({ id: 'role_partner_1', key: 'AGENCY_PARTNER_test' });
    __mockPrisma.role.update.mockResolvedValue({ id: 'role_partner_1', key: 'AGENCY_PARTNER_test' });
    __mockPrisma.userCompany.upsert.mockResolvedValue({ id: 'uc_1' });

    // 1. Agency creates request
    const created = await partnershipService.createPartnershipRequest({
      agencyCompanyId: 'agency_1',
      askingUserId: 'agency_owner',
      userRole: 'OWNER',
      targetCompanyIdentifier: 'CN-101',
      requestedModules: {
        ads: 'MANAGE_SPEND',
        orders_inventory: 'MANAGE',
        inbox: 'REPORT_ONLY',
        hr: 'NONE',
      },
      prisma: __mockPrisma,
    });

    expect(created.status).toBe('PENDING');
    expect(created.token).toMatch(/^parttok_/);
    expect(companySettingsStore.client_1.agencyPartnershipRequests).toHaveLength(1);
    expect(__mockPrisma.notification.create).toHaveBeenCalled();

    // 2. Client owner inspects invite & approves with 1 click (customizing hr to REPORT_ONLY)
    const invite = await partnershipService.getInviteByToken({
      token: created.token,
      currentCompanyId: 'client_1',
      prisma: __mockPrisma,
    });
    expect(invite.agencyName).toBe('H2m Agency');
    expect(invite.matchesCurrentCompany).toBe(true);

    const approved = await partnershipService.approvePartnership({
      token: created.token,
      clientCompanyId: 'client_1',
      approvingUserId: 'client_owner',
      approvingUserRole: 'OWNER',
      approvedModules: {
        ads: 'MANAGE',
        orders_inventory: 'REPORT_ONLY',
        inbox: 'MANAGE',
        hr: 'REPORT_ONLY',
      },
      prisma: __mockPrisma,
    });

    expect(approved.status).toBe('ACTIVE');
    expect(approved.provisionedUserIds).toContain('agency_owner');
    expect(companySettingsStore.client_1.managedByAgency.agencyName).toBe('H2m Agency');
    expect(companySettingsStore.agency_1.agencyData.clients[0].linkedCompanyId).toBe('client_1');

    // Badge is surfaced cleanly via buildCompanyResponseWithOnboarding
    const responseCompany = buildCompanyResponseWithOnboarding({
      id: 'client_1',
      name: 'Center El-Nemr',
      settings: JSON.stringify(companySettingsStore.client_1),
    });
    expect(responseCompany.managedByAgency).toMatchObject({
      partnershipId: created.id,
      agencyName: 'H2m Agency',
      status: 'ACTIVE',
    });

    // 3. Client owner reduces permissions
    const updated = await partnershipService.updatePartnershipPermissions({
      partnershipId: created.id,
      clientCompanyId: 'client_1',
      actorUserId: 'client_owner',
      actorRole: 'OWNER',
      approvedModules: { ads: 'REPORT_ONLY', orders_inventory: 'NONE', inbox: 'NONE', hr: 'NONE' },
      prisma: __mockPrisma,
    });
    expect(updated.approvedModules.ads).toBe('REPORT_ONLY');
    expect(companySettingsStore.client_1.managedByAgency.approvedModules.ads).toBe('REPORT_ONLY');

    // 4. Client owner revokes partnership
    const revoked = await partnershipService.revokePartnership({
      partnershipId: created.id,
      actorUserId: 'client_owner',
      actorRole: 'OWNER',
      actorCompanyId: 'client_1',
      prisma: __mockPrisma,
    });
    expect(revoked.status).toBe('REVOKED');
    expect(companySettingsStore.client_1.managedByAgency).toBeUndefined();
    expect(__mockPrisma.userCompany.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ companyId: 'client_1' }),
        data: { isActive: false },
      }),
    );
  });

  test('enforceAndAuditPartnerRequest blocks REPORT_ONLY mutations and MANAGE spend mutations', async () => {
    companySettingsStore.client_1 = {
      managedByAgency: {
        partnershipId: 'part_1',
        agencyCompanyId: 'agency_1',
        agencyName: 'H2m Agency',
        status: 'ACTIVE',
        approvedModules: {
          ads: 'MANAGE',
          orders_inventory: 'REPORT_ONLY',
          inbox: 'NONE',
          hr: 'REPORT_ONLY',
        },
      },
    };

    const runGuard = async (method, path, body = {}) => {
      const req = {
        method,
        originalUrl: path,
        path,
        body,
        user: { id: 'agency_owner', companyId: 'client_1', role: 'AGENCY_PARTNER_part_1' },
      };
      const res = {
        statusCode: 200,
        status: jest.fn().mockImplementation((code) => {
          res.statusCode = code;
          return res;
        }),
        json: jest.fn(),
        on: jest.fn(),
      };
      const next = jest.fn();
      await partnershipService.enforceAndAuditPartnerRequest(req, res, next);
      return { res, next };
    };

    // Denied module (inbox = NONE)
    const inboxCheck = await runGuard('GET', '/api/v1/conversations');
    expect(inboxCheck.next).not.toHaveBeenCalled();
    expect(inboxCheck.res.status).toHaveBeenCalledWith(403);

    // REPORT_ONLY allows GET, blocks POST
    const ordersGet = await runGuard('GET', '/api/v1/orders');
    expect(ordersGet.next).toHaveBeenCalled();
    const ordersPost = await runGuard('POST', '/api/v1/orders');
    expect(ordersPost.next).not.toHaveBeenCalled();
    expect(ordersPost.res.status).toHaveBeenCalledWith(403);

    // MANAGE on ads blocks budget/spend mutation (requires MANAGE_SPEND)
    const adsBudget = await runGuard('PATCH', '/api/v1/facebook/ads/campaigns/123', { daily_budget: 500 });
    expect(adsBudget.next).not.toHaveBeenCalled();
    expect(adsBudget.res.status).toHaveBeenCalledWith(403);
  });
});

describe('esc_f641d1001cf6: Partnership notifications (in-app + socket + email) & expired incoming list', () => {
  let companySettingsStore;

  beforeEach(() => {
    jest.clearAllMocks();
    partnershipService.invalidateManagedBadgeCache();
    companySettingsStore = {
      agency_1: { agencyData: { clients: [], partnerships: [] } },
      client_1: {},
    };

    __mockPrisma.company.findUnique.mockImplementation(({ where }) => {
      if (where.id === 'agency_1') {
        return Promise.resolve({
          id: 'agency_1',
          name: 'H2m <Agency>',
          slug: 'h2m-agency',
          settings: JSON.stringify(companySettingsStore.agency_1),
        });
      }
      if (where.id === 'client_1') {
        return Promise.resolve({
          id: 'client_1',
          name: 'Center El-Nemr',
          slug: 'center-elnemr',
          publicCode: 'SNTR-STXXQD',
          email: 'company@elnemr.com',
          settings: JSON.stringify(companySettingsStore.client_1),
        });
      }
      return Promise.resolve(null);
    });

    __mockPrisma.company.findFirst.mockResolvedValue({
      id: 'client_1',
      name: 'Center El-Nemr',
      slug: 'center-elnemr',
      publicCode: 'SNTR-STXXQD',
      email: 'company@elnemr.com',
      settings: JSON.stringify(companySettingsStore.client_1),
    });

    __mockPrisma.company.update.mockImplementation(({ where, data }) => {
      companySettingsStore[where.id] = JSON.parse(data.settings);
      return Promise.resolve({ id: where.id });
    });

    __mockPrisma.userCompany.findUnique.mockResolvedValue({
      isActive: true,
      role: 'OWNER',
      roleRef: { key: 'OWNER' },
    });
  });

  test('createPartnershipRequest sends in-app notification, socket push, and escaped HTML email to owner/admins', async () => {
    __mockPrisma.userCompany.findMany.mockResolvedValue([
      { userId: 'client_owner', user: { id: 'client_owner', email: 'owner@elnemr.com', isActive: true } },
    ]);
    __mockPrisma.user.findMany.mockResolvedValue([
      { id: 'client_admin_2', email: 'admin@elnemr.com' },
    ]);

    const created = await partnershipService.createPartnershipRequest({
      agencyCompanyId: 'agency_1',
      askingUserId: 'agency_owner',
      userRole: 'OWNER',
      targetCompanyIdentifier: 'SNTR-STXXQD',
      requestedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'NONE', hr: 'NONE' },
      note: 'مراجعة <script>alert(1)</script>',
      prisma: __mockPrisma,
    });

    expect(created.status).toBe('PENDING');
    expect(__mockPrisma.notification.create).toHaveBeenCalledTimes(2);
    expect(socketService.sendToUser).toHaveBeenCalledWith(
      'client_owner',
      'notification:new',
      expect.objectContaining({ id: 'notif_1' }),
    );
    expect(EmailService.sendHtmlEmail).toHaveBeenCalledTimes(2);
    const firstEmailCall = EmailService.sendHtmlEmail.mock.calls[0][0];
    expect(firstEmailCall.to).toBe('owner@elnemr.com');
    expect(firstEmailCall.html).toContain('/agency-partnership?token=');
    expect(firstEmailCall.html).toContain('/settings/agency-partnership');
    expect(firstEmailCall.html).not.toContain('<script>');
    expect(firstEmailCall.html).toContain('&lt;script&gt;');
  });

  test('listClientIncomingPartnerships marks past-due PENDING requests as EXPIRED and approvePartnership rejects them', async () => {
    const expiredAt = new Date(Date.now() - 60_000).toISOString();
    const futureAt = new Date(Date.now() + 86_400_000).toISOString();
    companySettingsStore.agency_1.agencyData.partnerships = [
      {
        id: 'part_exp',
        token: `parttok_${Buffer.from('agency_1').toString('base64url')}.exp`,
        status: 'PENDING',
        agencyCompanyId: 'agency_1',
        agencyName: 'H2m Agency',
        clientCompanyId: 'client_1',
        requestedModules: { ads: 'MANAGE', orders_inventory: 'NONE', inbox: 'NONE', hr: 'NONE' },
        expiresAt: expiredAt,
      },
    ];
    companySettingsStore.client_1 = {
      agencyPartnershipRequests: [
        {
          id: 'part_exp',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m Agency',
          status: 'PENDING',
          requestedModules: { ads: 'MANAGE', orders_inventory: 'NONE', inbox: 'NONE', hr: 'NONE' },
          expiresAt: expiredAt,
        },
        {
          id: 'part_live',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m Agency',
          status: 'PENDING',
          requestedModules: { ads: 'REPORT_ONLY', orders_inventory: 'NONE', inbox: 'NONE', hr: 'NONE' },
          expiresAt: futureAt,
        },
      ],
    };

    const incoming = await partnershipService.listClientIncomingPartnerships({
      clientCompanyId: 'client_1',
      prisma: __mockPrisma,
    });

    expect(incoming.partnerships[0].status).toBe('EXPIRED');
    expect(incoming.partnerships[0].isExpired).toBe(true);
    expect(incoming.partnerships[1].status).toBe('PENDING');
    expect(incoming.partnerships[1].isExpired).toBe(false);

    await expect(
      partnershipService.approvePartnership({
        partnershipId: 'part_exp',
        agencyCompanyIdHint: 'agency_1',
        clientCompanyId: 'client_1',
        approvingUserId: 'client_owner',
        approvingUserRole: 'OWNER',
        prisma: __mockPrisma,
      }),
    ).rejects.toMatchObject({ statusCode: 410, code: 'PARTNERSHIP_EXPIRED' });
  });

  test('authorizePartnerAgentAccess verifies ACTIVE partnership, blocks REVOKED, and audits ASK_AGENT', async () => {
    companySettingsStore.agency_1.agencyData = {
      clients: [
        { id: 'cli_swan', name: 'سوان', linkedCompanyId: 'client_1', partnershipId: 'part_swan' },
      ],
      partnerships: [
        {
          id: 'part_swan',
          status: 'ACTIVE',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m Agency',
          clientId: 'cli_swan',
          clientCompanyId: 'client_1',
          clientName: 'Swan',
          approvedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'NONE', hr: 'NONE' },
        },
        {
          id: 'part_revoked',
          status: 'REVOKED',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m Agency',
          clientCompanyId: 'client_rev',
          clientName: 'Old Client',
          approvedModules: { ads: 'MANAGE', orders_inventory: 'NONE', inbox: 'NONE', hr: 'NONE' },
        },
      ],
    };
    companySettingsStore.client_1.managedByAgency = {
      partnershipId: 'part_swan',
      agencyCompanyId: 'agency_1',
      status: 'ACTIVE',
      approvedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'NONE', hr: 'NONE' },
    };

    const authorized = await partnershipService.authorizePartnerAgentAccess({
      agencyCompanyId: 'agency_1',
      client: 'سوان',
      action: 'ASK_AGENT',
      targetRole: 'MEDIA_BUYER',
      agentId: 'agent_swan_mb',
      agentName: 'مدحت',
      summary: 'فحص حساب الإعلانات المربوط والحملات الشغالة',
      askingUserId: 'agency_owner',
      prisma: __mockPrisma,
    });

    expect(authorized.authorized).toBe(true);
    expect(authorized.partnershipId).toBe('part_swan');
    expect(authorized.clientCompanyId).toBe('client_1');
    expect(authorized.approvedModules).toEqual({
      ads: 'MANAGE',
      orders_inventory: 'REPORT_ONLY',
      inbox: 'NONE',
      hr: 'NONE',
    });
    expect(__mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          companyId: 'client_1',
          action: 'PARTNER_AGENT_QUERY',
        }),
      }),
    );

    await expect(
      partnershipService.authorizePartnerAgentAccess({
        agencyCompanyId: 'agency_1',
        client: 'Old Client',
        action: 'LIST_AGENTS',
        prisma: __mockPrisma,
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'PARTNERSHIP_NOT_ACTIVE' });
  });

  test('authorizePartnerAgentAccess resolves canonical active partnership when multiple active partnerships share client name', async () => {
    companySettingsStore.agency_1.agencyData = {
      clients: [
        { id: 'cli_swan', name: 'Swan', linkedCompanyId: 'client_1', partnershipId: 'part_swan_old' },
      ],
      partnerships: [
        {
          id: 'part_swan_old',
          status: 'ACTIVE',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m Agency',
          clientId: 'cli_swan',
          clientCompanyId: 'client_1',
          clientName: 'Swan',
          approvedAt: '2026-12-30T14:00:00.000Z',
          approvedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'NONE', hr: 'NONE' },
        },
        {
          id: 'part_swan_new',
          status: 'ACTIVE',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m Agency',
          clientId: 'cli_swan',
          clientCompanyId: 'client_1',
          clientName: 'Swan',
          approvedAt: '2026-12-30T15:16:00.000Z',
          approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
        },
      ],
    };
    companySettingsStore.client_1.managedByAgency = {
      partnershipId: 'part_swan_old',
      agencyCompanyId: 'agency_1',
      status: 'ACTIVE',
      approvedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'NONE', hr: 'NONE' },
    };

    const viaOldManaged = await partnershipService.authorizePartnerAgentAccess({
      agencyCompanyId: 'agency_1',
      client: 'Swan',
      action: 'LIST_AGENTS',
      prisma: __mockPrisma,
    });
    expect(viaOldManaged.partnershipId).toBe('part_swan_old');

    companySettingsStore.client_1.managedByAgency = {
      partnershipId: 'part_swan_new',
      agencyCompanyId: 'agency_1',
      status: 'ACTIVE',
      approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
    };

    const viaNewManaged = await partnershipService.authorizePartnerAgentAccess({
      agencyCompanyId: 'agency_1',
      client: 'Swan',
      action: 'LIST_AGENTS',
      prisma: __mockPrisma,
    });
    expect(viaNewManaged.partnershipId).toBe('part_swan_new');
    expect(viaNewManaged.approvedModules.orders_inventory).toBe('MANAGE_SPEND');
  });

  test('esc_f1f5c3bfa9c9: linkClientToPartnership re-links stale client partnership, populates Meta assets, revokes pending via AI_SERVICE, and computes delivered orders summary', async () => {
    __mockPrisma.facebookAdAccount = {
      findMany: jest.fn().mockResolvedValue([
        { accountId: '1655883795917522', name: 'Swan-2', currency: 'EGP', accessToken: null },
      ]),
    };
    __mockPrisma.facebookPage = {
      findMany: jest.fn().mockResolvedValue([
        { pageId: 'pg_swan_1', pageName: 'Swan Shoes', instagramAccountId: 'ig_swan_1' },
      ]),
    };
    __mockPrisma.storefrontSettings = {
      findFirst: jest.fn().mockResolvedValue({
        facebookPixelId: 'px_swan_999',
        facebookPixelConfigs: [{ pixelId: 'px_swan_999', pixelName: 'Main', isPrimary: true }],
      }),
    };
    __mockPrisma.facebookProductCatalog = {
      findFirst: jest.fn().mockResolvedValue({ facebookCatalogId: 'cat_swan_77', name: 'Swan Catalog' }),
    };
    __mockPrisma.orderStatusConfig = {
      findMany: jest.fn().mockResolvedValue([
        { code: 'turbo_delivered', mapsToSystem: 'DELIVERED' },
      ]),
    };
    __mockPrisma.order = {
      groupBy: jest.fn().mockResolvedValue([
        { status: 'DELIVERED', customStatusCode: null, _count: { _all: 12 }, _sum: { total: 9600 } },
        { status: 'SHIPPED', customStatusCode: 'turbo_delivered', _count: { _all: 3 }, _sum: { total: 2400 } },
        { status: 'CANCELLED', customStatusCode: null, _count: { _all: 2 }, _sum: { total: 1000 } },
      ]),
    };
    __mockPrisma.guestOrder = {
      groupBy: jest.fn().mockResolvedValue([
        { status: 'delivered', _count: { _all: 5 }, _sum: { finalTotal: 4000 } },
      ]),
    };

    companySettingsStore.agency_1 = {
      agencyData: {
        clients: [
          {
            id: 'cli_swan',
            name: 'Swan',
            linkedCompanyId: 'client_1',
            partnershipId: 'part_old_961b',
            partnershipStatus: 'ACTIVE',
            partnershipModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'NONE', hr: 'NONE' },
            pricingModel: 'FIXED_ORDER',
            feePerOrder: 20,
          },
        ],
        partnerships: [
          {
            id: 'part_old_961b',
            status: 'ACTIVE',
            agencyCompanyId: 'agency_1',
            clientCompanyId: 'client_1',
            clientName: 'Swan',
            approvedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'NONE', hr: 'NONE' },
            approvedAt: '2026-12-29T10:00:00.000Z',
          },
          {
            id: 'part_full_75e4',
            status: 'ACTIVE',
            agencyCompanyId: 'agency_1',
            clientCompanyId: 'client_1',
            clientName: 'Swan',
            approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
            approvedAt: '2026-12-30T15:16:00.000Z',
          },
          {
            id: 'part_pend_3976',
            status: 'PENDING',
            agencyCompanyId: 'agency_1',
            clientCompanyId: 'client_1',
            clientName: 'Swan',
            requestedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'NONE', hr: 'NONE' },
          },
        ],
      },
    };
    companySettingsStore.client_1 = {
      name: 'Swan',
      slug: 'swan',
      facebookAdsAccessToken: 'swan_meta_tok_123',
      managedByAgency: {
        partnershipId: 'part_full_75e4',
        agencyCompanyId: 'agency_1',
        agencyName: 'H2m Agency',
        status: 'ACTIVE',
        approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
      },
    };
    __mockPrisma.userCompany.findUnique.mockImplementation(async ({ where }) => {
      const uid = where?.userId_companyId?.userId;
      const cid = where?.userId_companyId?.companyId;
      if (uid === 'agency_owner' && cid === 'agency_1') {
        return { isActive: true, role: 'OWNER', roleRef: { key: 'OWNER' } };
      }
      return null;
    });

    // 1) Re-link client to the full active partnership
    const linked = await partnershipService.linkClientToPartnership({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_swan',
      partnershipId: 'part_full_75e4',
      actorUserId: 'agency_owner',
      actorRole: 'AI_SERVICE',
      prisma: __mockPrisma,
    });
    expect(linked.client.partnershipId).toBe('part_full_75e4');
    expect(linked.client.partnershipModules.orders_inventory).toBe('MANAGE_SPEND');
    expect(linked.client.adAccountId).toBe('act_1655883795917522');
    expect(linked.client.adProfile.platforms.meta.pageId).toBe('pg_swan_1');
    expect(linked.client.adProfile.platforms.meta.pixelId).toBe('px_swan_999');
    expect(linked.client.adProfile.platforms.meta.catalogId).toBe('cat_swan_77');

    // 2) Withdraw the pending request via AI_SERVICE without breaking cli_swan's active partnership
    const withdrawn = await partnershipService.revokePartnership({
      partnershipId: 'part_pend_3976',
      agencyCompanyIdHint: 'agency_1',
      actorUserId: 'agency_owner',
      actorRole: 'AI_SERVICE',
      actorCompanyId: 'agency_1',
      reason: 'تكرار غير مطلوب',
      prisma: __mockPrisma,
    });
    expect(withdrawn.status).toBe('REVOKED');
    expect(companySettingsStore.agency_1.agencyData.clients[0].partnershipId).toBe('part_full_75e4');
    expect(companySettingsStore.agency_1.agencyData.clients[0].partnershipStatus).toBe('ACTIVE');

    // 3) Read delivered orders count + fee calculation (12 + 3 custom mapped + 5 guest = 20 delivered * 20 EGP = 400)
    const ordersSummary = await partnershipService.getPartnerClientOrdersSummary({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_swan',
      month: '2026-12',
      actorUserId: 'agency_owner',
      prisma: __mockPrisma,
    });
    expect(ordersSummary.partnershipId).toBe('part_full_75e4');
    expect(ordersSummary.ordersLevel).toBe('MANAGE_SPEND');
    expect(ordersSummary.totalOrders).toBe(22);
    expect(ordersSummary.deliveredOrders).toBe(20);
    expect(ordersSummary.feePreview.deliveredOrdersFee).toBe(400);
    expect(ordersSummary.feePreview.estimatedDeliveredTotalFee).toBe(400);
  });

  test('esc_f1f5c3bfa9c9 edge case: syncs client managedByAgency on linkClientToPartnership & promotes remaining ACTIVE partnership on revokePartnership', async () => {
    companySettingsStore.agency_1 = {
      agencyData: {
        clients: [
          {
            id: 'cli_swan',
            name: 'Swan',
            linkedCompanyId: 'client_1',
            partnershipId: 'part_old_961b',
            partnershipStatus: 'ACTIVE',
            partnershipModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'REPORT_ONLY', hr: 'NONE' },
          },
        ],
        partnerships: [
          {
            id: 'part_old_961b',
            status: 'ACTIVE',
            agencyCompanyId: 'agency_1',
            clientCompanyId: 'client_1',
            clientName: 'Swan',
            scopedRoleId: 'role_old',
            provisionedUserIds: ['op_1'],
            approvedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'REPORT_ONLY', hr: 'NONE' },
            approvedAt: '2026-12-30T15:16:12.617Z',
          },
          {
            id: 'part_full_75e4',
            status: 'ACTIVE',
            agencyCompanyId: 'agency_1',
            clientCompanyId: 'client_1',
            clientName: 'Swan',
            scopedRoleId: 'role_full',
            provisionedUserIds: ['op_1'],
            approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
            approvedAt: '2026-12-30T15:16:02.642Z',
          },
        ],
      },
    };
    companySettingsStore.client_1 = {
      managedByAgency: {
        partnershipId: 'part_old_961b',
        agencyCompanyId: 'agency_1',
        agencyName: 'H2m',
        status: 'ACTIVE',
        approvedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'REPORT_ONLY', hr: 'NONE' },
        approvedAt: '2026-12-30T15:16:12.617Z',
      },
      agencyPartnershipRequests: [
        {
          id: 'part_old_961b',
          status: 'ACTIVE',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m',
          scopedRoleId: 'role_old',
          approvedModules: { ads: 'MANAGE', orders_inventory: 'REPORT_ONLY', inbox: 'REPORT_ONLY', hr: 'NONE' },
          approvedAt: '2026-12-30T15:16:12.617Z',
        },
        {
          id: 'part_full_75e4',
          status: 'ACTIVE',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m',
          scopedRoleId: 'role_full',
          approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
          approvedAt: '2026-12-30T15:16:02.642Z',
        },
      ],
    };
    __mockPrisma.userCompany.findUnique.mockImplementation(async ({ where }) => {
      if (where?.userId_companyId?.userId === 'agency_owner' && where?.userId_companyId?.companyId === 'agency_1') {
        return { isActive: true, role: 'OWNER', roleRef: { key: 'OWNER' } };
      }
      return null;
    });

    // A) linkClientToPartnership switches client_1.managedByAgency strictly using client's ACTIVE request
    const switched = await partnershipService.linkClientToPartnership({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_swan',
      partnershipId: 'part_full_75e4',
      actorUserId: 'agency_owner',
      actorRole: 'AI_SERVICE',
      prisma: __mockPrisma,
    });
    expect(switched.syncedClientManagedBadge).toBe(true);
    expect(companySettingsStore.client_1.managedByAgency.partnershipId).toBe('part_full_75e4');
    expect(companySettingsStore.client_1.managedByAgency.approvedModules.hr).toBe('MANAGE_SPEND');

    const hrAccess = await partnershipService.resolvePartnerClientAccess(__mockPrisma, {
      agencyCompanyId: 'agency_1',
      client: switched.client,
      requiredModule: 'hr',
      minLevel: 'MANAGE_SPEND',
    });
    expect(hrAccess.allowed).toBe(true);
    expect(hrAccess.partnershipId).toBe('part_full_75e4');

    // B) Revoking the active managed partnership promotes the remaining ACTIVE one instead of deleting managedByAgency
    companySettingsStore.client_1.managedByAgency.partnershipId = 'part_old_961b';
    companySettingsStore.agency_1.agencyData.clients[0].partnershipId = 'part_old_961b';
    const revokedOld = await partnershipService.revokePartnership({
      partnershipId: 'part_old_961b',
      agencyCompanyIdHint: 'agency_1',
      actorUserId: 'agency_owner',
      actorRole: 'AI_SERVICE',
      actorCompanyId: 'agency_1',
      reason: 'استبدال بالشراكة الكاملة',
      prisma: __mockPrisma,
    });
    expect(revokedOld.status).toBe('REVOKED');
    expect(companySettingsStore.client_1.managedByAgency.partnershipId).toBe('part_full_75e4');
    expect(companySettingsStore.client_1.managedByAgency.approvedModules.ads).toBe('MANAGE_SPEND');
    expect(companySettingsStore.agency_1.agencyData.clients[0].partnershipId).toBe('part_full_75e4');
    expect(companySettingsStore.agency_1.agencyData.clients[0].partnershipStatus).toBe('ACTIVE');

    // C) Security invariant: refusing to link a partnership marked REVOKED on client's side
    await expect(
      partnershipService.linkClientToPartnership({
        agencyCompanyId: 'agency_1',
        clientId: 'cli_swan',
        partnershipId: 'part_old_961b',
        actorUserId: 'agency_owner',
        actorRole: 'AI_SERVICE',
        prisma: __mockPrisma,
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'PARTNERSHIP_NOT_ACTIVE' });
  });

  test('esc_745287067091: linkClientToPartnership records AGENCY activity via real logAgencyActivity without throwing', async () => {
    companySettingsStore.agency_1 = {
      agencyData: {
        clients: [
          {
            id: 'cli_swan',
            name: 'Swan',
            linkedCompanyId: 'client_1',
            partnershipId: 'part_old',
            partnershipStatus: 'ACTIVE',
            partnershipModules: { ads: 'REPORT_ONLY', orders_inventory: 'NONE', inbox: 'NONE', hr: 'NONE' },
          },
        ],
        partnerships: [
          {
            id: 'part_full',
            status: 'ACTIVE',
            agencyCompanyId: 'agency_1',
            clientCompanyId: 'client_1',
            clientName: 'Swan',
            approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
            approvedAt: '2026-12-30T17:00:00.000Z',
          },
        ],
      },
    };
    companySettingsStore.client_1 = {
      managedByAgency: {
        partnershipId: 'part_full',
        agencyCompanyId: 'agency_1',
        agencyName: 'H2m',
        status: 'ACTIVE',
        approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
      },
      agencyPartnershipRequests: [
        {
          id: 'part_full',
          status: 'ACTIVE',
          agencyCompanyId: 'agency_1',
          agencyName: 'H2m',
          approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
        },
      ],
    };
    __mockPrisma.userCompany.findUnique.mockImplementation(async ({ where }) => {
      if (where?.userId_companyId?.userId === 'agency_owner' && where?.userId_companyId?.companyId === 'agency_1') {
        return { isActive: true, role: 'OWNER', roleRef: { key: 'OWNER' } };
      }
      return null;
    });

    const result = await partnershipService.linkClientToPartnership({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_swan',
      partnershipId: 'part_full',
      actorUserId: 'agency_owner',
      actorRole: 'AI_SERVICE',
      prisma: __mockPrisma,
    });

    expect(result.client.partnershipId).toBe('part_full');
    expect(result.client.partnershipModules.ads).toBe('MANAGE_SPEND');

    const agencyLogCall = __mockPrisma.activityLog.create.mock.calls.find(
      ([arg]) => arg?.data?.category === 'AGENCY' && arg?.data?.action === 'CLIENT_PARTNERSHIP_LINKED',
    );
    expect(agencyLogCall).toBeTruthy();
    expect(agencyLogCall[0].data).toMatchObject({
      companyId: 'agency_1',
      userId: 'agency_owner',
      category: 'AGENCY',
      action: 'CLIENT_PARTNERSHIP_LINKED',
      targetType: 'AGENCY_CLIENT',
      targetId: 'cli_swan',
      targetName: 'Swan',
    });
    expect(agencyLogCall[0].data.description).toContain('part_full');
    const parsedMeta = JSON.parse(agencyLogCall[0].data.metadata);
    expect(parsedMeta).toMatchObject({
      partnershipId: 'part_full',
      clientCompanyId: 'client_1',
      label: 'ربط عميل بشراكة نشطة',
    });
    expect(parsedMeta.approvedModules.ads).toBe('MANAGE_SPEND');
  });
});
