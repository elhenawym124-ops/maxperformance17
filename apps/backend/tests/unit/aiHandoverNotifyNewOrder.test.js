const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function loadRouteWithMocks({ prismaMock, alertNewOrderMock }) {
  const originalLoad = Module._load;
  const routePath = require.resolve('../../routes/aiHandoverRoutes');
  delete require.cache[routePath];

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === '../utils/verifyToken') {
      return {
        authenticateToken: (req, _res, next) => next(),
      };
    }
    if (request === '../services/sharedDatabase') {
      return {
        getSharedPrismaClient: () => prismaMock,
      };
    }
    if (request === '../services/orderStatusAlertService') {
      return {
        alertNewOrder: alertNewOrderMock,
      };
    }
    return originalLoad.apply(this, arguments);
  };

  try {
    return require(routePath);
  } finally {
    Module._load = originalLoad;
  }
}

function getHandler(router, method, path) {
  const layer = router.stack.find(
    (l) => l.route && l.route.path === path && l.route.methods[method]
  );
  assert.ok(layer, `route ${method.toUpperCase()} ${path} must exist`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test('POST /notify-new-order dispatches alertNewOrder for AI_SERVICE scoped by companyId', async () => {
  const alertCalls = [];
  const fakeOrder = {
    id: 'ord_130',
    orderNumber: '130',
    companyId: 'comp_1',
    status: 'PENDING',
    orderItems: [{ productName: 'حجر الخفاف', quantity: 3 }],
  };
  const prismaMock = {
    order: {
      findFirst: async ({ where }) => {
        if (where.companyId === 'comp_1' && where.orderNumber === '130') return fakeOrder;
        return null;
      },
    },
  };
  const router = loadRouteWithMocks({
    prismaMock,
    alertNewOrderMock: async (args) => {
      alertCalls.push(args);
      return { skipped: false, sent: true };
    },
  });
  const handler = getHandler(router, 'post', '/notify-new-order');

  const req = {
    user: { role: 'AI_SERVICE', companyId: 'comp_1' },
    headers: {},
    body: { companyId: 'comp_1', orderNumber: '130', source: 'conversation' },
  };
  const res = makeRes();
  await handler(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(alertCalls.length, 1);
  assert.equal(alertCalls[0].companyId, 'comp_1');
  assert.equal(alertCalls[0].orderId, 'ord_130');
  assert.equal(alertCalls[0].source, 'conversation');
});

test('POST /notify-new-order rejects missing orderNumber with 400 and unknown order with 404', async () => {
  const prismaMock = { order: { findFirst: async () => null } };
  const router = loadRouteWithMocks({
    prismaMock,
    alertNewOrderMock: async () => {
      throw new Error('should not be called');
    },
  });
  const handler = getHandler(router, 'post', '/notify-new-order');

  const res400 = makeRes();
  await handler({ user: { role: 'AI_SERVICE', companyId: 'comp_1' }, headers: {}, body: {} }, res400);
  assert.equal(res400.statusCode, 400);

  const res403 = makeRes();
  await handler(
    { user: { role: 'AGENT', companyId: 'comp_1' }, headers: {}, body: { orderNumber: '130' } },
    res403
  );
  assert.equal(res403.statusCode, 403);

  const res404 = makeRes();
  await handler(
    { user: { role: 'AI_SERVICE', companyId: 'comp_1' }, headers: {}, body: { orderNumber: '999' } },
    res404
  );
  assert.equal(res404.statusCode, 404);
});
