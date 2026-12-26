-- MaxP Agent Studio v3 tables (idempotent production migration)
-- Matches runtime definitions in:
--   - apps/backend/services/agentTrustPolicyService.js
--   - apps/backend/services/agentConnectionsService.js
--   - apps/backend/services/agentInboundEmailService.js
--   - apps/backend/services/agentSchedulesService.js

CREATE TABLE IF NOT EXISTS public.agent_approval_policies (
  id TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL,
  "agentId" TEXT,
  tool TEXT NOT NULL,
  "maxValue" DOUBLE PRECISION,
  "dailyLimit" INTEGER NOT NULL DEFAULT 20,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS agent_approval_policies_company_idx
  ON public.agent_approval_policies ("companyId", tool, enabled);

CREATE TABLE IF NOT EXISTS public.agent_auto_approved_log (
  id TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL,
  "policyId" TEXT NOT NULL,
  tool TEXT NOT NULL,
  "draftId" TEXT,
  summary TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.agent_company_connections (
  id TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'connected',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS agent_company_connections_company_idx
  ON public.agent_company_connections ("companyId", provider);

CREATE TABLE IF NOT EXISTS public.agent_inbound_emails (
  id TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL,
  "fromAddress" TEXT NOT NULL,
  subject TEXT NOT NULL,
  "safeBody" TEXT NOT NULL,
  "injectionFlagged" BOOLEAN NOT NULL DEFAULT FALSE,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS agent_inbound_emails_company_idx
  ON public.agent_inbound_emails ("companyId", "receivedAt" DESC);

CREATE TABLE IF NOT EXISTS public.agent_event_triggers (
  id TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL,
  "agentId" TEXT,
  "eventType" TEXT NOT NULL,
  instruction TEXT NOT NULL,
  threshold DOUBLE PRECISION,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  "lastRunAt" TIMESTAMP(3),
  "lastStatus" TEXT,
  "lastResult" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS agent_event_triggers_company_idx
  ON public.agent_event_triggers ("companyId", "eventType", enabled);
