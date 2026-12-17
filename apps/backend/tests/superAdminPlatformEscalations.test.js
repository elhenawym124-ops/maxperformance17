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

  it('exposes listPlatformEscalations, getPlatformEscalation, triagePlatformEscalation, decidePlatformEscalation in aiServiceAdminClient.js', () => {
    const client = require('../services/aiServiceAdminClient');
    assert.strictEqual(typeof client.listPlatformEscalations, 'function');
    assert.strictEqual(typeof client.getPlatformEscalation, 'function');
    assert.strictEqual(typeof client.triagePlatformEscalation, 'function');
    assert.strictEqual(typeof client.decidePlatformEscalation, 'function');
  });

  it('includes scoped platform-escalations options in External API types.ts', () => {
    const typesSrc = fs.readFileSync(
      path.join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'super-admin', 'external-api', 'types.ts'),
      'utf8'
    );
    assert(typesSrc.includes("'admin:platform-escalations:read'"));
    assert(typesSrc.includes("'admin:platform-escalations:write'"));
  });

  it('registers external platform-escalation routes before /:domain and exports admin scopes', () => {
    const adminApiSrc = fs.readFileSync(
      path.join(__dirname, '..', 'routes', 'superAdminApiRoutes.js'),
      'utf8'
    );
    const escIdx = adminApiSrc.indexOf("'/platform-escalations'");
    const domainIdx = adminApiSrc.indexOf("'/:domain'");
    assert(escIdx !== -1 && domainIdx !== -1 && escIdx < domainIdx);
    assert(adminApiSrc.includes("'/platform-escalations/:id'"));
    assert(adminApiSrc.includes("'/platform-escalations/:id/triage'"));

    const { ADMIN_API_READ_SCOPES, ADMIN_API_WRITE_SCOPES } = require('../services/taskIntegrationService');
    assert(ADMIN_API_READ_SCOPES.includes('admin:platform-escalations:read'));
    assert(ADMIN_API_WRITE_SCOPES.includes('admin:platform-escalations:write'));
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
