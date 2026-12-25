/** Who may start, pause or re-budget a campaign. */
jest.mock('../../controller/facebookAdsAiController', () => {
  const answer = (_req, res) => res.json({ success: true });
  return new Proxy({}, { get: () => answer });
});
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    facebookCampaign: {
      findMany: async ({ where }) => (where.OR[0].id.in.includes('on_hidden_account')
        ? [{ facebookAdAccount: { settings: '{"hidden":true}' } }]
        : []),
    },
  }),
}));

const express = require('express');
const request = require('supertest');
const verifyToken = require('../../utils/verifyToken');

let user;
verifyToken.authenticateToken = (req, _res, next) => { req.user = user; next(); };
const app = express().use(express.json()).use(require('../../routes/facebookAdsRoutes'));

describe.each(['status', 'budget'])('POST /ai/campaigns/:id/%s', (action) => {
  it.each([
    ['OWNER', [], 200],
    ['MANAGER', [], 200],
    ['COMPANY_ADMIN', [], 200],
    ['AI_SERVICE', [], 200],
    ['MARKETER', ['marketing.campaigns'], 200],
    ['AGENT', ['orders.view'], 403],
    ['CUSTOMER', [], 403],
  ])('%s with %j gets %i', async (role, userPermissions, expected) => {
    user = { companyId: 'company_a', role, userPermissions };
    const res = await request(app).post(`/ai/campaigns/1/${action}`).send({});
    expect(res.status).toBe(expected);
  });

  it('refuses a campaign on an ad account the company hid, even to its owner', async () => {
    user = { companyId: 'company_a', role: 'OWNER', userPermissions: [] };
    const res = await request(app).post(`/ai/campaigns/on_hidden_account/${action}`).send({});
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('AD_ACCOUNT_HIDDEN');
  });
});
