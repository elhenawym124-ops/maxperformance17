// A user of company c1 names records of company c2 by id. Real token and company checks and the real userbot service;
// only the database, the bots and the Telegram library are mocked.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-telegram-isolation-0123456789';

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

let mockRows;
const mockFind = (table, where = {}) => mockRows[table].filter((row) => Object.entries(where).every(([key, value]) => value === undefined || row[key] === value));
const mockOne = (table, where) => {
  const [row] = mockFind(table, where);
  if (!row) throw Object.assign(new Error('Record not found'), { code: 'P2025' }); // as Prisma does
  return row;
};
const mockTable = (table) => ({
  findMany: async ({ where }) => mockFind(table, where),
  findFirst: async ({ where }) => mockFind(table, where)[0] || null,
  findUnique: async ({ where }) => mockFind(table, where)[0] || null,
  update: async ({ where, data }) => Object.assign(mockOne(table, where), JSON.parse(JSON.stringify(data))),
  updateMany: async ({ where, data }) => ({ count: mockFind(table, where).map((row) => Object.assign(row, data)).length }),
  delete: async ({ where }) => { const row = mockOne(table, where); mockRows[table] = mockRows[table].filter((other) => other !== row); return row; },
});
const TABLES = ['telegramConfig', 'telegramAutoReplyRule', 'telegramBulkMessage', 'telegramBulkMessageLog', 'telegramScheduledMessage',
  'telegramContact', 'telegramForwardRule', 'telegramCampaign', 'conversation'];
const mockMembership = { role: 'OWNER', isActive: true, roleId: 'r1', companyId: 'c1', roleRef: { key: 'OWNER', permissions: [] } };
const mockPrisma = {
  user: { findUnique: async () => ({ id: 'u1', email: 'u1@x.test', isActive: true, role: 'OWNER', companyId: 'c1' }) },
  userCompany: {
    findUnique: async ({ where: { userId_companyId: { companyId } } }) => (companyId === 'c1' ? mockMembership : null),
    findFirst: async ({ where }) => (where.companyId === 'c1' ? mockMembership : null),
    findMany: async () => [mockMembership],
    count: async () => 1,
  },
  company: { findUnique: async ({ where }) => ({ id: where.id, isActive: true }) },
  telegramAutoReplyUsage: { create: async () => ({}) },
  ...Object.fromEntries(TABLES.map((table) => [table, mockTable(table)])),
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (fn) => fn(),
  safeQuery: (fn) => fn(),
}));
jest.mock('../../services/socketService', () => ({}));
jest.mock('../../services/TelegramBotService', () => ({ bots: new Map(), sendReply: jest.fn(async () => ({ success: true })) }));
jest.mock('telegram', () => ({
  TelegramClient: jest.fn(),
  Api: { UpdateNewMessage: class {}, auth: { SignIn: class {} }, messages: { Search: class {} }, InputMessagesFilterEmpty: class {} },
}));
jest.mock('telegram/sessions', () => ({ StringSession: jest.fn() }));

const { getJwtSecret } = require('../../utils/jwtSecret');
const botService = require('../../services/TelegramBotService');
const userbots = require('../../services/TelegramUserbotService');

const app = express();
app.use(express.json());
app.use('/api/v1/telegram', require('../../routes/telegramRoutes'));
app.use('/api/v1/telegram-advanced', require('../../routes/telegramAdvancedRoutes'));
app.use('/api/v1/userbot', require('../../routes/userbotRoutes'));

const auth = `Bearer ${jwt.sign({ userId: 'u1', email: 'u1@x.test', role: 'OWNER', companyId: 'c1' }, getJwtSecret())}`;
const call = (method, path, body) => request(app)[method](`/api/v1${path}`).set('Authorization', auth).send(body);

const liveClient = () => ({
  constructor: { name: 'TelegramClient' },
  connected: true,
  session: { save: () => 'session' },
  disconnect: jest.fn(),
  invoke: jest.fn(async () => ({ messages: [] })),
  getEntity: jest.fn(async (id) => id),
  getInputEntity: jest.fn(async (id) => id),
  getDialogs: jest.fn(async () => []),
  getMessages: jest.fn(async () => []),
  getParticipants: jest.fn(async () => []),
  sendMessage: jest.fn(async () => ({})),
  addEventHandler: jest.fn(),
});
const used = (client) => Object.values(client).filter((fn) => fn?.mock?.calls.length).length;
let clients;

beforeEach(() => {
  jest.clearAllMocks();
  ['log', 'warn', 'error', 'debug'].forEach((method) => jest.spyOn(console, method).mockImplementation(() => {}));
  mockRows = Object.fromEntries(TABLES.map((table) => [table, ['c1', 'c2'].map((companyId) => ({
    id: `${table}-${companyId}`, companyId, userbotConfigId: `telegramConfig-${companyId}`, status: 'PENDING', isActive: true,
    type: 'USERBOT', apiId: '1', apiHash: 'h', sessionString: 's', triggerType: 'ALL', response: `reply of ${companyId}`,
  }))]));
  clients = { c1: liveClient(), c2: liveClient() };
  userbots.clients.clear();
  Object.entries(clients).forEach(([companyId, client]) => userbots.clients.set(`telegramConfig-${companyId}`, client));
});

describe("records of another company", () => {
  const advanced = '/telegram-advanced';
  test.each([
    ['change an auto-reply', 'put', (c) => `${advanced}/auto-reply/telegramAutoReplyRule-${c}`, { response: 'x' }],
    ['delete an auto-reply', 'delete', (c) => `${advanced}/auto-reply/telegramAutoReplyRule-${c}`],
    ['read a bulk message', 'get', (c) => `${advanced}/bulk-messages/telegramBulkMessage-${c}`],
    ['cancel a bulk message', 'post', (c) => `${advanced}/bulk-messages/telegramBulkMessage-${c}/cancel`],
    ['cancel a scheduled message', 'post', (c) => `${advanced}/scheduled-messages/telegramScheduledMessage-${c}/cancel`],
    ['change a contact', 'put', (c) => `${advanced}/contacts/telegramContact-${c}`, { notes: 'x' }],
    ['switch a forward rule', 'put', (c) => `${advanced}/forward-rules/telegramForwardRule-${c}/toggle`, { isActive: false }],
    ['cancel a campaign', 'post', (c) => `${advanced}/campaigns/telegramCampaign-${c}/cancel`],
    ['delete a campaign', 'delete', (c) => `${advanced}/campaigns/telegramCampaign-${c}`],
  ])('cannot %s', async (_name, method, path, body = {}) => {
    const before = JSON.stringify(mockRows);
    const res = await call(method, path('c2'), body);
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('reply of c2');
    expect(JSON.stringify(mockRows)).toBe(before);
    expect((await call(method, path('c1'), body)).status).toBe(200);
  });

  test('cannot move an auto-reply into another company or onto its account', async () => {
    const res = await call('put', `${advanced}/auto-reply/telegramAutoReplyRule-c1`, {
      response: 'x', id: 'taken', userbotConfigId: 'telegramConfig-c2', userbotConfig: { connect: { id: 'telegramConfig-c2' } }, company: { connect: { id: 'c2' } },
    });
    expect(res.status).toBe(200);
    expect(mockRows.telegramAutoReplyRule[0]).toMatchObject({ id: 'telegramAutoReplyRule-c1', companyId: 'c1', userbotConfigId: 'telegramConfig-c1', response: 'x' });
    expect(mockRows.telegramAutoReplyRule[0]).not.toHaveProperty('company');
    expect(mockRows.telegramAutoReplyRule[0]).not.toHaveProperty('userbotConfig');
  });

  test("cannot send from another company's bot", async () => {
    const send = (companyId) => call('post', '/telegram/bot/send', { conversationId: `conversation-${companyId}`, content: 'hi' });
    expect((await send('c2')).status).toBe(404);
    expect(botService.sendReply).not.toHaveBeenCalled();
    expect((await send('c1')).status).toBe(200);
    expect(botService.sendReply).toHaveBeenCalledTimes(1);
  });
});

describe("another company's connected Telegram account", () => {
  const bot = (c) => `userbotConfigId=telegramConfig-${c}`;
  test.each([
    ['list its chats', 'get', (c) => `/userbot/dialogs?${bot(c)}`],
    ['list its chats (settings page)', 'get', (c) => `/telegram/userbot/dialogs?${bot(c)}`],
    ['read its messages', 'get', (c) => `/userbot/messages?${bot(c)}&chatId=me`],
    ['search its messages', 'get', (c) => `/telegram-advanced/search?${bot(c)}&chatId=me&query=x`],
    ['read group members', 'get', (c) => `/telegram-advanced/groups/telegramConfig-${c}/g1/members`],
    ['send from it', 'post', () => '/userbot/message', (c) => ({ userbotConfigId: `telegramConfig-${c}`, chatId: 'me', message: 'hi' })],
  ])('cannot %s', async (_name, method, path, body = () => undefined) => {
    const res = await call(method, path('c2'), body('c2'));
    expect(res.body.success).toBe(false);
    expect(used(clients.c2)).toBe(0);
    expect((await call(method, path('c1'), body('c1'))).body.success).toBe(true);
    expect(used(clients.c1)).toBeGreaterThan(0);
  });

  test('cannot log it out', async () => {
    const before = JSON.stringify(mockRows);
    expect((await call('post', '/userbot/logout', { userbotConfigId: 'telegramConfig-c2' })).body.success).toBe(false);
    expect(JSON.stringify(mockRows)).toBe(before);
    expect(clients.c2.disconnect).not.toHaveBeenCalled();
    expect(userbots.clients.has('telegramConfig-c2')).toBe(true);
    expect((await call('post', '/userbot/logout', { userbotConfigId: 'telegramConfig-c1' })).body.success).toBe(true);
    expect(userbots.clients.has('telegramConfig-c1')).toBe(false);
  });

  test('cannot finish its login', async () => {
    const pending = (companyId) => userbots.clients.set(`telegramConfig-${companyId}`, { client: clients[companyId], phoneNumber: '+20100', phoneCodeHash: 'h', companyId });
    ['c1', 'c2'].forEach(pending);
    mockRows.telegramConfig.forEach((row) => Object.assign(row, { sessionString: null, isActive: false }));
    const verify = (companyId) => call('post', '/userbot/verify', { userbotConfigId: `telegramConfig-${companyId}`, code: '1' });
    expect((await verify('c2')).status).toBe(401);
    expect(used(clients.c2)).toBe(0);
    expect((await verify('c1')).status).toBe(200);
  });

  test('a rule planted on it by another company never answers', async () => {
    mockRows.telegramAutoReplyRule = [{ ...mockRows.telegramAutoReplyRule[0], userbotConfigId: 'telegramConfig-c2' }];
    await userbots.setupAutoReply('telegramConfig-c2', 'c2');
    const [onMessage] = clients.c2.addEventHandler.mock.calls[0];
    await onMessage({ message: { id: 1, message: 'hello', peerId: 'p' } });
    expect(clients.c2.sendMessage).not.toHaveBeenCalled();
  });
});
