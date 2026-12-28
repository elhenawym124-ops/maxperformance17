// A user of one company names another company's id. Real token and company checks; only the database and the bots are mocked.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-telegram-settings-0123456789';

const fs = require('fs');
const path = require('path');
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

let mockBots;
const mockPrisma = {
  user: { findUnique: jest.fn(async () => ({ id: 'u1', email: 'u1@x.test', isActive: true, role: 'OWNER', companyId: 'c1' })) },
  userCompany: {
    findUnique: jest.fn(async ({ where: { userId_companyId: { companyId } } }) => (
      companyId === 'c1' ? { role: 'OWNER', isActive: true, roleId: 'r1', roleRef: { key: 'OWNER', permissions: [] } } : null
    )),
    findFirst: jest.fn(async ({ where }) => (where.companyId === 'c1' ? { role: 'OWNER', isActive: true, companyId: 'c1' } : null)),
    findMany: jest.fn(async () => [{ role: 'OWNER', isActive: true, companyId: 'c1' }]),
    count: jest.fn(async () => 1),
  },
  company: { findUnique: jest.fn(async ({ where }) => ({ id: where.id, isActive: true })) },
  telegramConfig: {
    findMany: jest.fn(async ({ where }) => mockBots.filter((bot) => bot.companyId === where.companyId)),
    findUnique: jest.fn(async ({ where }) => mockBots.find((bot) => bot.id === where.id) || null),
    findFirst: jest.fn(async ({ where }) => mockBots.find((bot) => bot.id === where.id && bot.companyId === where.companyId) || null),
    create: jest.fn(async ({ data }) => { const bot = { id: 'new', ...data }; mockBots.push(bot); return bot; }),
    update: jest.fn(async ({ where, data }) => Object.assign(mockBots.find((bot) => bot.id === where.id), data)),
    delete: jest.fn(async ({ where }) => { mockBots = mockBots.filter((bot) => bot.id !== where.id); }),
  },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (fn) => fn(),
  safeQuery: (fn) => fn(),
}));
jest.mock('../../services/TelegramBotService', () => ({ bots: new Map(), startBot: jest.fn(), stopBot: jest.fn() }));
jest.mock('../../services/TelegramUserbotService', () => ({}));

const { getJwtSecret } = require('../../utils/jwtSecret');
const botService = require('../../services/TelegramBotService');

const PATH = '/api/v1/telegram/settings';
const app = express();
app.use(express.json());
app.use('/api/v1/telegram', require('../../routes/telegramRoutes'));

const auth = `Bearer ${jwt.sign({ userId: 'u1', email: 'u1@x.test', role: 'OWNER', companyId: 'c1' }, getJwtSecret())}`;
const post = (action, body) => request(app).post(`${PATH}${action}`).set('Authorization', auth).send(body);
const status = (companyId) => request(app).get(`${PATH}/status/${companyId}`).set('Authorization', auth);

beforeEach(() => {
  jest.clearAllMocks();
  ['log', 'warn', 'error', 'debug'].forEach((method) => jest.spyOn(console, method).mockImplementation(() => {}));
  mockBots = [
    { id: 'b1', companyId: 'c1', type: 'BOT', label: 'Ours', botToken: 't1', isActive: true },
    { id: 'b2', companyId: 'c2', type: 'BOT', label: 'Theirs', botToken: 't2', isActive: true },
  ];
});

test("cannot list another company's bots", async () => {
  const res = await status('c2');
  expect(res.status).toBe(403);
  expect(res.text).not.toContain('Theirs');
  expect((await status('c1')).body.bots.map((bot) => bot.id)).toEqual(['b1']);
});

test('cannot add a bot to another company', async () => {
  await post('/connect', { companyId: 'c2', botToken: 'mine' });
  expect(mockBots.filter((bot) => bot.companyId === 'c2').map((bot) => bot.id)).toEqual(['b2']);
  expect(botService.startBot).not.toHaveBeenCalledWith(expect.anything(), 'c2', expect.anything());
  expect((await post('/connect', { companyId: 'c1', botToken: 'mine' })).status).toBe(200);
  expect(botService.startBot).toHaveBeenCalledWith('new', 'c1', 'mine');
});

test.each([['c2'], [undefined]])("cannot remove another company's bot (companyId: %s)", async (companyId) => {
  const res = await post('/disconnect', { id: 'b2', companyId });
  expect([403, 404]).toContain(res.status);
  expect(mockBots.find((bot) => bot.id === 'b2')).toMatchObject({ isActive: true });
  expect(botService.stopBot).not.toHaveBeenCalled();
  expect((await post('/disconnect', { id: 'b1', companyId: 'c1' })).status).toBe(200);
});

test('the old /telegram-settings API, which took the company from the request, stays removed', () => {
  expect(fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8')).not.toContain('/api/v1/telegram-settings');
});
