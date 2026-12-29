const assert = require('assert');
const fs = require('fs');
const path = require('path');

describe('SuperAdmin Platform Escalations & Approval Wiring', () => {
  it('wires platform escalation routes in superAdminRoutes.js', () => {
    const routesSrc = fs.readFileSync(
      path.join(__dirname, '..', 'routes', 'superAdminRoutes.js'),
      'utf8'
    );
    assert(routesSrc.includes("'/ai/platform-escalations'"));
    assert(routesSrc.includes("'/ai/platform-escalations/:id/triage'"));
    assert(routesSrc.includes("'/ai/platform-escalations/:id'"));
  });

  it('guards report_platform_request as a sensitive approval tool in agentApprovalRoutes.js', () => {
    const approvalSrc = fs.readFileSync(
      path.join(__dirname, '..', 'routes', 'agentApprovalRoutes.js'),
      'utf8'
    );
    assert(approvalSrc.includes("'report_platform_request'"));
    assert(approvalSrc.includes('report_platform_request:'));
  });

  it('exposes listPlatformEscalations, getPlatformEscalation, triagePlatformEscalation, decidePlatformEscalation, streamPlatformEscalations in aiServiceAdminClient.js', () => {
    const client = require('../services/aiServiceAdminClient');
    assert.strictEqual(typeof client.listPlatformEscalations, 'function');
    assert.strictEqual(typeof client.getPlatformEscalation, 'function');
    assert.strictEqual(typeof client.triagePlatformEscalation, 'function');
    assert.strictEqual(typeof client.decidePlatformEscalation, 'function');
    assert.strictEqual(typeof client.streamPlatformEscalations, 'function');
  });

  it('includes scoped platform-escalations options in External API types.ts', () => {
    const typesSrc = fs.readFileSync(
      path.join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'super-admin', 'external-api', 'types.ts'),
      'utf8'
    );
    assert(typesSrc.includes("'admin:platform-escalations:read'"));
    assert(typesSrc.includes("'admin:platform-escalations:write'"));
  });

  it('registers external platform-escalation routes (including /stream before /:id) before /:domain and exports admin scopes', () => {
    const adminApiSrc = fs.readFileSync(
      path.join(__dirname, '..', 'routes', 'superAdminApiRoutes.js'),
      'utf8'
    );
    const escIdx = adminApiSrc.indexOf("'/platform-escalations'");
    const streamIdx = adminApiSrc.indexOf("'/platform-escalations/stream'");
    const idIdx = adminApiSrc.indexOf("'/platform-escalations/:id'");
    const domainIdx = adminApiSrc.indexOf("'/:domain'");
    assert(escIdx !== -1 && streamIdx !== -1 && idIdx !== -1 && domainIdx !== -1);
    assert(escIdx < streamIdx && streamIdx < idIdx && idIdx < domainIdx);
    assert(adminApiSrc.includes("'/platform-escalations/:id/triage'"));

    const { ADMIN_API_READ_SCOPES, ADMIN_API_WRITE_SCOPES } = require('../services/taskIntegrationService');
    assert(ADMIN_API_READ_SCOPES.includes('admin:platform-escalations:read'));
    assert(ADMIN_API_WRITE_SCOPES.includes('admin:platform-escalations:write'));
  });

  it('streamEscalations proxies SSE headers and chunks and handles upstream failure', async () => {
    const EventEmitter = require('events');
    const aiClient = require('../services/aiServiceAdminClient');
    const controller = require('../controller/superAdminPlatformEscalationsController');

    const chunks = [
      Buffer.from('event: ready\ndata: {"ok":true}\n\n'),
      Buffer.from('event: escalation\ndata: {"id":"esc_sse01","status":"submitted"}\n\n'),
    ];
    let idx = 0;
    const spy = jest.spyOn(aiClient, 'streamPlatformEscalations').mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: {
        getReader: () => ({
          read: async () => (idx < chunks.length ? { done: false, value: chunks[idx++] } : { done: true }),
          cancel: async () => {},
        }),
      },
    });

    const req = new EventEmitter();
    req.setTimeout = jest.fn();
    const headers = {};
    const written = [];
    const res = {
      headersSent: false,
      writableEnded: false,
      setTimeout: jest.fn(),
      setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
      flushHeaders: jest.fn(() => { res.headersSent = true; }),
      write: (buf) => { written.push(buf.toString('utf8')); },
      end: jest.fn(() => { res.writableEnded = true; }),
      status: jest.fn(function (c) { this.statusCode = c; return this; }),
      json: jest.fn(function (b) { this.body = b; return this; }),
    };

    await controller.streamEscalations(req, res);
    assert.strictEqual(headers['content-type'], 'text/event-stream; charset=utf-8');
    assert.strictEqual(headers['x-accel-buffering'], 'no');
    assert.strictEqual(written.length, 2);
    assert(written[1].includes('esc_sse01'));
    assert.strictEqual(res.writableEnded, true);
    assert.strictEqual(spy.mock.calls.length, 1);

    // Upstream 503 returns clean JSON error before headers sent
    spy.mockResolvedValueOnce({
      ok: false,
      status: 503,
      body: null,
      text: async () => 'service unavailable',
    });
    const req2 = new EventEmitter();
    const res2 = {
      headersSent: false,
      writableEnded: false,
      statusCode: 200,
      body: null,
      status: function (c) { this.statusCode = c; return this; },
      json: function (b) { this.body = b; this.writableEnded = true; return this; },
      end: jest.fn(() => { res2.writableEnded = true; }),
    };
    await controller.streamEscalations(req2, res2);
    assert.strictEqual(res2.statusCode, 503);
    assert.strictEqual(res2.body.success, false);

    spy.mockRestore();
  });

  it('requireSuperAdminExternalScope rejects merchant wildcard keys and allows active SUPER_ADMIN keys', async () => {
    const sharedDb = require('../services/sharedDatabase');
    const findUnique = jest.fn();
    jest.spyOn(sharedDb, 'getSharedPrismaClient').mockReturnValue({ user: { findUnique } });

    const { requireSuperAdminExternalScope } = require('../middleware/externalApiAuth');
    const guard = requireSuperAdminExternalScope('admin:platform-escalations:read');

    const makeRes = () => {
      const res = { statusCode: 200, body: null };
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (payload) => { res.body = payload; return res; };
      return res;
    };

    // 1. Merchant key with wildcard '*' must be blocked
    findUnique.mockResolvedValueOnce({ id: 'u_merch', email: 'm@store.com', role: 'COMPANY_ADMIN', isActive: true });
    const reqMerch = { externalApi: { credentialId: 'c1', companyId: 'comp_1', actingUserId: 'u_merch', scopes: ['*'] } };
    const resMerch = makeRes();
    const nextMerch = jest.fn();
    await guard(reqMerch, resMerch, nextMerch);
    assert.strictEqual(resMerch.statusCode, 403);
    assert.strictEqual(nextMerch.mock.calls.length, 0);

    // 2. Super Admin key missing required scope must be blocked
    const reqNoScope = { externalApi: { credentialId: 'c2', companyId: null, actingUserId: 'u_sa', scopes: ['admin:orders:read'] } };
    const resNoScope = makeRes();
    const nextNoScope = jest.fn();
    await guard(reqNoScope, resNoScope, nextNoScope);
    assert.strictEqual(resNoScope.statusCode, 403);
    assert.strictEqual(nextNoScope.mock.calls.length, 0);

    // 3. Active SUPER_ADMIN key with scope passes and populates req.user
    findUnique.mockResolvedValueOnce({ id: 'u_sa', email: 'admin@mokhtarelhenawy.com', role: 'SUPER_ADMIN', isActive: true });
    const reqOk = { externalApi: { credentialId: 'c3', companyId: null, createdByUserId: 'u_sa', scopes: ['admin:platform-escalations:read'] } };
    const resOk = makeRes();
    const nextOk = jest.fn();
    await guard(reqOk, resOk, nextOk);
    assert.strictEqual(nextOk.mock.calls.length, 1);
    assert.strictEqual(reqOk.user.role, 'SUPER_ADMIN');
    assert.strictEqual(reqOk.user.email, 'admin@mokhtarelhenawy.com');

    jest.restoreAllMocks();
  });
});
