const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');

// ── Module stubs (must be registered before the route is required) ──────────
const verifyPath = require.resolve('../../utils/verifyToken');
const dbPath = require.resolve('../../services/sharedDatabase');

require.cache[verifyPath] = {
  id: verifyPath,
  filename: verifyPath,
  loaded: true,
  exports: {
    authenticateToken: (req, _res, next) => {
      req.user = { id: 'owner-1', companyId: 'comp-1', role: 'OWNER', permissions: [] };
      next();
    },
  },
};

const companySettings = { statusAlerts: { enabled: true }, keepMe: 'yes' };
const companyRow = { settings: JSON.stringify(companySettings) };

const prisma = {
  company: {
    findUnique: async () => ({ settings: JSON.stringify(companySettings) }),
    update: async ({ data }) => {
      companySettings.handover = JSON.parse(data.settings).handover;
      return { id: 'comp-1' };
    },
  },
  userCompany: { findMany: async () => [] },
  user: { findMany: async () => [], findUnique: async () => null },
  whatsAppSession: { findFirst: async () => null },
  telegramConfig: { findMany: async () => [] },
  $transaction: async (fn) => fn(prisma),
};

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { getSharedPrismaClient: () => prisma },
};

const router = require('../../routes/aiHandoverRoutes');
const app = express();
app.use(express.json());
app.use('/api/v1/ai-handover', router);

test('GET /settings returns defaults + channel status', async () => {
  const res = await request(app).get('/api/v1/ai-handover/settings').expect(200);
  assert.equal(res.body.success, true);
  assert.deepEqual(res.body.data.knowledge.recipients.roles, ['OWNER', 'COMPANY_ADMIN', 'MANAGER']);
  assert.equal(res.body.data.channels.whatsapp, true);
  assert.equal(res.body.meta.channels.whatsapp.connected, false);
  assert.equal(res.body.meta.channels.telegram.connected, false);
  assert.ok(Array.isArray(res.body.meta.teamUsers));
});

test('PUT /settings rejects a malformed phone', async () => {
  const res = await request(app)
    .put('/api/v1/ai-handover/settings')
    .send({ knowledge: { recipients: { phones: ['abc'] } } })
    .expect(400);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /رقم واتساب/);
});

test('PUT /settings persists normalized values and keeps unrelated company settings', async () => {
  const res = await request(app)
    .put('/api/v1/ai-handover/settings')
    .send({
      slaMinutes: 15,
      channels: { inApp: true, whatsapp: true, telegram: true },
      knowledge: { recipients: { roles: ['owner'], phones: ['+20 101 234 5678'], telegramChatIds: ['42'] } },
      escalation: { recipients: { roles: ['MANAGER'], userIds: ['u9'] } },
    })
    .expect(200);

  assert.equal(res.body.success, true);
  assert.equal(res.body.data.slaMinutes, 15);
  assert.deepEqual(res.body.data.knowledge.recipients.phones, ['201012345678']);
  assert.deepEqual(res.body.data.knowledge.recipients.roles, ['OWNER']);
  assert.equal(companySettings.keepMe, 'yes');
  assert.ok(companySettings.handover);
});

test('POST /test reports no delivery when no recipient/channel resolves', async () => {
  const res = await request(app).post('/api/v1/ai-handover/test').send({}).expect(200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.ok, false);
  assert.equal(res.body.data.results.inApp, 0);
  // No phone resolved and no connected session → WhatsApp dispatch is skipped.
  assert.equal(res.body.data.results.whatsapp, undefined);
});

test('POST /notify-question validates its inputs', async () => {
  const res = await request(app).post('/api/v1/ai-handover/notify-question').send({}).expect(400);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /questionId/);
});
