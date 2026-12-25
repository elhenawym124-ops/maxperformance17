/** Agent chats are private to whoever started them; the company's owner sees everyone's. */

const rows = [
  { id: 's_mine', companyId: 'c1', domain: 'agent-profile:a1', userId: 'u1', title: 'محادثتي', status: 'ACTIVE', context: { managerName: 'سمر' }, updatedAt: '2026-12-25T10:00:00Z' },
  { id: 's_other', companyId: 'c1', domain: 'agent-profile:a1', userId: 'u2', title: 'محادثة زميلي', status: 'ACTIVE', context: { managerName: 'كريم' }, updatedAt: '2026-12-25T09:00:00Z' },
];
// Answers the way the table would, reading the same parameters the queries send.
const mockQuery = jest.fn(async (sql, ...args) => {
  if (sql.includes('agent_studio_messages') && !sql.includes('agent_studio_sessions s')) return [];
  const viewer = sql.includes('agent_studio_sessions s') ? args[1] : args[3];
  return rows
    .filter((row) => row.companyId === args[0] && (!viewer || row.userId === viewer))
    .filter((row) => !sql.includes('AND id = $2') || row.id === args[1])
    .map((row) => (sql.includes('agent_studio_sessions s') ? { ...row, agentId: 'a1', startedBy: row.context.managerName, preview: 'آخر سطر' } : row));
});
const mockExecute = jest.fn(async () => 1);
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({ $queryRawUnsafe: mockQuery, $executeRawUnsafe: mockExecute }),
}));
jest.mock('../../services/aiServiceAdminClient', () => ({ stopAgentChat: jest.fn(async () => ({ stopped: true })) }));

const { stopAgentChat } = require('../../services/aiServiceAdminClient');
const chat = require('../../controller/aiSandboxController');

const employee = { id: 'u1', role: 'AGENT', companyId: 'c1' };
const owner = { id: 'u9', role: 'OWNER', companyId: 'c1' };
async function call(handler, user, params = {}, extra = {}) {
  const res = { statusCode: 200 };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.body = data; return res; };
  await handler({ params: { agentId: 'a1', ...params }, headers: {}, query: {}, body: {}, user, ...extra }, res);
  return res;
}
const deleted = () => mockExecute.mock.calls.filter(([sql]) => sql.includes("SET status = 'DELETED'"));

beforeEach(() => jest.clearAllMocks());

test('a team member lists only the chats they started, also in the recent list', async () => {
  expect((await call(chat.listAgentChatSessions, employee)).body.sessions.map((s) => s.id)).toEqual(['s_mine']);
  expect((await call(chat.listRecentAgentChats, employee)).body.chats).toEqual([
    { id: 's_mine', agentId: 'a1', title: 'محادثتي', updatedAt: '2026-12-25T10:00:00.000Z', preview: 'آخر سطر' },
  ]);
});

test('a link to a colleague\'s chat does not open it', async () => {
  const { body } = await call(chat.listAgentChatSessions, employee, {}, { query: { sessionId: 's_other' } });
  expect(body.sessions.map((s) => s.id)).toEqual(['s_mine']);
});

test('the owner sees every chat, with who started the ones that are not theirs', async () => {
  const { sessions } = (await call(chat.listAgentChatSessions, owner)).body;
  expect(sessions.map((s) => [s.id, s.startedBy])).toEqual([['s_mine', 'سمر'], ['s_other', 'كريم']]);
  expect((await call(chat.listRecentAgentChats, owner)).body.chats).toHaveLength(2);
});

test('a colleague\'s chat cannot be renamed, deleted or stopped', async () => {
  const other = { sessionId: 's_other' };
  expect((await call(chat.renameAgentChatSession, employee, other, { body: { title: 'x' } })).statusCode).toBe(404);
  expect((await call(chat.deleteAgentChatSession, employee, other)).statusCode).toBe(404);
  expect((await call(chat.stopAgentChatMessage, employee, {}, { body: other })).statusCode).toBe(404);
  expect(deleted()).toHaveLength(0);
  expect(stopAgentChat).not.toHaveBeenCalled();
});

test('a user deletes their own chat, and the owner anyone\'s', async () => {
  expect((await call(chat.deleteAgentChatSession, employee, { sessionId: 's_mine' })).statusCode).toBe(200);
  expect((await call(chat.deleteAgentChatSession, owner, { sessionId: 's_other' })).statusCode).toBe(200);
  expect(deleted()).toHaveLength(2);
});

test('a request that does not say who is asking sees nothing', async () => {
  expect((await call(chat.listAgentChatSessions, { companyId: 'c1' })).body.sessions).toEqual([]);
});
