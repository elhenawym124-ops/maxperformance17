/** The super admin acts on the company chosen on screen; everyone else stays in their own. */
const request = require('supertest');
const express = require('express');

let mockUser;
const mockClient = { getAgentPause: jest.fn(), getTeamMap: jest.fn(), updateToolMeta: jest.fn() };

jest.mock('../../services/aiServiceAdminClient', () => mockClient);
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({}),
  getSharedPrismaClientAsync: async () => ({}),
}));
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => { req.user = mockUser; next(); },
}));

const SUPER = { id: 's', role: 'SUPER_ADMIN', companyId: 'own' };
const OWNER = { id: 'o', role: 'OWNER', companyId: 'own' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = mockUser; next(); });
app.use('/manager', require('../../routes/agentManagerRoutes'));
app.use('/agent', require('../../routes/agentControlRoutes'));

beforeEach(() => {
  jest.clearAllMocks();
  mockClient.getAgentPause.mockResolvedValue({ paused: false });
  mockClient.getTeamMap.mockResolvedValue({ agents: [] });
});

test.each([
  ['super admin with a choice', SUPER, '?companyId=other', 'other'],
  ['super admin without one', SUPER, '', 'own'],
  ['owner asking for another company', OWNER, '?companyId=other', 'own'],
])('%s', async (_who, user, query, expected) => {
  mockUser = user;
  await request(app).get(`/manager/pause${query}`).expect(200);
  await request(app).get(`/agent/team-map${query}`).expect(200);
  expect(mockClient.getAgentPause.mock.calls[0][0]).toBe(expected);
  expect(mockClient.getTeamMap.mock.calls[0][0]).toBe(expected);
});

test('an empty description goes through: it returns the tool to its own words', async () => {
  mockUser = SUPER;
  mockClient.updateToolMeta.mockResolvedValue({ success: true, description: 'own words', description_overridden: false });
  const res = await request(app).put('/agent/tools/web_search').send({ description: '' }).expect(200);
  expect(mockClient.updateToolMeta).toHaveBeenCalledWith('web_search', { description: '' });
  expect(res.body.description).toBe('own words');
  await request(app).put('/agent/tools/web_search').send({}).expect(422);
});
