-- Theme Marketplace tables (PostgreSQL)
-- Matches apps/backend/prisma/schema/theme_marketplace.prisma.
-- Table names use @@map; column names use Prisma's default camelCase.

CREATE TABLE IF NOT EXISTS theme_releases (
  "id"                   TEXT PRIMARY KEY,
  "appId"                TEXT NOT NULL,
  "developerId"          TEXT,
  "slug"                 TEXT NOT NULL,
  "version"              TEXT NOT NULL,
  "status"               TEXT NOT NULL DEFAULT 'DRAFT',
  "themeJson"            JSONB NOT NULL,
  "manifest"             JSONB,
  "previewImage"         TEXT,
  "assetBaseUrl"         TEXT,
  "checksum"             TEXT,
  "changelog"            TEXT,
  "minPlatformVersion"   TEXT,
  "schemaVersion"        TEXT,
  "gateReport"           JSONB,
  "reviewNotes"          TEXT,
  "reviewedBy"           TEXT,
  "reviewedAt"           TIMESTAMPTZ,
  "publishedAt"          TIMESTAMPTZ,
  "createdBy"            TEXT,
  "createdAt"            TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT theme_releases_slug_version_key UNIQUE ("slug", "version")
);

CREATE INDEX IF NOT EXISTS theme_releases_app_id_idx ON theme_releases ("appId");
CREATE INDEX IF NOT EXISTS theme_releases_developer_id_idx ON theme_releases ("developerId");
CREATE INDEX IF NOT EXISTS theme_releases_status_idx ON theme_releases ("status");

CREATE TABLE IF NOT EXISTS theme_installations (
  "id"            TEXT PRIMARY KEY,
  "companyId"     TEXT NOT NULL,
  "appId"         TEXT NOT NULL,
  "releaseId"     TEXT NOT NULL,
  "companyAppId"  TEXT,
  "status"        TEXT NOT NULL DEFAULT 'ACTIVE',
  "installedAt"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT theme_installations_company_app_key UNIQUE ("companyId", "appId")
);

CREATE INDEX IF NOT EXISTS theme_installations_release_id_idx ON theme_installations ("releaseId");
CREATE INDEX IF NOT EXISTS theme_installations_company_app_id_idx ON theme_installations ("companyAppId");

CREATE TABLE IF NOT EXISTS theme_developers (
  "id"            TEXT PRIMARY KEY,
  "userId"        TEXT NOT NULL UNIQUE,
  "slug"          TEXT NOT NULL UNIQUE,
  "displayName"   TEXT NOT NULL,
  "bio"           TEXT,
  "website"       TEXT,
  "supportEmail"  TEXT,
  "status"        TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS theme_developers_status_idx ON theme_developers ("status");
