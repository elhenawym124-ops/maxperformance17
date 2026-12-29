/** Ad actions the media buyer agent asks for: who may approve them, and where the outcome shows. */
const express = require('express');
const request = require('supertest');

let mockUser;
const mockResume = jest.fn();
const mockPending = jest.fn();
const mockAdsChat = { getSession: jest.fn(), appendMessage: jest.fn() };

jest.mock('../../utils/verifyToken', () => ({ authenticateToken: (req, _res, next) => { req.user = mockUser; next(); } }));
jest.mock('../../services/aiSdkClient', () => ({
  resumeWorkflow: (...args) => mockResume(...args),
  listApprovals: async () => ({ approvals: mockPending() }),
}));
jest.mock('../../services/agentStudioSessionService', () => ({ getSession: async () => null }));
jest.mock('../../services/marketingCopilotSessionService', () => mockAdsChat);
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({ activityLog: { create: jest.fn() } }),
}));

const app = express().use(express.json()).use(require('../../routes/agentApprovalRoutes'));

const as = (role, userPermissions = []) => { mockUser = { id: 'u', username: 'u', role, userPermissions, companyId: 'c1' }; };
const approve = (id, body = {}) => request(app).post(`/${id}/approve`).send(body);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockResume.mockResolvedValue({ status: 'ok', result_summary: 'تم' });
  mockPending.mockReturnValue([
    { draft_id: 'budget', action_type: 'facebook_ad.update_budget' },
    { draft_id: 'bulk', action_type: 'facebook_ad.bulk_action' },
    { draft_id: 'account', action_type: 'facebook_ad_account_connect' },
    { draft_id: 'pixel', action_type: 'storefront_pixel_configure' },
    { draft_id: 'refund', action_type: 'order_refund' },
    { draft_id: 'note', action_type: 'knowledge_create_faq' },
    { draft_id: 'leadassign', action_type: 'education_demo_lead_assign' },
  ]);
});
afterEach(() => jest.restoreAllMocks());

it.each([
  ['OWNER', [], 200],
  ['MANAGER', [], 200],
  ['MARKETER', ['marketing.campaigns'], 200],
  ['AGENT', ['orders.view'], 403],
])('%s with %j approving an ad action gets %i', async (role, permissions, expected) => {
  as(role, permissions);
  const ids = ['budget', 'bulk', 'account', 'pixel'];
  for (const id of ids) expect((await approve(id)).status).toBe(expected);
  expect(mockResume).toHaveBeenCalledTimes(expected === 200 ? ids.length : 0);
});

it('a bulk change done in part is told as such, neither as a success nor as a failure', async () => {
  as('OWNER');
  mockResume.mockResolvedValue({ status: 'ok', partial: true, action_type: 'facebook_ad_bulk_action', result_summary: 'اتوقف 24 من 26 حملة.' });
  const { note } = (await approve('bulk')).body;
  expect(note).toBe('[بوابة الموافقات] تم اعتماد «إجراء جماعي على الإعلانات» واتنفذ جزء منه بس — اتوقف 24 من 26 حملة.');
});

it('the campaigns permission covers ads only', async () => {
  as('MARKETER', ['marketing.campaigns']);
  expect((await approve('refund')).status).toBe(403);
  expect((await approve('note')).status).toBe(200);
});

it('demo day lead assignment needs an approver role or the demo day permission', async () => {
  as('MARKETER', ['marketing.campaigns']);
  expect((await approve('leadassign')).status).toBe(403);
  as('AGENT', ['education.demoday.manage']);
  expect((await approve('leadassign')).status).toBe(200);
  as('AGENT', ['education.view']);
  expect((await approve('leadassign')).status).toBe(403);
});

it('a batch goes by the stored action, not the one the caller names', async () => {
  as('AGENT');
  const { body } = await request(app).post('/batch-approve').send({
    items: [{ id: 'refund', tool: 'note' }, { id: 'budget', tool: 'note' }, { id: 'note' }, { id: 'gone' }],
  });
  expect(body.results.map(({ id, ok }) => [id, ok])).toEqual([['refund', false], ['budget', false], ['note', true], ['gone', false]]);
  expect(mockResume.mock.calls.map(([call]) => call.draftId)).toEqual(['note']);
});

describe('the ads page chat', () => {
  beforeEach(() => { as('OWNER'); mockAdsChat.getSession.mockResolvedValue({ id: 'mb_sess_1' }); });

  it('keeps the outcome, with the drafts to publish', async () => {
    const drafts = [{ draft_id: 'd1', headline: 'خصم' }];
    mockResume.mockResolvedValue({ status: 'ok', drafts });
    const { body } = await approve('budget', { threadId: 'mb_sess_1' });
    expect(body.drafts).toEqual(drafts);
    expect(mockAdsChat.appendMessage).toHaveBeenCalledWith('c1', 'mb_sess_1', expect.objectContaining({
      sender: 'agent', text: body.note, toolCalls: [expect.objectContaining({ result: { drafts } })],
    }));
  });

  it('keeps a failure as a failure', async () => {
    mockResume.mockResolvedValue({ status: 'error', result_summary: 'الميزانية موزعة' });
    const { body } = await approve('budget', { threadId: 'mb_sess_1' });
    expect(body.approvalStatus).toBe('error');
    expect(mockAdsChat.appendMessage.mock.calls[0][2]).toMatchObject({ toolCalls: null, text: expect.stringContaining('الميزانية موزعة') });
  });

  it('writes nothing for a thread that is not one of its chats', async () => {
    mockAdsChat.getSession.mockResolvedValue(null);
    expect((await approve('budget', { threadId: 'other' })).status).toBe(200);
    expect(mockAdsChat.appendMessage).not.toHaveBeenCalled();
  });
});
