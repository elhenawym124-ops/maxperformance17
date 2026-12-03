-- Theme Marketplace tables (PostgreSQL)
-- Applies the Prisma models in apps/backend/prisma/schema/theme_marketplace.prisma.
-- Run manually on staging, or let `prisma db push` generate these.

CREATE TABLE IF NOT EXISTS theme_releases (
  id                  TEXT PRIMARY KEY,
  app_id              TEXT NOT NULL,
  developer_id        TEXT,
  slug                TEXT NOT NULL,
  version             TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'DRAFT',
  theme_json          JSONB NOT NULL,
  manifest            JSONB,
  preview_image       TEXT,
  asset_base_url      TEXT,
  checksum            TEXT,
  changelog           TEXT,
  min_platform_version TEXT,
  schema_version      TEXT,
  gate_report         JSONB,
  review_notes        TEXT,
  reviewed_by         TEXT,
  reviewed_at         TIMESTAMPTZ,
  published_at        TIMESTAMPTZ,
  created_by          TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT theme_releases_slug_version_key UNIQUE (slug, version)
);

CREATE INDEX IF NOT EXISTS theme_releases_app_id_idx ON theme_releases (app_id);
CREATE INDEX IF NOT EXISTS theme_releases_developer_id_idx ON theme_releases (developer_id);
CREATE INDEX IF NOT EXISTS theme_releases_status_idx ON theme_releases (status);

CREATE TABLE IF NOT EXISTS theme_installations (
  id             TEXT PRIMARY KEY,
  company_id     TEXT NOT NULL,
  app_id         TEXT NOT NULL,
  release_id     TEXT NOT NULL,
  company_app_id TEXT,
  status         TEXT NOT NULL DEFAULT 'ACTIVE',
  installed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT theme_installations_company_app_key UNIQUE (company_id, app_id)
);

CREATE INDEX IF NOT EXISTS theme_installations_release_id_idx ON theme_installations (release_id);
CREATE INDEX IF NOT EXISTS theme_installations_company_app_id_idx ON theme_installations (company_app_id);

CREATE TABLE IF NOT EXISTS theme_developers (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL UNIQUE,
  slug          TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  bio           TEXT,
  website       TEXT,
  support_email TEXT,
  status        TEXT NOT NULL DEFAULT 'PENDING',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS theme_developers_status_idx ON theme_developers (status);
