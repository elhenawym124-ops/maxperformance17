/** A whole AI call with the provider replaced: we dial, it answers with what the customer said. */
const ledger = new Map();
const unique = () => Object.assign(new Error('Unique constraint'), { code: 'P2002' });
const mockPrisma = {
  company: { findUnique: jest.fn() },
  order: { findFirst: jest.fn(), update: jest.fn().mockResolvedValue({}) },
  guestOrder: { findFirst: jest.fn().mockResolvedValue(null) },
  user: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
  callAttemptLog: { create: jest.fn().mockResolvedValue({}), findFirst: jest.fn().mockResolvedValue({ id: 'log1' }), update: jest.fn().mockResolvedValue({}) },
  aiRuntimeLedger: {
    create: jest.fn(async ({ data }) => {
      if (ledger.has(data.idempotencyKey)) throw unique();
      ledger.set(data.idempotencyKey, data);
      return data;
    }),
    findUnique: jest.fn(async ({ where }) => ledger.get(where.idempotencyKey) || null),
    delete: jest.fn(async ({ where }) => ledger.delete(where.idempotencyKey)),
  },
  aiRuntimeQueueJob: { findUnique: jest.fn().mockResolvedValue(null), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  aiKey: { findFirst: jest.fn() },
  $transaction: jest.fn((run) => run(mockPrisma)),
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => mockPrisma), safeQuery: jest.fn((run) => run()) }));
jest.mock('../../services/orderConfirmationService', () => ({
  getSettings: jest.fn().mockResolvedValue(null), normalizeSettings: jest.fn(() => ({})), confirmOrder: jest.fn(),
}));
jest.mock('../../services/aiBridgeIdentity', () => ({ ensureBridgeUser: jest.fn().mockResolvedValue({ id: 'bridge' }) }));
jest.mock('axios');

const express = require('express');
const request = require('supertest');
const axios = require('axios');
const { confirmOrder } = require('../../services/orderConfirmationService');
const { dispatchOrderConfirmationCall } = require('../../services/voice/voiceCallService');
const { isPublicRoute } = require('../../middleware/globalSecurity');

const app = express().use(express.json()).use('/api/v1/voice', require('../../routes/voiceCallRoutes'));
const order = {
  id: 'ord_1', orderNumber: 'ORD-1', companyId: 'comp_1', status: 'PENDING', customerPhone: '01001234567', customerName: 'منى',
  total: 300, callAttempts: 0, orderItems: [{ productName: 'قميص', quantity: 2 }],
};
const dial = (input = {}) => dispatchOrderConfirmationCall({ companyId: 'comp_1', orderId: 'ord_1', ...input });
const sent = () => axios.post.mock.calls[0][1];
const say = (message, secret = sent().assistant.server.headers['x-vapi-secret']) => {
  const call = request(app).post('/api/v1/voice/webhook/vapi');
  return (secret ? call.set('x-vapi-secret', secret) : call).send({ message: { call: { id: 'call_1' }, ...message } });
};
const ask = (name, parameters = {}, id = `tc_${name}`) => say({
  type: 'tool-calls', toolCallList: [{ id, type: 'function', function: { name, arguments: JSON.stringify(parameters) } }],
});

beforeEach(() => {
  ledger.clear();
  jest.clearAllMocks();
  const noon = new Date();
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(noon));
  mockPrisma.company.findUnique.mockResolvedValue({
    name: 'متجر التجربة', timezone: 'Africa/Cairo', settings: JSON.stringify({ voiceSettings: { enabled: true, provider: 'VAPI', phoneNumberId: 'pn_test', startHour: hour, endHour: (hour + 2) % 24 } }),
  });
  mockPrisma.order.findFirst.mockResolvedValue(order);
  mockPrisma.aiKey.findFirst.mockResolvedValue({ apiKey: 'provider-key' });
  axios.post.mockResolvedValue({ data: { id: 'call_1', status: 'queued' } });
  ['error', 'warn', 'log'].forEach((level) => jest.spyOn(console, level).mockImplementation(() => {}));
});

describe('starting a call', () => {
  test('tells the provider where to write, with a secret made for this call', async () => {
    await expect(dial()).resolves.toMatchObject({ success: true, provider: 'VAPI', callId: 'call_1' });
    const body = sent();
    expect(axios.post.mock.calls[0][0]).toBe('https://api.vapi.ai/call');
    expect(body).toMatchObject({ phoneNumberId: 'pn_test', customer: { number: '+201001234567' } });
    expect(body.assistant.server.url).toBe('https://maxp.online/api/v1/voice/webhook/vapi');
    expect(body.assistant.server.headers['x-vapi-secret']).toHaveLength(64);
    expect(body.assistant.model.messages[0].content).toContain('قميص (عدد 2)');
    // We keep only its hash.
    expect(JSON.stringify([...ledger.values()])).not.toContain(body.assistant.server.headers['x-vapi-secret']);
  });

  test.each([
    ['the switch is off', { enabled: false, provider: 'VAPI', phoneNumberId: 'pn_test' }],
    ['it was only saved on the old card, where the switch did nothing', { enabled: true, autoCallEnabled: true, provider: 'SIMULATION', phoneNumberId: 'pn_test' }],
    ['nothing was ever saved', undefined],
  ])('nobody is called and the order is not touched when %s', async (_name, voiceSettings) => {
    mockPrisma.company.findUnique.mockResolvedValue({ name: 'متجر التجربة', timezone: 'Africa/Cairo', settings: JSON.stringify({ voiceSettings }) });
    await expect(dial({ force: true })).resolves.toEqual({ skipped: 'CALLS_OFF', orderNumber: 'ORD-1' });
    expect(axios.post).not.toHaveBeenCalled();
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
    expect(mockPrisma.callAttemptLog.create).not.toHaveBeenCalled();
    // The order no longer waits in the queue either.
    expect(mockPrisma.aiRuntimeQueueJob.updateMany.mock.calls[0][0]).toMatchObject({ where: { queueKey: 'call:comp_1:ORD-1' }, data: { status: 'DEAD' } });
  });

  test('without a key of its own a company makes no calls, and none are made up', async () => {
    mockPrisma.aiKey.findFirst.mockResolvedValue(null);
    await expect(dial()).resolves.toMatchObject({ skipped: 'CALLS_OFF' });
    expect(axios.post).not.toHaveBeenCalled();
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
    // A key of the platform or of another company is never used for this one.
    expect(mockPrisma.aiKey.findFirst.mock.calls[0][0].where.companyId).toBe('comp_1');
  });

  test('a call the provider refused can be tried again', async () => {
    axios.post.mockRejectedValueOnce({ message: 'Request failed', response: { data: { message: 'number pn_test is not yours' } } });
    await expect(dial()).rejects.toThrow('تعذر بدء المكالمة');
    await expect(dial()).resolves.toMatchObject({ success: true });
  });

  test('a customer who already answered on WhatsApp is not called', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({ ...order, status: 'CONFIRMED' });
    await expect(dial()).resolves.toMatchObject({ skipped: 'ALREADY_HANDLED' });
    expect(axios.post).not.toHaveBeenCalled();
  });
});

describe('what comes back', () => {
  beforeEach(() => dial());

  test('the address is public, and only this one', () => {
    expect(isPublicRoute('POST', '/api/v1/voice/webhook/vapi')).toBe(true);
    for (const path of ['/api/v1/voice/trigger', '/api/v1/voice/settings', '/api/v1/voice/postpone', '/api/v1/voice/webhook/other']) {
      expect(isPublicRoute('POST', path)).toBe(false);
    }
  });

  test.each([
    ['no secret', null],
    ['a wrong one', 'f'.repeat(64)],
  ])('is refused with %s, and the order is not touched', async (_name, secret) => {
    const message = { type: 'tool-calls', toolCallList: [{ id: 't', function: { name: 'order_confirm', arguments: '{}' } }] };
    const known = await say(message, secret);
    const unknown = await request(app).post('/api/v1/voice/webhook/vapi').send({ message: { ...message, call: { id: 'call_other' } } });
    expect([known.status, unknown.status]).toEqual([401, 401]);
    expect(known.body).toEqual(unknown.body);
    expect(confirmOrder).not.toHaveBeenCalled();
  });

  test('a simulated call cannot be answered from outside', async () => {
    ledger.set('callid:sim_call_1', { metadata: JSON.stringify({ companyId: 'comp_1', orderId: 'ord_1', provider: 'SIMULATION' }) });
    const answer = await request(app).post('/api/v1/voice/webhook/vapi').set('x-vapi-secret', 'undefined')
      .send({ message: { type: 'tool-calls', call: { id: 'sim_call_1' }, toolCallList: [] } });
    expect(answer.status).toBe(401);
  });

  test('confirms the order of our own record, whatever the message says', async () => {
    confirmOrder.mockResolvedValue({ order: { customerPhone: '01001234567' } });
    const answer = await ask('order_confirm', { orderId: 'someone-elses', companyId: 'comp_2' });
    expect(confirmOrder.mock.calls[0].slice(0, 3)).toEqual(['comp_1', 'ord_1', 'ai-service']);
    expect(answer.body.results[0]).toMatchObject({ toolCallId: 'tc_order_confirm', name: 'order_confirm' });
    expect(JSON.parse(answer.body.results[0].result)).toEqual({ success: true, orderStatus: 'CONFIRMED', message: expect.any(String) });
  });

  test('two requests in one call are both handled, a repeated one is not', async () => {
    confirmOrder.mockResolvedValue({});
    await ask('order_confirm', {}, 'a');
    await ask('order_confirm', {}, 'b');
    const again = await ask('order_confirm', {}, 'b');
    expect(confirmOrder).toHaveBeenCalledTimes(2);
    expect(again.body).toMatchObject({ duplicate: true });
  });

  test('a fault is answered, not thrown at the customer', async () => {
    confirmOrder.mockRejectedValue(new Error('db at 10.0.0.1 is down'));
    const answer = await ask('order_confirm');
    expect(answer.status).toBe(200);
    expect(answer.body.results[0].error).toContain('خدمة العملاء');
    expect(JSON.stringify(answer.body)).not.toContain('10.0.0.1');
  });

  test('the report after the call is saved with its length and recording', async () => {
    const answer = await say({
      type: 'end-of-call-report', endedReason: 'customer-ended-call', startedAt: '2027-01-02T10:00:00Z', endedAt: '2027-01-02T10:01:05Z',
      artifact: { transcript: 'تمام أكد', recording: { mono: { combinedUrl: 'https://files.example/r.wav' } } }, analysis: { summary: 'وافق' },
    });
    expect(answer.body).toMatchObject({ processed: true });
    expect(mockPrisma.callAttemptLog.update.mock.calls[0][0].data).toMatchObject({
      result: 'reached', durationSeconds: 65, recordingUrl: 'https://files.example/r.wav',
    });
  });

  test('ringing is not the end of the call', async () => {
    const answer = await say({ type: 'status-update', status: 'ringing' });
    expect(answer.body).toMatchObject({ ignored: true });
    expect(mockPrisma.callAttemptLog.update).not.toHaveBeenCalled();
  });
});
