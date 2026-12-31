const express = require('express');
const request = require('supertest');

let mockCurrentUser;
let mockPolicies;
let mockUsedToday;
const mockExecute = jest.fn();
const mockActivity = jest.fn();

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    if (!mockCurrentUser) return res.status(401).json({ error: 'Authentication required' });
    req.user = mockCurrentUser;
    return next();
  },
}));

jest.mock('../../services/aiSdkClient', () => ({ resumeWorkflow: jest.fn(), listApprovals: jest.fn() }));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    $executeRawUnsafe: (...args) => mockExecute(...args),
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('FROM public.agent_approval_policies')) {
        if (mockPolicies instanceof Error) throw mockPolicies;
        return mockPolicies;
      }
      if (sql.includes('FROM public.agent_auto_approved_log')) return [{ cnt: mockUsedToday }];
      return [];
    },
    activityLog: { create: (...args) => mockActivity(...args) },
  }),
}));

const agentApprovalRoutes = require('../../routes/agentApprovalRoutes');

const recorded = () => mockExecute.mock.calls.filter(([sql]) => sql.includes('INSERT INTO public.agent_auto_approved_log'));

describe('POST /internal/evaluate: may this action run now under a trust policy', () => {
  let app;
  const ask = (body) => request(app).post('/api/v1/agent/approvals/internal/evaluate').send(body);

  beforeEach(() => {
    jest.clearAllMocks();
    mockExecute.mockResolvedValue(1);
    mockCurrentUser = { id: 'ai-service', service: true, companyId: 'company-1' };
    mockPolicies = [{ id: 'pol_1', tool: 'discount_create', maxValue: 20, dailyLimit: 5, enabled: true }];
    mockUsedToday = 0;
    app = express();
    app.use(express.json());
    app.use('/api/v1/agent/approvals', agentApprovalRoutes);
  });

  test('allows an action inside the ceiling, counts it and writes it to the activity log', async () => {
    const res = await ask({ actionType: 'discount_create', actionArgs: { discount_percent: 10 }, agentId: 'agent-1' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, allowed: true, policyId: 'pol_1' });
    expect(recorded()).toHaveLength(1);
    expect(recorded()[0].slice(2, 5)).toEqual(['company-1', 'pol_1', 'discount_create']);
    expect(mockActivity).toHaveBeenCalledTimes(1);
    expect(mockActivity.mock.calls[0][0].data).toMatchObject({ companyId: 'company-1', action: 'AGENT_APPROVAL_AUTO_POLICY', targetId: 'pol_1' });
  });

  test('is closed to everyone but the AI service', async () => {
    mockCurrentUser = { id: 'user-1', role: 'OWNER', companyId: 'company-1' };

    const res = await ask({ actionType: 'discount_create', actionArgs: { discount_percent: 10 } });

    expect(res.status).toBe(403);
    expect(recorded()).toHaveLength(0);
  });

  test.each([
    ['no policy for the tool', () => { mockPolicies = []; }, { actionType: 'discount_create', actionArgs: { discount_percent: 10 } }],
    ['a value over the ceiling', () => {}, { actionType: 'discount_create', actionArgs: { discount_percent: 50 } }],
    ['a money tool with no value', () => {}, { actionType: 'discount_create', actionArgs: {} }],
    ['the daily limit already used', () => { mockUsedToday = 5; }, { actionType: 'discount_create', actionArgs: { discount_percent: 10 } }],
    ['a tool that is never automatic', () => {
      mockPolicies = [{ id: 'pol_2', tool: 'update_agent_instructions', maxValue: null, dailyLimit: 5, enabled: true }];
    }, { actionType: 'update_agent_instructions', actionArgs: { content: 'x' } }],
    ['a database error', () => { mockPolicies = new Error('db down'); }, { actionType: 'discount_create', actionArgs: { discount_percent: 10 } }],
  ])('waits for a person on %s', async (_name, arrange, body) => {
    arrange();

    const res = await ask(body);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, allowed: false });
    expect(recorded()).toHaveLength(0);
    expect(mockActivity).not.toHaveBeenCalled();
  });

  test('evaluates desktop_browser_act against server-tracked desktop profile URL and userCompany role', async () => {
    const bridge = require('../../services/agentDesktopBridgeService');
    bridge._resetForTests();
    bridge.registerBridge({
      companyId: 'company-1',
      deviceId: 'dev_1',
      userId: 'user-owner',
      browserProfiles: [{ profileId: 'default', url: 'https://maxp.online/auth/login', title: 'Login' }],
    });
    mockPolicies = [
      {
        id: 'pol_browser',
        tool: 'desktop_browser_act',
        allowedDomains: ['maxp.online'],
        dailyLimit: 20,
        enabled: true,
      },
    ];

    const ok = await ask({
      actionType: 'desktop_browser_act',
      actionArgs: {
        action: 'batch',
        profile_id: 'default',
        steps: [
          { action: 'type', selector: '#email', text: 'a@maxp.online' },
          { action: 'click', selector: 'button[type=submit]' },
        ],
      },
      agentId: 'agent-1',
      actorUserId: 'user-owner',
      channelType: 'owner_studio',
    });

    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ success: true, allowed: true, policyId: 'pol_browser' });

    bridge.registerBridge({
      companyId: 'company-1',
      deviceId: 'dev_1',
      userId: 'user-owner',
      browserProfiles: [{ profileId: 'default', url: 'https://untrusted.example.com', title: 'Other' }],
    });

    const blocked = await ask({
      actionType: 'desktop_browser_act',
      actionArgs: { action: 'click', profile_id: 'default', selector: 'button' },
      agentId: 'agent-1',
      actorUserId: 'user-owner',
      channelType: 'owner_studio',
    });
    expect(blocked.status).toBe(200);
    expect(blocked.body).toEqual({ success: true, allowed: false });
    bridge._resetForTests();
  });
});
