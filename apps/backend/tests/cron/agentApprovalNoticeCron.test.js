/** Owners hear on WhatsApp about agent requests that keep waiting: one message a company, and an honest log. */
let mockClaimed;
let mockStaff;
const mockDeliver = jest.fn();
const mockLog = jest.fn();

jest.mock('../../services/whatsapp/agentAlertTemplate', () => ({ deliverAgentAlert: (...args) => mockDeliver(...args) }));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    $queryRawUnsafe: async () => mockClaimed,
    userCompany: { findMany: async ({ where }) => mockStaff[where.companyId] || [] },
    activityLog: { create: async ({ data }) => mockLog(data) },
  }),
}));

const { runApprovalNotices } = require('../../cron/agentApprovalNoticeCron');

const person = (phone, firstName = 'منى') => ({ user: { phone, firstName } });
const request = (companyId, actionType, actionArgs, minute) => ({
  companyId, companyName: `شركة ${companyId}`, actionType, actionArgs, createdAt: new Date(Date.UTC(2027, 0, 1, 8, minute)),
});

beforeEach(() => {
  jest.clearAllMocks();
  mockDeliver.mockResolvedValue({ success: true, reason: null, sent: 1, results: [] });
  mockStaff = { c1: [person('01000000001')], c2: [person('01000000002')] };
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('sends one message a company, oldest first, with why a customer cancellation was asked', async () => {
  mockClaimed = [
    request('c1', 'competitor_save', { name: 'نون' }, 20),
    request('c2', 'email_send', {}, 5),
    request('c1', 'order.cancel', { order_number: '117837', reason: 'غيّرت اللون' }, 10),
  ];

  expect(await runApprovalNotices()).toEqual({ companies: 2, notified: 2 });

  expect(mockDeliver).toHaveBeenCalledTimes(2);
  const { companyId, title, content, summary, standalone, recipients } = mockDeliver.mock.calls.map(([call]) => call).find((call) => call.companyId === 'c1');
  expect(companyId).toBe('c1');
  expect(title).toContain(': 2');
  expect(content).toContain('1. إلغاء طلب: 117837 — غيّرت اللون\n2. حفظ بيانات منافس: «نون»');
  expect(content).toContain('الشركة: شركة c1');
  expect(content).toContain('https://maxp.online/admin/agent-approvals?switchCompany=c1');
  expect(summary).toContain('إلغاء طلب: 117837');
  expect(standalone).toBe(true);
  expect(recipients).toEqual([{ phone: '01000000001', name: 'منى' }]);
});

test('the same number written two ways gets it once, and a long list is cut', async () => {
  mockStaff.c1 = [person('01000000001'), person('+201000000001'), person(null)];
  mockClaimed = Array.from({ length: 7 }, (_, i) => request('c1', 'email_send', {}, i));

  await runApprovalNotices();

  const { content, recipients } = mockDeliver.mock.calls[0][0];
  expect(recipients).toHaveLength(1);
  expect(content).toContain('5. ');
  expect(content).not.toContain('6. ');
  expect(content).toContain('و2 كمان');
});

test('a notice that reached nobody is logged as not sent', async () => {
  mockStaff.c1 = [person(null)];
  mockDeliver.mockResolvedValue({ success: false, reason: 'no_template_configured', sent: 0 });
  mockClaimed = [request('c1', 'email_send', {}, 1), request('c2', 'email_send', {}, 1)];

  expect(await runApprovalNotices()).toEqual({ companies: 2, notified: 0 });

  expect(mockDeliver).toHaveBeenCalledTimes(1);
  expect(mockLog.mock.calls.map(([row]) => [row.companyId, row.isSuccess, row.errorMessage])).toEqual([
    ['c1', false, 'no_phone_on_file'],
    ['c2', false, 'no_template_configured'],
  ]);
});

test('one company that fails does not stop the next', async () => {
  mockDeliver.mockRejectedValueOnce(new Error('boom'));
  mockClaimed = [request('c1', 'email_send', {}, 1), request('c2', 'email_send', {}, 2)];

  expect(await runApprovalNotices()).toEqual({ companies: 2, notified: 1 });
});

test('a tool without an Arabic name never shows its English one', async () => {
  mockClaimed = [request('c1', 'some_new_tool', {}, 1)];
  await runApprovalNotices();
  expect(mockDeliver.mock.calls[0][0].content).toContain('1. إجراء من الوكيل');
  expect(mockDeliver.mock.calls[0][0].content).not.toContain('some_new_tool');
});

test('nothing waiting sends nothing', async () => {
  mockClaimed = [];
  expect(await runApprovalNotices()).toEqual({ companies: 0, notified: 0 });
  expect(mockDeliver).not.toHaveBeenCalled();
});
