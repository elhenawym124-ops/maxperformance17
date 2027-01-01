/** Who may approve an agent's action, and when a policy may approve it without anyone. */
const express = require('express');
const request = require('supertest');

let mockUser;
let mockPolicies = [];
let mockMembership = null;
let mockPending = [];
const mockResume = jest.fn(async () => ({ status: 'ok' }));
jest.mock('../../utils/verifyToken', () => ({ authenticateToken: (req, _res, next) => { req.user = mockUser; next(); } }));
jest.mock('../../services/aiSdkClient', () => ({
  resumeWorkflow: (...args) => mockResume(...args),
  listApprovals: async () => ({ approvals: mockPending }),
  healthCheck: async () => true,
}));
jest.mock('../../services/whatsapp/WhatsAppNotificationService', () => ({ sendViaLocalWhatsApp: async () => ({ success: true }) }));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    $executeRawUnsafe: async () => 1,
    $queryRawUnsafe: async (sql, _company, tool) => {
      if (sql.includes('FROM public.agent_approval_policies')) return mockPolicies.filter((p) => p.tool === tool || p.tool === '*');
      if (sql.includes('FROM public.agent_auto_approved_log')) return [{ cnt: 0, total_amount: 0 }];
      return [];
    },
    userCompany: { findFirst: async () => mockMembership, findMany: async () => [] },
    user: { findFirst: async () => null },
    company: { findUnique: async () => ({ name: 'x' }) },
    activityLog: { create: async () => ({}) },
  }),
}));

const routes = require('../../routes/agentApprovalRoutes');
const app = express().use(express.json()).use('/a', routes);
const service = { id: 'ai', service: true, companyId: 'c1' };
const everything = { id: 'full', tool: '*', allowAllTools: true, enabled: true };

beforeEach(() => { mockResume.mockClear(); mockPolicies = []; mockMembership = null; mockPending = []; });

describe('an employee approving by hand', () => {
  const approve = async (tool, args = {}) => {
    mockUser = { id: 'emp', role: 'AGENT', companyId: 'c1', userPermissions: [] };
    mockPending = [{ draft_id: 'd1', action_type: tool, action_args: args }];
    return (await request(app).post('/a/d1/approve').send({})).status;
  };

  test.each(['email_send', 'agency_payment_record', 'agency_payment_reverse', 'hr_employee_status_update', 'agent_spawn',
    'payment_methods_configure', 'order_refund', 'orders_bulk_status_update', 'a_tool_added_next_year'])('%s waits for a manager', async (tool) => {
    expect(await approve(tool)).toBe(403);
    expect(mockResume).not.toHaveBeenCalled();
  });

  test.each(['hr_leave_request_create', 'shipping_thread_reply', 'scheduler_create_job', 'competitor.save'])('%s is theirs to approve', async (tool) => {
    expect(await approve(tool)).toBe(200);
  });

  test('on a computer, only what they asked for themselves', async () => {
    expect(await approve('desktop_browser_act', { user_id: 'emp' })).toBe(200);
    expect(await approve('desktop_browser_act', { user_id: 'boss' })).toBe(403);
    expect(await approve('desktop_workspace_write')).toBe(403);
  });
});

describe('full permissions', () => {
  const evaluate = async (body) => {
    mockUser = service;
    mockPolicies = [everything];
    return (await request(app).post('/a/internal/evaluate').send({ actionType: 'order_refund', actionArgs: { amount: 50 }, ...body })).body.allowed;
  };

  test('run for a manager, as the company records them', async () => {
    mockMembership = { role: 'OWNER', roleRef: { key: 'OWNER' } };
    expect(await evaluate({ actorUserId: 'boss', channelType: 'owner_studio' })).toBe(true);
  });

  test('do not run on the word of the chat', async () => {
    mockMembership = { role: 'AGENT', roleRef: null };
    expect(await evaluate({ actorUserId: 'emp', actorRole: 'OWNER', channelType: 'owner_studio' })).toBe(false);
    mockMembership = null;
    expect(await evaluate({ actorRole: 'OWNER', channelType: 'owner_studio' })).toBe(false);
  });

  test('a custom role that keeps an old value is read by its own name', async () => {
    mockMembership = { role: 'OWNER', roleRef: { key: 'CUSTOM_SALES' } };
    expect(await evaluate({ actorUserId: 'emp', channelType: 'owner_studio' })).toBe(false);
  });

  test('run in a job the owner scheduled, never in a customer chat', async () => {
    expect(await evaluate({ channelType: 'scheduled' })).toBe(true);
    expect(await evaluate({ channelType: 'customer' })).toBe(false);
  });
});

describe('a request already waiting for a person', () => {
  const notify = async (actionType, actionArgs = {}) => {
    mockUser = service;
    return (await request(app).post('/a/internal/notify').send({ draftId: 'd1', actionType, actionArgs })).body.autoApproved === true;
  };

  test('is not approved by full permissions', async () => {
    mockPolicies = [everything];
    for (const tool of ['order_refund', 'order_cancel', 'email_send', 'payment_execute']) expect(await notify(tool, { amount: 5 })).toBe(false);
    expect(mockResume).not.toHaveBeenCalled();
  });

  test('is approved by a policy for that very tool', async () => {
    mockPolicies = [{ id: 'p', tool: 'report_platform_request', dailyLimit: 25, enabled: true }];
    expect(await notify('report_platform_request')).toBe(true);
  });

  test('a cancellation waits even with its own policy: nobody here knows whether staff or a customer asked', async () => {
    mockPolicies = [{ id: 'p', tool: 'order_cancel', dailyLimit: 25, enabled: true }];
    expect(await notify('order_cancel')).toBe(false);
    expect(mockResume).not.toHaveBeenCalled();
  });

  test('a browser action is not judged again by the address it names', async () => {
    mockPolicies = [{ id: 'p', tool: 'desktop_browser_act', allowedDomains: ['ok.com'], enabled: true }];
    expect(await notify('desktop_browser_act', { url: 'https://ok.com' })).toBe(false);
  });
});
