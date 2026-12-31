/**
 * @module teamRoomScheduleService
 * @description Recurring Scheduled Multi-Agent Team Room runs (daily / weekly / monthly).
 * Self-initializing PostgreSQL table (`public.agent_team_room_schedules`) with strict `companyId`
 * scoping, Cairo (UTC+2) local time calculation, and cluster-safe atomic claim on due ticks.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const teamRoomSessionService = require('./teamRoomSessionService');
const teamRoomOrchestratorService = require('./teamRoomOrchestratorService');

const CAIRO_OFFSET_MS = 2 * 60 * 60 * 1000;
const VALID_CADENCES = new Set(['daily', 'weekly', 'monthly']);
const VALID_EFFORTS = new Set(['fast', 'standard', 'deep']);
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

let _tableEnsured = false;
let _ensuringPromise = null;

function parseJsonValue(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch (_) {
      return fallback;
    }
  }
  return val;
}

/**
 * Compute next UTC execution Date for a schedule defined in Cairo wall-clock time (UTC+2).
 */
function computeNextRunAt(
  { cadence = 'weekly', timeOfDay = '09:00', dayOfWeek = 4, dayOfMonth = 1 } = {},
  fromDate = new Date(),
) {
  const safeTime = TIME_RE.test(String(timeOfDay || '')) ? String(timeOfDay) : '09:00';
  const [hh, mm] = safeTime.split(':').map((n) => parseInt(n, 10));
  const safeCadence = VALID_CADENCES.has(cadence) ? cadence : 'weekly';

  // Shift into Cairo clock space so UTC getters represent Cairo local calendar fields
  const cairoNow = new Date(fromDate.getTime() + CAIRO_OFFSET_MS);
  const baseYear = cairoNow.getUTCFullYear();
  const baseMonth = cairoNow.getUTCMonth();
  const baseDay = cairoNow.getUTCDate();

  const candidateCairo = new Date(Date.UTC(baseYear, baseMonth, baseDay, hh, mm, 0, 0));

  if (safeCadence === 'daily') {
    if (candidateCairo.getTime() <= cairoNow.getTime() + 30_000) {
      candidateCairo.setUTCDate(candidateCairo.getUTCDate() + 1);
    }
    return new Date(candidateCairo.getTime() - CAIRO_OFFSET_MS);
  }

  if (safeCadence === 'monthly') {
    const dom = Math.min(28, Math.max(1, Number(dayOfMonth) || 1));
    candidateCairo.setUTCDate(dom);
    if (candidateCairo.getTime() <= cairoNow.getTime() + 30_000) {
      candidateCairo.setUTCMonth(candidateCairo.getUTCMonth() + 1);
      candidateCairo.setUTCDate(dom);
    }
    return new Date(candidateCairo.getTime() - CAIRO_OFFSET_MS);
  }

  // weekly (default: Thursday = 4)
  const targetDow = Number.isInteger(Number(dayOfWeek)) && Number(dayOfWeek) >= 0 && Number(dayOfWeek) <= 6
    ? Number(dayOfWeek)
    : 4;
  const currentDow = cairoNow.getUTCDay();
  let diff = (targetDow - currentDow + 7) % 7;
  if (diff === 0 && candidateCairo.getTime() <= cairoNow.getTime() + 30_000) {
    diff = 7;
  }
  candidateCairo.setUTCDate(candidateCairo.getUTCDate() + diff);
  return new Date(candidateCairo.getTime() - CAIRO_OFFSET_MS);
}

class TeamRoomScheduleService {
  constructor() {
    this._prisma = null;
    this._timer = null;
    this._inFlight = new Set();
  }

  get prisma() {
    if (!this._prisma) this._prisma = getSharedPrismaClient();
    return this._prisma;
  }

  setPrismaClient(client) {
    this._prisma = client;
    _tableEnsured = false;
    _ensuringPromise = null;
  }

  async ensureTable() {
    if (_tableEnsured) return;
    if (_ensuringPromise) return _ensuringPromise;

    _ensuringPromise = (async () => {
      try {
        await this.prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS public.agent_team_room_schedules (
              id TEXT NOT NULL PRIMARY KEY,
              "companyId" TEXT NOT NULL,
              "userId" TEXT,
              title TEXT NOT NULL,
              goal TEXT NOT NULL,
              cadence TEXT NOT NULL DEFAULT 'weekly',
              "timeOfDay" TEXT NOT NULL DEFAULT '09:00',
              "dayOfWeek" INTEGER,
              "dayOfMonth" INTEGER,
              "agentIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
              effort TEXT NOT NULL DEFAULT 'standard',
              "peerReview" BOOLEAN NOT NULL DEFAULT false,
              "pauseForApprovals" BOOLEAN NOT NULL DEFAULT false,
              enabled BOOLEAN NOT NULL DEFAULT true,
              "nextRunAt" TIMESTAMP(3),
              "lastRunAt" TIMESTAMP(3),
              "lastRunId" TEXT,
              "lastRoomId" TEXT,
              "lastStatus" TEXT,
              "lastError" TEXT,
              "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
              "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await this.prisma.$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS agent_team_room_schedules_company_enabled_idx
              ON public.agent_team_room_schedules ("companyId", enabled);
        `);

        await this.prisma.$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS agent_team_room_schedules_due_idx
              ON public.agent_team_room_schedules (enabled, "nextRunAt");
        `);

        _tableEnsured = true;
      } catch (err) {
        if (err?.message && (err.message.includes('already exists') || err.message.includes('23505'))) {
          _tableEnsured = true;
        } else {
          _tableEnsured = false;
          throw err;
        }
      } finally {
        _ensuringPromise = null;
      }
    })();

    return _ensuringPromise;
  }

  _mapRow(row) {
    if (!row) return null;
    const toIso = (v) => (v instanceof Date ? v.toISOString() : v || null);
    return {
      id: row.id,
      companyId: row.companyId,
      userId: row.userId || null,
      title: row.title || '',
      goal: row.goal || '',
      cadence: row.cadence || 'weekly',
      timeOfDay: row.timeOfDay || '09:00',
      dayOfWeek: row.dayOfWeek !== null && row.dayOfWeek !== undefined ? Number(row.dayOfWeek) : null,
      dayOfMonth: row.dayOfMonth !== null && row.dayOfMonth !== undefined ? Number(row.dayOfMonth) : null,
      agentIds: parseJsonValue(row.agentIds, []),
      effort: row.effort || 'standard',
      peerReview: Boolean(row.peerReview),
      pauseForApprovals: Boolean(row.pauseForApprovals),
      enabled: row.enabled !== false,
      nextRunAt: toIso(row.nextRunAt),
      lastRunAt: toIso(row.lastRunAt),
      lastRunId: row.lastRunId || null,
      lastRoomId: row.lastRoomId || null,
      lastStatus: row.lastStatus || null,
      lastError: row.lastError || null,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }

  async listSchedules(companyId) {
    if (!companyId) return [];
    await this.ensureTable();
    const rows = await this.prisma.$queryRawUnsafe(
      `
      SELECT id, "companyId", "userId", title, goal, cadence, "timeOfDay", "dayOfWeek", "dayOfMonth",
             "agentIds", effort, "peerReview", "pauseForApprovals", enabled,
             "nextRunAt", "lastRunAt", "lastRunId", "lastRoomId", "lastStatus", "lastError",
             "createdAt", "updatedAt"
      FROM public.agent_team_room_schedules
      WHERE "companyId" = $1
      ORDER BY "createdAt" DESC
    `,
      String(companyId),
    );
    return (rows || []).map((r) => this._mapRow(r));
  }

  async getSchedule(companyId, id) {
    if (!companyId || !id) return null;
    await this.ensureTable();
    const rows = await this.prisma.$queryRawUnsafe(
      `
      SELECT id, "companyId", "userId", title, goal, cadence, "timeOfDay", "dayOfWeek", "dayOfMonth",
             "agentIds", effort, "peerReview", "pauseForApprovals", enabled,
             "nextRunAt", "lastRunAt", "lastRunId", "lastRoomId", "lastStatus", "lastError",
             "createdAt", "updatedAt"
      FROM public.agent_team_room_schedules
      WHERE id = $1 AND "companyId" = $2
      LIMIT 1
    `,
      String(id),
      String(companyId),
    );
    return rows && rows[0] ? this._mapRow(rows[0]) : null;
  }

  async createSchedule({
    companyId,
    userId = null,
    title,
    goal,
    cadence = 'weekly',
    timeOfDay = '09:00',
    dayOfWeek = 4,
    dayOfMonth = 1,
    agentIds = [],
    effort = 'standard',
    peerReview = false,
    pauseForApprovals = false,
    enabled = true,
  }) {
    if (!companyId) throw new Error('companyId is required');
    const cleanGoal = String(goal || '').trim();
    if (!cleanGoal) throw new Error('اكتب هدف الجولة المجدولة');
    if (cleanGoal.length > 8_000) throw new Error('هدف الجولة أطول من الحد المسموح (8,000 حرف)');
    const cleanTitle = String(title || cleanGoal).trim().slice(0, 120);
    const safeCadence = VALID_CADENCES.has(cadence) ? cadence : 'weekly';
    const safeTime = TIME_RE.test(String(timeOfDay || '')) ? String(timeOfDay) : '09:00';
    const safeEffort = VALID_EFFORTS.has(effort) ? effort : 'standard';
    const safeDow = safeCadence === 'weekly' ? Math.min(6, Math.max(0, Number(dayOfWeek ?? 4) || 0)) : null;
    const safeDom = safeCadence === 'monthly' ? Math.min(28, Math.max(1, Number(dayOfMonth ?? 1) || 1)) : null;
    const safeAgents = Array.isArray(agentIds) ? agentIds.map(String).filter(Boolean).slice(0, 8) : [];
    const nextRunAt = enabled
      ? computeNextRunAt({ cadence: safeCadence, timeOfDay: safeTime, dayOfWeek: safeDow, dayOfMonth: safeDom })
      : null;

    const id = `tsched_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    await this.ensureTable();

    const rows = await this.prisma.$queryRawUnsafe(
      `
      INSERT INTO public.agent_team_room_schedules
        (id, "companyId", "userId", title, goal, cadence, "timeOfDay", "dayOfWeek", "dayOfMonth",
         "agentIds", effort, "peerReview", "pauseForApprovals", enabled, "nextRunAt", "createdAt", "updatedAt")
      VALUES
        ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, $15, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      RETURNING id, "companyId", "userId", title, goal, cadence, "timeOfDay", "dayOfWeek", "dayOfMonth",
                "agentIds", effort, "peerReview", "pauseForApprovals", enabled,
                "nextRunAt", "lastRunAt", "lastRunId", "lastRoomId", "lastStatus", "lastError",
                "createdAt", "updatedAt"
    `,
      id,
      String(companyId),
      userId,
      cleanTitle,
      cleanGoal,
      safeCadence,
      safeTime,
      safeDow,
      safeDom,
      JSON.stringify(safeAgents),
      safeEffort,
      Boolean(peerReview),
      Boolean(pauseForApprovals),
      Boolean(enabled),
      nextRunAt,
    );

    return rows && rows[0] ? this._mapRow(rows[0]) : null;
  }

  async updateSchedule(companyId, id, patch = {}) {
    const existing = await this.getSchedule(companyId, id);
    if (!existing) return null;

    const nextTitle = patch.title !== undefined ? String(patch.title || '').trim().slice(0, 120) || existing.title : existing.title;
    const nextGoal = patch.goal !== undefined ? String(patch.goal || '').trim().slice(0, 8_000) || existing.goal : existing.goal;
    const nextCadence = patch.cadence !== undefined && VALID_CADENCES.has(patch.cadence) ? patch.cadence : existing.cadence;
    const nextTime = patch.timeOfDay !== undefined && TIME_RE.test(String(patch.timeOfDay)) ? String(patch.timeOfDay) : existing.timeOfDay;
    const nextDow = nextCadence === 'weekly'
      ? Math.min(6, Math.max(0, Number(patch.dayOfWeek ?? existing.dayOfWeek ?? 4) || 0))
      : null;
    const nextDom = nextCadence === 'monthly'
      ? Math.min(28, Math.max(1, Number(patch.dayOfMonth ?? existing.dayOfMonth ?? 1) || 1))
      : null;
    const nextAgents = Array.isArray(patch.agentIds) ? patch.agentIds.map(String).filter(Boolean).slice(0, 8) : existing.agentIds;
    const nextEffort = patch.effort !== undefined && VALID_EFFORTS.has(patch.effort) ? patch.effort : existing.effort;
    const nextPeer = patch.peerReview !== undefined ? Boolean(patch.peerReview) : existing.peerReview;
    const nextPause = patch.pauseForApprovals !== undefined ? Boolean(patch.pauseForApprovals) : existing.pauseForApprovals;
    const nextEnabled = patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled;

    const nextRunAt = nextEnabled
      ? computeNextRunAt({ cadence: nextCadence, timeOfDay: nextTime, dayOfWeek: nextDow, dayOfMonth: nextDom })
      : null;

    const rows = await this.prisma.$queryRawUnsafe(
      `
      UPDATE public.agent_team_room_schedules
      SET title = $3,
          goal = $4,
          cadence = $5,
          "timeOfDay" = $6,
          "dayOfWeek" = $7,
          "dayOfMonth" = $8,
          "agentIds" = $9::jsonb,
          effort = $10,
          "peerReview" = $11,
          "pauseForApprovals" = $12,
          enabled = $13,
          "nextRunAt" = $14,
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE id = $1 AND "companyId" = $2
      RETURNING id, "companyId", "userId", title, goal, cadence, "timeOfDay", "dayOfWeek", "dayOfMonth",
                "agentIds", effort, "peerReview", "pauseForApprovals", enabled,
                "nextRunAt", "lastRunAt", "lastRunId", "lastRoomId", "lastStatus", "lastError",
                "createdAt", "updatedAt"
    `,
      String(id),
      String(companyId),
      nextTitle,
      nextGoal,
      nextCadence,
      nextTime,
      nextDow,
      nextDom,
      JSON.stringify(nextAgents),
      nextEffort,
      nextPeer,
      nextPause,
      nextEnabled,
      nextRunAt,
    );
    return rows && rows[0] ? this._mapRow(rows[0]) : null;
  }

  async deleteSchedule(companyId, id) {
    if (!companyId || !id) return { deleted: false };
    await this.ensureTable();
    const count = await this.prisma.$executeRawUnsafe(
      `DELETE FROM public.agent_team_room_schedules WHERE id = $1 AND "companyId" = $2`,
      String(id),
      String(companyId),
    );
    return { deleted: Number(count) > 0 };
  }

  async _recordRunOutcome(scheduleId, companyId, patch) {
    await this.ensureTable();
    await this.prisma.$executeRawUnsafe(
      `
      UPDATE public.agent_team_room_schedules
      SET "lastRunAt" = COALESCE($3, "lastRunAt"),
          "lastRunId" = COALESCE($4, "lastRunId"),
          "lastRoomId" = COALESCE($5, "lastRoomId"),
          "lastStatus" = COALESCE($6, "lastStatus"),
          "lastError" = $7,
          "nextRunAt" = COALESCE($8, "nextRunAt"),
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE id = $1 AND "companyId" = $2
    `,
      String(scheduleId),
      String(companyId),
      patch.lastRunAt || null,
      patch.lastRunId || null,
      patch.lastRoomId || null,
      patch.lastStatus || null,
      patch.lastError === undefined ? null : patch.lastError,
      patch.nextRunAt || null,
    );
  }

  /**
   * Launch a scheduled Team Room run (creating/reusing its room immediately so callers can navigate to it).
   */
  async executeScheduleNow(
    companyId,
    scheduleId,
    {
      userId = null,
      awaitCompletion = false,
      orchestrator = teamRoomOrchestratorService,
      sessionStore = teamRoomSessionService,
    } = {},
  ) {
    const schedule = await this.getSchedule(companyId, scheduleId);
    if (!schedule) return null;

    if (this._inFlight.has(schedule.id)) {
      return {
        started: false,
        alreadyRunning: true,
        roomId: schedule.lastRoomId,
        schedule,
      };
    }

    // Create a fresh dedicated room immediately so the merchant can jump right into the live stream
    const room = await sessionStore.createRoom({
      companyId: schedule.companyId,
      userId: userId || schedule.userId || null,
      title: `⏱ ${schedule.title}`.slice(0, 72),
      selectedAgentIds: schedule.agentIds || [],
    });

    const startedAt = new Date();
    const nextRunAt = schedule.enabled ? computeNextRunAt(schedule, startedAt) : null;
    await this._recordRunOutcome(schedule.id, schedule.companyId, {
      lastRunAt: startedAt,
      lastRoomId: room.id,
      lastStatus: 'running',
      lastError: null,
      nextRunAt,
    });

    this._inFlight.add(schedule.id);
    const runPromise = (async () => {
      let capturedRunId = null;
      let capturedStatus = 'completed';
      let capturedError = null;
      try {
        await orchestrator.runTeamOrchestration({
          companyId: schedule.companyId,
          userId: userId || schedule.userId || null,
          goal: schedule.goal,
          agentIds: schedule.agentIds || [],
          roomId: room.id,
          mode: 'execute',
          effort: schedule.effort || 'standard',
          peerReview: Boolean(schedule.peerReview),
          pauseForApprovals: Boolean(schedule.pauseForApprovals),
          emit: (type, data = {}) => {
            if (data.runId) capturedRunId = data.runId;
            if (type === 'checkpoint_paused') capturedStatus = 'awaiting_approval';
            else if (type === 'team_error') {
              capturedStatus = 'failed';
              capturedError = data.error || 'تعذر إكمال الجولة المجدولة';
            } else if (type === 'team_finished') {
              capturedStatus = data.stopped ? 'stopped' : 'completed';
            }
          },
        });
      } catch (err) {
        capturedStatus = 'failed';
        capturedError = err?.message || 'تعذر تشغيل الجولة المجدولة';
      } finally {
        this._inFlight.delete(schedule.id);
        await this._recordRunOutcome(schedule.id, schedule.companyId, {
          lastRunId: capturedRunId,
          lastRoomId: room.id,
          lastStatus: capturedStatus,
          lastError: capturedError,
        }).catch(() => null);
      }
      return { runId: capturedRunId, roomId: room.id, status: capturedStatus, error: capturedError };
    })();

    if (awaitCompletion) {
      const outcome = await runPromise;
      const updated = await this.getSchedule(companyId, scheduleId);
      return { started: true, roomId: room.id, runId: outcome.runId, status: outcome.status, schedule: updated };
    }

    // Fire-and-forget in background with safe error swallow
    runPromise.catch(() => null);
    const refreshed = await this.getSchedule(companyId, scheduleId);
    return { started: true, roomId: room.id, schedule: refreshed };
  }

  /**
   * Cluster-safe atomic tick: claims due schedules by advancing `nextRunAt` inside SQL before executing.
   */
  async pollDueSchedules({ orchestrator = teamRoomOrchestratorService, sessionStore = teamRoomSessionService } = {}) {
    await this.ensureTable();
    const dueRows = await this.prisma.$queryRawUnsafe(
      `
      SELECT id, "companyId", "userId", title, goal, cadence, "timeOfDay", "dayOfWeek", "dayOfMonth",
             "agentIds", effort, "peerReview", "pauseForApprovals", enabled, "nextRunAt"
      FROM public.agent_team_room_schedules
      WHERE enabled = true AND "nextRunAt" IS NOT NULL AND "nextRunAt" <= CURRENT_TIMESTAMP
      ORDER BY "nextRunAt" ASC
      LIMIT 3
    `,
    );

    const triggered = [];
    for (const raw of dueRows || []) {
      const sched = this._mapRow(raw);
      if (!sched || this._inFlight.has(sched.id)) continue;
      const nextAt = computeNextRunAt(sched, new Date());
      // Atomic conditional claim prevents duplicate firing across PM2 workers
      const claimed = await this.prisma.$executeRawUnsafe(
        `
        UPDATE public.agent_team_room_schedules
        SET "nextRunAt" = $3, "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = $1 AND "companyId" = $2 AND enabled = true AND "nextRunAt" <= CURRENT_TIMESTAMP
      `,
        sched.id,
        sched.companyId,
        nextAt,
      );
      if (Number(claimed) > 0) {
        const res = await this.executeScheduleNow(sched.companyId, sched.id, {
          awaitCompletion: false,
          orchestrator,
          sessionStore,
        });
        triggered.push({ scheduleId: sched.id, companyId: sched.companyId, roomId: res?.roomId || null });
      }
    }
    return triggered;
  }

  start({ intervalMs = 60_000 } = {}) {
    if (this._timer || process.env.NODE_ENV === 'test') return;
    this._timer = setInterval(() => {
      this.pollDueSchedules().catch((err) => {
        console.warn('[TeamRoomSchedules] poll tick skipped:', err?.message || err);
      });
    }, intervalMs);
    this._timer.unref?.();
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }
}

const instance = new TeamRoomScheduleService();
module.exports = instance;
module.exports.TeamRoomScheduleService = TeamRoomScheduleService;
module.exports.computeNextRunAt = computeNextRunAt;
