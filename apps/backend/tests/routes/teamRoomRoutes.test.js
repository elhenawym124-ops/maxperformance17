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
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({}),
}));
jest.mock('../../services/teamRoomSessionService', () => ({
  listRooms: jest.fn(async () => [{ id: 'room_1', title: 'غرفة تجريبية', runCount: 1, pendingDraftsCount: 0 }]),
  getRoom: jest.fn(async (_cid, id) => (id === 'room_1' ? { id: 'room_1', title: 'غرفة تجريبية', runs: [] } : null)),
  getRun: jest.fn(async (_cid, id) =>
    id === 'run_1'
      ? { id: 'run_1', roomId: 'room_1', goal: 'عرض الصيف', status: 'completed', plan: [], contributions: [], synthesis: 'ملخص محفوظ', conflicts: [], nextSteps: [], drafts: [] }
      : null,
  ),
  renameRoom: jest.fn(async (_cid, id, title) => (id === 'room_1' ? { id: 'room_1', title } : null)),
  deleteRoom: jest.fn(async (_cid, id) => ({ deleted: id === 'room_1' })),
  cancelPlannedRun: jest.fn(async (_cid, id) => ({ cancelled: id === 'run_1' })),
  updateDraftDecision: jest.fn(async (_cid, runId, draftId, { status }) =>
    runId === 'run_1' ? { id: runId, drafts: [{ id: draftId, status }] } : null,
  ),
}));
jest.mock('../../services/teamRoomOrchestratorService', () => ({
  runTeamOrchestration: jest.fn(async ({ emit }) => {
    emit('room_created', { roomId: 'room_1', runId: 'run_1', bundleId: 'run_1', title: 'عرض' });
    emit('team_finished', { roomId: 'room_1', runId: 'run_1', bundleId: 'run_1', summaries: [], drafts: [], synthesis: 'ملخص', stopped: false });
  }),
  stopTeamRun: jest.fn(async () => ({ stopped: true, cancelledThreads: 1 })),
}));

const router = require('../../routes/agentControlRoutes');
const app = express().use(express.json()).use('/agent', router);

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
});
