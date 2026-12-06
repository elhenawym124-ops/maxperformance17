'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getSharedPrismaClientAsync, executeWithRetry } = require('../sharedDatabase');
const { getJwtSecret, getJwtRefreshSecret } = require('../../utils/jwtSecret');

const THEME_DEVELOPER_ROLE = 'THEME_DEVELOPER';
const DUMMY_PASSWORD_HASH = '$2b$10$wT8m9Z1N/7ZfK5Z1V9oZe.O3.8z1k0r7N1hG.4iO8q9r5m1k2t4mK';

const normalizeText = (value) => (typeof value === 'string' ? value.trim() : '');
const normalizeEmail = (value) => normalizeText(value).toLowerCase();
const normalizeSlug = (value) =>
  normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));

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

const serializeDeveloperUser = (user, company = null) => ({
  id: user.id,
  email: user.email,
  firstName: user.firstName,
  lastName: user.lastName,
  role: user.role,
  companyId: user.companyId || null,
  company: company || null,
  companies: company ? [company] : [],
  hasMultipleCompanies: false,
  permissions: [],
});

const issueDeveloperTokens = (user) => {
  const token = jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: user.role,
      merchantId: user.merchantId || null,
      companyId: user.companyId || null,
    },
    getJwtSecret(),
    { expiresIn: '8h' },
  );
  const refreshToken = jwt.sign(
    {
      userId: user.id,
      role: user.role,
      merchantId: user.merchantId || null,
      companyId: user.companyId || null,
    },
    getJwtRefreshSecret(),
    { expiresIn: '7d' },
  );
  return { token, refreshToken };
};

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
      const slug = normalizeSlug(payload.slug)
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

  async registerAccount(payload = {}) {
    const firstName = normalizeText(payload.firstName).slice(0, 60);
    const lastName = normalizeText(payload.lastName).slice(0, 60);
    const email = normalizeEmail(payload.email).slice(0, 200);
    const password = typeof payload.password === 'string' ? payload.password : '';
    const displayName = (normalizeText(payload.displayName) || `${firstName} ${lastName}`.trim()).slice(0, 120);
    const requestedSlug = normalizeText(payload.slug);
    const supportEmail = (normalizeEmail(payload.supportEmail) || email).slice(0, 200);
    const website = normalizeText(payload.website).slice(0, 300);
    const bio = normalizeText(payload.bio).slice(0, 600);

    if (firstName.length < 2 || lastName.length < 2) {
      const error = new Error('الاسم الأول والأخير مطلوبان (حرفين على الأقل)');
      error.code = 'DEVELOPER_FULLNAME_REQUIRED';
      throw error;
    }
    if (!isValidEmail(email)) {
      const error = new Error('البريد الإلكتروني غير صحيح');
      error.code = 'DEVELOPER_EMAIL_INVALID';
      throw error;
    }
    if (password.length < 8) {
      const error = new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
      error.code = 'DEVELOPER_PASSWORD_TOO_SHORT';
      throw error;
    }
    if (!displayName) {
      const error = new Error('اسم المطور أو الاستوديو مطلوب');
      error.code = 'DEVELOPER_NAME_REQUIRED';
      throw error;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const { user, profile } = await runQuery((prisma) =>
      prisma.$transaction(async (tx) => {
        const existingUser = await tx.user.findFirst({
          where: { email: { equals: email, mode: 'insensitive' } },
          select: { id: true },
        });
        if (existingUser) {
          const error = new Error('هذا البريد الإلكتروني مسجل بالفعل — يمكنك تسجيل الدخول مباشرة');
          error.code = 'DEVELOPER_EMAIL_TAKEN';
          throw error;
        }

        let slug = normalizeSlug(requestedSlug || displayName);
        if (!slug) {
          slug = `dev-${crypto.randomBytes(4).toString('hex')}`;
        }

        const slugOwner = await tx.themeDeveloper.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (slugOwner) {
          if (requestedSlug) {
            const error = new Error('معرّف المطور (Slug) مستخدم بالفعل، اختر اسماً آخر');
            error.code = 'DEVELOPER_SLUG_TAKEN';
            throw error;
          }
          slug = `${slug.slice(0, 54)}-${crypto.randomBytes(4).toString('hex')}`;
        }

        const createdUser = await tx.user.create({
          data: {
            email,
            password: passwordHash,
            firstName,
            lastName,
            role: THEME_DEVELOPER_ROLE,
            companyId: null,
            isActive: true,
          },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            companyId: true,
            merchantId: true,
          },
        });

        const createdProfile = await tx.themeDeveloper.create({
          data: {
            userId: createdUser.id,
            slug,
            displayName,
            bio,
            website,
            supportEmail,
            status: 'PENDING',
          },
        });

        return { user: createdUser, profile: createdProfile };
      }),
    );

    const tokens = issueDeveloperTokens(user);
    return {
      user: serializeDeveloperUser(user, null),
      profile: serializeProfile(profile),
      ...tokens,
    };
  }

  async loginAccount(payload = {}) {
    const email = normalizeEmail(payload.email);
    const password = typeof payload.password === 'string' ? payload.password : '';

    if (!isValidEmail(email) || !password) {
      const error = new Error('البريد الإلكتروني وكلمة المرور مطلوبان');
      error.code = 'DEVELOPER_CREDENTIALS_REQUIRED';
      throw error;
    }

    const user = await runQuery((prisma) =>
      prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: {
          id: true,
          email: true,
          password: true,
          firstName: true,
          lastName: true,
          role: true,
          merchantId: true,
          companyId: true,
          isActive: true,
          company: {
            select: {
              id: true,
              name: true,
              slug: true,
              logo: true,
              currency: true,
              isActive: true,
            },
          },
        },
      }),
    );

    if (!user) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH).catch(() => {});
      const error = new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة');
      error.code = 'DEVELOPER_INVALID_CREDENTIALS';
      throw error;
    }

    const validPassword = user.password
      ? await bcrypt.compare(password, user.password)
      : false;
    if (!validPassword) {
      const error = new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة');
      error.code = 'DEVELOPER_INVALID_CREDENTIALS';
      throw error;
    }

    if (user.isActive === false) {
      const error = new Error('هذا الحساب غير مفعل');
      error.code = 'DEVELOPER_ACCOUNT_INACTIVE';
      throw error;
    }

    if (!user.companyId && !['THEME_DEVELOPER', 'SUPER_ADMIN'].includes(user.role)) {
      const error = new Error('الحساب غير مرتبط بشركة');
      error.code = 'DEVELOPER_COMPANY_REQUIRED';
      throw error;
    }

    if (user.company && user.company.isActive === false && user.role !== THEME_DEVELOPER_ROLE) {
      const error = new Error('حساب الشركة غير مفعل');
      error.code = 'DEVELOPER_COMPANY_INACTIVE';
      throw error;
    }

    try {
      await runQuery((prisma) =>
        prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        }),
      );
    } catch {
      // Best-effort timestamp update; login should never fail on audit update.
    }

    const profile = await this.getProfile(user.id);
    const tokens = issueDeveloperTokens(user);
    return {
      user: serializeDeveloperUser(user, user.company || null),
      profile,
      ...tokens,
    };
  }
}

const themeDeveloperService = new ThemeDeveloperService();

module.exports = { themeDeveloperService, ThemeDeveloperService, THEME_DEVELOPER_ROLE };
