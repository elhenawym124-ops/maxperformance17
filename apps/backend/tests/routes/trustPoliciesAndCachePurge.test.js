const express = require('express');
const request = require('supertest');

describe('Trust policies expiry & internal product cache purge', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test('agentTrustPolicyService createPolicy supports expiresInDays and evaluatePolicy filters unexpired rows', async () => {
    const executed = [];
    const mockPrisma = {
      $executeRawUnsafe: jest.fn(async (sql, ...params) => {
        executed.push({ sql, params });
        return 1;
      }),
      $queryRawUnsafe: jest.fn(async (sql) => {
        if (sql.includes('FROM public.agent_approval_policies')) {
          return [{ id: 'pol_1', tool: 'facebook_ad_update_status', maxValue: null, dailyLimit: 10, enabled: true }];
        }
        if (sql.includes('FROM public.agent_auto_approved_log')) {
          return [{ cnt: 2 }];
        }
        return [];
      }),
    };

    jest.doMock('../../services/sharedDatabase', () => ({
      getSharedPrismaClient: () => mockPrisma,
    }));

    const svc = require('../../services/agentTrustPolicyService');
    const created = await svc.createPolicy('comp-1', {
      tool: 'facebook_ad_update_status',
      dailyLimit: 15,
      expiresInDays: 7,
      createdBy: 'owner-1',
    });

    expect(created.tool).toBe('facebook_ad_update_status');
    expect(created.expiresAt).toBeInstanceOf(Date);

    const evalRes = await svc.evaluatePolicy('comp-1', {
      tool: 'facebook_ad_update_status',
      args: { status: 'PAUSED' },
    });
    expect(evalRes.allowed).toBe(true);
    const selectCall = mockPrisma.$queryRawUnsafe.mock.calls.find((c) =>
      String(c[0]).includes('FROM public.agent_approval_policies')
    );
    expect(selectCall[0]).toContain('"expiresAt" IS NULL OR "expiresAt" > CURRENT_TIMESTAMP');
  });

  test('POST /api/v1/internal/products/purge-cache purges product caches with service token', async () => {
    process.env.AI_SERVICE_TOKEN = 'test-internal-token-123';
    const delPattern = jest.fn(async () => 1);
    const del = jest.fn(async () => 1);
    jest.doMock('../../services/redisCacheService', () => ({
      delPattern,
      del,
    }));

    const router = require('../../routes/internalCapabilitiesRoutes');
    const app = express();
    app.use(express.json());
    app.use('/api/v1/internal', router);

    const unauth = await request(app)
      .post('/api/v1/internal/products/purge-cache')
      .send({ companyId: 'comp-1' });
    expect(unauth.status).toBe(401);

    const res = await request(app)
      .post('/api/v1/internal/products/purge-cache')
      .set('Authorization', 'Bearer test-internal-token-123')
      .send({ companyId: 'comp-1', productId: 'prod-1' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(delPattern).toHaveBeenCalledWith('public_products:comp-1:*');
    expect(delPattern).toHaveBeenCalledWith('public_product_detail:comp-1:*');
    expect(del).toHaveBeenCalledWith('product_demand_signals:prod-1');
  });
});
