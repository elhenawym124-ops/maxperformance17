const express = require('express');
const request = require('supertest');

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 'u1', companyId: 'co-test', role: 'OWNER' };
    next();
  },
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));

jest.mock('../../services/aiServiceAdminClient', () => ({
  getAutoReply: jest.fn(),
  updateAutoReply: jest.fn(),
  getChannelReply: jest.fn(),
  getAgentPause: jest.fn(),
  listAgents: jest.fn(),
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const aiServiceAdminClient = require('../../services/aiServiceAdminClient');
const agentManagerRoutes = require('../../routes/agentManagerRoutes');

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/agent-manager', agentManagerRoutes);
  return app;
}

describe('agentManagerRoutes auto-reply & readiness', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('GET /auto-reply returns false when neither ai.ai_settings nor public.ai_settings row exists', async () => {
    getSharedPrismaClient.mockReturnValue({
      aiSetting: { findUnique: jest.fn(async () => null) },
      $queryRawUnsafe: jest.fn(async () => []),
    });

    const res = await request(buildApp()).get('/api/v1/agent-manager/auto-reply');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      autoReplyEnabled: false,
      source: 'default',
    });
    expect(aiServiceAdminClient.getAutoReply).not.toHaveBeenCalled();
  });

  test('GET /readiness reports channel conflicts including messenger/facebook aliases', async () => {
    getSharedPrismaClient.mockReturnValue({
      aiSetting: { findUnique: jest.fn(async () => null) },
      aiKey: { findFirst: jest.fn(async () => ({ id: 'key-1' })) },
      $queryRawUnsafe: jest.fn(async () => [{ autoReplyEnabled: true }]),
    });
    aiServiceAdminClient.getAgentPause.mockResolvedValue({ paused: false, pauseReason: null });
    aiServiceAdminClient.getChannelReply.mockResolvedValue({ channels: { MESSENGER: true } });
    aiServiceAdminClient.listAgents.mockResolvedValue([
      { id: 'a1', name: 'Yasmin', status: 'ACTIVE', allowedChannels: ['messenger', 'whatsapp'] },
      { id: 'a2', name: 'Marwa', status: 'ACTIVE', allowedChannels: ['facebook'] },
      { id: 'a3', name: 'Paused', status: 'INACTIVE', allowedChannels: ['messenger'] },
    ]);

    const res = await request(buildApp()).get('/api/v1/agent-manager/readiness');
    expect(res.status).toBe(200);
    expect(res.body.autoReplyEnabled).toBe(true);
    expect(res.body.hasActiveAiKey).toBe(true);
    expect(res.body.channelConflicts).toEqual([
      {
        channel: 'MESSENGER',
        agentIds: ['a1', 'a2'],
        agentNames: ['Yasmin', 'Marwa'],
      },
    ]);
  });
});
