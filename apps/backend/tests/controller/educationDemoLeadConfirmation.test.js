const test = require('node:test');
const assert = require('node:assert');

const fs = require('fs');
const path = require('path');
const distributionService = require('../../services/educationDemoLeadDistributionService');
const permissionService = require('../../services/permissionService');
const controller = require('../../controller/educationDemoLeadConfirmationController');

function mockRes() {
  const state = { statusCode: 200, body: null };
  return {
    status(code) { state.statusCode = code; return this; },
    json(payload) { state.body = payload; return this; },
    get state() { return state; },
  };
}

function withServiceStubs(t, stubs = {}) {
  const originals = {};
  const calls = {};
  const names = [
    'getConfirmationQueue', 'getWorkload', 'getConfirmationStats', 'getLeadHistory',
    'logLeadCall', 'confirmLead', 'cancelLead', 'bulkAssignLeads', 'rebalanceAgentLeads',
    'simulateDistribution',
  ];
  for (const name of names) {
    originals[name] = distributionService[name];
    calls[name] = [];
    distributionService[name] = async (...args) => {
      calls[name].push(args);
      if (stubs[name]) return stubs[name](...args);
      return { ok: true, name };
    };
  }
  t.after(() => {
    for (const name of names) distributionService[name] = originals[name];
  });
  return calls;
}

function employeeReq(overrides = {}) {
  return {
    user: {
      id: 'emp1', companyId: 'cmp1', role: 'AGENT',
      firstName: 'موظف', lastName: 'عادي',
      userPermissions: ['education.view'],
    },
    query: {},
    body: {},
    params: {},
    ...overrides,
  };
}

function supervisorReq(overrides = {}) {
  return {
    user: {
      id: 'sup1', companyId: 'cmp1', role: 'MANAGER',
      firstName: 'مشرف', lastName: 'عام',
      userPermissions: ['education.view', 'education.demoday.manage'],
    },
    query: {},
    body: {},
    params: {},
    ...overrides,
  };
}

test('confirmation controller — employee queue is forced to me, supervisor can filter freely', async (t) => {
  const calls = withServiceStubs(t);

  const empRes = mockRes();
  await controller.getConfirmationQueue(
    employeeReq({ query: { assignedTo: 'someone_else', bucket: 'ALL', page: '2' } }),
    empRes
  );
  assert.strictEqual(empRes.state.statusCode, 200);
  const empArgs = calls.getConfirmationQueue[0][0];
  assert.strictEqual(empArgs.companyId, 'cmp1');
  assert.strictEqual(empArgs.assignedTo, 'me', 'employee assignedTo forced to me');
  assert.strictEqual(empArgs.isSupervisor, false);
  assert.strictEqual(empArgs.actor.id, 'emp1');
  assert.strictEqual(empArgs.actor.isSupervisor, false);

  const supRes = mockRes();
  await controller.getConfirmationQueue(
    supervisorReq({ query: { assignedTo: 'emp2', bucket: 'CALLBACK_DUE' } }),
    supRes
  );
  assert.strictEqual(supRes.state.statusCode, 200);
  const supArgs = calls.getConfirmationQueue[1][0];
  assert.strictEqual(supArgs.assignedTo, 'emp2');
  assert.strictEqual(supArgs.isSupervisor, true);
});

test('confirmation controller — permissions loaded like requireDbPermission and special roles', async (t) => {
  const calls = withServiceStubs(t);
  const originalGetUserPermissions = permissionService.getUserPermissions;
  const permissionCalls = [];
  permissionService.getUserPermissions = async (userId, companyId) => {
    permissionCalls.push({ userId, companyId });
    return ['education.view', 'education.demoday.manage'];
  };
  t.after(() => { permissionService.getUserPermissions = originalGetUserPermissions; });

  const req = supervisorReq();
  delete req.user.userPermissions;
  const res = mockRes();
  await controller.getConfirmationStats(req, res);
  assert.strictEqual(res.state.statusCode, 200);
  assert.deepStrictEqual(permissionCalls, [{ userId: 'sup1', companyId: 'cmp1' }]);
  assert.deepStrictEqual(req.user.userPermissions, ['education.view', 'education.demoday.manage']);
  assert.strictEqual(calls.getConfirmationStats.length, 1);

  // OWNER and SUPER_ADMIN and AI_SERVICE are supervisors without permission lookup
  for (const role of ['OWNER', 'SUPER_ADMIN', 'AI_SERVICE']) {
    const specialReq = { user: { id: 'u_special', companyId: 'cmp1', role }, query: {} };
    const r = mockRes();
    await controller.getConfirmationWorkload(specialReq, r);
    assert.strictEqual(r.state.statusCode, 200, role);
  }
  const serviceReq = { user: { id: 'ai-service', companyId: 'cmp1', role: 'USER', service: true }, query: {} };
  const serviceRes = mockRes();
  await controller.getConfirmationWorkload(serviceReq, serviceRes);
  assert.strictEqual(serviceRes.state.statusCode, 200);
});

test('confirmation controller — supervisor-only endpoints reject normal employee with 403', async (t) => {
  const calls = withServiceStubs(t);
  const endpoints = [
    ['getWorkload', () => controller.getConfirmationWorkload(employeeReq(), mockRes())],
    ['getConfirmationStats', () => controller.getConfirmationStats(employeeReq(), mockRes())],
    ['bulkAssignLeads', () => controller.bulkAssignLeads(employeeReq({ body: { items: [] } }), mockRes())],
    ['rebalanceAgentLeads', () => controller.rebalanceAgentLeads(employeeReq({ body: { fromUserId: 'x' } }), mockRes())],
    ['simulateDistribution', () => controller.simulateDistribution(employeeReq({ body: { lead: {} } }), mockRes())],
  ];
  for (const [name, call] of endpoints) {
    const res = mockRes();
    const promise = name === 'getWorkload'
      ? controller.getConfirmationWorkload(employeeReq(), res)
      : name === 'getConfirmationStats'
        ? controller.getConfirmationStats(employeeReq(), res)
        : name === 'bulkAssignLeads'
          ? controller.bulkAssignLeads(employeeReq({ body: { items: [] } }), res)
          : name === 'rebalanceAgentLeads'
            ? controller.rebalanceAgentLeads(employeeReq({ body: { fromUserId: 'x' } }), res)
            : controller.simulateDistribution(employeeReq({ body: { lead: {} } }), res);
    await promise;
    assert.strictEqual(res.state.statusCode, 403, name);
    assert.strictEqual(calls[name].length, 0, `${name} service must not be called`);
    void call;
  }
});

test('confirmation controller — call cycle passes actor and maps errors (404/429/400)', async (t) => {
  const error = (status, message, code, extra = {}) => {
    const err = new Error(message);
    err.status = status;
    if (code) err.code = code;
    Object.assign(err, extra);
    return err;
  };
  const calls = withServiceStubs(t, {
    logLeadCall: () => { throw error(429, 'too soon', 'CALL_INTERVAL', { nextAllowedAt: new Date('2026-01-01T00:30:00Z') }); },
    confirmLead: () => { throw error(404, 'not found', 'NOT_FOUND'); },
    cancelLead: async (...args) => ({ success: true, id: args[0].id, status: 'CANCELLED' }),
  });
  const empReq = employeeReq({ body: { kind: 'DEMO_REQUEST', id: 'r1', result: 'unreached' } });
  const callRes = mockRes();
  await controller.logLeadCall(empReq, callRes);
  assert.strictEqual(callRes.state.statusCode, 429);
  assert.strictEqual(callRes.state.body.success, false);
  assert.strictEqual(callRes.state.body.code, 'CALL_INTERVAL');
  assert.strictEqual(callRes.state.body.nextAllowedAt, '2026-01-01T00:30:00.000Z');
  const logArgs = calls.logLeadCall[0][0];
  assert.strictEqual(logArgs.companyId, 'cmp1');
  assert.strictEqual(logArgs.actor.id, 'emp1');
  assert.strictEqual(logArgs.actor.isSupervisor, false);

  const confirmRes = mockRes();
  await controller.confirmLead(employeeReq({ body: { kind: 'DEMO_REQUEST', id: 'colleague_lead' } }), confirmRes);
  assert.strictEqual(confirmRes.state.statusCode, 404);
  assert.strictEqual(confirmRes.state.body.success, false);

  const cancelRes = mockRes();
  await controller.cancelLead(employeeReq({ body: { kind: 'DEMO_REQUEST', id: 'r1', reason: 'no' } }), cancelRes);
  assert.strictEqual(cancelRes.state.statusCode, 200);
  assert.strictEqual(cancelRes.state.body.success, true);
});

test('confirmation controller — bad distribution input returns 400 not 500', async (t) => {
  withServiceStubs(t, {
    bulkAssignLeads: async (...args) => {
      if (args[2] === 'bad_limit') {
        const err = new Error('limit');
        err.code = 'BULK_ASSIGN_LIMIT';
        throw err;
      }
      return { assignedCount: 0, reason: 'invalid_assignee' };
    },
  });
  const sup = () => supervisorReq({ body: {} });

  const missingItems = mockRes();
  await controller.bulkAssignLeads(supervisorReq({ body: { targetUserId: 'u1' } }), missingItems);
  assert.strictEqual(missingItems.state.statusCode, 400);

  const tooMany = mockRes();
  await controller.bulkAssignLeads(supervisorReq({ body: { items: new Array(101).fill({ kind: 'DEMO_REQUEST', id: 'r1' }), targetUserId: 'bad_limit' } }), tooMany);
  assert.strictEqual(tooMany.state.statusCode, 400);

  const invalidAssignee = mockRes();
  await controller.bulkAssignLeads(supervisorReq({ body: { items: [{ kind: 'DEMO_REQUEST', id: 'r1' }], targetUserId: 'nope' } }), invalidAssignee);
  assert.strictEqual(invalidAssignee.state.statusCode, 400);

  const noFrom = mockRes();
  await controller.rebalanceAgentLeads(supervisorReq({ body: {} }), noFrom);
  assert.strictEqual(noFrom.state.statusCode, 400);

  const badSim = mockRes();
  await controller.simulateDistribution(supervisorReq({ body: { lead: [] } }), badSim);
  assert.strictEqual(badSim.state.statusCode, 400);

  const leadHistory = mockRes();
  await controller.getLeadHistory(employeeReq({ params: { kind: 'DEMO_REQUEST', id: 'r1' } }), leadHistory);
  assert.strictEqual(leadHistory.state.statusCode, 200);
});

test('confirmation routes — registered before /:id with expected permissions', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../routes/educationDemoDayRoutes.js'), 'utf8');
  const expected = [
    ['get', '/confirmation/queue', "requireDbPermission(['education.view', 'education.demoday.manage'])", 'getConfirmationQueue'],
    ['get', '/confirmation/workload', "requireDbPermission('education.demoday.manage')", 'getConfirmationWorkload'],
    ['get', '/confirmation/stats', "requireDbPermission('education.demoday.manage')", 'getConfirmationStats'],
    ['get', '/confirmation/calls/:kind/:id', "requireDbPermission(['education.view', 'education.demoday.manage'])", 'getLeadHistory'],
    ['post', '/confirmation/log-call', "requireDbPermission(['education.view', 'education.demoday.manage'])", 'logLeadCall'],
    ['post', '/confirmation/confirm', "requireDbPermission(['education.view', 'education.demoday.manage'])", 'confirmLead'],
    ['post', '/confirmation/cancel', "requireDbPermission(['education.view', 'education.demoday.manage'])", 'cancelLead'],
    ['post', '/lead-distribution/bulk-assign', "requireDbPermission('education.demoday.manage')", 'bulkAssignLeads'],
    ['post', '/lead-distribution/rebalance', "requireDbPermission('education.demoday.manage')", 'rebalanceAgentLeads'],
    ['post', '/lead-distribution/simulate', "requireDbPermission('education.demoday.manage')", 'simulateDistribution'],
  ];
  const idIndex = source.indexOf("router.get('/:id'");
  assert.ok(idIndex > 0, '/:id route exists');
  for (const [method, routePath, permission, handler] of expected) {
    const needle = `router.${method}('${routePath}', ${permission}, confirmationController.${handler})`;
    const idx = source.indexOf(needle);
    assert.ok(idx >= 0, `${method.toUpperCase()} ${routePath} registered with correct permission`);
    assert.ok(idIndex === -1 || idx < idIndex, `${routePath} is before /:id`);
  }
});
