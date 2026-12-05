'use strict';

const crypto = require('crypto');
const { getSharedPrismaClientAsync, executeWithRetry } = require('../sharedDatabase');
const { validateThemePayload } = require('./themeValidator');

const THEME_CATEGORY = 'THEME';
const PUBLISHED_STATUSES = new Set(['PUBLISHED']);

const sha256 = (value) =>
  crypto.createHash('sha256').update(String(value)).digest('hex');

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const runQuery = (operation) =>
  executeWithRetry(async () => {
    const prisma = await getSharedPrismaClientAsync();
    return operation(prisma);
  });

class ThemeReleaseService {
  /**
   * Validate and store a theme release draft. Returns the stored release row.
   */
  async createDraft(payload = {}) {
    const themeJson = isRecord(payload.themeJson) ? payload.themeJson : null;
    if (!themeJson) {
      const error = new Error('themeJson is required');
      error.code = 'THEME_JSON_REQUIRED';
      throw error;
    }

    const gateReport = validateThemePayload(themeJson);
    if (!gateReport.valid) {
      const error = new Error('Theme validation failed');
      error.code = 'THEME_VALIDATION_FAILED';
      error.gateReport = gateReport;
      throw error;
    }

    const slug = String(themeJson.id || payload.slug || '').trim();
    const version = String(payload.version || '1.0.0').trim();
    if (!slug || !version) {
      const error = new Error('Theme slug and version are required');
      error.code = 'THEME_SLUG_VERSION_REQUIRED';
      throw error;
    }

    const checksum = sha256(JSON.stringify(themeJson));

    return runQuery(async (prisma) => {
      return prisma.themeRelease.upsert({
        where: { slug_version: { slug, version } },
        update: {
          themeJson,
          manifest: isRecord(payload.manifest) ? payload.manifest : null,
          previewImage: payload.previewImage || null,
          assetBaseUrl: payload.assetBaseUrl || null,
          changelog: payload.changelog || null,
          minPlatformVersion: payload.minPlatformVersion || null,
          schemaVersion: payload.schemaVersion || null,
          gateReport,
          checksum,
        },
        create: {
          appId: payload.appId || slug,
          developerId: payload.developerId || null,
          slug,
          version,
          status: 'DRAFT',
          themeJson,
          manifest: isRecord(payload.manifest) ? payload.manifest : null,
          previewImage: payload.previewImage || null,
          assetBaseUrl: payload.assetBaseUrl || null,
          checksum,
          changelog: payload.changelog || null,
          minPlatformVersion: payload.minPlatformVersion || null,
          schemaVersion: payload.schemaVersion || null,
          gateReport,
          createdBy: payload.createdBy || null,
        },
      });
    });
  }

  async publish(releaseId, { reviewedBy = null } = {}) {
    const release = await runQuery((prisma) =>
      prisma.themeRelease.findUnique({ where: { id: releaseId } })
    );
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }

    const published = await runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: {
          status: 'PUBLISHED',
          publishedAt: new Date(),
          reviewedAt: new Date(),
          reviewedBy: reviewedBy || release.reviewedBy || null,
        },
      })
    );

    // Keep the catalog listing visible for the merchant gallery (upsert so a
    // brand-new external theme gets its listing row on first publish).
    const themeJson = isRecord(release.themeJson) ? release.themeJson : {};
    try {
      await runQuery((prisma) =>
        prisma.marketplaceApp.upsert({
          where: { slug: release.slug },
          update: { category: THEME_CATEGORY, isActive: true, isPublic: true },
          create: {
            slug: release.slug,
            name: themeJson.name || release.slug,
            description: themeJson.description || '',
            monthlyPrice: 0,
            yearlyPrice: 0,
            pricingModel: 'FREE',
            trialDays: 0,
            category: THEME_CATEGORY,
            isActive: true,
            isPublic: true,
            isFeatured: false,
            features: {},
            icon: 'Storefront',
          },
        })
      );
    } catch (listingError) {
      console.warn('⚠️ [THEME-MARKETPLACE] failed to upsert listing:', listingError.message);
    }

    return published;
  }

  async getById(releaseId) {
    return runQuery((prisma) =>
      prisma.themeRelease.findUnique({ where: { id: releaseId } })
    );
  }

  async list({ slug, status, developerId, limit = 50 } = {}) {
    return runQuery((prisma) =>
      prisma.themeRelease.findMany({
        where: {
          ...(slug ? { slug } : {}),
          ...(status ? { status } : {}),
          ...(developerId ? { developerId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: Math.min(Math.max(Number(limit) || 50, 1), 200),
      })
    );
  }

  async listPublishedVersions(slug) {
    const normalizedSlug = String(slug || '').trim();
    if (!normalizedSlug) return [];
    return runQuery((prisma) =>
      prisma.themeRelease.findMany({
        where: { slug: normalizedSlug, status: 'PUBLISHED' },
        orderBy: { publishedAt: 'desc' },
        select: {
          id: true,
          slug: true,
          version: true,
          changelog: true,
          previewImage: true,
          checksum: true,
          publishedAt: true,
          createdAt: true,
        },
      })
    );
  }

  async submitForReview(releaseId) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    return runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: { status: 'IN_REVIEW' },
      })
    );
  }

  async approve(releaseId, { reviewedBy = null } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    return runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: {
          status: 'APPROVED',
          reviewedAt: new Date(),
          reviewedBy: reviewedBy || release.reviewedBy || null,
        },
      })
    );
  }

  async reject(releaseId, { reviewedBy = null, notes = '' } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    return runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: {
          status: 'REJECTED',
          reviewNotes: notes || null,
          reviewedAt: new Date(),
          reviewedBy: reviewedBy || release.reviewedBy || null,
        },
      })
    );
  }

  async requestChanges(releaseId, { reviewedBy = null, notes = '' } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    return runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: {
          status: 'CHANGES_REQUESTED',
          reviewNotes: notes || null,
          reviewedAt: new Date(),
          reviewedBy: reviewedBy || release.reviewedBy || null,
        },
      })
    );
  }

  /**
   * Runtime payload for the storefront. Returns the sanitized theme JSON plus
   * the asset base so relative asset paths can be resolved.
   */
  async getRuntimePayload(releaseId) {
    const release = await this.getById(releaseId);
    if (!release || !PUBLISHED_STATUSES.has(release.status)) {
      return null;
    }
    return {
      themeId: release.slug,
      version: release.version,
      assetBaseUrl: release.assetBaseUrl || null,
      theme: release.themeJson,
    };
  }
}

const themeReleaseService = new ThemeReleaseService();

module.exports = { themeReleaseService, ThemeReleaseService };
