const request = require('supertest');
const express = require('express');

jest.mock('../../services/aiServiceAdminClient', () => ({
  getAgentPause: jest.fn(),
  updateAgentPause: jest.fn(),
  getAutoReply: jest.fn(),
  updateAutoReply: jest.fn(),
  getChannelReply: jest.fn(),
  updateChannelReply: jest.fn(),
  listAgents: jest.fn().mockResolvedValue([]),
  listTools: jest.fn().mockResolvedValue([]),
  listAgentTemplates: jest.fn().mockResolvedValue([]),
}));

const mockPrisma = {
  whatsAppSession: { findMany: jest.fn().mockResolvedValue([]) },
  facebookPage: { findMany: jest.fn().mockResolvedValue([]) },
  telegramConfig: { findFirst: jest.fn().mockResolvedValue(null) },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
}));

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { companyId: 'company-123', role: 'OWNER' };
    next();
  },
}));

const agentManagerRoutes = require('../../routes/agentManagerRoutes');

describe('GET /channel-connections', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([]);
    mockPrisma.facebookPage.findMany.mockResolvedValue([]);
    mockPrisma.telegramConfig.findFirst.mockResolvedValue(null);
    app = express();
    app.use(express.json());
    app.use(agentManagerRoutes);
  });

  it('reports Messenger + Instagram from live Facebook pages, WhatsApp from connected numbers, Telegram from the active bot', async () => {
    mockPrisma.facebookPage.findMany.mockResolvedValue([
      { pageName: 'Sofy Store', status: 'connected', instagramAccountId: 'ig-1', instagramAccountName: 'sofy.ig' },
      { pageName: 'Old Page', status: 'disconnected', instagramAccountId: null, instagramAccountName: null },
    ]);
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([{ status: 'CONNECTED' }, { status: 'DISCONNECTED' }]);
    mockPrisma.telegramConfig.findFirst.mockResolvedValue({ botToken: 'token', botUsername: '@sofybot' });

    const res = await request(app).get('/channel-connections');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.channels.MESSENGER).toEqual({ connected: true, count: 1, detail: 'Sofy Store' });
    expect(res.body.channels.INSTAGRAM).toEqual({ connected: true, count: 1, detail: 'sofy.ig' });
    expect(res.body.channels.WHATSAPP).toEqual({ connected: true, count: 1, detail: null });
    expect(res.body.channels.TELEGRAM).toEqual({ connected: true, count: 1, detail: '@sofybot' });
    expect(res.body.channels.WEB_CHAT.connected).toBe(true);
    expect(mockPrisma.facebookPage.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 'company-123' } }));
  });

  it('marks disconnected channels without failing when nothing is attached', async () => {
    const res = await request(app).get('/channel-connections');

    expect(res.status).toBe(200);
    expect(res.body.channels.MESSENGER).toEqual({ connected: false, count: 0, detail: null });
    expect(res.body.channels.INSTAGRAM).toEqual({ connected: false, count: 0, detail: null });
    expect(res.body.channels.WHATSAPP.connected).toBe(false);
    expect(res.body.channels.TELEGRAM.connected).toBe(false);
    expect(res.body.channels.WEB_CHAT.connected).toBe(true);
  });

  it('never lets one failing source break the whole response', async () => {
    mockPrisma.facebookPage.findMany.mockRejectedValue(new Error('db down'));

    const res = await request(app).get('/channel-connections');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.channels.MESSENGER.connected).toBe(false);
    expect(res.body.channels.WEB_CHAT.connected).toBe(true);
  });
});
