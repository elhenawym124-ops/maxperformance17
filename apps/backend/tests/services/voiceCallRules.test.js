const mockJob = { current: null };
const mockPrisma = {
  aiRuntimeQueueJob: { findUnique: jest.fn(async () => mockJob.current), update: jest.fn(async ({ data }) => ({ ...mockJob.current, ...data })) },
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => mockPrisma) }));
jest.mock('../../services/orderConfirmationService', () => ({ getSettings: jest.fn().mockResolvedValue(null), normalizeSettings: jest.fn(() => ({})) }));

const { outcomeOf } = require('../../services/voice/vapiCall');
const { isCallingWindowPermitted, nextWindowStart } = require('../../services/voice/voiceCallHelpers');
const { completeJob } = require('../../services/voice/voiceCallQueue');

test.each([
  ['customer-ended-call', 'reached'],
  ['assistant-ended-call', 'reached'],
  ['assistant-ended-call-after-message-spoken', 'reached'],
  ['exceeded-max-duration', 'reached'],
  ['customer-did-not-answer', 'no_answer'],
  ['voicemail', 'no_answer'],
  ['silence-timed-out', 'no_answer'],
  ['customer-busy', 'busy'],
  ['twilio-reported-customer-misdialed', 'wrong_number'],
  ['sip-outbound-unallocated-number', 'wrong_number'],
  ['pipeline-error-openai-llm-failed', 'failed'],
  ['call.start.error-subscription-insufficient-credits', 'failed'],
  [undefined, 'failed'],
])('a call that ended with %s counts as %s', (reason, outcome) => expect(outcomeOf(reason)).toBe(outcome));

describe('calling hours follow the company, not the server', () => {
  const cairo = { startHour: 10, endHour: 22, timezone: 'Africa/Cairo' };
  test.each([
    ['2027-01-02T07:30:00Z', false], // 9:30 in Cairo
    ['2027-01-02T08:00:00Z', true], // 10:00
    ['2027-01-02T19:59:00Z', true], // 21:59
    ['2027-01-02T20:30:00Z', false], // 22:30, where the server's clock still says 20:30
  ])('%s -> %s', (now, allowed) => expect(isCallingWindowPermitted(cairo, new Date(now))).toBe(allowed));

  test('the next call waits for the morning in Cairo', () => {
    expect(nextWindowStart(cairo, new Date('2027-01-02T21:10:00Z')).toISOString()).toBe('2027-01-03T08:00:00.000Z');
  });
});

describe('the end of a call and the queue', () => {
  const end = (outcome) => completeJob('j1', { outcome });
  beforeEach(() => mockPrisma.aiRuntimeQueueJob.update.mockClear());

  test('a customer who asked for another day stays booked', async () => {
    mockJob.current = { id: 'j1', status: 'RETRY', lastError: 'POSTPONED: مسافر', availableAt: new Date(Date.now() + 86400000), attempts: 1, maxAttempts: 3 };
    await end('reached');
    expect(mockPrisma.aiRuntimeQueueJob.update).not.toHaveBeenCalled();
  });

  test('a settled order is not queued again', async () => {
    mockJob.current = { id: 'j1', status: 'DEAD', attempts: 1, maxAttempts: 3 };
    await end('no_answer');
    expect(mockPrisma.aiRuntimeQueueJob.update).not.toHaveBeenCalled();
  });

  test('no answer is tried again, a wrong number is not', async () => {
    mockJob.current = { id: 'j1', status: 'RUNNING', attempts: 1, maxAttempts: 3 };
    await expect(end('no_answer')).resolves.toMatchObject({ status: 'RETRY' });
    await expect(end('wrong_number')).resolves.toMatchObject({ status: 'DEAD' });
  });
});
