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

  it('exposes listPlatformEscalations, triagePlatformEscalation, decidePlatformEscalation in aiServiceAdminClient.js', () => {
    const client = require('../services/aiServiceAdminClient');
    assert.strictEqual(typeof client.listPlatformEscalations, 'function');
    assert.strictEqual(typeof client.triagePlatformEscalation, 'function');
    assert.strictEqual(typeof client.decidePlatformEscalation, 'function');
  });
});
