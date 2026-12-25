/**
 * Money and access rules of the shipping company app: client statements, courier cash,
 * payroll, wallet ledger, and who may touch any of them.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-shipping-money-and-access';

let mockDb;
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockDb,
  getSharedPrismaClientAsync: async () => mockDb,
  executeWithRetry: (fn) => fn(),
}));
jest.mock('../../services/courierNotificationService', () => ({
  notifyRunDispatched: jest.fn(),
  notifyFieldUpdate: jest.fn(),
  sendCourierNotification: jest.fn(async () => ({ success: true })),
  COURIER_NOTIFICATION_EVENTS: {},
}));

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../../utils/jwtSecret');
const settlement = require('../../services/shipping/settlementService');
const wallet = require('../../services/shipping/companyWalletService');
const courier = require('../../services/courierService');
const payroll = require('../../services/courierPayrollService');
const portal = require('../../services/courierPortalService');

const companyId = 'c1';

beforeAll(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('client statements', () => {
  const parcel = (id, status, extra = {}) => ({
    id, status, codAmount: 500, collectedAmount: 500, cost: 70, createdAt: new Date('2026-12-01'), ...extra,
  });

  function statementDb({ parcels, services = [], usedLines = [] }) {
    const db = {
      merchant: { findFirst: async () => ({ id: 'm1', name: 'M' }) },
      clientRateCard: { findMany: async () => [{ governorateCode: null, basePrice: 70, returnFee: 30 }] },
      shipment: { findMany: async ({ where }) => parcels.filter((p) => where.status.in.includes(p.status)).map((p) => ({ ...p })) },
      shipmentServiceLine: { findMany: async () => services },
      shippingSettlementLine: { findMany: async () => usedLines, deleteMany: jest.fn(async () => ({ count: 1 })) },
      shippingSettlement: { create: jest.fn(async ({ data }) => data), findMany: async () => [] },
      companyWallet: { updateMany: async () => ({ count: 1 }) },
    };
    db.$transaction = (fn) => fn({ ...db, $transaction: undefined });
    return db;
  }

  test('the issued total deducts extra services, like the preview and its own lines', async () => {
    mockDb = statementDb({ parcels: [parcel('p1', 'DELIVERED')], services: [{ shipmentId: 'p1', amount: 10 }] });
    const preview = await settlement.preview({ companyId, merchantId: 'm1' });
    const issued = await settlement.issue({ companyId, merchantId: 'm1' });
    expect([preview.summary.netPayout, issued.netPayout, issued.lines.create[0].net]).toEqual([420, 420, 420]);
  });

  test('a statement takes what was delivered or came back in its period, whenever it was created', async () => {
    const at = (day) => new Date(`2026-12-${day}T12:00:00Z`);
    mockDb = statementDb({ parcels: [
      parcel('oldDeliveredNow', 'DELIVERED', { createdAt: new Date('2026-10-05'), collectedAt: at('10') }),
      parcel('deliveredAfter', 'DELIVERED', { createdAt: at('05'), collectedAt: at('25') }),
      parcel('cameBackNow', 'RETURNED_RECEIVED', { collectedAmount: 0, updatedAt: at('28'), events: [{ toStatus: 'RETURNED_AT_COMPANY', createdAt: at('12') }, { toStatus: 'RETURNED_RECEIVED', createdAt: at('28') }] }),
      parcel('noDateButEvent', 'DELIVERED', { updatedAt: at('28'), events: [{ toStatus: 'DELIVERED', createdAt: at('14') }] }),
    ] });
    const { lines } = await settlement.preview({ companyId, merchantId: 'm1', from: '2026-12-08', to: '2026-12-15' });
    expect(lines.map((l) => l.shipmentId)).toEqual(['oldDeliveredNow', 'cameBackNow', 'noDateButEvent']);

    const open = await settlement.preview({ companyId, merchantId: 'm1' });
    expect([open.summary.periodStart, open.summary.periodEnd]).toEqual([at('10'), at('25')]);
  });

  test('cash still with the courier is flagged, and hidden from the client', async () => {
    const courierParcel = (id, settlementStatus, extra = {}) => parcel(id, 'DELIVERED', { courierId: 'k1', settlementStatus, collectedAt: new Date('2026-12-02'), ...extra });
    const parcels = [courierParcel('held', 'PENDING'), courierParcel('handedIn', 'SETTLED'), parcel('noCourier', 'DELIVERED', { settlementStatus: 'PENDING' }), courierParcel('prepaid', 'PENDING', { collectedAmount: 0 })];
    mockDb = statementDb({ parcels });
    const { lines } = await settlement.preview({ companyId, merchantId: 'm1' });
    expect(lines.filter((l) => l.cashWithCourier).map((l) => l.shipmentId)).toEqual(['held']);

    mockDb.shippingSettlement.findFirst = async () => ({ id: 's1', merchantId: 'm1', lines: parcels.map((p) => ({ shipmentId: p.id, collectedAmount: p.collectedAmount, shippingFee: 0, codFee: 0, returnFee: 0, net: p.collectedAmount, shipment: p })) });
    expect((await settlement.getById('s1', { companyId })).cashWithCourier).toBe(500);
    const forClient = await settlement.getById('s1', { companyId, merchantId: 'm1', isClient: true });
    expect(JSON.stringify(forClient)).not.toMatch(/cashWithCourier|courierId|settlementStatus/);
  });

  test('partial, prepaid and hub-returned parcels are billed; already remitted and lost ones are not', async () => {
    mockDb = statementDb({
      parcels: [
        parcel('partial', 'PARTIALLY_DELIVERED', { collectedAmount: 200 }),
        parcel('prepaid', 'DELIVERED', { codAmount: 0, collectedAmount: 0 }),
        parcel('atHub', 'RETURNED_AT_COMPANY', { collectedAmount: 0 }),
        parcel('received', 'RETURNED_RECEIVED', { collectedAmount: 0 }),
        parcel('partialThenReceived', 'RETURNED_RECEIVED', { collectedAmount: 200 }),
        parcel('remitted', 'REMITTED'),
        parcel('lost', 'RETURNED_LOST'),
      ],
    });
    const { lines } = await settlement.preview({ companyId, merchantId: 'm1' });
    expect(Object.fromEntries(lines.map((l) => [l.shipmentId, l.net]))).toEqual({
      partial: 130, prepaid: -70, atHub: -30, received: -30, partialThenReceived: 130,
    });
  });

  test('a parcel covered by a flat monthly package is not charged the rate card again', async () => {
    mockDb = statementDb({
      parcels: [
        parcel('byColumn', 'DELIVERED', { cost: 0, pricingPackageId: 'pkg' }),
        parcel('byMetadata', 'DELIVERED', { cost: 0, metadata: JSON.stringify({ pricingSource: 'PACKAGE_GOV' }) }),
        parcel('unpriced', 'DELIVERED', { cost: 0 }),
      ],
    });
    const { lines } = await settlement.preview({ companyId, merchantId: 'm1' });
    expect(lines.map((l) => l.shippingFee)).toEqual([0, 0, 70]);
  });

  test('parcels of a rejected statement can be billed again, those of a live one cannot', async () => {
    mockDb = statementDb({
      parcels: [parcel('p1', 'DELIVERED'), parcel('p2', 'DELIVERED')],
      usedLines: [
        { shipmentId: 'p1', settlement: { status: 'REJECTED' } },
        { shipmentId: 'p2', settlement: { status: 'ISSUED' } },
      ],
    });
    const issued = await settlement.issue({ companyId, merchantId: 'm1' });
    expect(issued.lines.create.map((l) => l.shipmentId)).toEqual(['p1']);
    expect(mockDb.shippingSettlementLine.deleteMany).toHaveBeenCalledWith({
      where: { shipmentId: { in: ['p1'] }, settlement: { status: 'REJECTED' } },
    });
  });

  function payDb(status, netPayout) {
    const state = { status, balance: 1000, movements: [] };
    const db = {
      shippingSettlement: {
        findFirst: async () => ({ id: 's1', status: state.status, netPayout, settlementNumber: 'SET-1', lines: [] }),
        updateMany: async ({ where, data }) => {
          if (!where.status.in.includes(state.status)) return { count: 0 };
          state.status = data.status;
          return { count: 1 };
        },
        update: async ({ data }) => data,
        findMany: async () => [],
      },
      treasuryAccount: {
        findFirst: async () => ({ id: 't1' }),
        update: async ({ data: { balance } }) => ({ balance: (state.balance += (balance.increment || 0) - (balance.decrement || 0)) }),
      },
      treasuryTransaction: { create: async ({ data }) => { state.movements.push(data.type); return { id: 'tx' }; } },
      companyWallet: { findUnique: async () => ({ id: 'w' }), update: async () => ({ id: 'w', balance: 0 }), updateMany: async () => ({}) },
      companyWalletTransaction: { create: async () => ({}) },
    };
    db.$transaction = (fn) => fn({ ...db, $transaction: undefined });
    return { db, state };
  }

  test('two concurrent payouts move the money once', async () => {
    const { db, state } = payDb('APPROVED', 400);
    mockDb = db;
    const calls = [1, 2].map(() => settlement.pay('s1', { companyId, treasuryAccountId: 't1' }));
    const results = await Promise.allSettled(calls);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(state).toMatchObject({ balance: 600, movements: ['WITHDRAWAL'] });
  });

  test('an unapproved statement cannot be paid', async () => {
    const { db, state } = payDb('ISSUED', 400);
    mockDb = db;
    await expect(settlement.pay('s1', { companyId, treasuryAccountId: 't1' })).rejects.toMatchObject({ statusCode: 409 });
    expect(state.balance).toBe(1000);
  });

  test('a statement the client owes on is a deposit', async () => {
    const { db, state } = payDb('APPROVED', -70);
    mockDb = db;
    await settlement.pay('s1', { companyId, treasuryAccountId: 't1' });
    expect(state).toMatchObject({ balance: 1070, movements: ['DEPOSIT'] });
  });
});

describe('courier cash', () => {
  const clientParcel = (extra = {}) => ({
    id: 'p1', status: 'OUT_FOR_DELIVERY', codAmount: 450, order: null, orderId: null, courierId: 'k1',
    deliveryRunId: 'r1', deliveryRun: { status: 'DISPATCHED' }, courier: { name: 'K' }, otpHash: 'HASH', ...extra,
  });

  function fieldDb(parcel) {
    const written = {};
    const tx = {
      shipment: { updateMany: async () => ({}), update: async ({ data }) => Object.assign(written, data) && { ...parcel, ...data }, count: async () => 1 },
      deliveryRun: { create: async ({ data }) => ({ id: 'r1', ...data }), update: async () => ({}) },
      order: { updateMany: async () => ({}) },
      courier: { update: async () => ({}) },
      shipmentEvent: { create: async () => ({}), findFirst: async () => null },
    };
    mockDb = {
      ...tx,
      courier: { findFirst: async () => ({ id: 'k1', name: 'K', documentsStatus: 'VERIFIED' }) },
      companyApp: { findFirst: async () => null },
      shippingPolicySettings: { findUnique: async () => ({ requireDeliveryOtp: false }) },
      deliveryRun: { count: async () => 0 },
      shipment: { ...tx.shipment, findMany: async () => [parcel], findFirst: async () => ({ ...parcel }) },
      $transaction: (fn) => fn(tx),
    };
    return written;
  }

  test('a run expects the COD of client parcels, which have no order', async () => {
    fieldDb(clientParcel({ status: 'PENDING' }));
    const run = await courier.createDeliveryRun(companyId, { courierId: 'k1', shipmentIds: ['p1'] });
    expect(run.totalCODExpected).toBe(450);
  });

  test.each([[undefined, 450], [null, 450], [9999, 450], [-5, 0], [300, 300]])('reported %s is recorded as %s', async (collectedAmount, recorded) => {
    const written = fieldDb(clientParcel());
    const res = await courier.updateDeliveryRunShipment(companyId, { shipmentId: 'p1', status: 'DELIVERED', collectedAmount, courierId: 'k1' });
    expect(written.collectedAmount).toBe(recorded);
    expect(res).not.toHaveProperty('otpHash');
  });

  test('a courier cannot undo or lower a delivery, the office can', async () => {
    const delivered = clientParcel({ status: 'DELIVERED', collectedAmount: 450 });
    const report = (body) => courier.updateDeliveryRunShipment(companyId, { shipmentId: 'p1', ...body });
    const written = fieldDb(delivered);
    await expect(report({ status: 'RETURNED', courierId: 'k1' })).rejects.toMatchObject({ code: 'ALREADY_DELIVERED' });
    await expect(report({ status: 'DELIVERED', collectedAmount: 1, courierId: 'k1' })).rejects.toMatchObject({ code: 'ALREADY_DELIVERED' });
    await report({ status: 'DELIVERED', collectedAmount: 450, courierId: 'k1' });
    expect(written).toEqual({});
    await report({ status: 'RETURNED' });
    expect(written.status).toBe('RETURNED_AT_COMPANY');
  });

  function settleDb(shipments) {
    const created = [];
    const model = (name) => ({
      create: async ({ data }) => { created.push([name, data]); return { id: name }; },
      createMany: async () => ({}), update: async () => ({ balance: 0 }), updateMany: async () => ({ count: 1 }),
      findFirst: async () => ({ id: name }), count: async () => 0,
    });
    const tx = Object.fromEntries(['deliveryRun', 'treasuryAccount', 'treasuryTransaction', 'shipment', 'order', 'courierCommission', 'companyExpense', 'courier'].map((n) => [n, model(n)]));
    mockDb = {
      ...tx,
      companyApp: { findFirst: async () => null },
      deliveryRun: { findFirst: async () => ({ id: 'r1', status: 'COMPLETED', runNumber: 'RUN-1', courierId: 'k1', courier: { name: 'K', commissionType: 'SALARY_ONLY' }, shipments }) },
      $transaction: (fn) => fn(tx),
    };
    return created;
  }

  test('a shortage is held against the courier', async () => {
    const created = settleDb([{ id: 'p1', status: 'DELIVERED', collectedAmount: 1000 }]);
    await courier.settleDeliveryRun(companyId, 'r1', { actualCashReceived: 700, notes: 'short', treasuryAccountId: 't1' });
    expect(created.find(([name]) => name === 'courierCommission')[1]).toMatchObject({ courierId: 'k1', commissionType: 'DEDUCTION', amount: -300, status: 'DUE' });
  });

  test('a run still holding an assigned parcel cannot be settled', async () => {
    settleDb([{ id: 'p1', status: 'DELIVERED', collectedAmount: 1000 }, { id: 'p2', status: 'ASSIGNED' }]);
    await expect(courier.settleDeliveryRun(companyId, 'r1', { actualCashReceived: 1000 })).rejects.toMatchObject({ statusCode: 409 });
  });

  test('commissions are not paid out while deductions exceed them', async () => {
    const tx = {
      courier: { findFirst: async () => ({ id: 'k1', name: 'K' }) },
      courierCommission: { findMany: async () => [{ id: 'a', amount: 200 }, { id: 'b', amount: -300 }], updateMany: jest.fn() },
    };
    mockDb = { $transaction: (fn) => fn(tx) };
    await expect(courier.payCourierCommissions(companyId, 'k1', { treasuryAccountId: 't1' })).rejects.toMatchObject({ statusCode: 400 });
    expect(tx.courierCommission.updateMany).not.toHaveBeenCalled();
  });

  test('the run a courier opens never carries the delivery code hash', async () => {
    mockDb = {
      deliveryRun: { findFirst: async () => ({ id: 'r1', companyId, courierId: 'k1', courier: { id: 'k1' }, shipments: [clientParcel()] }) },
      courier: { findFirst: async () => null }, companyApp: { findFirst: async () => null }, shippingPolicySettings: { findUnique: async () => null },
    };
    expect(JSON.stringify(await courier.getDeliveryRunById(companyId, 'r1'))).not.toMatch(/HASH|otpHash/);
  });
});

describe('courier payroll', () => {
  const month = '2026-12';
  const inMonth = new Date(2026, 11, 10);

  function payrollDb({ rows, courierRow = {}, outsideRuns = 0, record }) {
    const ledger = rows.map((r, i) => ({ id: `row${i}`, createdAt: inMonth, status: 'DUE', ...r }));
    const db = {
      courier: { findFirst: async () => ({ id: 'k1', name: 'K', compensationModel: 'COMMISSION_ONLY', commissionAmount: 10, ...courierRow }) },
      shipment: { count: async ({ where }) => (where.deliveryRunId === null ? outsideRuns : 20) },
      courierCommission: {
        findMany: async ({ where }) => ledger.filter((r) => r.createdAt >= where.createdAt.gte && r.createdAt < where.createdAt.lt),
        updateMany: async ({ where, data }) => {
          const hit = ledger.filter((r) => where.id.in.includes(r.id) && r.status === where.status);
          hit.forEach((r) => Object.assign(r, data));
          return { count: hit.length };
        },
        create: async ({ data }) => ledger.push({ id: 'carried', ...data }),
      },
      courierPayroll: {
        findFirst: async () => ({ id: 'pay1', month, courierId: 'k1', courier: { name: 'K' }, status: 'APPROVED', compensationModel: 'COMMISSION_ONLY', ...record }),
        updateMany: async () => ({ count: 1 }), update: async () => ({ status: 'PAID' }),
      },
      treasuryAccount: { findFirst: async () => ({ id: 't1' }), update: async () => ({ balance: 0 }) },
      treasuryTransaction: { create: async () => ({ id: 'tx' }) },
    };
    db.$transaction = (fn) => fn(db);
    mockDb = db;
    return ledger;
  }
  const earnings = () => payroll.calculateCourierMonthEarnings(companyId, 'k1', month);

  test('commission that was already paid out is not paid again', async () => {
    payrollDb({ rows: [{ amount: 200, status: 'PAID' }, { amount: 50 }] });
    expect((await earnings()).netPayable).toBe(50);
    payrollDb({ rows: [{ amount: 200, status: 'PAID' }], outsideRuns: 20 });
    expect((await earnings()).netPayable).toBe(0);
  });

  test('deductions count for every pay model and never fall back to a per-parcel estimate', async () => {
    payrollDb({ rows: [{ amount: 200 }, { amount: -900 }] });
    expect(await earnings()).toMatchObject({ commission: 200, deductions: 900, netPayable: 0 });
    payrollDb({ rows: [{ amount: -300 }], courierRow: { compensationModel: 'SALARY_ONLY', salaryBase: 4000 } });
    expect((await earnings()).netPayable).toBe(3700);
  });

  test('a courier with no ledger is paid by count, but not for parcels waiting in an unsettled run', async () => {
    payrollDb({ rows: [], outsideRuns: 5 });
    expect((await earnings()).netPayable).toBe(50);
  });

  test('paying closes the ledger rows and carries the uncovered deduction forward', async () => {
    const ledger = payrollDb({ rows: [{ amount: 200 }, { amount: -900 }], record: { commission: 200, deductions: 900, netPayable: 0 } });
    await payroll.payPayroll(companyId, 'pay1', {}, 'u1');
    expect(ledger.slice(0, 2).map((r) => r.status)).toEqual(['PAID', 'PAID']);
    expect(ledger[2]).toMatchObject({ commissionType: 'DEDUCTION', amount: -700, status: 'DUE' });
    expect(ledger[2].createdAt >= new Date(2027, 0, 1)).toBe(true);
  });

  test('paying one courier leaves the others recalculable; a fully paid month stays closed', async () => {
    payrollDb({ rows: [{ amount: 200 }] });
    const month1 = [{ id: 'a', courierId: 'k0', status: 'PAID' }, { id: 'b', courierId: 'k1', status: 'DRAFT' }];
    mockDb.courier.findMany = async () => [{ id: 'k0' }, { id: 'k1' }];
    mockDb.courierPayroll.findFirst = async ({ where }) => month1.find((p) =>
      (!where.courierId || p.courierId === where.courierId) &&
      (!where.status || (where.status.not ? p.status !== where.status.not : p.status === where.status))) || null;
    mockDb.courierPayroll.update = async ({ where, data }) => ({ id: where.id, ...data });
    const { payrolls } = await payroll.runMonthlyPayroll(companyId, month, 'u1');
    expect(payrolls).toEqual([month1[0], expect.objectContaining({ id: 'b', netPayable: 200 })]);
    month1[1].status = 'PAID';
    await expect(payroll.runMonthlyPayroll(companyId, month, 'u1')).rejects.toMatchObject({ code: 'PAYROLL_ALREADY_PAID' });
  });

  test('a payroll calculated before the ledger changed has to be recalculated', async () => {
    payrollDb({ rows: [{ amount: 200 }], record: { commission: 260, deductions: 0, netPayable: 260 } });
    await expect(payroll.payPayroll(companyId, 'pay1', {}, 'u1')).rejects.toMatchObject({ code: 'PAYROLL_OUTDATED' });
  });
});

describe('wallet ledger', () => {
  function walletDb() {
    const state = { balance: 0, availableForRemittance: 0, rows: [] };
    const db = {
      companyWallet: {
        findUnique: async () => ({ id: 'w', ...state }),
        update: async ({ data }) => {
          for (const key of ['balance', 'availableForRemittance']) state[key] += (data[key]?.increment || 0) - (data[key]?.decrement || 0);
          return { id: 'w', ...state };
        },
      },
      companyWalletTransaction: {
        create: async ({ data }) => { state.rows.push(data); return data; },
        findFirst: async ({ where }) => state.rows.find((r) => r.reason === where.reason && where.code.in.includes(r.code)) || null,
      },
    };
    mockDb = { ...db, $transaction: (fn) => fn(db) };
    return state;
  }

  test('one parcel is credited once, whichever code each caller used', async () => {
    const state = walletDb();
    await wallet.recordCodCollected({ companyId, shipmentId: 'p1', amount: 450 });
    await wallet.recordCodCollected({ companyId, shipmentId: 'p1', trackingNumber: 'TRK-1', amount: 450 });
    expect(state.balance).toBe(450);
  });

  test('parallel movements do not overwrite each other', async () => {
    const state = walletDb();
    await Promise.all(['a', 'b'].map((shipmentId) => wallet.recordCodCollected({ companyId, shipmentId, amount: 100 })));
    expect(state).toMatchObject({ balance: 200, availableForRemittance: 200 });
  });
});

describe('who may move money or change prices', () => {
  const { manageShippingMoney, manageShippingPricing } = require('../../middleware/shippingFinanceAccess');
  const allowed = (gate, user) => {
    let passed = false;
    const res = { status: () => res, json: () => res };
    gate({ user }, res, () => { passed = true; });
    return passed;
  };

  test.each([
    ['AGENT', [], false, false],
    ['EMPLOYEE', [], false, false],
    ['ACCOUNTANT', [], true, false],
    ['MANAGER', [], true, true],
    ['OWNER', [], true, true],
    ['CUSTOM_ROLE', ['courier.settlement.manage'], true, false],
    ['CUSTOM_ROLE', ['courier.settings.manage'], false, true],
  ])('%s with %j: money %s, prices %s', (role, userPermissions, money, prices) => {
    const user = { role, userPermissions };
    expect([allowed(manageShippingMoney, user), allowed(manageShippingPricing, user)]).toEqual([money, prices]);
  });

  test('every route that moves money or changes prices carries the gate', () => {
    const gates = [manageShippingMoney, manageShippingPricing];
    const gated = (file) => {
      const routes = [];
      for (const layer of require(file).stack) {
        if (!layer.route) continue;
        for (const { method, handle } of layer.route.stack) if (gates.includes(handle)) routes.push(`${method} ${layer.route.path}`);
      }
      return routes;
    };
    expect(gated('../../routes/walletRoutes')).toEqual(['post /adjust']);
    expect(gated('../../routes/shipmentsRoutes')).toEqual(['post /:id/collect']);
    expect(gated('../../routes/shippingPortalSettlementRoutes')).toEqual(['post /', 'post /:id/approve', 'post /:id/pay', 'post /:id/reject']);
    expect(gated('../../routes/shippingPortalRoutes')).toEqual(expect.arrayContaining([
      'post /wallet/adjust', 'post /shipments/:id/collect', 'post /rate-cards', 'put /rate-cards/:id', 'delete /rate-cards/:id',
      'post /packages', 'put /packages/:id', 'delete /packages/:id', 'post /services', 'put /services/:id', 'delete /services/:id',
    ]));
  });
});

describe('courier sign-in', () => {
  test('0000 is refused as a PIN, and a courier without a PIN cannot sign in with it', async () => {
    mockDb = { courier: { findFirst: async () => ({ id: 'k1' }), create: async ({ data }) => data, findMany: async () => [{ id: 'k1', companyId, pinHash: null }] } };
    await expect(courier.setCourierPin(companyId, 'k1', '0000')).rejects.toMatchObject({ statusCode: 400 });
    await expect(courier.createCourier(companyId, { name: 'K', phone: '01000000000', pin: '0000' })).rejects.toMatchObject({ statusCode: 400 });
    expect((await courier.createCourier(companyId, { name: 'K', phone: '01000000000' })).pinHash).toBeNull();
    await expect(portal.loginCourier({ phone: '01000000000', pin: '0000' })).rejects.toMatchObject({ code: 'PIN_NOT_SET' });
  });

  test('couriers already using a PIN keep signing in', async () => {
    mockDb = { courier: { findMany: async () => [{ id: 'k1', companyId, name: 'K', pinHash: bcrypt.hashSync('0000', 4), company: { id: companyId, isActive: true } }] } };
    expect((await portal.loginCourier({ phone: '01000000000', pin: '0000' })).token).toBeTruthy();
  });

  test('knowing a run id is not enough to open it', async () => {
    const run = { id: 'r1', companyId, courierId: 'k1', runNumber: 'RUN-1', mobileTokenVersion: 2, courier: { name: 'K', pinHash: null } };
    mockDb = { deliveryRun: { findFirst: async () => run } };
    const link = (payload) => jwt.sign({ runId: 'r1', mobileTokenVersion: 2, ...payload }, getJwtSecret());
    await expect(portal.verifyLinkPin({ runId: 'r1' })).rejects.toMatchObject({ code: 'INVALID_LINK' });
    await expect(portal.verifyLinkPin({ runId: 'r1', token: link({ runId: 'other' }) })).rejects.toMatchObject({ code: 'INVALID_LINK' });
    await expect(portal.verifyLinkPin({ runId: 'r1', token: link({ mobileTokenVersion: 1 }) })).rejects.toMatchObject({ code: 'INVALID_LINK' });
    expect((await portal.verifyLinkPin({ runId: 'r1', token: link() })).token).toBeTruthy();
  });
});
