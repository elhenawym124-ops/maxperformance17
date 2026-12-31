/**
 * @module teamRoomSessionService
 * @description Cloud PostgreSQL persistence for Multi-Agent Team Room sessions & runs.
 * Self-initializing tables (matching agentStudioSessionService) with strict companyId tenant scoping.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');

let _tablesEnsured = false;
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

function makeRoomTitle(goal) {
  const clean = String(goal || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'غرفة فريق جديدة';
  return clean.length > 72 ? `${clean.slice(0, 71)}…` : clean;
}

/**
 * Pure mirror of the Postgres JSONB draft merge in `updateRun`:
 * For any incoming draft still marked 'pending' (or missing status), preserve
 * an existing non-pending decision (`approved`, `rejected`, `failed`) + metadata.
 */
function mergeDraftsPreservingDecisions(existingDrafts = [], incomingDrafts = []) {
  const existingById = new Map();
  for (const ex of Array.isArray(existingDrafts) ? existingDrafts : []) {
    const id = String(ex?.id || ex?.draftId || '').trim();
    if (id && !existingById.has(id)) existingById.set(id, ex);
  }
  return (Array.isArray(incomingDrafts) ? incomingDrafts : []).map((inc) => {
    if (!inc || typeof inc !== 'object') return inc;
    const id = String(inc.id || inc.draftId || '').trim();
    const incStatus = String(inc.status || 'pending').trim().toLowerCase() || 'pending';
    const ex = id ? existingById.get(id) : null;
    const exStatus = ex ? String(ex.status || 'pending').trim().toLowerCase() || 'pending' : 'pending';
    if (ex && exStatus !== 'pending' && incStatus === 'pending') {
      return {
        ...inc,
        status: ex.status,
        ...(ex.decidedBy != null ? { decidedBy: ex.decidedBy } : {}),
        ...(ex.decidedAt != null ? { decidedAt: ex.decidedAt } : {}),
        ...(ex.decisionNote != null ? { decisionNote: ex.decisionNote } : {}),
        ...(ex.note != null ? { note: ex.note } : {}),
      };
    }
    return inc;
  });
}

class TeamRoomSessionService {
  constructor() {
    this._prisma = null;
  }

  get prisma() {
    if (!this._prisma) {
      this._prisma = getSharedPrismaClient();
    }
    return this._prisma;
  }

  /** Test hook for injecting a mock Prisma client cleanly. */
  setPrismaClient(client) {
    this._prisma = client;
    _tablesEnsured = false;
    _ensuringPromise = null;
  }

  async _executeWithRetry(operation) {
    await this.ensureTables();
    try {
      return await operation();
    } catch (err) {
      const isRelationMissing =
        err?.code === '42P01' ||
        err?.meta?.code === '42P01' ||
        (typeof err?.message === 'string' && (err.message.includes('does not exist') || err.message.includes('42P01')));

      if (isRelationMissing) {
        _tablesEnsured = false;
        await this.ensureTables();
        return await operation();
      }
      throw err;
    }
  }

  async ensureTables() {
    if (_tablesEnsured) return;
    if (_ensuringPromise) return _ensuringPromise;

    const isIgnorableDdlError = (err) => {
      const code = String(err?.code || err?.meta?.code || '');
      const msg = String(err?.message || '');
      return (
        code === '23505' ||
        code === '42P07' ||
        msg.includes('23505') ||
        msg.includes('42P07') ||
        msg.includes('already exists')
      );
    };

    const ddlStatements = [
      `
        CREATE TABLE IF NOT EXISTS public.agent_team_rooms (
            id TEXT NOT NULL PRIMARY KEY,
            "companyId" TEXT NOT NULL,
            "userId" TEXT,
            title TEXT NOT NULL DEFAULT 'غرفة فريق جديدة',
            "selectedAgentIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
            status TEXT NOT NULL DEFAULT 'ACTIVE',
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `,
      `
        CREATE INDEX IF NOT EXISTS agent_team_rooms_company_updated_idx
            ON public.agent_team_rooms ("companyId", "updatedAt" DESC);
      `,
      `
        CREATE TABLE IF NOT EXISTS public.agent_team_room_runs (
            id TEXT NOT NULL PRIMARY KEY,
            "roomId" TEXT NOT NULL,
            "companyId" TEXT NOT NULL,
            "userId" TEXT,
            goal TEXT NOT NULL,
            mode TEXT NOT NULL DEFAULT 'execute',
            status TEXT NOT NULL DEFAULT 'running',
            "traceId" TEXT,
            rationale TEXT,
            plan JSONB NOT NULL DEFAULT '[]'::jsonb,
            contributions JSONB NOT NULL DEFAULT '[]'::jsonb,
            synthesis TEXT,
            conflicts JSONB NOT NULL DEFAULT '[]'::jsonb,
            "nextSteps" JSONB NOT NULL DEFAULT '[]'::jsonb,
            drafts JSONB NOT NULL DEFAULT '[]'::jsonb,
            blackboard JSONB NOT NULL DEFAULT '{}'::jsonb,
            telemetry JSONB NOT NULL DEFAULT '{}'::jsonb,
            "waveDecisions" JSONB NOT NULL DEFAULT '[]'::jsonb,
            error TEXT,
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `,
      // Idempotent v4 schema migration for existing deployments
      `
        ALTER TABLE public.agent_team_room_runs
          ADD COLUMN IF NOT EXISTS "traceId" TEXT,
          ADD COLUMN IF NOT EXISTS blackboard JSONB NOT NULL DEFAULT '{}'::jsonb,
          ADD COLUMN IF NOT EXISTS telemetry JSONB NOT NULL DEFAULT '{}'::jsonb,
          ADD COLUMN IF NOT EXISTS "waveDecisions" JSONB NOT NULL DEFAULT '[]'::jsonb;
      `,
      `
        CREATE INDEX IF NOT EXISTS agent_team_room_runs_room_created_idx
            ON public.agent_team_room_runs ("companyId", "roomId", "createdAt" ASC);
      `,
    ];

    _ensuringPromise = (async () => {
      try {
        for (const sql of ddlStatements) {
          try {
            await this.prisma.$executeRawUnsafe(sql);
          } catch (stmtErr) {
            if (!isIgnorableDdlError(stmtErr)) {
              throw stmtErr;
            }
          }
        }
        _tablesEnsured = true;
      } catch (err) {
        _tablesEnsured = false;
        throw err;
      } finally {
        _ensuringPromise = null;
      }
    })();

    return _ensuringPromise;
  }

  _mapRoom(row) {
    if (!row) return null;
    return {
      id: row.id,
      companyId: row.companyId,
      userId: row.userId || null,
      title: row.title || 'غرفة فريق جديدة',
      selectedAgentIds: parseJsonValue(row.selectedAgentIds, []),
      status: row.status || 'ACTIVE',
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
    };
  }

  _mapRun(row) {
    if (!row) return null;
    return {
      id: row.id,
      roomId: row.roomId,
      companyId: row.companyId,
      userId: row.userId || null,
      goal: row.goal || '',
      mode: row.mode || 'execute',
      status: row.status || 'running',
      traceId: row.traceId || null,
      rationale: row.rationale || '',
      plan: parseJsonValue(row.plan, []),
      contributions: parseJsonValue(row.contributions, []),
      synthesis: row.synthesis || '',
      conflicts: parseJsonValue(row.conflicts, []),
      nextSteps: parseJsonValue(row.nextSteps, []),
      drafts: parseJsonValue(row.drafts, []),
      blackboard: parseJsonValue(row.blackboard, {}),
      telemetry: parseJsonValue(row.telemetry, {}),
      waveDecisions: parseJsonValue(row.waveDecisions, []),
      error: row.error || null,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
    };
  }

  async listRooms(companyId, { limit = 30 } = {}) {
    if (!companyId) return [];
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));

    return this._executeWithRetry(async () => {
      const rooms = await this.prisma.$queryRawUnsafe(
        `
        SELECT id, "companyId", "userId", title, "selectedAgentIds", status, "createdAt", "updatedAt"
        FROM public.agent_team_rooms
        WHERE "companyId" = $1 AND status != 'DELETED'
        ORDER BY "updatedAt" DESC
        LIMIT $2
      `,
        companyId,
        safeLimit,
      );

      if (!rooms || rooms.length === 0) return [];
      const roomIds = rooms.map((r) => r.id);

      const runs = await this.prisma.$queryRawUnsafe(
        `
        SELECT id, "roomId", goal, status, drafts, "createdAt", "updatedAt"
        FROM public.agent_team_room_runs
        WHERE "companyId" = $1 AND "roomId" = ANY($2::text[])
        ORDER BY "createdAt" DESC
      `,
        companyId,
        roomIds,
      );

      const statsByRoom = new Map();
      for (const run of runs || []) {
        const entry = statsByRoom.get(run.roomId) || {
          runCount: 0,
          lastGoal: null,
          lastStatus: null,
          pendingDraftsCount: 0,
        };
        entry.runCount += 1;
        if (!entry.lastGoal) {
          entry.lastGoal = run.goal;
          entry.lastStatus = run.status;
        }
        const drafts = parseJsonValue(run.drafts, []);
        if (Array.isArray(drafts)) {
          entry.pendingDraftsCount += drafts.filter((d) => !d.status || d.status === 'pending').length;
        }
        statsByRoom.set(run.roomId, entry);
      }

      return rooms.map((row) => {
        const base = this._mapRoom(row);
        const stats = statsByRoom.get(row.id) || {
          runCount: 0,
          lastGoal: null,
          lastStatus: null,
          pendingDraftsCount: 0,
        };
        return { ...base, ...stats };
      });
    });
  }

  async getRoom(companyId, roomId) {
    if (!companyId || !roomId) return null;
    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        SELECT id, "companyId", "userId", title, "selectedAgentIds", status, "createdAt", "updatedAt"
        FROM public.agent_team_rooms
        WHERE id = $1 AND "companyId" = $2 AND status != 'DELETED'
        LIMIT 1
      `,
        roomId,
        companyId,
      );
      if (!rows || rows.length === 0) return null;
      const room = this._mapRoom(rows[0]);

      const runs = await this.prisma.$queryRawUnsafe(
        `
        SELECT id, "roomId", "companyId", "userId", goal, mode, status, "traceId", rationale, plan, contributions,
               synthesis, conflicts, "nextSteps", drafts, blackboard, telemetry, "waveDecisions", error, "createdAt", "updatedAt"
        FROM public.agent_team_room_runs
        WHERE "companyId" = $1 AND "roomId" = $2
        ORDER BY "createdAt" ASC
      `,
        companyId,
        roomId,
      );

      return {
        ...room,
        runs: (runs || []).map((r) => this._mapRun(r)),
      };
    });
  }

  async createRoom({ companyId, userId = null, title, selectedAgentIds = [] }) {
    if (!companyId) throw new Error('companyId is required');
    const id = `room_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const safeTitle = makeRoomTitle(title);
    const agentIdsJson = JSON.stringify(Array.isArray(selectedAgentIds) ? selectedAgentIds.map(String) : []);

    return this._executeWithRetry(async () => {
      await this.prisma.$executeRawUnsafe(
        `
        INSERT INTO public.agent_team_rooms (id, "companyId", "userId", title, "selectedAgentIds", status, "createdAt", "updatedAt")
        VALUES ($1, $2, $3, $4, $5::jsonb, 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `,
        id,
        companyId,
        userId,
        safeTitle,
        agentIdsJson,
      );

      return {
        id,
        companyId,
        userId,
        title: safeTitle,
        selectedAgentIds: Array.isArray(selectedAgentIds) ? selectedAgentIds.map(String) : [],
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        runs: [],
      };
    });
  }

  async renameRoom(companyId, roomId, title) {
    if (!companyId || !roomId) return null;
    const clean = String(title || '').trim();
    if (!clean) throw new Error('العنوان مطلوب');
    const safeTitle = clean.slice(0, 120);

    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        UPDATE public.agent_team_rooms
        SET title = $3, "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = $1 AND "companyId" = $2 AND status != 'DELETED'
        RETURNING id, "companyId", "userId", title, "selectedAgentIds", status, "createdAt", "updatedAt"
      `,
        roomId,
        companyId,
        safeTitle,
      );
      return rows && rows[0] ? this._mapRoom(rows[0]) : null;
    });
  }

  async deleteRoom(companyId, roomId) {
    if (!companyId || !roomId) return { deleted: false };
    return this._executeWithRetry(async () => {
      const count = await this.prisma.$executeRawUnsafe(
        `
        UPDATE public.agent_team_rooms
        SET status = 'DELETED', "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = $1 AND "companyId" = $2 AND status != 'DELETED'
      `,
        roomId,
        companyId,
      );
      return { deleted: Number(count) > 0 };
    });
  }

  async createRun({
    id,
    roomId,
    companyId,
    userId = null,
    goal,
    mode = 'execute',
    status = 'planning',
    traceId = null,
    rationale = '',
    plan = [],
    blackboard = {},
    telemetry = {},
    waveDecisions = [],
    selectedAgentIds = null,
  }) {
    const runId = id || `run_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    return this._executeWithRetry(async () => {
      try {
        await this.prisma.$executeRawUnsafe(
          `
        INSERT INTO public.agent_team_room_runs
          (id, "roomId", "companyId", "userId", goal, mode, status, "traceId", rationale, plan, contributions, synthesis, conflicts, "nextSteps", drafts, blackboard, telemetry, "waveDecisions", error, "createdAt", "updatedAt")
        VALUES
          ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `,
          runId,
          roomId,
          companyId,
          userId,
          String(goal || ''),
          String(mode || 'execute'),
          String(status || 'planning'),
          traceId ? String(traceId) : null,
          String(rationale || ''),
          JSON.stringify(Array.isArray(plan) ? plan : []),
          JSON.stringify(blackboard && typeof blackboard === 'object' ? blackboard : {}),
          JSON.stringify(telemetry && typeof telemetry === 'object' ? telemetry : {}),
          JSON.stringify(Array.isArray(waveDecisions) ? waveDecisions : []),
        );
      } catch (err) {
        const pgCode = String(err?.code || err?.meta?.code || '');
        if (pgCode === '23505' || String(err?.message || '').includes('23505')) {
          const conflictErr = new Error('معرّف الجولة مستخدم بالفعل — أعد المحاولة.');
          conflictErr.code = 'RUN_ID_CONFLICT';
          conflictErr.statusCode = 409;
          throw conflictErr;
        }
        throw err;
      }

      if (Array.isArray(selectedAgentIds)) {
        await this.prisma.$executeRawUnsafe(
          `
          UPDATE public.agent_team_rooms
          SET "selectedAgentIds" = $3::jsonb, "updatedAt" = CURRENT_TIMESTAMP
          WHERE id = $1 AND "companyId" = $2
        `,
          roomId,
          companyId,
          JSON.stringify(selectedAgentIds.map(String)),
        );
      } else {
        await this.prisma.$executeRawUnsafe(
          `UPDATE public.agent_team_rooms SET "updatedAt" = CURRENT_TIMESTAMP WHERE id = $1 AND "companyId" = $2`,
          roomId,
          companyId,
        );
      }

      return {
        id: runId,
        roomId,
        companyId,
        userId,
        goal: String(goal || ''),
        mode,
        status,
        traceId: traceId ? String(traceId) : null,
        rationale,
        plan: Array.isArray(plan) ? plan : [],
        contributions: [],
        synthesis: '',
        conflicts: [],
        nextSteps: [],
        drafts: [],
        blackboard: blackboard && typeof blackboard === 'object' ? blackboard : {},
        telemetry: telemetry && typeof telemetry === 'object' ? telemetry : {},
        waveDecisions: Array.isArray(waveDecisions) ? waveDecisions : [],
        error: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    });
  }

  /** Global PK check preventing cross-tenant historical clientRunId collisions (R2-H9). */
  async runIdExists(runId) {
    const id = String(runId || '').trim();
    if (!id) return false;
    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        SELECT 1 AS found
        FROM public.agent_team_room_runs
        WHERE id = $1
        LIMIT 1
      `,
        id,
      );
      return Array.isArray(rows) && rows.length > 0;
    });
  }

  async getRun(companyId, runId) {
    if (!companyId || !runId) return null;
    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        SELECT id, "roomId", "companyId", "userId", goal, mode, status, "traceId", rationale, plan, contributions,
               synthesis, conflicts, "nextSteps", drafts, blackboard, telemetry, "waveDecisions", error, "createdAt", "updatedAt"
        FROM public.agent_team_room_runs
        WHERE id = $1 AND "companyId" = $2
        LIMIT 1
      `,
        runId,
        companyId,
      );
      return rows && rows[0] ? this._mapRun(rows[0]) : null;
    });
  }

  /**
   * Atomically claim a run for execution by transitioning from one of `allowedStatuses` to `'running'`.
   * Returns the normalized run if claimed, or `null` if 0 rows matched (already claimed/running elsewhere).
   */
  async claimRunForExecution(companyId, runId, allowedStatuses = []) {
    if (!companyId || !runId || !Array.isArray(allowedStatuses) || allowedStatuses.length === 0) {
      return null;
    }
    const statuses = allowedStatuses.map((s) => String(s || '').trim()).filter(Boolean);
    if (statuses.length === 0) return null;

    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        UPDATE public.agent_team_room_runs
        SET status = 'running', "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = $1 AND "companyId" = $2 AND status = ANY($3::text[])
        RETURNING id, "roomId", "companyId", "userId", goal, mode, status, "traceId", rationale, plan, contributions,
                  synthesis, conflicts, "nextSteps", drafts, blackboard, telemetry, "waveDecisions", error, "createdAt", "updatedAt"
      `,
        runId,
        companyId,
        statuses,
      );
      const claimed = rows && rows[0] ? this._mapRun(rows[0]) : null;
      if (claimed?.roomId) {
        await this.prisma.$executeRawUnsafe(
          `UPDATE public.agent_team_rooms SET "updatedAt" = CURRENT_TIMESTAMP WHERE id = $1 AND "companyId" = $2`,
          claimed.roomId,
          companyId,
        ).catch(() => null);
      }
      return claimed;
    });
  }

  /** Count active Team Room runs for a company (bounded by recent activity so orphaned runs don't permanently block). */
  async countActiveRuns(companyId) {
    if (!companyId) return 0;
    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        SELECT COUNT(*)::int AS cnt
        FROM public.agent_team_room_runs
        WHERE "companyId" = $1
          AND status IN ('running', 'planning')
          AND "updatedAt" > CURRENT_TIMESTAMP - INTERVAL '15 minutes'
      `,
        companyId,
      );
      return Number(rows?.[0]?.cnt || 0);
    });
  }

  /**
   * Look up Team Room draft conflictGroupId context for one or more draftIds within a company.
   * Returns Map<draftId, { runId, conflictGroupId, draft, siblings }>.
   */
  async findDraftConflictContext(companyId, draftIds = []) {
    const ids = [...new Set((Array.isArray(draftIds) ? draftIds : []).map((id) => String(id || '').trim()).filter(Boolean))];
    const result = new Map();
    if (!companyId || ids.length === 0) return result;

    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        SELECT id, drafts
        FROM public.agent_team_room_runs
        WHERE "companyId" = $1
          AND drafts != '[]'::jsonb
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(drafts) AS elem
            WHERE COALESCE(elem->>'id', elem->>'draftId') = ANY($2::text[])
          )
        ORDER BY "updatedAt" DESC
      `,
        companyId,
        ids,
      );

      for (const row of rows || []) {
        const drafts = parseJsonValue(row.drafts, []);
        if (!Array.isArray(drafts) || drafts.length === 0) continue;
        for (const targetId of ids) {
          if (result.has(targetId)) continue;
          const match = drafts.find((d) => String(d?.id || d?.draftId || '') === targetId);
          if (!match) continue;
          const groupId = match.conflictGroupId ? String(match.conflictGroupId) : null;
          const siblings = groupId
            ? drafts.filter((d) => String(d?.conflictGroupId || '') === groupId)
            : [];
          result.set(targetId, {
            runId: row.id,
            conflictGroupId: groupId,
            draft: match,
            siblings,
          });
        }
      }
      return result;
    });
  }

  async updateRun(companyId, runId, patch = {}) {
    if (!companyId || !runId) return null;
    const sets = [];
    const params = [runId, companyId];
    let idx = 3;

    const addScalar = (col, val) => {
      sets.push(`${col} = $${idx}`);
      params.push(val);
      idx += 1;
    };
    const addJson = (col, val) => {
      sets.push(`${col} = $${idx}::jsonb`);
      params.push(JSON.stringify(val));
      idx += 1;
    };

    if (patch.status !== undefined) addScalar('status', String(patch.status));
    if (patch.mode !== undefined) addScalar('mode', String(patch.mode));
    if (patch.traceId !== undefined) addScalar('"traceId"', patch.traceId ? String(patch.traceId) : null);
    if (patch.rationale !== undefined) addScalar('rationale', String(patch.rationale || ''));
    if (patch.plan !== undefined) addJson('plan', Array.isArray(patch.plan) ? patch.plan : []);
    if (patch.contributions !== undefined) addJson('contributions', Array.isArray(patch.contributions) ? patch.contributions : []);
    if (patch.synthesis !== undefined) addScalar('synthesis', String(patch.synthesis || ''));
    if (patch.conflicts !== undefined) addJson('conflicts', Array.isArray(patch.conflicts) ? patch.conflicts : []);
    if (patch.nextSteps !== undefined) addJson('"nextSteps"', Array.isArray(patch.nextSteps) ? patch.nextSteps : []);
    if (patch.drafts !== undefined) {
      // R2-H4: Atomic Postgres JSONB merge — never overwrite an existing decided draft
      // ('approved' | 'rejected' | 'failed') back to 'pending' during mid-wave/final orchestrator saves.
      const draftsParamIdx = idx;
      sets.push(`drafts = COALESCE((
        SELECT jsonb_agg(
          CASE
            WHEN ex.elem IS NOT NULL
              AND COALESCE(NULLIF(ex.elem->>'status', ''), 'pending') != 'pending'
              AND COALESCE(NULLIF(inc.elem->>'status', ''), 'pending') = 'pending'
            THEN inc.elem || jsonb_strip_nulls(jsonb_build_object(
              'status', ex.elem->'status',
              'decidedBy', ex.elem->'decidedBy',
              'decidedAt', ex.elem->'decidedAt',
              'decisionNote', ex.elem->'decisionNote',
              'note', ex.elem->'note'
            ))
            ELSE inc.elem
          END
          ORDER BY inc.ord
        )
        FROM jsonb_array_elements($${draftsParamIdx}::jsonb) WITH ORDINALITY AS inc(elem, ord)
        LEFT JOIN LATERAL (
          SELECT e AS elem
          FROM jsonb_array_elements(
            CASE
              WHEN jsonb_typeof(agent_team_room_runs.drafts) = 'array' THEN agent_team_room_runs.drafts
              ELSE '[]'::jsonb
            END
          ) AS e
          WHERE COALESCE(e->>'id', e->>'draftId') = COALESCE(inc.elem->>'id', inc.elem->>'draftId')
          LIMIT 1
        ) AS ex ON TRUE
      ), '[]'::jsonb)`);
      params.push(JSON.stringify(Array.isArray(patch.drafts) ? patch.drafts : []));
      idx += 1;
    }
    if (patch.blackboard !== undefined) addJson('blackboard', patch.blackboard && typeof patch.blackboard === 'object' ? patch.blackboard : {});
    if (patch.telemetry !== undefined) addJson('telemetry', patch.telemetry && typeof patch.telemetry === 'object' ? patch.telemetry : {});
    if (patch.waveDecisions !== undefined) addJson('"waveDecisions"', Array.isArray(patch.waveDecisions) ? patch.waveDecisions : []);
    if (patch.error !== undefined) addScalar('error', patch.error === null ? null : String(patch.error));

    if (sets.length === 0) return this.getRun(companyId, runId);
    sets.push('"updatedAt" = CURRENT_TIMESTAMP');

    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        UPDATE public.agent_team_room_runs
        SET ${sets.join(', ')}
        WHERE id = $1 AND "companyId" = $2
        RETURNING id, "roomId", "companyId", "userId", goal, mode, status, "traceId", rationale, plan, contributions,
                  synthesis, conflicts, "nextSteps", drafts, blackboard, telemetry, "waveDecisions", error, "createdAt", "updatedAt"
      `,
        ...params,
      );
      const updated = rows && rows[0] ? this._mapRun(rows[0]) : null;
      if (updated?.roomId) {
        await this.prisma.$executeRawUnsafe(
          `UPDATE public.agent_team_rooms SET "updatedAt" = CURRENT_TIMESTAMP WHERE id = $1 AND "companyId" = $2`,
          updated.roomId,
          companyId,
        );
      }
      return updated;
    });
  }

  async updateDraftDecision(companyId, runId, draftId, { status, note = null, decidedBy = null }) {
    if (!companyId || !runId || !draftId) return null;
    const targetId = String(draftId);
    const decidedAt = new Date().toISOString();
    const patchObj = JSON.stringify({
      status: status || 'pending',
      ...(note ? { decisionNote: note } : {}),
      ...(decidedBy ? { decidedBy } : {}),
      decidedAt,
    });

    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        UPDATE public.agent_team_room_runs
        SET drafts = COALESCE((
              SELECT jsonb_agg(
                CASE
                  WHEN COALESCE(elem->>'id', elem->>'draftId') = $3
                  THEN elem || $4::jsonb
                  ELSE elem
                END
              )
              FROM jsonb_array_elements(drafts) AS elem
            ), drafts),
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = $1 AND "companyId" = $2
        RETURNING id, "roomId", "companyId", "userId", goal, mode, status, "traceId", rationale, plan, contributions,
                  synthesis, conflicts, "nextSteps", drafts, blackboard, telemetry, "waveDecisions", error, "createdAt", "updatedAt"
      `,
        runId,
        companyId,
        targetId,
        patchObj,
      );
      const updated = rows && rows[0] ? this._mapRun(rows[0]) : null;
      if (updated?.roomId) {
        await this.prisma.$executeRawUnsafe(
          `UPDATE public.agent_team_rooms SET "updatedAt" = CURRENT_TIMESTAMP WHERE id = $1 AND "companyId" = $2`,
          updated.roomId,
          companyId,
        );
      }
      return updated;
    });
  }

  /** Sync a draft decision made from Approvals Center across any matching Team Room runs in this company. */
  async syncDraftDecisionByDraftId(companyId, draftId, { status, note = null, decidedBy = null }) {
    if (!companyId || !draftId) return 0;
    const targetId = String(draftId);
    const decidedAt = new Date().toISOString();
    const patchObj = JSON.stringify({
      status: status || 'pending',
      ...(note ? { decisionNote: note } : {}),
      ...(decidedBy ? { decidedBy } : {}),
      decidedAt,
    });

    return this._executeWithRetry(async () => {
      const count = await this.prisma.$executeRawUnsafe(
        `
        UPDATE public.agent_team_room_runs
        SET drafts = COALESCE((
              SELECT jsonb_agg(
                CASE
                  WHEN COALESCE(elem->>'id', elem->>'draftId') = $2
                  THEN elem || $3::jsonb
                  ELSE elem
                END
              )
              FROM jsonb_array_elements(drafts) AS elem
            ), drafts),
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "companyId" = $1
          AND drafts != '[]'::jsonb
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(drafts) AS elem
            WHERE COALESCE(elem->>'id', elem->>'draftId') = $2
          )
      `,
        companyId,
        targetId,
        patchObj,
      );
      return Number(count) || 0;
    });
  }

  /**
   * Cancel a draft `awaiting_plan` / `planning` run by deleting it cleanly.
   * For `awaiting_approval` runs (where Wave 1 already ran), transition to `stopped`
   * instead of hard-deleting Wave 1 history (M5).
   */
  async cancelPlannedRun(companyId, runId) {
    if (!companyId || !runId) return { cancelled: false };
    return this._executeWithRetry(async () => {
      const deleted = await this.prisma.$executeRawUnsafe(
        `
        DELETE FROM public.agent_team_room_runs
        WHERE id = $1 AND "companyId" = $2 AND status IN ('awaiting_plan', 'planning')
      `,
        runId,
        companyId,
      );
      if (Number(deleted) > 0) {
        return { cancelled: true, deleted: true };
      }
      const stopped = await this.stopAwaitingApprovalRun(companyId, runId);
      if (stopped) {
        return { cancelled: true, stopped: true, deleted: false };
      }
      return { cancelled: false };
    });
  }

  /** Mark a paused `awaiting_approval` run as `stopped` when the merchant clicks Stop. */
  async stopAwaitingApprovalRun(companyId, runId) {
    if (!companyId || !runId) return null;
    return this._executeWithRetry(async () => {
      const rows = await this.prisma.$queryRawUnsafe(
        `
        UPDATE public.agent_team_room_runs
        SET status = 'stopped', "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = $1 AND "companyId" = $2 AND status = 'awaiting_approval'
        RETURNING id, "roomId", "companyId", "userId", goal, mode, status, "traceId", rationale, plan, contributions,
                  synthesis, conflicts, "nextSteps", drafts, blackboard, telemetry, "waveDecisions", error, "createdAt", "updatedAt"
      `,
        runId,
        companyId,
      );
      return rows && rows[0] ? this._mapRun(rows[0]) : null;
    });
  }

  /** Build concise context from prior completed runs in a room (including structured Blackboard facts) for multi-turn follow-ups. */
  buildPreviousContext(room, { maxRuns = 2 } = {}) {
    if (!room || !Array.isArray(room.runs) || room.runs.length === 0) return '';
    const relevant = room.runs
      .filter((r) => r.status === 'completed' || r.status === 'stopped' || r.status === 'awaiting_approval')
      .slice(-maxRuns);
    if (relevant.length === 0) return '';

    return relevant
      .map((run, idx) => {
        const lines = [`### جولة سابقة #${idx + 1} — الهدف: ${run.goal}`];
        if (run.blackboard && Array.isArray(run.blackboard.entities) && run.blackboard.entities.length > 0) {
          lines.push(`معرّفات وكيانات مرصودة: ${run.blackboard.entities.slice(0, 12).join('، ')}`);
        }
        if (run.synthesis) {
          lines.push(`الملخص التنفيذي:\n${String(run.synthesis).slice(0, 1200)}`);
        } else if (Array.isArray(run.contributions) && run.contributions.length > 0) {
          for (const c of run.contributions.slice(0, 4)) {
            lines.push(`- ${c.agentName}: ${String(c.summary || '').slice(0, 350)}`);
          }
        }
        return lines.join('\n');
      })
      .join('\n\n')
      .slice(0, 3200);
  }

  /**
   * Aggregate Team Room v4 telemetry, cost, effort scaling, wave decisions, and draft outcomes
   * for one company (merchant/super-admin scoped) or platform-wide (companyId === null, SUPER_ADMIN only).
   */
  async getTelemetrySummary({ companyId = null, days = 30, limit = 25 } = {}) {
    const safeDays = Math.min(90, Math.max(1, Number(days) || 30));
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 25));
    const since = new Date(Date.now() - safeDays * 86_400_000);

    return this._executeWithRetry(async () => {
      const rows = companyId
        ? await this.prisma.$queryRawUnsafe(
            `
            SELECT id, "roomId", "companyId", goal, status, "traceId", drafts, telemetry, "waveDecisions", "createdAt", "updatedAt"
            FROM public.agent_team_room_runs
            WHERE "companyId" = $1 AND "createdAt" >= $2
            ORDER BY "createdAt" DESC
            LIMIT 500
          `,
            String(companyId),
            since,
          )
        : await this.prisma.$queryRawUnsafe(
            `
            SELECT id, "roomId", "companyId", goal, status, "traceId", drafts, telemetry, "waveDecisions", "createdAt", "updatedAt"
            FROM public.agent_team_room_runs
            WHERE "createdAt" >= $1
            ORDER BY "createdAt" DESC
            LIMIT 500
          `,
            since,
          );

      const list = Array.isArray(rows) ? rows : [];
      const totals = {
        totalRuns: list.length,
        completed: 0,
        stopped: 0,
        failed: 0,
        awaitingApproval: 0,
        running: 0,
        totalTokens: 0,
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        avgTokensPerRun: 0,
        budgetExceededCount: 0,
        totalDrafts: 0,
        pendingDrafts: 0,
        approvedDrafts: 0,
        rejectedDrafts: 0,
        verificationRounds: 0,
        replanCount: 0,
      };
      const byEffort = { fast: 0, standard: 0, deep: 0 };
      const byWaveAction = {
        halt_early: 0,
        adjust: 0,
        spawn_agent: 0,
        peer_verify: 0,
        checkpoint_pause: 0,
      };

      const recentRuns = [];
      for (const row of list) {
        const status = String(row.status || 'running');
        if (status === 'completed') totals.completed += 1;
        else if (status === 'stopped') totals.stopped += 1;
        else if (status === 'failed') totals.failed += 1;
        else if (status === 'awaiting_approval') totals.awaitingApproval += 1;
        else if (status === 'running' || status === 'planning') totals.running += 1;

        const tel = parseJsonValue(row.telemetry, {}) || {};
        const drafts = parseJsonValue(row.drafts, []);
        const decisions = parseJsonValue(row.waveDecisions, []);

        const runTokens = Number(tel.totalTokens || 0) || 0;
        const runPrompt = Number(tel.promptTokens || 0) || 0;
        const runCompletion = Number(tel.completionTokens || 0) || 0;
        const runCost = Number(tel.estimatedCostUsd || 0) || 0;
        const effort = String(tel.effort || 'standard').toLowerCase();

        totals.totalTokens += runTokens;
        totals.promptTokens += runPrompt;
        totals.completionTokens += runCompletion;
        totals.estimatedCostUsd += runCost;
        if (tel.budgetExceeded) totals.budgetExceededCount += 1;
        totals.verificationRounds += Number(tel.verificationRounds || 0) || 0;
        totals.replanCount += Number(tel.replanCount || 0) || 0;

        if (effort === 'fast') byEffort.fast += 1;
        else if (effort === 'deep') byEffort.deep += 1;
        else byEffort.standard += 1;

        if (Array.isArray(drafts)) {
          totals.totalDrafts += drafts.length;
          for (const d of drafts) {
            const st = String(d?.status || 'pending');
            if (st === 'approved') totals.approvedDrafts += 1;
            else if (st === 'rejected') totals.rejectedDrafts += 1;
            else if (st === 'pending') totals.pendingDrafts += 1;
          }
        }

        if (Array.isArray(decisions)) {
          for (const wd of decisions) {
            const act = String(wd?.action || '');
            if (Object.prototype.hasOwnProperty.call(byWaveAction, act)) {
              byWaveAction[act] += 1;
            }
          }
        }

        if (recentRuns.length < safeLimit) {
          recentRuns.push({
            id: row.id,
            roomId: row.roomId,
            companyId: row.companyId,
            goal: String(row.goal || '').slice(0, 140),
            status,
            traceId: row.traceId || tel.traceId || null,
            effort,
            totalTokens: runTokens,
            budgetTokens: Number(tel.budgetTokens || 0) || 0,
            estimatedCostUsd: Number(runCost.toFixed(6)),
            budgetExceeded: Boolean(tel.budgetExceeded),
            draftsCount: Array.isArray(drafts) ? drafts.length : 0,
            waveDecisionsCount: Array.isArray(decisions) ? decisions.length : 0,
            createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
          });
        }
      }

      totals.estimatedCostUsd = Number(totals.estimatedCostUsd.toFixed(6));
      totals.avgTokensPerRun = totals.totalRuns > 0 ? Math.round(totals.totalTokens / totals.totalRuns) : 0;

      return {
        days: safeDays,
        scope: companyId ? 'company' : 'all',
        companyId: companyId || null,
        totals,
        byEffort,
        byWaveAction,
        recentRuns,
      };
    });
  }
}

const instance = new TeamRoomSessionService();
module.exports = instance;
module.exports.TeamRoomSessionService = TeamRoomSessionService;
module.exports.makeRoomTitle = makeRoomTitle;
module.exports.mergeDraftsPreservingDecisions = mergeDraftsPreservingDecisions;
