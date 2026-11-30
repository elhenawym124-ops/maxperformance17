-- ARC-1 Phase 2 (P3): run bookkeeping for the agent reports daily cycle
CREATE TABLE IF NOT EXISTS "agent_report_runs" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "typeId" TEXT,
  "typeSlug" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "status" TEXT NOT NULL,
  "itemsNew" INTEGER NOT NULL DEFAULT 0,
  "coverageOk" BOOLEAN NOT NULL DEFAULT false,
  "error" TEXT,
  "attempt" INTEGER NOT NULL DEFAULT 1,
  "trigger" TEXT NOT NULL DEFAULT 'cron',
  CONSTRAINT "agent_report_runs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "agent_report_runs_companyId_startedAt_idx"
  ON "agent_report_runs" ("companyId", "startedAt");

CREATE INDEX IF NOT EXISTS "agent_report_runs_typeSlug_startedAt_idx"
  ON "agent_report_runs" ("typeSlug", "startedAt");
