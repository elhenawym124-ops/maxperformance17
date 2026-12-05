'use strict';

const { getSharedPrismaClientAsync, executeWithRetry } = require('../sharedDatabase');

const normalizeText = (value) => (typeof value === 'string' ? value.trim() : '');

const runQuery = (operation) =>
  executeWithRetry(async () => {
    const prisma = await getSharedPrismaClientAsync();
    return operation(prisma);
  });

const serializeProfile = (profile) => ({
  id: profile.id,
  userId: profile.userId,
  slug: profile.slug,
  displayName: profile.displayName,
  bio: profile.bio || '',
  website: profile.website || '',
  supportEmail: profile.supportEmail || '',
  status: profile.status,
  createdAt: profile.createdAt,
  updatedAt: profile.updatedAt,
});

class ThemeDeveloperService {
  async list({ status = '' } = {}) {
    const profiles = await runQuery((prisma) =>
      prisma.themeDeveloper.findMany({
        where: status ? { status } : undefined,
        orderBy: { createdAt: 'desc' },
        take: 200,
      })
    );
    return profiles.map(serializeProfile);
  }

  async updateStatus(userId, status) {
    const normalizedUserId = normalizeText(userId);
    const normalizedStatus = normalizeText(status).toUpperCase();
    if (!normalizedUserId || !['PENDING', 'ACTIVE', 'SUSPENDED'].includes(normalizedStatus)) {
      const error = new Error('Invalid developer status update');
      error.code = 'DEVELOPER_STATUS_INVALID';
      throw error;
    }
    const profile = await runQuery((prisma) =>
      prisma.themeDeveloper.update({
        where: { userId: normalizedUserId },
        data: { status: normalizedStatus },
      })
    );
    return serializeProfile(profile);
  }

  async getProfile(userId) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) return null;
    const profile = await runQuery((prisma) =>
      prisma.themeDeveloper.findUnique({ where: { userId: normalizedUserId } })
    );
    return profile ? serializeProfile(profile) : null;
  }

  async saveProfile(userId, payload = {}, { autoActivate = false } = {}) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) {
      const error = new Error('Developer context is required');
      error.code = 'DEVELOPER_REQUIRED';
      throw error;
    }

    const displayName = normalizeText(payload.displayName).slice(0, 120);
    if (!displayName) {
      const error = new Error('Display name is required');
      error.code = 'DEVELOPER_NAME_REQUIRED';
      throw error;
    }

    return runQuery(async (prisma) => {
      const existing = await prisma.themeDeveloper.findUnique({
        where: { userId: normalizedUserId },
      });
      const slug = normalizeText(payload.slug).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
        || existing?.slug
        || `developer-${normalizedUserId.slice(-8)}`;

      const slugOwner = await prisma.themeDeveloper.findUnique({ where: { slug } });
      if (slugOwner && slugOwner.userId !== normalizedUserId) {
        const error = new Error('Developer slug is already taken');
        error.code = 'DEVELOPER_SLUG_TAKEN';
        throw error;
      }

      const profile = await prisma.themeDeveloper.upsert({
        where: { userId: normalizedUserId },
        update: {
          displayName,
          slug,
          bio: normalizeText(payload.bio).slice(0, 600),
          website: normalizeText(payload.website).slice(0, 300),
          supportEmail: normalizeText(payload.supportEmail).slice(0, 200),
          ...(autoActivate ? { status: 'ACTIVE' } : {}),
        },
        create: {
          userId: normalizedUserId,
          slug,
          displayName,
          bio: normalizeText(payload.bio).slice(0, 600),
          website: normalizeText(payload.website).slice(0, 300),
          supportEmail: normalizeText(payload.supportEmail).slice(0, 200),
          status: autoActivate ? 'ACTIVE' : 'PENDING',
        },
      });

      return serializeProfile(profile);
    });
  }
}

const themeDeveloperService = new ThemeDeveloperService();

module.exports = { themeDeveloperService, ThemeDeveloperService };
