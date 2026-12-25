/** The chat stop button must reach the agent, and only inside the caller's company. */

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({ $queryRawUnsafe: jest.fn(async () => []) })),
}));
jest.mock('../../services/aiServiceAdminClient', () => ({ stopAgentChat: jest.fn() }));
jest.mock('../../services/agentStudioSessionService', () => ({ getSession: async () => ({ id: 's1' }) }));

const { stopAgentChat } = require('../../services/aiServiceAdminClient');
const { stopAgentChatMessage } = require('../../controller/aiSandboxController');

async function call(body, user = { id: 'u1', companyId: 'company_1' }) {
  const res = { statusCode: 200 };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.body = data; return res; };
  await stopAgentChatMessage({ params: { agentId: 'a1' }, headers: {}, query: {}, user, body }, res);
  return res;
}

describe('stopAgentChatMessage', () => {
  beforeEach(() => stopAgentChat.mockReset());

  test('stops the turn of this conversation in the signed-in company', async () => {
    stopAgentChat.mockResolvedValue({ stopped: true });
    const res = await call({ sessionId: 's1', companyId: 'company_2' });
    expect(stopAgentChat).toHaveBeenCalledWith({ companyId: 'company_1', threadId: 's1' });
    expect(res.body).toEqual({ success: true, stopped: true });
  });

  test('says when nothing was running', async () => {
    stopAgentChat.mockResolvedValue({ stopped: false });
    expect((await call({ sessionId: 's1' })).body).toEqual({ success: true, stopped: false });
  });

  test('needs a conversation, and reports a failure as one', async () => {
    expect((await call({})).statusCode).toBe(400);
    expect(stopAgentChat).not.toHaveBeenCalled();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    stopAgentChat.mockRejectedValue(new Error('down'));
    expect((await call({ sessionId: 's1' })).statusCode).toBe(502);
  });
});
