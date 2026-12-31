const express = require('express');
const request = require('supertest');

let mockUser;
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = mockUser;
    next();
  },
}));
jest.mock('../../services/aiServiceAdminClient', () => ({
  listAgents: jest.fn(async () => []),
  chatWithAgent: jest.fn(async () => ({ reply: 'ok' })),
  stopAgentChat: jest.fn(async () => ({ stopped: true })),
}));
jest.mock('../../services/aiSdkClient', () => ({
  getDraft: jest.fn(async () => null),
  listApprovals: jest.fn(async () => ({ approvals: [], count: 0 })),
  resumeWorkflow: jest.fn(async () => ({ status: 'ok' })),
}));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    activityLog: { create: jest.fn(async () => ({})) },
  }),
}));
jest.mock('../../services/teamRoomSessionService', () => ({
  listRooms: jest.fn(async () => [{ id: 'room_1', title: 'غرفة تجريبية', runCount: 1, pendingDraftsCount: 0 }]),
  getRoom: jest.fn(async (_cid, id) => (id === 'room_1' ? { id: 'room_1', title: 'غرفة تجريبية', runs: [] } : null)),
  getRun: jest.fn(async (_cid, id) => {
    if (id === 'run_1') {
      return { id: 'run_1', roomId: 'room_1', goal: 'عرض الصيف', status: 'completed', plan: [], contributions: [], synthesis: 'ملخص محفوظ', conflicts: [], nextSteps: [], drafts: [] };
    }
    if (id === 'run_orphan') {
      return { id: 'run_orphan', roomId: 'room_1', goal: 'جولة معلّقة', status: 'running', plan: [], contributions: [], synthesis: '', conflicts: [], nextSteps: [], drafts: [] };
    }
    return null;
  }),
  updateRun: jest.fn(async (_cid, id, patch) => ({ id, ...patch })),
  countActiveRuns: jest.fn(async () => 0),
  findDraftConflictContext: jest.fn(async () => new Map()),
  syncDraftDecisionByDraftId: jest.fn(async () => 1),
  renameRoom: jest.fn(async (_cid, id, title) => (id === 'room_1' ? { id: 'room_1', title } : null)),
  deleteRoom: jest.fn(async (_cid, id) => ({ deleted: id === 'room_1' })),
  cancelPlannedRun: jest.fn(async (_cid, id) => ({ cancelled: id === 'run_1' })),
  updateDraftDecision: jest.fn(async (_cid, runId, draftId, { status }) =>
    runId === 'run_1' ? { id: runId, drafts: [{ id: draftId, status }] } : null,
  ),
  getTelemetrySummary: jest.fn(async ({ companyId, days }) => ({
    days: Number(days) || 30,
    scope: companyId ? 'company' : 'all',
    companyId: companyId || null,
    totals: { totalRuns: 3, totalTokens: 12000, estimatedCostUsd: 0.0042 },
    byEffort: { fast: 1, standard: 1, deep: 1 },
    byWaveAction: { halt_early: 1, adjust: 0, spawn_agent: 0, peer_verify: 1, checkpoint_pause: 0 },
    recentRuns: [],
  })),
}));
jest.mock('../../services/teamRoomScheduleService', () => ({
  listSchedules: jest.fn(async () => [{ id: 'tsched_1', title: 'مراجعة الراكد', goal: 'افحص المخزون', cadence: 'weekly', enabled: true }]),
  createSchedule: jest.fn(async (input) => ({ id: 'tsched_new', ...input })),
  updateSchedule: jest.fn(async (_cid, id, patch) => (id === 'tsched_1' ? { id, ...patch } : null)),
  deleteSchedule: jest.fn(async (_cid, id) => ({ deleted: id === 'tsched_1' })),
  executeScheduleNow: jest.fn(async (_cid, id) => (id === 'tsched_1' ? { started: true, roomId: 'room_sched_1' } : null)),
}));
jest.mock('../../services/teamRoomOrchestratorService', () => ({
  runTeamOrchestration: jest.fn(async ({ emit }) => {
    emit('room_created', { roomId: 'room_1', runId: 'run_1', bundleId: 'run_1', title: 'عرض' });
    emit('team_finished', { roomId: 'room_1', runId: 'run_1', bundleId: 'run_1', summaries: [], drafts: [], synthesis: 'ملخص', stopped: false });
  }),
  stopTeamRun: jest.fn(async () => ({ stopped: true, cancelledThreads: 1 })),
  countActiveRunsForCompany: jest.fn(() => 0),
}));

const aiSdkClient = require('../../services/aiSdkClient');
const teamRoomSessionService = require('../../services/teamRoomSessionService');
const teamRoomOrchestratorService = require('../../services/teamRoomOrchestratorService');
const router = require('../../routes/agentControlRoutes');
const approvalRouter = require('../../routes/agentApprovalRoutes');
const app = express().use(express.json()).use('/agent', router).use('/approvals', approvalRouter);

beforeEach(() => jest.clearAllMocks());

describe('Team Room routes — RBAC & API contract', () => {
  const managerOnlyEndpoints = [
    ['post', '/agent/agents/orchestrate'],
    ['post', '/agent/agents/orchestrate/stream'],
    ['get', '/agent/team-rooms'],
    ['get', '/agent/team-rooms/room_1'],
    ['patch', '/agent/team-rooms/room_1'],
    ['delete', '/agent/team-rooms/room_1'],
    ['get', '/agent/team-rooms/runs/run_1/stream'],
    ['post', '/agent/team-rooms/runs/run_1/stop'],
    ['delete', '/agent/team-rooms/runs/run_1'],
    ['patch', '/agent/team-rooms/runs/run_1/drafts/d1'],
  ];

  test.each(managerOnlyEndpoints)('blocks non-manager employee on %s %s with 403 MANAGERS_ONLY', async (method, path) => {
    mockUser = { id: 'u1', companyId: 'c1', role: 'AGENT', userPermissions: [] };
    const res = await request(app)[method](path).send({ goal: 'test', title: 'x', status: 'approved' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('MANAGERS_ONLY');
  });

  test('lists, gets, renames, deletes team rooms and updates draft decisions for OWNER', async () => {
    mockUser = { id: 'u1', companyId: 'c1', role: 'OWNER' };

    const listRes = await request(app).get('/agent/team-rooms');
    expect(listRes.status).toBe(200);
    expect(listRes.body.rooms).toHaveLength(1);

    const getMissing = await request(app).get('/agent/team-rooms/not_found');
    expect(getMissing.status).toBe(404);

    const renameRes = await request(app).patch('/agent/team-rooms/room_1').send({ title: 'خطة العيد' });
    expect(renameRes.status).toBe(200);
    expect(renameRes.body.room.title).toBe('خطة العيد');

    const badStatus = await request(app).patch('/agent/team-rooms/runs/run_1/drafts/d1').send({ status: 'invalid' });
    expect(badStatus.status).toBe(400);

    const draftRes = await request(app).patch('/agent/team-rooms/runs/run_1/drafts/d1').send({ status: 'approved' });
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.run.drafts[0].status).toBe('approved');

    const stopRes = await request(app).post('/agent/team-rooms/runs/run_1/stop');
    expect(stopRes.status).toBe(200);
    expect(stopRes.body.stopped).toBe(true);

    const cancelRes = await request(app).delete('/agent/team-rooms/runs/run_1');
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.cancelled).toBe(true);

    const delRes = await request(app).delete('/agent/team-rooms/room_1');
    expect(delRes.status).toBe(200);
  });

  test('streams SSE frames on POST /agent/agents/orchestrate/stream and validates empty, oversized goal, and attachment caps', async () => {
    mockUser = { id: 'u1', companyId: 'c1', role: 'COMPANY_ADMIN' };

    const empty = await request(app).post('/agent/agents/orchestrate/stream').send({ goal: '   ' });
    expect(empty.status).toBe(400);

    const tooLong = await request(app).post('/agent/agents/orchestrate/stream').send({ goal: 'أ'.repeat(12_001) });
    expect(tooLong.status).toBe(413);

    const tooManyAtts = await request(app).post('/agent/agents/orchestrate/stream').send({
      goal: 'اختبار',
      attachments: [{}, {}, {}, {}, {}],
    });
    expect(tooManyAtts.status).toBe(400);

    const res = await request(app).post('/agent/agents/orchestrate/stream').send({
      goal: 'جهّز عرض الصيف',
      effort: 'deep',
      budgetTokens: 90000,
      pauseForApprovals: true,
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.text).toContain('event: room_created');
    expect(res.text).toContain('event: team_finished');

    // Resuming from a mid-run checkpoint does NOT require a non-empty goal
    const resumeRes = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ resumeCheckpointRunId: 'run_1' });
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.text).toContain('event: team_finished');

    const replayMissing = await request(app).get('/agent/team-rooms/runs/run_missing/stream');
    expect(replayMissing.status).toBe(404);

    const replayOk = await request(app).get('/agent/team-rooms/runs/run_1/stream');
    expect(replayOk.status).toBe(200);
    expect(replayOk.headers['content-type']).toContain('text/event-stream');
    expect(replayOk.text).toContain('ملخص محفوظ');
    expect(replayOk.text).toContain('event: team_finished');
  });

  test('H7, H11, H12, H1, M5: rejects malformed retryRunId, oversized approvedPlan, bad attachment MIME, concurrent run limit 429, forged draft approval 409, and emits team_error for orphaned running run', async () => {
    mockUser = { id: 'u1', companyId: 'c1', role: 'OWNER' };

    // H7: retryRunId without retryAgentId -> 400
    const badRetry = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'إعادة', retryRunId: 'run_1' });
    expect(badRetry.status).toBe(400);

    // H11: approvedPlan > 20 items -> 400
    const hugePlan = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'خطة', approvedPlan: Array.from({ length: 21 }, (_, i) => ({ agentId: `a${i}` })) });
    expect(hugePlan.status).toBe(400);

    // H11: invalid image MIME prefix -> 400
    const badMime = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'صورة', attachments: [{ type: 'image', data_url: 'data:text/html;base64,PHNjcmlwdD4=' }] });
    expect(badMime.status).toBe(400);

    // H12: invalid clientRunId -> 400, already-used clientRunId -> 409
    const badClientId = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'اختبار', clientRunId: '../evil' });
    expect(badClientId.status).toBe(400);

    const dupClientId = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'اختبار', clientRunId: 'run_1' });
    expect(dupClientId.status).toBe(400); // too short (<8 chars after run_)

    teamRoomSessionService.getRun.mockResolvedValueOnce({ id: 'run_existing_1234', status: 'completed' });
    const collisionClientId = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'اختبار', clientRunId: 'run_existing_1234' });
    expect(collisionClientId.status).toBe(409);

    // H11: max 3 concurrent runs per company -> 429
    teamRoomOrchestratorService.countActiveRunsForCompany.mockReturnValueOnce(3);
    const rateLimited = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'جولة رابعة' });
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.body.error).toBe('CONCURRENT_RUN_LIMIT');

    // H1: forged PATCH /drafts/:draftId status='approved' rejected with 409 when AI service says 'pending'
    aiSdkClient.getDraft.mockResolvedValueOnce({ id: 'd1', status: 'pending' });
    const forgedApprove = await request(app)
      .patch('/agent/team-rooms/runs/run_1/drafts/d1')
      .send({ status: 'approved' });
    expect(forgedApprove.status).toBe(409);
    expect(forgedApprove.body.error).toBe('DRAFT_NOT_APPROVED');

    // H12 / M5: GET /team-rooms/runs/run_orphan/stream emits team_error (not fake team_finished) and marks DB failed
    const orphanRes = await request(app).get('/agent/team-rooms/runs/run_orphan/stream');
    expect(orphanRes.status).toBe(200);
    expect(orphanRes.text).toContain('event: team_error');
    expect(orphanRes.text).not.toContain('event: team_finished');
    expect(teamRoomSessionService.updateRun).toHaveBeenCalledWith(
      'c1',
      'run_orphan',
      expect.objectContaining({ status: 'failed' }),
    );
  });

  test('H11 & L2: agentApprovalRoutes enforces conflictGroupId mutual exclusion on approve & batch-approve and supports SUPER_ADMIN ?companyId= override', async () => {
    mockUser = { id: 'u1', username: 'owner', companyId: 'c1', role: 'OWNER' };

    // Single approve blocked with 409 when sibling in same conflictGroupId is already approved
    teamRoomSessionService.findDraftConflictContext.mockResolvedValueOnce(
      new Map([
        [
          'd_30',
          {
            runId: 'run_1',
            conflictGroupId: 'cg_1',
            draft: { id: 'd_30', status: 'pending', conflictGroupId: 'cg_1' },
            siblings: [
              { id: 'd_15', status: 'approved', conflictGroupId: 'cg_1' },
              { id: 'd_30', status: 'pending', conflictGroupId: 'cg_1' },
            ],
          },
        ],
      ]),
    );
    const conflictSingle = await request(app).post('/approvals/d_30/approve').send({});
    expect(conflictSingle.status).toBe(409);
    expect(conflictSingle.body.error).toBe('DRAFT_CONFLICT_GROUP_ALREADY_APPROVED');
    expect(conflictSingle.body.conflictingDraftId).toBe('d_15');
    expect(aiSdkClient.resumeWorkflow).not.toHaveBeenCalled();

    // Batch approve blocked with 409 when 2 drafts in the same batch share a conflictGroupId
    aiSdkClient.listApprovals.mockResolvedValueOnce({
      approvals: [
        { draft_id: 'd_15', action_type: 'discount_create' },
        { draft_id: 'd_30', action_type: 'discount_create' },
      ],
      count: 2,
    });
    teamRoomSessionService.findDraftConflictContext.mockResolvedValueOnce(
      new Map([
        [
          'd_15',
          { runId: 'run_1', conflictGroupId: 'cg_1', siblings: [{ id: 'd_15', status: 'pending' }, { id: 'd_30', status: 'pending' }] },
        ],
        [
          'd_30',
          { runId: 'run_1', conflictGroupId: 'cg_1', siblings: [{ id: 'd_15', status: 'pending' }, { id: 'd_30', status: 'pending' }] },
        ],
      ]),
    );
    const conflictBatch = await request(app)
      .post('/approvals/batch-approve')
      .send({ items: [{ id: 'd_15' }, { id: 'd_30' }] });
    expect(conflictBatch.status).toBe(409);
    expect(conflictBatch.body.error).toBe('DRAFT_CONFLICT_GROUP_BATCH_DUPLICATE');
    expect(aiSdkClient.resumeWorkflow).not.toHaveBeenCalled();

    // L2: SUPER_ADMIN with own companyId can override target company via ?companyId=
    mockUser = { id: 'sa1', username: 'super', companyId: 'c_admin', role: 'SUPER_ADMIN' };
    aiSdkClient.listApprovals.mockResolvedValueOnce({ approvals: [], count: 0 });
    const saList = await request(app).get('/approvals?companyId=c_target&status=pending');
    expect(saList.status).toBe(200);
    expect(aiSdkClient.listApprovals).toHaveBeenCalledWith({ companyId: 'c_target', status: 'pending' });
  });

  test('v4.1: Telemetry endpoint enforces SUPER_ADMIN for scope=all and Schedule CRUD + run-now routes work with RBAC', async () => {
    // Non-manager blocked
    mockUser = { id: 'u_emp', companyId: 'c1', role: 'AGENT', userPermissions: [] };
    expect((await request(app).get('/agent/team-rooms/telemetry')).status).toBe(403);
    expect((await request(app).get('/agent/team-rooms/schedules')).status).toBe(403);

    // OWNER requesting scope=all is forced down to their own companyId (never leaks cross-tenant telemetry)
    mockUser = { id: 'u1', companyId: 'c1', role: 'OWNER' };
    const ownerTel = await request(app).get('/agent/team-rooms/telemetry?scope=all&days=14');
    expect(ownerTel.status).toBe(200);
    expect(ownerTel.body.telemetry.scope).toBe('company');
    expect(ownerTel.body.telemetry.companyId).toBe('c1');

    // SUPER_ADMIN requesting scope=all gets platform-wide telemetry
    mockUser = { id: 'sa1', companyId: 'c1', role: 'SUPER_ADMIN' };
    const superTel = await request(app).get('/agent/team-rooms/telemetry?scope=all&days=30');
    expect(superTel.status).toBe(200);
    expect(superTel.body.telemetry.scope).toBe('all');

    // Schedule CRUD + run-now
    mockUser = { id: 'u1', companyId: 'c1', role: 'OWNER' };
    const listRes = await request(app).get('/agent/team-rooms/schedules');
    expect(listRes.status).toBe(200);
    expect(listRes.body.schedules).toHaveLength(1);

    const emptyGoal = await request(app).post('/agent/team-rooms/schedules').send({ title: 'فارغ', goal: '   ' });
    expect(emptyGoal.status).toBe(400);

    const createRes = await request(app).post('/agent/team-rooms/schedules').send({
      title: 'فحص الخميس',
      goal: 'راجع الراكد وجهز عرض',
      cadence: 'weekly',
      dayOfWeek: 4,
      timeOfDay: '09:00',
      effort: 'standard',
      peerReview: true,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.schedule.id).toBe('tsched_new');

    const patchRes = await request(app).patch('/agent/team-rooms/schedules/tsched_1').send({ enabled: false });
    expect(patchRes.status).toBe(200);

    const runNowRes = await request(app).post('/agent/team-rooms/schedules/tsched_1/run-now');
    expect(runNowRes.status).toBe(202);
    expect(runNowRes.body.roomId).toBe('room_sched_1');

    const delRes = await request(app).delete('/agent/team-rooms/schedules/tsched_1');
    expect(delRes.status).toBe(200);
  });
});
