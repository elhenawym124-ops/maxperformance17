const assert = require('assert');

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));
jest.mock('../../services/agentStudioSessionService', () => ({
  getSessionWithSecurityCheck: jest.fn(),
  listSessions: jest.fn(),
  saveSession: jest.fn(),
  appendMessage: jest.fn(),
}));
jest.mock('../../services/socketService', () => ({
  getIO: jest.fn(),
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const agentStudioSessionService = require('../../services/agentStudioSessionService');
const socketService = require('../../services/socketService');
const {
  sendProactiveAgentMessage,
} = require('../../controller/superAdminPlatformEscalationsController');

function createRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
}

describe('superAdminPlatformEscalationsController.sendProactiveAgentMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('appends proactive assistant message into existing tenant session, marks escalations notified, and creates bell notification', async () => {
    const emit = jest.fn();
    socketService.getIO.mockReturnValue({ to: jest.fn(() => ({ emit })) });

    const prismaMock = {
      company: { findUnique: jest.fn().mockResolvedValue({ id: 'co_1', name: 'Test Co' }) },
      user: { findFirst: jest.fn() },
      notification: { create: jest.fn().mockResolvedValue({ id: 'notif_1', createdAt: '2027-01-02T17:00:00Z' }) },
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ company_id: 'co_1' }]),
      $executeRawUnsafe: jest.fn().mockResolvedValue(4),
    };
    getSharedPrismaClient.mockReturnValue(prismaMock);
    agentStudioSessionService.getSessionWithSecurityCheck.mockResolvedValue({
      status: 'OK',
      session: { id: 'agentchat_1', userId: 'usr_owner_1' },
    });
    agentStudioSessionService.appendMessage.mockResolvedValue(true);

    const req = {
      params: { agentId: 'agent_maha' },
      body: {
        companyId: 'co_1',
        sessionId: 'agentchat_1',
        messageId: 'msg_update_v1',
        title: 'تحديث من مها',
        message: 'أهلاً يا أحمد، كل التحديثات اشتغلت دلوقتي.',
        markEscalationsNotified: true,
      },
    };
    const res = createRes();

    await sendProactiveAgentMessage(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      companyId: 'co_1',
      agentId: 'agent_maha',
      sessionId: 'agentchat_1',
      messageId: 'msg_update_v1',
      targetUserId: 'usr_owner_1',
      notificationId: 'notif_1',
      escalationsMarked: 4,
      chatUrl: '/admin/agent-profiles?agent=agent_maha&chat=agentchat_1',
    });
    expect(agentStudioSessionService.appendMessage).toHaveBeenCalledWith(
      'co_1',
      'agentchat_1',
      { id: 'msg_update_v1', sender: 'agent', text: 'أهلاً يا أحمد، كل التحديثات اشتغلت دلوقتي.' },
      'agent-profile:agent_maha',
    );
    expect(prismaMock.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          companyId: 'co_1',
          userId: 'usr_owner_1',
          type: 'AGENT_PROACTIVE_MESSAGE',
          isRead: false,
        }),
      }),
    );
    expect(emit).toHaveBeenCalledWith('notification:new', expect.objectContaining({ id: 'notif_1' }));
  });

  test('rejects cross-company sessionId with 403 and never writes message', async () => {
    const prismaMock = {
      company: { findUnique: jest.fn().mockResolvedValue({ id: 'co_1', name: 'Test Co' }) },
      user: { findFirst: jest.fn() },
      notification: { create: jest.fn() },
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ company_id: 'co_1' }]),
    };
    getSharedPrismaClient.mockReturnValue(prismaMock);
    agentStudioSessionService.getSessionWithSecurityCheck.mockResolvedValue({
      status: 'FORBIDDEN',
      session: null,
    });

    const req = {
      params: { agentId: 'agent_maha' },
      body: { companyId: 'co_1', sessionId: 'other_co_session', message: 'hello' },
    };
    const res = createRes();

    await sendProactiveAgentMessage(req, res);

    expect(res.statusCode).toBe(403);
    expect(agentStudioSessionService.appendMessage).not.toHaveBeenCalled();
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
  });

  test('rejects agent belonging to another company with 404', async () => {
    const prismaMock = {
      company: { findUnique: jest.fn().mockResolvedValue({ id: 'co_1', name: 'Test Co' }) },
      user: { findFirst: jest.fn() },
      notification: { create: jest.fn() },
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ company_id: 'co_other' }]),
    };
    getSharedPrismaClient.mockReturnValue(prismaMock);

    const res = createRes();
    await sendProactiveAgentMessage(
      { params: { agentId: 'agent_other' }, body: { companyId: 'co_1', message: 'hello' } },
      res,
    );

    expect(res.statusCode).toBe(404);
    expect(agentStudioSessionService.appendMessage).not.toHaveBeenCalled();
  });

  test('validates required message and companyId', async () => {
    const res = createRes();
    await sendProactiveAgentMessage(
      { params: { agentId: 'agent_maha' }, body: { companyId: 'co_1', message: '   ' } },
      res,
    );
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.body.success, false);
  });
});
