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
    userCompany: { findMany: jest.fn(async () => [{ role: 'OWNER', user: { phone: '01000000000' } }]) },
    company: { findUnique: jest.fn(async () => ({ name: 'متجر تجريبي' })) },
  }),
}));
jest.mock('../../services/whatsapp/WhatsAppNotificationService', () => ({
  sendViaLocalWhatsApp: jest.fn(async () => ({ success: true })),
}));
jest.mock('../../services/agentTrustPolicyService', () => ({
  NEVER_AUTO_APPROVE_TOOLS: new Set(['order_refund']),
  evaluatePolicy: jest.fn(async () => ({ allowed: false, policy: null })),
  recordAutoApproval: jest.fn(async () => ({})),
}));
jest.mock('../../services/teamRoomSessionService', () => ({
  listRooms: jest.fn(async () => [{ id: 'room_1', title: 'غرفة تجريبية', runCount: 1, pendingDraftsCount: 0 }]),
  getRoom: jest.fn(async (_cid, id) => (id === 'room_1' ? { id: 'room_1', title: 'غرفة تجريبية', runs: [] } : null)),
  runIdExists: jest.fn(async () => false),
  getRun: jest.fn(async (_cid, id) => {
    if (id === 'run_1') {
      return { id: 'run_1', roomId: 'room_1', goal: 'عرض الصيف', status: 'completed', plan: [], contributions: [], synthesis: 'ملخص محفوظ', conflicts: [], nextSteps: [], drafts: [] };
    }
    if (id === 'run_orphan') {
      return { id: 'run_orphan', roomId: 'room_1', goal: 'جولة معلّقة', status: 'running', updatedAt: new Date(Date.now() - 120_000).toISOString(), plan: [], contributions: [], synthesis: '', conflicts: [], nextSteps: [], drafts: [] };
    }
    if (id === 'run_fresh_running') {
      return { id: 'run_fresh_running', roomId: 'room_1', goal: 'جولة جارية', status: 'running', updatedAt: new Date().toISOString(), plan: [], contributions: [], synthesis: '', conflicts: [], nextSteps: [], drafts: [] };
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
  subscribeToTeamRunDistributed: jest.fn(async () => null),
}));

const aiSdkClient = require('../../services/aiSdkClient');
const agentTrustPolicyService = require('../../services/agentTrustPolicyService');
const whatsappNotificationService = require('../../services/whatsapp/WhatsAppNotificationService');
const teamRoomEventBus = require('../../services/teamRoomEventBus');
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

    aiSdkClient.getDraft.mockResolvedValueOnce({ id: 'd1', status: 'approved' });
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

  test('R2-C1: PATCH /drafts/:draftId fails closed (503 on AI down, 404 on missing, 409 on status mismatch for pending/rejected/approved)', async () => {
    mockUser = { id: 'u1', companyId: 'c1', role: 'OWNER' };

    // 1. AI service error / timeout -> 503 APPROVAL_VERIFICATION_UNAVAILABLE
    aiSdkClient.getDraft.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const downRes = await request(app).patch('/agent/team-rooms/runs/run_1/drafts/d1').send({ status: 'approved' });
    expect(downRes.status).toBe(503);
    expect(downRes.body.error).toBe('APPROVAL_VERIFICATION_UNAVAILABLE');

    // 2. Missing / foreign-tenant draft -> 404 DRAFT_NOT_FOUND
    aiSdkClient.getDraft.mockResolvedValueOnce(null);
    const missingRes = await request(app).patch('/agent/team-rooms/runs/run_1/drafts/d1').send({ status: 'approved' });
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.error).toBe('DRAFT_NOT_FOUND');

    // 3. Attempting to revert an already-approved draft back to 'pending' -> 409 DRAFT_STATUS_MISMATCH
    aiSdkClient.getDraft.mockResolvedValueOnce({ id: 'd1', status: 'executed' });
    const revertPending = await request(app).patch('/agent/team-rooms/runs/run_1/drafts/d1').send({ status: 'pending' });
    expect(revertPending.status).toBe(409);
    expect(revertPending.body.error).toBe('DRAFT_STATUS_MISMATCH');
    expect(revertPending.body.authoritativeStatus).toBe('executed');

    // 4. Attempting to mark an already-approved draft as 'rejected' -> 409 DRAFT_STATUS_MISMATCH
    aiSdkClient.getDraft.mockResolvedValueOnce({ id: 'd1', status: 'approved' });
    const forgeReject = await request(app).patch('/agent/team-rooms/runs/run_1/drafts/d1').send({ status: 'rejected' });
    expect(forgeReject.status).toBe(409);
    expect(forgeReject.body.error).toBe('DRAFT_STATUS_MISMATCH');

    // 5. Remote 'executed' satisfies 'approved' -> 200
    aiSdkClient.getDraft.mockResolvedValueOnce({ id: 'd1', status: 'executed' });
    const okExecuted = await request(app).patch('/agent/team-rooms/runs/run_1/drafts/d1').send({ status: 'approved' });
    expect(okExecuted.status).toBe(200);

    // 6. Remote 'expired' satisfies 'rejected' -> 200
    aiSdkClient.getDraft.mockResolvedValueOnce({ id: 'd1', status: 'expired' });
    const okRejected = await request(app).patch('/agent/team-rooms/runs/run_1/drafts/d1').send({ status: 'rejected' });
    expect(okRejected.status).toBe(200);
  });

  test('R2-C2: concurrent /:id/approve conflict lock, /batch-approve mid-loop conflict handling, and /internal/notify conflict skip (falls through to human notify, never 409)', async () => {
    teamRoomEventBus.resetForTests();
    mockUser = { id: 'u1', username: 'owner', companyId: 'c1', role: 'OWNER' };

    // 1. Concurrent /:id/approve on two competing drafts in cg_race: first holds lock while second gets 409 DRAFT_CONFLICT_GROUP_LOCKED
    let releaseFirstResume;
    let markFirstEntered;
    const firstEntered = new Promise((resolve) => {
      markFirstEntered = resolve;
    });
    aiSdkClient.resumeWorkflow.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseFirstResume = () => resolve({ status: 'ok' });
          markFirstEntered();
        }),
    );
    const raceMap = (id) =>
      new Map([
        [
          id,
          {
            runId: 'run_race',
            conflictGroupId: 'cg_race',
            draft: { id, status: 'pending', conflictGroupId: 'cg_race' },
            siblings: [
              { id: 'd_race_1', status: 'pending', conflictGroupId: 'cg_race' },
              { id: 'd_race_2', status: 'pending', conflictGroupId: 'cg_race' },
            ],
          },
        ],
      ]);
    teamRoomSessionService.findDraftConflictContext.mockImplementation(async (_cid, ids) => raceMap(ids[0]));

    // Kick off req1 immediately (.then() starts Supertest execution) and wait until it holds the lock inside resumeWorkflow
    const req1 = request(app).post('/approvals/d_race_1/approve').send({}).then((r) => r);
    await firstEntered;
    const req2Res = await request(app).post('/approvals/d_race_2/approve').send({});
    expect(req2Res.status).toBe(409);
    expect(req2Res.body.error).toBe('DRAFT_CONFLICT_GROUP_LOCKED');

    releaseFirstResume();
    const req1Res = await req1;
    expect(req1Res.status).toBe(200);
    expect(aiSdkClient.resumeWorkflow).toHaveBeenCalledTimes(1);

    // 2. /batch-approve: if a conflict group is locked mid-loop, records { ok: false } in results without returning 409 mid-loop
    aiSdkClient.resumeWorkflow.mockClear();
    aiSdkClient.listApprovals.mockResolvedValueOnce({
      approvals: [
        { draft_id: 'd_batch_ok', action_type: 'discount_create' },
        { draft_id: 'd_batch_cg', action_type: 'discount_create' },
      ],
      count: 2,
    });
    const externalLock = await teamRoomEventBus.acquireConflictGroupLock('c1', 'run_b', 'cg_busy', 60);
    teamRoomSessionService.findDraftConflictContext.mockImplementation(async (_cid, ids) => {
      const m = new Map();
      if (ids.includes('d_batch_cg')) {
        m.set('d_batch_cg', {
          runId: 'run_b',
          conflictGroupId: 'cg_busy',
          siblings: [{ id: 'd_batch_cg', status: 'pending' }, { id: 'd_batch_other', status: 'pending' }],
        });
      }
      return m;
    });
    const batchRes = await request(app)
      .post('/approvals/batch-approve')
      .send({ items: [{ id: 'd_batch_ok' }, { id: 'd_batch_cg' }] });
    await teamRoomEventBus.releaseConflictGroupLock('c1', 'run_b', 'cg_busy', externalLock.token);

    expect(batchRes.status).toBe(200);
    expect(batchRes.body.approvedCount).toBe(1);
    expect(batchRes.body.failedCount).toBe(1);
    expect(batchRes.body.results.find((r) => r.id === 'd_batch_ok').ok).toBe(true);
    expect(batchRes.body.results.find((r) => r.id === 'd_batch_cg').ok).toBe(false);

    // 3. /internal/notify: Trust policy allows auto-approve, but draft is in a conflictGroup -> MUST skip auto-approve,
    // NEVER return 409, and fall through to human notification (WhatsApp)
    aiSdkClient.resumeWorkflow.mockClear();
    whatsappNotificationService.sendViaLocalWhatsApp.mockClear();
    mockUser = { id: 'ai-service', role: 'AI_SERVICE', service: true, companyId: 'c1' };
    agentTrustPolicyService.evaluatePolicy.mockResolvedValueOnce({
      allowed: true,
      policy: { id: 'pol_auto' },
      amount: 10,
    });
    teamRoomSessionService.findDraftConflictContext.mockResolvedValueOnce(
      new Map([
        [
          'd_auto_conflict',
          {
            runId: 'run_1',
            conflictGroupId: 'cg_1',
            siblings: [
              { id: 'd_auto_conflict', status: 'pending' },
              { id: 'd_sibling', status: 'pending' },
            ],
          },
        ],
      ]),
    );
    const notifyRes = await request(app)
      .post('/approvals/internal/notify')
      .send({ draftId: 'd_auto_conflict', actionType: 'discount_create', actionArgs: { discount: 15 } });

    expect(notifyRes.status).toBe(200);
    expect(notifyRes.body.autoApproved).toBeUndefined();
    expect(notifyRes.body.notified).toBe(1);
    expect(aiSdkClient.resumeWorkflow).not.toHaveBeenCalled();
    expect(whatsappNotificationService.sendViaLocalWhatsApp).toHaveBeenCalledTimes(1);
  });

  test('R2-H7, R2-H9, M4, M6 & LOW: compound lastEventId string, replayGap DB snapshot, non-destructive fresh orphan guard, global clientRunId 409, atomic max-3 burst cap, and whitespace base64 rejection', async () => {
    mockUser = { id: 'u1', companyId: 'c1', role: 'OWNER' };

    // 1. Compound lastEventId ("2:15") passed as trimmed string (NOT cast to Number/NaN) + sub.replayGap emits resync_required & DB snapshot
    teamRoomOrchestratorService.subscribeToTeamRunDistributed.mockImplementationOnce(async (_cid, _rid, emit, opts) => {
      expect(opts.lastEventId).toBe('2:15');
      emit('team_finished', { runId: 'run_1', synthesis: 'بعد الفجوة' });
      return { replayGap: true, donePromise: Promise.resolve(), unsubscribe: jest.fn() };
    });
    const gapRes = await request(app).get('/agent/team-rooms/runs/run_1/stream?lastEventId=2:15');
    expect(gapRes.status).toBe(200);
    expect(gapRes.text).toContain('event: resync_required');
    expect(gapRes.text).toContain('ملخص محفوظ');
    expect(gapRes.text).toContain('event: team_finished');

    // 2. R2-H7: Fresh running run (<60s updatedAt) must NOT be marked failed or emit team_error!
    teamRoomSessionService.updateRun.mockClear();
    const freshRes = await request(app).get('/agent/team-rooms/runs/run_fresh_running/stream');
    expect(freshRes.status).toBe(200);
    expect(freshRes.text).toContain('event: resync_required');
    expect(freshRes.text).not.toContain('event: team_error');
    expect(teamRoomSessionService.updateRun).not.toHaveBeenCalled();

    // 3. R2-H9: Global runIdExists collision returns opaque 409 RUN_ID_CONFLICT even when getRun returns null for this tenant
    teamRoomSessionService.runIdExists.mockResolvedValueOnce(true);
    const globalCol = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'اختبار', clientRunId: 'run_other_tenant_1234' });
    expect(globalCol.status).toBe(409);
    expect(globalCol.body.error).toBe('RUN_ID_CONFLICT');

    // 4. LOW: Whitespace-only base64 image rejected with 400
    const blankImg = await request(app)
      .post('/agent/agents/orchestrate/stream')
      .send({ goal: 'صورة', attachments: [{ type: 'image', data_url: 'data:image/png;base64,   ' }] });
    expect(blankImg.status).toBe(400);

    // 5. M6: Atomic burst concurrency cap (5 simultaneous requests -> 3 allowed, 2 rejected with 429, then slots freed)
    const releases = [];
    let markAllThreeStarted;
    const allThreeStarted = new Promise((resolve) => {
      markAllThreeStarted = resolve;
    });
    teamRoomOrchestratorService.runTeamOrchestration.mockImplementation(
      ({ emit }) =>
        new Promise((resolve) => {
          releases.push(() => {
            emit('team_finished', { runId: 'run_burst', stopped: false });
            resolve();
          });
          if (releases.length >= 3) markAllThreeStarted();
        }),
    );

    // Trigger all 5 Supertest requests concurrently (.then() dispatches immediately)
    const burstPromises = Array.from({ length: 5 }, (_, i) =>
      request(app)
        .post('/agent/agents/orchestrate/stream')
        .send({ goal: `دفعة ${i}` })
        .then((r) => r),
    );
    await allThreeStarted;
    // Wait briefly so the 2 excess requests hit the 429 cap while all 3 slots are occupied
    await new Promise((r) => setTimeout(r, 40));
    while (releases.length > 0) releases.shift()();
    const burstResults = await Promise.all(burstPromises);
    const statuses = burstResults.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 200, 200, 429, 429]);

    // After burst finishes, slots are cleanly released and next request succeeds
    teamRoomOrchestratorService.runTeamOrchestration.mockImplementationOnce(async ({ emit }) => {
      emit('team_finished', { runId: 'run_after', stopped: false });
    });
    const afterBurst = await request(app).post('/agent/agents/orchestrate/stream').send({ goal: 'بعد الدفعة' });
    expect(afterBurst.status).toBe(200);
  });
});
