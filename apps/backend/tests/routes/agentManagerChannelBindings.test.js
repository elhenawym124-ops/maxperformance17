const express = require('express');
const request = require('supertest');

const mockPrisma = {
  whatsAppSession: {
    findMany: jest.fn(),
    update: jest.fn(),
  },
  telegramConfig: {
    findMany: jest.fn(),
  },
  facebookPage: {
    findMany: jest.fn(),
  },
};

const mockAiClient = {
  getChannelBindings: jest.fn(),
  replaceChannelBindings: jest.fn(),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));

jest.mock('../../services/aiServiceAdminClient', () => mockAiClient);

jest.mock('../../controller/agentRuntimeSettingsController', () => ({
  getRuntimeSettings: (_req, _res, next) => next && next(),
  updateRuntimeSettings: (_req, _res, next) => next && next(),
}));

jest.mock('../../services/agentMarketplaceCatalogService', () => ({
  getCatalog: jest.fn(),
  listCatalog: jest.fn(),
}));

jest.mock('../../services/whatsapp/WhatsAppManager', () => ({ getSession: () => null }));

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 'user_1', companyId: 'company_1' };
    next();
  },
  requireCompanyAccess: (_req, _res, next) => next(),
}));

const agentManagerRoutes = require('../../routes/agentManagerRoutes');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/agent-manager', agentManagerRoutes);
  return app;
}

describe('agent-manager channel bindings', () => {
  let app;

  beforeEach(() => {
    app = createApp();
    jest.clearAllMocks();
    mockAiClient.getChannelBindings.mockResolvedValue({
      bindings: [
        { id: 'acb_1', channel: 'whatsapp', account_id: '*', agent_id: 'agent_1', is_active: true, settings: {} },
      ],
    });
    mockAiClient.replaceChannelBindings.mockResolvedValue({
      created: 1,
      updated: 0,
      released: [],
      bindings: [],
    });
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([]);
    mockPrisma.whatsAppSession.update.mockResolvedValue({});
    mockPrisma.telegramConfig.findMany.mockResolvedValue([]);
    mockPrisma.facebookPage.findMany.mockResolvedValue([]);
  });

  test('GET returns channels, connected accounts and current bindings', async () => {
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([
      { id: 'session-1', name: 'الرقم الأساسي', phoneNumber: '201001234567', status: 'CONNECTED', metadata: null },
    ]);
    mockPrisma.telegramConfig.findMany.mockResolvedValue([
      { id: 'bot-1', label: 'بوت الدعم', botUsername: 'maxp_support_bot', isActive: true },
    ]);
    mockPrisma.facebookPage.findMany.mockResolvedValue([
      { pageId: 'page-1', pageName: 'MaxP Store', status: 'connected', instagramAccountId: 'ig-1', instagramAccountName: 'maxp.store' },
    ]);

    const res = await request(app).get('/api/v1/agent-manager/channel-bindings');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.channels.map((channel) => channel.key)).toContain('whatsapp');
    expect(res.body.accounts).toEqual(expect.arrayContaining([
      expect.objectContaining({ channel: 'whatsapp', accountId: 'session-1' }),
      expect.objectContaining({ channel: 'telegram', accountId: 'bot-1' }),
      expect.objectContaining({ channel: 'messenger', accountId: 'page-1' }),
      expect.objectContaining({ channel: 'instagram', accountId: 'ig-1' }),
    ]));
    expect(res.body.bindings).toHaveLength(1);
    expect(res.body.warning).toBeNull();
  });

  test('GET still answers when the ai-service lookup fails', async () => {
    mockAiClient.getChannelBindings.mockRejectedValue(new Error('ai-service down'));

    const res = await request(app).get('/api/v1/agent-manager/channel-bindings');

    expect(res.status).toBe(200);
    expect(res.body.bindings).toEqual([]);
    expect(res.body.warning).toBe('ai-service down');
  });

  test('PUT rejects a non-array payload', async () => {
    const res = await request(app)
      .put('/api/v1/agent-manager/channel-bindings')
      .send({ bindings: 'whatsapp' });

    expect(res.status).toBe(400);
    expect(mockAiClient.replaceChannelBindings).not.toHaveBeenCalled();
  });

  test('PUT forwards the full set to the ai-service', async () => {
    const bindings = [
      { channel: 'whatsapp', account_id: '*', agent_id: 'agent_1', is_active: true },
      { channel: 'telegram', account_id: 'bot-1', agent_id: 'agent_2', is_active: true },
    ];

    const res = await request(app)
      .put('/api/v1/agent-manager/channel-bindings')
      .send({ bindings });

    expect(res.status).toBe(200);
    expect(mockAiClient.replaceChannelBindings).toHaveBeenCalledWith('company_1', bindings, 'user_1');
  });

  test('PUT mirrors concrete WhatsApp bindings onto the session metadata', async () => {
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([
      { id: 'session-1', metadata: JSON.stringify({ name: 'keep-me' }) },
    ]);

    const res = await request(app)
      .put('/api/v1/agent-manager/channel-bindings')
      .send({
        bindings: [
          { channel: 'whatsapp', account_id: 'session-1', agent_id: 'agent_2', is_active: true },
        ],
      });

    expect(res.status).toBe(200);
    expect(mockPrisma.whatsAppSession.update).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: {
        metadata: JSON.stringify({ name: 'keep-me', agentId: 'agent_2' }),
        updatedAt: expect.any(Date),
      },
    });
    expect(res.body.sessionSync).toBe(1);
  });

  test('PUT clears a stale session agent when the channel default owns it', async () => {
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([
      { id: 'session-1', metadata: JSON.stringify({ agentId: 'agent_old' }) },
    ]);

    const res = await request(app)
      .put('/api/v1/agent-manager/channel-bindings')
      .send({
        bindings: [
          { channel: 'whatsapp', account_id: '*', agent_id: 'agent_1', is_active: true },
        ],
      });

    expect(res.status).toBe(200);
    expect(mockPrisma.whatsAppSession.update).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: { metadata: JSON.stringify({ agentId: null }), updatedAt: expect.any(Date) },
    });
  });

  test('PUT never touches sessions that a concrete binding does not own', async () => {
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([
      { id: 'session-1', metadata: JSON.stringify({ agentId: 'agent_old' }) },
      { id: 'session-2', metadata: null },
    ]);

    await request(app)
      .put('/api/v1/agent-manager/channel-bindings')
      .send({
        bindings: [
          { channel: 'whatsapp', account_id: 'session-2', agent_id: 'agent_2', is_active: true },
        ],
      });

    expect(mockPrisma.whatsAppSession.update).toHaveBeenCalledTimes(1);
    expect(mockPrisma.whatsAppSession.update).toHaveBeenCalledWith({
      where: { id: 'session-2' },
      data: { metadata: JSON.stringify({ agentId: 'agent_2' }), updatedAt: expect.any(Date) },
    });
  });

  test('PUT surfaces an ai-service validation error as 400', async () => {
    const error = new Error('وكيل غير نشط لا يمكن ربطه: agent_9');
    error.statusCode = 400;
    mockAiClient.replaceChannelBindings.mockRejectedValue(error);

    const res = await request(app)
      .put('/api/v1/agent-manager/channel-bindings')
      .send({ bindings: [] });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('وكيل غير نشط');
  });
});
