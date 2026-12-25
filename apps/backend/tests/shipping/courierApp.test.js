/**
 * What the courier app relies on: client parcels, delivery codes, refusals the courier can act on,
 * customer messages, and the cash shown before settlement.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-courier-app';

let mockDb;
const mockSend = jest.fn(async () => ({ success: true }));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockDb,
  getSharedPrismaClientAsync: async () => mockDb,
  executeWithRetry: (fn) => fn(),
}));
jest.mock('../../services/whatsapp/WhatsAppNotificationService', () => ({ sendNotification: mockSend }));
jest.mock('../../services/portalPushFirstHelper', () => ({ tryPushFirstNotification: jest.fn(async () => ({ pushed: false })) }));
jest.mock('../../services/browserPushService', () => ({ sendToPortalActor: jest.fn(async () => ({})) }));

const mockSaveImages = jest.fn(async ({ companyId, images }) =>
  images.filter((i) => i.startsWith('data:image/jpeg')).map(() => ({ url: `/uploads/shipping-proof/${companyId}/x.jpg` })));
jest.mock('../../services/mega/megaProofImages', () => ({ saveMegaProofImages: mockSaveImages }));

const mockCache = new Map();
jest.mock('../../services/redisCacheService', () => ({
  get: jest.fn(async (key) => mockCache.get(key) ?? null),
  set: jest.fn(async (key, value) => { mockCache.set(key, JSON.parse(JSON.stringify(value))); return true; }),
}));

const bcrypt = require('bcryptjs');
const courier = require('../../services/courierService');
const portal = require('../../services/courierPortalService');
const controller = require('../../controller/courierController');

const companyId = 'c1';
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

const parcel = (extra = {}) => ({
  id: 'p1', companyId, orderId: null, order: null, trackingNumber: 'TRK-1', status: 'OUT_FOR_DELIVERY', settlementStatus: 'PENDING',
  courierId: 'k1', courier: { id: 'k1', name: 'كابتن علي', phone: '0100', pinHash: null }, deliveryRunId: 'r1', deliveryRun: { id: 'r1', status: 'DISPATCHED' },
  recipientName: 'منى', recipientPhone: '01055555555', codAmount: 450, collectedAmount: null, ...extra,
});

function db({ row = parcel(), settings = {}, documentsStatus = 'VERIFIED', otpRequired = false, reason = null } = {}) {
  const writes = [];
  const events = [];
  const orders = [];
  const tx = {
    shipment: {
      findFirst: async () => ({ ...row }), findMany: async () => [{ ...row }], updateMany: async () => ({}), count: async () => 1,
      update: async ({ data }) => { writes.push(data); return { ...row, ...data }; },
    },
    deliveryRun: { create: async ({ data }) => ({ id: 'r1', ...data }), update: async () => ({}), count: async () => 0 },
    order: { updateMany: async () => ({}), update: async ({ data }) => { orders.push(data); return data; } },
    orderStatusHistory: { create: async () => ({}) },
    courier: { update: async () => ({}), findFirst: async () => ({ id: 'k1', name: 'كابتن علي', phone: '0100', pinHash: row.courier.pinHash, documentsStatus }) },
    shipmentEvent: { create: async ({ data }) => { events.push(data); return data; }, findFirst: async () => null },
    company: { findUnique: async () => ({ name: 'شحن سريع' }) },
    companyApp: { findFirst: async () => ({ settings }) },
    shippingPolicySettings: { findUnique: async () => ({ requireDeliveryOtp: otpRequired }) },
    deliveryFailureReason: { findFirst: async () => reason },
  };
  mockDb = { ...tx, $transaction: (fn) => fn(tx) };
  return { writes, events, orders };
}

const report = (body) => courier.updateDeliveryRunShipment(companyId, { shipmentId: 'p1', courierId: 'k1', ...body });
const sentTexts = () => mockSend.mock.calls.map(([m]) => m.variables.contentOverride);

beforeEach(() => { mockSend.mockClear(); mockSaveImages.mockClear(); });
beforeAll(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('starting a run', () => {
  const start = () => courier.createDeliveryRun(companyId, { courierId: 'k1', shipmentIds: ['p1'] });

  test('a client parcel gets a delivery code, sent to its recipient', async () => {
    const { writes } = db({ row: parcel({ status: 'PENDING' }) });
    await start();
    await flush();
    const [message] = mockSend.mock.calls[0];
    const code = message.variables.contentOverride.match(/كود الاستلام: (\d{4})/)[1];
    expect(bcrypt.compareSync(code, writes[0].otpHash)).toBe(true);
    expect(message).toMatchObject({ recipientPhone: '01055555555', recipientName: 'منى' });
    expect(message.variables.contentOverride).toMatch(/TRK-1[^]*450/);
  });

  test('an unverified courier is refused with a reason, unless the setting allows it', async () => {
    db({ row: parcel({ status: 'PENDING' }), documentsStatus: 'INCOMPLETE' });
    await expect(start()).rejects.toMatchObject({ statusCode: 400, code: 'UNVERIFIED_COURIER' });
    db({ row: parcel({ status: 'PENDING' }), documentsStatus: 'INCOMPLETE', settings: { general: { allowUnverifiedCouriers: true } } });
    await expect(start()).resolves.toMatchObject({ status: 'DISPATCHED' });
  });

  test('the office can send a client parcel a new code', async () => {
    const { writes } = db();
    await expect(courier.resendShipmentOtp(companyId, { shipmentId: 'p1' })).resolves.toMatchObject({ sent: true });
    expect(writes[0]).toMatchObject({ otpAttempts: 0, otpHash: expect.any(String) });
  });
});

describe('customer messages', () => {
  test('a delivery is confirmed with the cash collected and the company name', async () => {
    db();
    const saved = await report({ status: 'DELIVERED', collectedAmount: 450 });
    await flush();
    expect(saved.status).toBe('DELIVERED');
    expect(sentTexts()).toEqual([expect.stringMatching(/تم تسليم طلبك رقم TRK-1 بنجاح وتحصيل مبلغ 450 ج\.م\.[^]*شحن سريع/)]);
  });

  test('a prepaid delivery does not mention cash', async () => {
    db({ row: parcel({ codAmount: 0 }) });
    await report({ status: 'DELIVERED', collectedAmount: 0 });
    await flush();
    expect(sentTexts()[0]).toMatch(/بنجاح\./);
  });

  test('a failed attempt sends the listed reason, never the private notes of the courier', async () => {
    db({ reason: { labelAr: 'الهاتف مغلق أو لا يرد', requiresReschedule: true } });
    await report({ status: 'FAILED', failureReasonCode: 'PHONE_UNREACHABLE', deliveryNotes: 'زبون متعب' });
    await flush();
    expect(sentTexts()).toEqual([expect.stringContaining('السبب: الهاتف مغلق أو لا يرد')]);
    expect(sentTexts()[0]).not.toContain('زبون متعب');
  });

  test('no message when nothing is rescheduled, or when the status did not change', async () => {
    db({ reason: { labelAr: 'رفض الاستلام', requiresReschedule: false } });
    await report({ status: 'FAILED', failureReasonCode: 'REFUSED' });
    db({ row: parcel({ status: 'DELIVERED', collectedAmount: 450 }) });
    await courier.updateDeliveryRunShipment(companyId, { shipmentId: 'p1', status: 'DELIVERED', collectedAmount: 400 });
    await flush();
    expect(mockSend).not.toHaveBeenCalled();
  });

  test('the company switch still turns them off', async () => {
    db({ settings: { notifications: { notifyCustomerOnDelivery: false } } });
    await report({ status: 'DELIVERED' });
    await flush();
    expect(mockSend).not.toHaveBeenCalled();
  });
});

describe('proof asked from the courier', () => {
  test('a parcel that never got a code says so and burns no attempt', async () => {
    const { writes } = db({ otpRequired: true });
    await expect(report({ status: 'DELIVERED', otp: '1234' })).rejects.toMatchObject({ code: 'OTP_NOT_SENT', statusCode: 409 });
    expect(writes).toEqual([]);
  });

  test('a session opened with the PIN is not asked for it again, a bare link is', async () => {
    const row = parcel({ courier: { id: 'k1', name: 'K', phone: '0100', pinHash: bcrypt.hashSync('2468', 4) } });
    const settings = { fieldWorkflow: { requireCourierPin: true } };
    db({ row, settings });
    await expect(report({ status: 'DELAYED' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(report({ status: 'DELAYED', pinVerified: true })).resolves.toMatchObject({ status: 'POSTPONED' });
    const { results } = await portal.syncOfflineEvents(companyId, 'k1', [{ localId: 'a', shipmentId: 'p1', status: 'DELAYED' }], { pinVerified: true });
    expect(results).toEqual([{ localId: 'a', status: 'accepted' }]);
  });

  test('only a courier session can claim the PIN was verified, and the reason and id reach the service', async () => {
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
    const { writes, events } = db({ reason: null });
    const body = { status: 'FAILED', failureReasonCode: 'WRONG_ADDRESS', nextAttemptDate: '2026-12-26', localId: 'loc_1', pinVerified: true };
    await controller.updateShipmentStatus({ params: { runId: 'r1', shipmentId: 'p1' }, user: { role: 'COURIER', courierId: 'k1', companyId }, body }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    expect(writes[0]).toMatchObject({ status: 'FAILED', failureReasonCode: 'WRONG_ADDRESS', nextAttemptDate: new Date('2026-12-26') });
    expect(events[0].metadata).toContain('"localId":"loc_1"');

    db({ row: parcel({ courier: { id: 'k1', name: 'K', phone: '0100', pinHash: bcrypt.hashSync('2468', 4) } }), settings: { fieldWorkflow: { requireCourierPin: true } } });
    await controller.updateShipmentStatus({ params: { runId: 'r1', shipmentId: 'p1' }, user: { role: 'COURIER', courierId: 'k1', companyId }, body }, res);
    expect(res.status).toHaveBeenLastCalledWith(403);
  });
});

describe('sending what was saved offline', () => {
  test('a refusal is told apart from a server fault', async () => {
    db({ row: parcel({ status: 'DELIVERED', collectedAmount: 450 }) });
    const events = [{ localId: 'a', shipmentId: 'p1', status: 'DELIVERED', collectedAmount: 1 }];
    let { results } = await portal.syncOfflineEvents(companyId, 'k1', events);
    expect(results[0]).toMatchObject({ status: 'rejected', code: 'ALREADY_DELIVERED', retryable: false, reason: expect.stringContaining('الإدارة') });

    db();
    mockDb.$transaction = async () => { throw new Error('connect ECONNREFUSED 10.0.0.5:5432'); };
    ({ results } = await portal.syncOfflineEvents(companyId, 'k1', events));
    expect(results[0]).toMatchObject({ status: 'rejected', retryable: true });
    expect(results[0].reason).not.toContain('10.0.0.5');
  });
});

describe('one set of statuses for the office and the couriers', () => {
  test.each([
    ['RETURNED', 'RETURNED_AT_COMPANY', { status: 'RETURNED' }],
    ['DELAYED', 'POSTPONED', { status: 'OUT_FOR_DELIVERY', customStatusCode: 'DELAYED_WITH_CAPTAIN' }],
  ])('a courier reporting %s is stored as %s, and the store order follows', async (sent, stored, order) => {
    const { writes, events, orders } = db({ row: parcel({ orderId: 'o1', order: { id: 'o1', total: 450, status: 'OUT_FOR_DELIVERY' } }) });
    await expect(report({ status: sent, nextAttemptDate: '2026-12-28' })).resolves.toMatchObject({ status: stored });
    expect(events[0].toStatus).toBe(stored);
    expect(orders).toEqual([order]);
    if (stored === 'POSTPONED') expect(writes[0].nextAttemptDate).toEqual(new Date('2026-12-28'));
  });

  test('a courier cannot report on a parcel that is no longer with them, the office still can', async () => {
    const { writes } = db({ row: parcel({ status: 'RETURNED_RECEIVED' }) });
    await expect(report({ status: 'DELIVERED', collectedAmount: 450 })).rejects.toMatchObject({ statusCode: 409, code: 'NOT_WITH_COURIER' });
    expect(writes).toEqual([]);
    await expect(courier.updateDeliveryRunShipment(companyId, { shipmentId: 'p1', status: 'DELIVERED' })).resolves.toMatchObject({ status: 'DELIVERED' });
  });

  test('repeating the same return is accepted without a second record', async () => {
    const { writes } = db({ row: parcel({ status: 'RETURNED_AT_COMPANY' }) });
    await report({ status: 'RETURNED' });
    expect(writes).toEqual([]);
  });

  test('a second try after a failed one still works', async () => {
    db({ row: parcel({ status: 'FAILED' }) });
    await expect(report({ status: 'DELIVERED' })).resolves.toMatchObject({ status: 'DELIVERED' });
  });

  test('postponing follows the company policy, as in the office', async () => {
    db();
    mockDb.shippingPolicySettings.findUnique = async () => ({ allowPostponedStatus: false });
    await expect(report({ status: 'DELAYED' })).rejects.toMatchObject({ code: 'STATUS_DISABLED_BY_POLICY' });
  });
});

describe('proof photo', () => {
  const required = { fieldWorkflow: { requirePhotoProofOnReturn: true } };
  const photo = 'data:image/jpeg;base64,/9j/4AAQ';

  test('when the fleet asks for it, a courier cannot fail or postpone without one, and can deliver', async () => {
    db({ settings: required });
    await expect(report({ status: 'FAILED', failureReasonCode: 'REFUSED' })).rejects.toMatchObject({ code: 'PHOTO_REQUIRED' });
    await expect(report({ status: 'DELAYED' })).rejects.toMatchObject({ code: 'PHOTO_REQUIRED' });
    await expect(report({ status: 'DELIVERED' })).resolves.toMatchObject({ status: 'DELIVERED' });
  });

  test('the photo is kept on the event, online and from the offline queue', async () => {
    const { events } = db({ settings: required });
    await report({ status: 'FAILED', failureReasonCode: 'REFUSED', photo });
    await portal.syncOfflineEvents(companyId, 'k1', [{ localId: 'a', shipmentId: 'p1', status: 'FAILED', failureReasonCode: 'REFUSED', photo }]);
    expect(events.map((e) => JSON.parse(e.metadata).photoUrl)).toEqual(['/uploads/shipping-proof/c1/x.jpg', '/uploads/shipping-proof/c1/x.jpg']);
  });

  test('something that is not a photo is refused before anything is recorded', async () => {
    const { writes } = db();
    await expect(report({ status: 'DELIVERED', photo: '<svg onload=alert(1)>' })).rejects.toMatchObject({ code: 'INVALID_PHOTO' });
    expect(writes).toEqual([]);
  });

  test('a wrong delivery code does not store the photo', async () => {
    db({ otpRequired: true, row: parcel({ otpHash: bcrypt.hashSync('1234', 4) }) });
    await expect(report({ status: 'DELIVERED', otp: '9999', photo })).rejects.toMatchObject({ code: 'OTP_INVALID' });
    expect(mockSaveImages).not.toHaveBeenCalled();
  });
});

describe('courier position', () => {
  function trackingDb({ on = true, status = 'DISPATCHED' } = {}) {
    mockCache.clear();
    const findFirst = jest.fn(async ({ where }) => (where.courierId === 'k1' && where.id === 'r1' ? { id: 'r1', status } : null));
    mockDb = { deliveryRun: { findFirst }, companyApp: { findFirst: async () => ({ settings: { fieldWorkflow: { trackCourierLocation: on } } }) } };
  }
  const here = { runId: 'r1', latitude: 30.04, longitude: 31.23, accuracy: 12 };

  test('is replaced on every report, shown on that run only, and expires on its own', async () => {
    trackingDb();
    await portal.saveLocation(companyId, 'k1', here);
    await portal.saveLocation(companyId, 'k1', { ...here, latitude: 30.05 });
    expect(mockCache.size).toBe(1);
    expect(require('../../services/redisCacheService').set.mock.calls.at(-1)[2]).toBe(12 * 60 * 60);

    const open = async (id, company = companyId) => {
      mockDb.deliveryRun.findFirst = async () => ({ id, companyId: company, courierId: 'k1', status: 'DISPATCHED', courier: { id: 'k1' }, shipments: [] });
      mockDb.courier = { findFirst: async () => null };
      mockDb.shippingPolicySettings = { findUnique: async () => null };
      return courier.getDeliveryRunById(company, id);
    };
    expect(await open('r1')).toMatchObject({ trackLocation: true, lastLocation: { latitude: 30.05, longitude: 31.23, recordedAt: expect.any(String) } });
    expect((await open('r2')).lastLocation).toBeNull();
    expect((await open('r1', 'c2')).lastLocation).toBeNull();
  });

  test.each([
    ['the company does not follow couriers', { on: false }, 'k1', here, 'TRACKING_OFF'],
    ['the run is over', { status: 'COMPLETED' }, 'k1', here, 'TRACKING_OFF'],
    ['the run belongs to someone else', {}, 'k2', here, 'TRACKING_OFF'],
    ['the position is empty', {}, 'k1', { runId: 'r1', latitude: null, longitude: null }, 'INVALID_LOCATION'],
    ['the position is impossible', {}, 'k1', { ...here, latitude: 200 }, 'INVALID_LOCATION'],
  ])('is not kept when %s', async (_why, setup, who, position, code) => {
    trackingDb(setup);
    await expect(portal.saveLocation(companyId, who, position)).rejects.toMatchObject({ code });
    expect(mockCache.size).toBe(0);
  });

  test('is off unless the company turns it on', () => {
    const { getDefaultMarketplaceAppSettings } = require('../../utils/marketplaceAppSettings');
    expect(getDefaultMarketplaceAppSettings('internal-courier-fleet').fieldWorkflow.trackCourierLocation).toBe(false);
  });
});

test('the home page counts deliveries and cash before the run is settled', async () => {
  const findMany = jest.fn(async () => [{
    id: 'r1', status: 'COMPLETED', totalShipments: 3, totalCODCollected: 0, totalReturnedCount: 0,
    shipments: [{ status: 'DELIVERED', collectedAmount: 450 }, { status: 'DELIVERED', collectedAmount: '200' }, { status: 'FAILED', collectedAmount: 0 }],
  }]);
  mockDb = { courier: { findFirst: async () => ({ id: 'k1' }) }, deliveryRun: { findMany } };
  const { activeRuns } = await portal.getCourierMe('k1', companyId);
  expect(activeRuns[0]).toMatchObject({ deliveredCount: 2, totalReturnedCount: 1, totalCODCollected: 650 });
  expect(activeRuns[0]).not.toHaveProperty('shipments');
  expect(findMany.mock.calls[0][0].where.status.in).toContain('COMPLETED');
});
