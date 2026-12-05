'use strict';

const { getSharedPrismaClientAsync, executeWithRetry } = require('../sharedDatabase');

const THEME_CATEGORY = 'THEME';
const ACTIVE_INSTALLATION_STATUSES = ['ACTIVE', 'TRIAL'];

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const normalizeText = (value) => (typeof value === 'string' ? value.trim() : '');

const runQuery = (operation) =>
  executeWithRetry(async () => {
    const prisma = await getSharedPrismaClientAsync();
    return operation(prisma);
  });

const serializeReview = (review) => ({
  id: normalizeText(review?.id),
  companyName: normalizeText(review?.companyName),
  rating: Math.max(1, Math.min(5, Math.round(Number(review?.rating) || 0))),
  title: normalizeText(review?.title).slice(0, 120),
  body: normalizeText(review?.body).slice(0, 1200),
  createdAt: review?.createdAt || null,
  updatedAt: review?.updatedAt || null,
});

const publishedReviews = (features) => {
  const reviews = isRecord(features) && Array.isArray(features.reviews) ? features.reviews : [];
  return reviews
    .filter((review) => review && review.status !== 'HIDDEN' && Number(review.rating) >= 1)
    .sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0));
};

class ThemeReviewsService {
  async listPublishedReviews(slug) {
    const normalizedSlug = normalizeText(slug);
    if (!normalizedSlug) return [];
    const app = await runQuery((prisma) =>
      prisma.marketplaceApp.findFirst({
        where: { slug: normalizedSlug, category: THEME_CATEGORY },
        select: { features: true },
      })
    );
    return publishedReviews(app?.features).map(serializeReview);
  }

  async upsertReview({ slug, companyId, userId, rating, title, body }) {
    const normalizedSlug = normalizeText(slug);
    const normalizedCompanyId = normalizeText(companyId);
    const value = Math.round(Number(rating) || 0);
    if (!normalizedSlug) {
      const error = new Error('Theme id is required');
      error.code = 'THEME_ID_REQUIRED';
      throw error;
    }
    if (!normalizedCompanyId) {
      const error = new Error('Company context is required');
      error.code = 'COMPANY_REQUIRED';
      throw error;
    }
    if (value < 1 || value > 5) {
      const error = new Error('Rating must be between 1 and 5');
      error.code = 'REVIEW_RATING_INVALID';
      throw error;
    }

    return runQuery(async (prisma) => {
      const app = await prisma.marketplaceApp.findFirst({
        where: { slug: normalizedSlug, category: THEME_CATEGORY },
        select: { id: true, features: true },
      });
      if (!app?.id) {
        const error = new Error('Theme preset not found');
        error.code = 'THEME_NOT_FOUND';
        throw error;
      }

      const installation = await prisma.companyApp.findFirst({
        where: {
          companyId: normalizedCompanyId,
          appId: app.id,
          status: { in: ACTIVE_INSTALLATION_STATUSES },
        },
        select: { id: true },
      });
      if (!installation?.id) {
        const error = new Error('Theme must be active before reviewing');
        error.code = 'THEME_NOT_OWNED';
        throw error;
      }

      const company = await prisma.company.findUnique({
        where: { id: normalizedCompanyId },
        select: { name: true },
      });

      const features = isRecord(app.features) ? app.features : {};
      const reviews = Array.isArray(features.reviews) ? [...features.reviews] : [];
      const now = new Date().toISOString();
      const nextReview = {
        id: `${normalizedCompanyId}-${app.id}`,
        companyId: normalizedCompanyId,
        companyName: normalizeText(company?.name),
        userId: normalizeText(userId),
        rating: value,
        title: normalizeText(title).slice(0, 120),
        body: normalizeText(body).slice(0, 1200),
        status: 'PUBLISHED',
        createdAt: now,
        updatedAt: now,
      };

      const existingIndex = reviews.findIndex(
        (review) => normalizeText(review?.companyId) === normalizedCompanyId
      );
      if (existingIndex >= 0) {
        nextReview.createdAt = reviews[existingIndex]?.createdAt || now;
        reviews[existingIndex] = { ...reviews[existingIndex], ...nextReview };
      } else {
        reviews.unshift(nextReview);
      }

      const visible = publishedReviews({ reviews });
      const average = visible.length
        ? visible.reduce((total, review) => total + Number(review.rating), 0) / visible.length
        : 0;
      const roundedAverage = Math.round(average * 10) / 10;

      await prisma.marketplaceApp.update({
        where: { id: app.id },
        data: {
          rating: roundedAverage,
          reviewCount: visible.length,
          features: { ...features, reviews },
        },
      });

      return {
        review: serializeReview(nextReview),
        rating: roundedAverage,
        reviewCount: visible.length,
        reviews: visible.map(serializeReview),
      };
    });
  }
}

const themeReviewsService = new ThemeReviewsService();

module.exports = { themeReviewsService, ThemeReviewsService };
