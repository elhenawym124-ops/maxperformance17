'use strict';

describe('Package 3: Relational AgentPartner Tables & Legacy JSON Backfill', () => {
  let service;
  let mockPrisma;

  beforeEach(() => {
    jest.resetModules();
    const partners = new Map();
    const submissions = new Map();
    const payouts = new Map();

    const legacyDocs = new Map([
      ['agent_partners', {
        systemName: 'agent_partners',
        config: JSON.stringify({
          partners: {
            'comp-leg': {
              companyId: 'comp-leg',
              userId: 'usr-legacy-1',
              contactEmail: 'legacy@partner.test',
              contactName: 'Legacy Partner',
              companyName: 'Legacy Studio',
              status: 'ACTIVE',
              notes: 'migrated',
              revenueSharePct: 20,
              requestedAt: '2026-10-01T00:00:00.000Z',
            },
          },
        }),
      }],
      ['agent_partner_submissions', {
        systemName: 'agent_partner_submissions',
        config: JSON.stringify({
          submissions: {
            'sub-legacy-1': {
              id: 'sub-legacy-1',
              companyId: 'comp-leg',
              submittedByUserId: 'usr-legacy-1',
              status: 'APPROVED',
              contract: { slug: 'legacy-bot', name: 'Legacy Classifier Bot', monthlyPrice: 600 },
              createdAt: '2026-10-02T00:00:00.000Z',
              updatedAt: '2026-10-02T00:00:00.000Z',
            },
          },
        }),
      }],
      ['agent_partner_payouts', {
        systemName: 'agent_partner_payouts',
        config: JSON.stringify({
          payouts: {
            'pay-legacy-1': {
              id: 'pay-legacy-1',
              companyId: 'comp-leg',
              userId: 'usr-legacy-1',
              amount: 300,
              payoutMethod: 'INSTAPAY',
              accountDetails: '@legacy',
              status: 'PAID',
              createdAt: '2026-10-05T00:00:00.000Z',
              updatedAt: '2026-10-05T00:00:00.000Z',
            },
          },
        }),
      }],
    ]);

    mockPrisma = {
      $executeRawUnsafe: jest.fn(async () => 0),
      systemSettings: {
        findUnique: jest.fn(async ({ where }) => legacyDocs.get(where.systemName) || null),
      },
      agentPartner: {
        count: jest.fn(async () => partners.size),
        findMany: jest.fn(async () => [...partners.values()]),
        findUnique: jest.fn(async ({ where }) => partners.get(where.companyId) || null),
        upsert: jest.fn(async ({ where, create, update }) => {
          const existing = partners.get(where.companyId);
          const next = existing ? { ...existing, ...update } : { ...create };
          partners.set(where.companyId, next);
          return next;
        }),
      },
      agentPartnerSubmission: {
        findMany: jest.fn(async () => [...submissions.values()]),
        findUnique: jest.fn(async ({ where }) => submissions.get(where.id) || null),
        upsert: jest.fn(async ({ where, create, update }) => {
          const existing = submissions.get(where.id);
          const next = existing ? { ...existing, ...update } : { ...create };
          submissions.set(where.id, next);
          return next;
        }),
      },
      agentPartnerPayout: {
        findMany: jest.fn(async () => [...payouts.values()]),
        findUnique: jest.fn(async ({ where }) => payouts.get(where.id) || null),
        upsert: jest.fn(async ({ where, create, update }) => {
          const existing = payouts.get(where.id);
          const next = existing ? { ...existing, ...update } : { ...create };
          payouts.set(where.id, next);
          return next;
        }),
      },
    };

    jest.doMock('../../services/sharedDatabase', () => ({
      getSharedPrismaClient: () => mockPrisma,
      getSharedPrismaClientAsync: async () => mockPrisma,
    }));

    service = require('../../services/agentPartnerService');
  });

  it('backfills legacy systemSettings JSON into PostgreSQL relational tables once and exposes partner + payout terms', async () => {
    const partner = await service.getPartnerByCompany('comp-leg', mockPrisma);
    expect(partner).toBeTruthy();
    expect(partner.status).toBe('ACTIVE');
    expect(mockPrisma.agentPartner.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.agentPartnerSubmission.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.agentPartnerPayout.upsert).toHaveBeenCalledTimes(1);

    const payouts = await service.listPayoutRequests({ companyId: 'comp-leg' }, mockPrisma);
    expect(payouts).toHaveLength(1);
    expect(payouts[0].amount).toBe(300);

    const terms = service.getProgramTerms();
    expect(terms.revenueSharePct).toBe(20);
    expect(terms.minPayoutAmount).toBe(500);
  });
});
