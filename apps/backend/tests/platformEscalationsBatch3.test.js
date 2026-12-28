/**
 * Regression tests for:
 *  - esc_fc631a5e8403: Per-action Agency Approval Modes (HUMAN / AUTO / AUTO_WITH_LIMITS)
 *  - esc_2287e0a58550: Encrypted BotFather token storage + Owner-only in-chat setup + Plaintext chat token blocking
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-jest-regression-only';

jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}));

const axios = require('axios');

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  userCompany: {
    findFirst: jest.fn(),
  },
  telegramConfig: {
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn(async (cb) => cb(mockPrisma)),
  $queryRaw: jest.fn(),
};

jest.mock('../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (fn) => fn(),
}));

const mockAppendMessage = jest.fn();
const mockSaveSession = jest.fn();
const mockGetSession = jest.fn();

jest.mock('../services/agentStudioSessionService', () => ({
  appendMessage: (...args) => mockAppendMessage(...args),
  saveSession: (...args) => mockSaveSession(...args),
  getSession: (...args) => mockGetSession(...args),
}));

const mockChatWithAgent = jest.fn();
const mockStreamChatWithAgent = jest.fn();

jest.mock('../services/aiServiceAdminClient', () => ({
  chatWithAgent: (...args) => mockChatWithAgent(...args),
  streamChatWithAgent: (...args) => mockStreamChatWithAgent(...args),
}));

const {
  AGENCY_APPROVAL_ACTION_DEFS,
  normalizeApprovalModes,
  sanitizeApprovalModes,
} = require('../services/agencyApprovalPolicy');
const {
  encryptBotToken,
  decryptBotToken,
  isValidTelegramBotTokenFormat,
  containsTelegramBotToken,
  redactTelegramTokens,
} = require('../utils/telegramTokenCrypto');
const assistantTelegramLink = require('../services/assistantTelegramLinkService');
const aiSandboxController = require('../controller/aiSandboxController');

function mockRes() {
  const res = {
    headers: {},
    written: [],
    ended: false,
    writableEnded: false,
    status: jest.fn(() => res),
    json: jest.fn(() => res),
    setHeader: jest.fn((k, v) => { res.headers[k] = v; }),
    flushHeaders: jest.fn(),
    write: jest.fn((chunk) => { res.written.push(chunk); }),
    end: jest.fn(() => { res.ended = true; res.writableEnded = true; }),
  };
  return res;
}

describe('esc_fc631a5e8403: Agency per-action approval policy', () => {
  test('defaults every action (including financial sensitive) to HUMAN', () => {
    const modes = normalizeApprovalModes({});
    for (const def of AGENCY_APPROVAL_ACTION_DEFS) {
      expect(modes[def.actionType]).toEqual({
        mode: 'HUMAN',
        maxAmount: null,
        maxDailyCount: null,
      });
    }
    const paymentDef = AGENCY_APPROVAL_ACTION_DEFS.find((d) => d.actionType === 'agency_payment_record');
    expect(paymentDef.financialSensitive).toBe(true);
    expect(paymentDef.defaultMode).toBe('HUMAN');
  });

  test('sanitizes AUTO, HUMAN, AUTO_WITH_LIMITS and enforces fallback cap when limits are omitted', () => {
    const prev = normalizeApprovalModes({});
    const next = sanitizeApprovalModes(
      {
        agency_client_create: { mode: 'AUTO', maxAmount: 999 },
        agency_payment_record: { mode: 'AUTO_WITH_LIMITS', maxAmount: 2500.555, maxDailyCount: 10 },
        agency_performance_record: { mode: 'AUTO_WITH_LIMITS' },
        agency_publish_client_ad: { mode: 'UNKNOWN_MODE' },
      },
      prev,
    );

    expect(next.agency_client_create).toEqual({ mode: 'AUTO', maxAmount: null, maxDailyCount: null });
    expect(next.agency_payment_record).toEqual({
      mode: 'AUTO_WITH_LIMITS',
      maxAmount: 2500.55,
      maxDailyCount: 10,
    });
    expect(next.agency_performance_record).toEqual({
      mode: 'AUTO_WITH_LIMITS',
      maxAmount: null,
      maxDailyCount: 5,
    });
    expect(next.agency_publish_client_ad.mode).toBe('HUMAN');
  });
});

describe('esc_2287e0a58550: Telegram token crypto & owner-only in-chat setup', () => {
  let settingsStore;

  beforeEach(() => {
    jest.clearAllMocks();
    settingsStore = {};
    mockPrisma.company.findUnique.mockImplementation(async () => ({
      settings: JSON.stringify(settingsStore),
    }));
    mockPrisma.company.update.mockImplementation(async ({ data }) => {
      settingsStore = JSON.parse(data.settings);
      return {};
    });
  });

  test('encrypts BotFather token with enc:v1: and keeps legacy plaintext decrypt compatible', () => {
    const raw = '123456789:ABCdefGHIjklMNOpqrsTUVwxyz_123456';
    const encrypted = encryptBotToken(raw);
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(encrypted).not.toContain(raw);
    expect(decryptBotToken(encrypted)).toBe(raw);
    expect(decryptBotToken(raw)).toBe(raw);
    expect(isValidTelegramBotTokenFormat(raw)).toBe(true);
    expect(isValidTelegramBotTokenFormat('not-a-token')).toBe(false);
    expect(containsTelegramBotToken(`please use ${raw} now`)).toBe(true);
    expect(redactTelegramTokens(`token is ${raw}`)).toBe('token is [REDACTED_TELEGRAM_TOKEN]');
  });

  test('setupBotAndLink rejects non-owners with 403', async () => {
    mockPrisma.userCompany.findFirst.mockResolvedValue(null);
    await expect(
      assistantTelegramLink.setupBotAndLink({
        userId: 'usr_staff',
        companyId: 'comp_1',
        botToken: '123456789:ABCdefGHIjklMNOpqrsTUVwxyz_123456',
        prisma: mockPrisma,
        botService: { startBot: jest.fn(), bots: new Map() },
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('setupBotAndLink rejects invalid token from Telegram getMe without persisting', async () => {
    mockPrisma.userCompany.findFirst.mockResolvedValue({ userId: 'usr_owner' });
    axios.get.mockResolvedValueOnce({ data: { ok: false } });

    await expect(
      assistantTelegramLink.setupBotAndLink({
        userId: 'usr_owner',
        companyId: 'comp_1',
        botToken: '123456789:ABCdefGHIjklMNOpqrsTUVwxyz_123456',
        prisma: mockPrisma,
        botService: { startBot: jest.fn(), bots: new Map() },
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_BOT_TOKEN' });

    expect(mockPrisma.telegramConfig.create).not.toHaveBeenCalled();
    expect(mockPrisma.telegramConfig.update).not.toHaveBeenCalled();
  });

  test('setupBotAndLink verifies getMe, stores encrypted token, starts bot, and returns deep link without token', async () => {
    const rawToken = '123456789:ABCdefGHIjklMNOpqrsTUVwxyz_123456';
    const startBot = jest.fn().mockResolvedValue(undefined);
    const botService = { startBot, bots: new Map([['cfg_new', {}]]) };

    mockPrisma.userCompany.findFirst.mockResolvedValue({ userId: 'usr_owner' });
    axios.get.mockResolvedValueOnce({
      data: { ok: true, result: { username: 'h2m_bot', first_name: 'H2M Assistant' } },
    });
    mockPrisma.telegramConfig.findFirst
      .mockResolvedValueOnce(null) // existing check in setupBotAndLink
      .mockResolvedValueOnce({ id: 'cfg_new', botToken: encryptBotToken(rawToken), botUsername: 'h2m_bot', botName: 'H2M Assistant' }) // status()
      .mockResolvedValueOnce({ id: 'cfg_new', botToken: encryptBotToken(rawToken), botUsername: 'h2m_bot', botName: 'H2M Assistant' }); // start()
    mockPrisma.telegramConfig.create.mockResolvedValue({
      id: 'cfg_new',
      companyId: 'comp_h2m',
      botUsername: 'h2m_bot',
      botName: 'H2M Assistant',
    });

    const out = await assistantTelegramLink.setupBotAndLink({
      userId: 'usr_owner',
      companyId: 'comp_h2m',
      botToken: rawToken,
      label: 'H2M Official',
      prisma: mockPrisma,
      botService,
    });

    const savedData = mockPrisma.telegramConfig.create.mock.calls[0][0].data;
    expect(savedData.botToken).toMatch(/^enc:v1:/);
    expect(savedData.botToken).not.toContain(rawToken);
    expect(startBot).toHaveBeenCalledWith('cfg_new', 'comp_h2m', rawToken);
    expect(out.botUsername).toBe('h2m_bot');
    expect(out.url).toMatch(/^https:\/\/t\.me\/h2m_bot\?start=link_[A-Z2-9]{10}$/);
    expect(JSON.stringify(out)).not.toContain(rawToken);
  });

  test('aiSandboxController blocks plain-text bot tokens before saving chat history or calling LLM', async () => {
    const rawToken = '987654321:XYZdefGHIjklMNOpqrsTUVwxyz_123456';
    const req = {
      params: { agentId: 'agent_1' },
      user: { id: 'usr_owner', companyId: 'comp_h2m', role: 'OWNER' },
      body: { message: `خد التوكن ده ${rawToken}`, mode: 'manager' },
    };
    const res = mockRes();

    await aiSandboxController.sendAgentChatMessage(req, res);

    expect(mockAppendMessage).not.toHaveBeenCalled();
    expect(mockChatWithAgent).not.toHaveBeenCalled();
    const body = res.json.mock.calls[0][0];
    expect(body.success).toBe(true);
    expect(body.telegramSetupCard).toBe(true);
    expect(body.securityBlockedTokenInChat).toBe(true);
    expect(body.reply).not.toContain(rawToken);

    const streamRes = mockRes();
    await aiSandboxController.streamAgentChatMessage(req, streamRes);
    expect(mockAppendMessage).not.toHaveBeenCalled();
    expect(mockStreamChatWithAgent).not.toHaveBeenCalled();
    const joined = streamRes.written.map((b) => b.toString()).join('');
    expect(joined).toContain('telegram_setup_card');
    expect(joined).not.toContain(rawToken);
  });

  test('agentControlRoutes /telegram-link/internal-status ignores x-asking-user-id for non-AI callers', async () => {
    const request = require('supertest');
    const express = require('express');
    jest.resetModules();

    let callerUser = { id: 'usr_staff', companyId: 'comp_h2m', role: 'STAFF' };
    jest.doMock('../utils/verifyToken', () => ({
      authenticateToken: (req, _res, next) => { req.user = callerUser; next(); },
      requireCompanyAccess: (_req, _res, next) => next(),
    }));
    jest.doMock('../middleware/agentManagersOnly', () => ({ agentManagersOnly: (_req, _res, next) => next() }));
    jest.doMock('../services/TelegramBotService', () => ({ bots: new Map(), startBot: jest.fn() }));
    const mockStatus = jest.fn(async ({ userId }) => ({
      linked: userId === 'usr_owner',
      telegramId: userId === 'usr_owner' ? '99999' : null,
      username: userId === 'usr_owner' ? 'owner_tg' : null,
      hasBot: true,
      botUsername: 'h2m_bot',
      botName: 'H2M',
      botRunning: true,
      channelStatus: userId === 'usr_owner' ? 'connected' : 'pending_owner_start',
    }));
    const mockVerifyOwner = jest.fn(async ({ userId }) => (userId === 'usr_owner' ? 'usr_owner' : null));
    jest.doMock('../services/assistantTelegramLinkService', () => ({
      status: mockStatus,
      start: jest.fn(),
      unlink: jest.fn(),
      setupBotAndLink: jest.fn(),
      verifyActiveOwner: mockVerifyOwner,
    }));

    const router = require('../routes/agentControlRoutes');
    const app = express();
    app.use(express.json());
    app.use('/api/v1/agent', router);

    // STAFF attempting to spoof x-asking-user-id=usr_owner must only get their own non-owner status
    const staffRes = await request(app)
      .get('/api/v1/agent/telegram-link/internal-status')
      .set('x-asking-user-id', 'usr_owner');
    expect(staffRes.status).toBe(200);
    expect(staffRes.body.isOwner).toBe(false);
    expect(staffRes.body.linked).toBe(false);
    expect(staffRes.body.telegramId).toBeNull();
    expect(mockStatus).toHaveBeenCalledWith(expect.objectContaining({ userId: 'usr_staff', companyId: 'comp_h2m' }));

    // AI_SERVICE resolves x-asking-user-id via verifyActiveOwner
    callerUser = { id: 'ai-service', companyId: 'comp_h2m', role: 'AI_SERVICE' };
    const aiRes = await request(app)
      .get('/api/v1/agent/telegram-link/internal-status')
      .set('x-asking-user-id', 'usr_owner');
    expect(aiRes.status).toBe(200);
    expect(aiRes.body.isOwner).toBe(true);
    expect(aiRes.body.linked).toBe(true);
    expect(aiRes.body.telegramId).toBe('99999');
  });
});
