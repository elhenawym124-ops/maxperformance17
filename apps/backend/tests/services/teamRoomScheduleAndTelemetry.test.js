const { TeamRoomSessionService } = require('../../services/teamRoomSessionService');
const { TeamRoomScheduleService, computeNextRunAt } = require('../../services/teamRoomScheduleService');

describe('computeNextRunAt (Cairo UTC+2)', () => {
  test('daily schedule before target time runs same day, after target time advances to next day', () => {
    // 2026-12-31 06:00 UTC = 08:00 Cairo -> 09:00 Cairo is 07:00 UTC same day
    const before = new Date('2026-12-31T06:00:00.000Z');
    const next1 = computeNextRunAt({ cadence: 'daily', timeOfDay: '09:00' }, before);
    expect(next1.toISOString()).toBe('2026-12-31T07:00:00.000Z');

    // 2026-12-31 08:00 UTC = 10:00 Cairo -> next day 07:00 UTC
    const after = new Date('2026-12-31T08:00:00.000Z');
    const next2 = computeNextRunAt({ cadence: 'daily', timeOfDay: '09:00' }, after);
    expect(next2.toISOString()).toBe('2027-01-01T07:00:00.000Z');
  });

  test('weekly schedule targets requested dayOfWeek', () => {
    // 2026-12-31 is Thursday (4); target Sunday (0) at 10:00 Cairo -> 2027-01-03 08:00 UTC
    const thurs = new Date('2026-12-31T06:00:00.000Z');
    const next = computeNextRunAt({ cadence: 'weekly', dayOfWeek: 0, timeOfDay: '10:00' }, thurs);
    expect(next.toISOString()).toBe('2027-01-03T08:00:00.000Z');
  });

  test('monthly schedule clamps dayOfMonth to 1..28 and advances month if already passed', () => {
    const mid = new Date('2026-12-15T10:00:00.000Z');
    const next = computeNextRunAt({ cadence: 'monthly', dayOfMonth: 5, timeOfDay: '09:00' }, mid);
    expect(next.toISOString()).toBe('2027-01-05T07:00:00.000Z');
  });
});

describe('TeamRoomSessionService.getTelemetrySummary', () => {
  test('aggregates tokens, USD cost, effort buckets, wave decisions, and draft statuses accurately', async () => {
    const svc = new TeamRoomSessionService();
    const rows = [
      {
        id: 'run_1',
        roomId: 'room_1',
        companyId: 'c1',
        goal: 'عرض المخزون',
        status: 'completed',
        traceId: 'tr_team_1',
        drafts: [
          { id: 'd1', status: 'approved' },
          { id: 'd2', status: 'pending' },
        ],
        telemetry: {
          traceId: 'tr_team_1',
          effort: 'deep',
          totalTokens: 4000,
          promptTokens: 3000,
          completionTokens: 1000,
          budgetTokens: 120000,
          estimatedCostUsd: 0.002,
          verificationRounds: 1,
          replanCount: 1,
        },
        waveDecisions: [{ action: 'adjust' }, { action: 'peer_verify' }],
        createdAt: new Date('2026-12-31T08:00:00Z'),
        updatedAt: new Date('2026-12-31T08:01:00Z'),
      },
      {
        id: 'run_2',
        roomId: 'room_2',
        companyId: 'c2',
        goal: 'فحص سريع',
        status: 'awaiting_approval',
        traceId: 'tr_team_2',
        drafts: [{ id: 'd3', status: 'rejected' }],
        telemetry: {
          traceId: 'tr_team_2',
          effort: 'fast',
          totalTokens: 21000,
          promptTokens: 18000,
          completionTokens: 3000,
          budgetTokens: 20000,
          estimatedCostUsd: 0.0055,
          budgetExceeded: true,
        },
        waveDecisions: [{ action: 'halt_early' }, { action: 'checkpoint_pause' }],
        createdAt: new Date('2026-12-31T09:00:00Z'),
        updatedAt: new Date('2026-12-31T09:01:00Z'),
      },
    ];
    svc.setPrismaClient({
      $executeRawUnsafe: jest.fn(async () => 0),
      $queryRawUnsafe: jest.fn(async () => rows),
    });

    const summary = await svc.getTelemetrySummary({ companyId: null, days: 30 });
    expect(summary.scope).toBe('all');
    expect(summary.totals.totalRuns).toBe(2);
    expect(summary.totals.completed).toBe(1);
    expect(summary.totals.awaitingApproval).toBe(1);
    expect(summary.totals.totalTokens).toBe(25000);
    expect(summary.totals.avgTokensPerRun).toBe(12500);
    expect(summary.totals.estimatedCostUsd).toBe(0.0075);
    expect(summary.totals.budgetExceededCount).toBe(1);
    expect(summary.totals.approvedDrafts).toBe(1);
    expect(summary.totals.pendingDrafts).toBe(1);
    expect(summary.totals.rejectedDrafts).toBe(1);
    expect(summary.totals.verificationRounds).toBe(1);
    expect(summary.byEffort).toEqual({ fast: 1, standard: 0, deep: 1 });
    expect(summary.byWaveAction).toEqual({
      halt_early: 1,
      adjust: 1,
      spawn_agent: 0,
      peer_verify: 1,
      checkpoint_pause: 1,
    });
    expect(summary.recentRuns).toHaveLength(2);
    expect(summary.recentRuns[0].traceId).toBe('tr_team_1');
  });
});

describe('TeamRoomScheduleService — CRUD, execution & atomic cluster poll', () => {
  test('executeScheduleNow creates a dedicated room, runs orchestration, and records outcome', async () => {
    const svc = new TeamRoomScheduleService();
    const saved = {
      id: 'tsched_1',
      companyId: 'c1',
      userId: 'u1',
      title: 'مراجعة الراكد الأسبوعية',
      goal: 'افحص المخزون الراكد وجهز مسودة خصم',
      cadence: 'weekly',
      timeOfDay: '09:00',
      dayOfWeek: 4,
      dayOfMonth: null,
      agentIds: ['inv', 'ads'],
      effort: 'standard',
      peerReview: true,
      pauseForApprovals: true,
      enabled: true,
      nextRunAt: new Date('2026-12-31T07:00:00Z'),
      lastRunAt: null,
      lastRunId: null,
      lastRoomId: null,
      lastStatus: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const recordedUpdates = [];
    svc.setPrismaClient({
      $executeRawUnsafe: jest.fn(async (sql, ...params) => {
        if (String(sql).includes('UPDATE public.agent_team_room_schedules')) {
          recordedUpdates.push(params);
          return 1;
        }
        return 0;
      }),
      $queryRawUnsafe: jest.fn(async () => [saved]),
    });

    const sessionStore = {
      createRoom: jest.fn(async () => ({ id: 'room_sched_99', title: '⏱ مراجعة الراكد الأسبوعية' })),
    };
    const orchestrator = {
      runTeamOrchestration: jest.fn(async ({ emit, roomId, effort, peerReview, pauseForApprovals }) => {
        expect(roomId).toBe('room_sched_99');
        expect(effort).toBe('standard');
        expect(peerReview).toBe(true);
        expect(pauseForApprovals).toBe(true);
        emit('room_created', { roomId, runId: 'run_sched_99' });
        emit('team_finished', { roomId, runId: 'run_sched_99', stopped: false });
      }),
    };

    const res = await svc.executeScheduleNow('c1', 'tsched_1', {
      awaitCompletion: true,
      orchestrator,
      sessionStore,
    });

    expect(res.started).toBe(true);
    expect(res.roomId).toBe('room_sched_99');
    expect(res.runId).toBe('run_sched_99');
    expect(res.status).toBe('completed');
    expect(orchestrator.runTeamOrchestration).toHaveBeenCalledTimes(1);
    expect(recordedUpdates.length).toBeGreaterThanOrEqual(2);
  });

  test('pollDueSchedules skips execution when atomic SQL claim returns 0 (another PM2 worker won)', async () => {
    const svc = new TeamRoomScheduleService();
    const dueRow = {
      id: 'tsched_due_1',
      companyId: 'c1',
      title: 'تقرير يومي',
      goal: 'تقرير يومي',
      cadence: 'daily',
      timeOfDay: '09:00',
      enabled: true,
      nextRunAt: new Date(Date.now() - 60_000),
    };
    svc.setPrismaClient({
      $queryRawUnsafe: jest.fn(async () => [dueRow]),
      $executeRawUnsafe: jest.fn(async () => 0), // lost atomic claim race
    });
    const orchestrator = { runTeamOrchestration: jest.fn() };
    const triggered = await svc.pollDueSchedules({ orchestrator });
    expect(triggered).toEqual([]);
    expect(orchestrator.runTeamOrchestration).not.toHaveBeenCalled();
  });
});
