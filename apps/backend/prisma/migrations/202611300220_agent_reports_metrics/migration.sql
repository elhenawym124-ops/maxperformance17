-- ARC-1 Phase 1 (P1): Structured metrics & tags on agent_reports
ALTER TABLE "agent_reports" ADD COLUMN IF NOT EXISTS "metrics" JSONB;
ALTER TABLE "agent_reports" ADD COLUMN IF NOT EXISTS "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
