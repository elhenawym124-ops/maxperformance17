'use strict';

const crypto = require('crypto');
const { getSharedPrismaClientAsync, executeWithRetry } = require('../sharedDatabase');
const {
  validateThemePayload,
  sanitizeThemeAssetUrl,
  sanitizeThemeManifest,
  validateThemePricing,
  sanitizeCustomCss,
} = require('./themeValidator');
const { createPreviewToken, verifyPreviewToken } = require('./themePreviewTokenService');
const { storefrontThemeCatalogService } = require('../storefrontThemeCatalogService');
const themeNotificationService = require('./themeNotificationService');

const THEME_CATEGORY = 'THEME';
const PUBLISHED_STATUSES = new Set(['PUBLISHED']);
const LOCKED_RELEASE_STATUSES = new Set(['IN_REVIEW', 'APPROVED', 'PUBLISHED']);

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

    let builtInThemeIds = new Set();
    try {
      const builtInManifests = await storefrontThemeCatalogService.loadPresetManifests();
      builtInThemeIds = new Set(builtInManifests.map((manifest) => manifest.id));
    } catch {
      // Preset discovery is best-effort; DB uniqueness still protects the slug.
    }
    if (builtInThemeIds.has(slug)) {
      const error = new Error('Theme slug is reserved for an official MaxP theme');
      error.code = 'THEME_SLUG_RESERVED';
      throw error;
    }

    const incomingDeveloperId = String(payload.developerId || '').trim();
    const checksum = sha256(JSON.stringify(themeJson));

    return runQuery(async (prisma) => {
      const slugOwner = await prisma.themeRelease.findFirst({
        where: { slug },
        select: { developerId: true },
      });
      if (
        slugOwner &&
        incomingDeveloperId &&
        slugOwner.developerId !== incomingDeveloperId
      ) {
        const error = new Error('This theme slug belongs to another developer');
        error.code = 'THEME_RELEASE_OWNERSHIP';
        throw error;
      }

      const existing = await prisma.themeRelease.findUnique({
        where: { slug_version: { slug, version } },
      });

      if (existing) {
        if (LOCKED_RELEASE_STATUSES.has(existing.status)) {
          const error = new Error(
            'This release version is locked while it is in review or published',
          );
          error.code = 'THEME_RELEASE_LOCKED';
          throw error;
        }
        if (existing.developerId && incomingDeveloperId && existing.developerId !== incomingDeveloperId) {
          const error = new Error('This theme release belongs to another developer');
          error.code = 'THEME_RELEASE_OWNERSHIP';
          throw error;
        }
        if (!existing.developerId && incomingDeveloperId) {
          const error = new Error('Official theme releases cannot be overwritten by developers');
          error.code = 'THEME_RELEASE_OWNERSHIP';
          throw error;
        }
      }

      const sanitizedPreviewImage =
        sanitizeThemeAssetUrl(payload.previewImage) ||
        sanitizeThemeAssetUrl(themeJson.previewImage) ||
        null;
      const sanitizedAssetBaseUrl = sanitizeThemeAssetUrl(payload.assetBaseUrl) || null;
      const rawPricing = payload.manifest?.pricing || themeJson.pricing;
      if (rawPricing !== undefined) {
        const pricingCheck = validateThemePricing(rawPricing);
        if (!pricingCheck.valid) {
          const error = new Error(pricingCheck.error);
          error.code = 'THEME_PRICING_INVALID';
          throw error;
        }
      }
      const sanitizedManifest = sanitizeThemeManifest(payload.manifest, themeJson);
      const { sanitizeAndScopeCss } = require('./cssSanitizer');
      let sanitizedThemeJson =
        typeof themeJson.customCss === 'string'
          ? { ...themeJson, customCss: sanitizeCustomCss(themeJson.customCss, slug) }
          : { ...themeJson };
      if (Array.isArray(sanitizedThemeJson.customBlocks)) {
        sanitizedThemeJson = {
          ...sanitizedThemeJson,
          customBlocks: sanitizedThemeJson.customBlocks.map((block) => {
            if (!block || typeof block !== 'object' || typeof block.css !== 'string') {
              return block;
            }
            const scoped = sanitizeAndScopeCss(block.css, {
              scopeSelector: `[data-custom-block="${slug}:${String(block.id || '').trim()}"]`,
              maxBytes: 16 * 1024,
            });
            return { ...block, css: scoped.valid ? scoped.css : '' };
          }),
        };
      }

      return prisma.themeRelease.upsert({
        where: { slug_version: { slug, version } },
        update: {
          themeJson: sanitizedThemeJson,
          manifest: sanitizedManifest,
          previewImage: sanitizedPreviewImage,
          assetBaseUrl: sanitizedAssetBaseUrl,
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
          themeJson: sanitizedThemeJson,
          manifest: sanitizedManifest,
          previewImage: sanitizedPreviewImage,
          assetBaseUrl: sanitizedAssetBaseUrl,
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

  async publish(releaseId, { reviewedBy = null, pricingOverride = null } = {}) {
    const release = await runQuery((prisma) =>
      prisma.themeRelease.findUnique({ where: { id: releaseId } })
    );
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }

    let validatedOverride = null;
    if (pricingOverride !== null && pricingOverride !== undefined) {
      const overrideCheck = validateThemePricing(pricingOverride);
      if (!overrideCheck.valid || !overrideCheck.pricing) {
        const error = new Error(overrideCheck.error || 'بيانات تسعير القالب غير صالحة');
        error.code = 'THEME_PRICING_INVALID';
        throw error;
      }
      validatedOverride = overrideCheck.pricing;
    }

    // Keep the catalog listing visible for the merchant gallery (upsert so a
    // brand-new external theme gets its listing row on first publish, honoring developer/admin pricing).
    const themeJson = isRecord(release.themeJson) ? release.themeJson : {};
    const manifestPricing = isRecord(release.manifest?.pricing) ? release.manifest.pricing : null;
    const requestedPricing = validatedOverride || manifestPricing;
    const pricingCheck = requestedPricing ? validateThemePricing(requestedPricing) : { valid: true, pricing: null };
    const effectivePricing = pricingCheck.valid && pricingCheck.pricing ? pricingCheck.pricing : null;
    const isPaid = Boolean(effectivePricing && effectivePricing.pricingModel === 'ONE_TIME' && effectivePricing.monthlyPrice > 0);
    const storedPricingModel = isPaid ? 'SUBSCRIPTION' : 'FREE';
    const priceValue = isPaid ? effectivePricing.monthlyPrice : 0;

    const nextManifest = validatedOverride
      ? {
          ...(isRecord(release.manifest) ? release.manifest : {}),
          pricing: validatedOverride,
        }
      : undefined;

    const published = await runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: {
          status: 'PUBLISHED',
          publishedAt: new Date(),
          reviewedAt: new Date(),
          reviewedBy: reviewedBy || release.reviewedBy || null,
          ...(nextManifest ? { manifest: nextManifest } : {}),
        },
      })
    );

    const resolvedName = typeof themeJson.name === 'string' && themeJson.name.trim()
      ? themeJson.name.trim()
      : '';
    const resolvedDescription = typeof themeJson.description === 'string' && themeJson.description.trim()
      ? themeJson.description.trim()
      : '';

    try {
      await runQuery((prisma) =>
        prisma.marketplaceApp.upsert({
          where: { slug: release.slug },
          update: {
            category: THEME_CATEGORY,
            isActive: true,
            isPublic: true,
            ...(resolvedName ? { name: resolvedName } : {}),
            ...(resolvedDescription ? { description: resolvedDescription } : {}),
            ...(effectivePricing
              ? {
                  pricingModel: storedPricingModel,
                  monthlyPrice: priceValue,
                  yearlyPrice: priceValue,
                }
              : {}),
          },
          create: {
            slug: release.slug,
            name: resolvedName || release.slug,
            description: resolvedDescription,
            monthlyPrice: priceValue,
            yearlyPrice: priceValue,
            pricingModel: storedPricingModel,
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

    if (published.developerId) {
      void themeNotificationService.notifyReleaseDecision({
        slug: published.slug,
        version: published.version,
        status: 'PUBLISHED',
        developerId: published.developerId,
      });
    }

    return published;
  }

  async yankRelease(releaseId, { developerId = '', isSuperAdmin = false } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    const normalizedDeveloperId = String(developerId || '').trim();
    if (!isSuperAdmin && (!release.developerId || release.developerId !== normalizedDeveloperId)) {
      const error = new Error('You can only unpublish your own theme release');
      error.code = 'THEME_RELEASE_OWNERSHIP';
      throw error;
    }
    if (release.status !== 'PUBLISHED') {
      const error = new Error('Only published releases can be unpublished');
      error.code = 'THEME_RELEASE_LOCKED';
      throw error;
    }

    const updated = await runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: { status: 'YANKED' },
      }),
    );

    const remainingPublished = await runQuery((prisma) =>
      prisma.themeRelease.count({
        where: { slug: release.slug, status: 'PUBLISHED' },
      }),
    );
    if (remainingPublished === 0) {
      try {
        await runQuery((prisma) =>
          prisma.marketplaceApp.updateMany({
            where: { slug: release.slug, category: THEME_CATEGORY },
            data: { isActive: false, isPublic: false },
          }),
        );
      } catch {
        // Best-effort listing hide when no live versions remain.
      }
    }

    if (updated.developerId) {
      void themeNotificationService.notifyReleaseDecision({
        slug: updated.slug,
        version: updated.version,
        status: 'YANKED',
        developerId: updated.developerId,
      });
    }

    return updated;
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
        take: Math.min(Math.max(Number(limit) || 50, 1), 500),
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
    if (!['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(release.status)) {
      const error = new Error('Only draft or changes-requested releases can be submitted');
      error.code = 'THEME_RELEASE_LOCKED';
      throw error;
    }
    return runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: { status: 'IN_REVIEW' },
      })
    );
  }

  async withdrawFromReview(releaseId, { developerId = '' } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    const normalizedDeveloperId = String(developerId || '').trim();
    if (!release.developerId || release.developerId !== normalizedDeveloperId) {
      const error = new Error('You can only withdraw your own theme release');
      error.code = 'THEME_RELEASE_OWNERSHIP';
      throw error;
    }
    if (release.status !== 'IN_REVIEW') {
      const error = new Error('Only in-review releases can be withdrawn back to draft');
      error.code = 'THEME_RELEASE_LOCKED';
      throw error;
    }
    return runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: { status: 'DRAFT' },
      })
    );
  }

  async deleteDraft(releaseId, { developerId = '' } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    const normalizedDeveloperId = String(developerId || '').trim();
    if (!release.developerId || release.developerId !== normalizedDeveloperId) {
      const error = new Error('You can only delete your own draft release');
      error.code = 'THEME_RELEASE_OWNERSHIP';
      throw error;
    }
    if (!['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(release.status)) {
      const error = new Error('Published or under-review releases cannot be deleted');
      error.code = 'THEME_RELEASE_LOCKED';
      throw error;
    }
    await runQuery((prisma) =>
      prisma.themeRelease.delete({
        where: { id: releaseId },
      })
    );
    return { id: releaseId, deleted: true };
  }

  async approve(releaseId, { reviewedBy = null } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    if (release.status !== 'IN_REVIEW') {
      const error = new Error('Only in-review releases can be approved');
      error.code = 'THEME_RELEASE_LOCKED';
      throw error;
    }
    const updated = await runQuery((prisma) =>
      prisma.themeRelease.update({
        where: { id: releaseId },
        data: {
          status: 'APPROVED',
          reviewedAt: new Date(),
          reviewedBy: reviewedBy || release.reviewedBy || null,
        },
      })
    );
    if (updated.developerId) {
      void themeNotificationService.notifyReleaseDecision({
        slug: updated.slug,
        version: updated.version,
        status: 'APPROVED',
        developerId: updated.developerId,
      });
    }
    return updated;
  }

  async reject(releaseId, { reviewedBy = null, notes = '' } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    if (!['IN_REVIEW', 'APPROVED'].includes(release.status)) {
      const error = new Error('Only in-review or approved releases can be rejected');
      error.code = 'THEME_RELEASE_LOCKED';
      throw error;
    }
    const updated = await runQuery((prisma) =>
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
    if (updated.developerId) {
      void themeNotificationService.notifyReleaseDecision({
        slug: updated.slug,
        version: updated.version,
        status: 'REJECTED',
        reviewNotes: notes || '',
        developerId: updated.developerId,
      });
    }
    return updated;
  }

  async requestChanges(releaseId, { reviewedBy = null, notes = '' } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    if (!['IN_REVIEW', 'APPROVED'].includes(release.status)) {
      const error = new Error('Only in-review or approved releases can receive change requests');
      error.code = 'THEME_RELEASE_LOCKED';
      throw error;
    }
    const updated = await runQuery((prisma) =>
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
    if (updated.developerId) {
      void themeNotificationService.notifyReleaseDecision({
        slug: updated.slug,
        version: updated.version,
        status: 'CHANGES_REQUESTED',
        reviewNotes: notes || '',
        developerId: updated.developerId,
      });
    }
    return updated;
  }

  async canPreviewRelease(release, { userId = '', isSuperAdmin = false } = {}) {
    if (!release) return false;
    if (PUBLISHED_STATUSES.has(release.status)) return true;
    if (isSuperAdmin) return true;
    const normalizedUserId = String(userId || '').trim();
    return Boolean(normalizedUserId && release.developerId === normalizedUserId);
  }

  async issuePreviewToken(releaseId, { userId = '', isSuperAdmin = false } = {}) {
    const release = await this.getById(releaseId);
    if (!release) {
      const error = new Error('Theme release not found');
      error.code = 'THEME_RELEASE_NOT_FOUND';
      throw error;
    }
    const allowed = await this.canPreviewRelease(release, { userId, isSuperAdmin });
    if (!allowed) {
      const error = new Error('You cannot preview this theme release');
      error.code = 'THEME_PREVIEW_FORBIDDEN';
      throw error;
    }
    return {
      token: createPreviewToken({ releaseId: release.id, userId }),
      expiresIn: 1800,
    };
  }

  async getPreviewPayload(releaseId, { userId = '', isSuperAdmin = false } = {}) {
    const release = await this.getById(releaseId);
    if (!release) return null;
    const allowed = await this.canPreviewRelease(release, { userId, isSuperAdmin });
    return allowed ? this.serializeRuntimePayload(release) : null;
  }

  serializeRuntimePayload(release) {
    const presets = Array.isArray(release.themeJson?.presets)
      ? release.themeJson.presets
      : Array.isArray(release.manifest?.presets)
        ? release.manifest.presets
        : [];
    return {
      themeId: release.slug,
      version: release.version,
      status: release.status,
      previewImage: release.previewImage || null,
      assetBaseUrl: release.assetBaseUrl || null,
      manifest: release.manifest || null,
      presets,
      theme: release.themeJson,
    };
  }

  /**
   * Runtime payload for the storefront. Returns the sanitized theme JSON plus
   * the asset base so relative asset paths can be resolved.
   */
  async getRuntimePayload(releaseId, { previewToken = '' } = {}) {
    const release = await this.getById(releaseId);
    if (!release) return null;
    if (PUBLISHED_STATUSES.has(release.status)) {
      return this.serializeRuntimePayload(release);
    }
    const tokenPayload = verifyPreviewToken(previewToken);
    if (tokenPayload && tokenPayload.releaseId === release.id) {
      return this.serializeRuntimePayload(release);
    }
    return null;
  }
}

const themeReleaseService = new ThemeReleaseService();

module.exports = { themeReleaseService, ThemeReleaseService };
