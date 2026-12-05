-- Migration: Add TikTok Ads (TikTok for Business MCP) integration tables
-- Date: 2026-12-05
-- Database: PostgreSQL

DO $$ BEGIN
  CREATE TYPE "tiktok_ads_connection_status" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "tiktok_ads_connections" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "advertiserId" TEXT NOT NULL,
  "businessId" TEXT,
  "accountName" TEXT,
  "accessToken" TEXT NOT NULL,
  "refreshToken" TEXT,
  "tokenExpiresAt" TIMESTAMP(3),
  "refreshExpiresAt" TIMESTAMP(3),
  "mcpClientId" TEXT,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY['mcp:tt4b']::TEXT[],
  "status" "tiktok_ads_connection_status" NOT NULL DEFAULT 'ACTIVE',
  "lastError" TEXT,
  "lastSyncedAt" TIMESTAMP(3),
  "connectedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tiktok_ads_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "tiktok_ads_connections_companyId_advertiserId_key"
  ON "tiktok_ads_connections" ("companyId", "advertiserId");

CREATE INDEX IF NOT EXISTS "tiktok_ads_connections_companyId_status_idx"
  ON "tiktok_ads_connections" ("companyId", "status");

CREATE TABLE IF NOT EXISTS "tiktok_ads_snapshots" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "advertiserId" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "statDate" DATE NOT NULL,
  "spend" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "impressions" BIGINT NOT NULL DEFAULT 0,
  "clicks" BIGINT NOT NULL DEFAULT 0,
  "ctr" DECIMAL(8,2) NOT NULL DEFAULT 0,
  "cpm" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "cpc" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "conversions" INTEGER NOT NULL DEFAULT 0,
  "costPerConversion" DECIMAL(14,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tiktok_ads_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "tiktok_ads_snapshots_connectionId_campaignId_statDate_key"
  ON "tiktok_ads_snapshots" ("connectionId", "campaignId", "statDate");

CREATE INDEX IF NOT EXISTS "tiktok_ads_snapshots_companyId_statDate_idx"
  ON "tiktok_ads_snapshots" ("companyId", "statDate");

CREATE TABLE IF NOT EXISTS "tiktok_ads_leads" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "formId" TEXT,
  "adId" TEXT,
  "campaignId" TEXT,
  "name" TEXT,
  "phone" TEXT,
  "phoneNormalized" TEXT,
  "childAge" TEXT,
  "payload" JSONB,
  "createdAtRaw" TIMESTAMP(3),
  "customerId" TEXT,
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tiktok_ads_leads_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "tiktok_ads_leads_companyId_leadId_key"
  ON "tiktok_ads_leads" ("companyId", "leadId");

CREATE INDEX IF NOT EXISTS "tiktok_ads_leads_companyId_phoneNormalized_idx"
  ON "tiktok_ads_leads" ("companyId", "phoneNormalized");

CREATE INDEX IF NOT EXISTS "tiktok_ads_leads_companyId_syncedAt_idx"
  ON "tiktok_ads_leads" ("companyId", "syncedAt");

DO $$ BEGIN
  ALTER TABLE "tiktok_ads_snapshots"
    ADD CONSTRAINT "tiktok_ads_snapshots_connectionId_fkey"
    FOREIGN KEY ("connectionId") REFERENCES "tiktok_ads_connections"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "tiktok_ads_leads"
    ADD CONSTRAINT "tiktok_ads_leads_connectionId_fkey"
    FOREIGN KEY ("connectionId") REFERENCES "tiktok_ads_connections"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
