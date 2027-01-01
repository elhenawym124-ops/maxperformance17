const { getSharedPrismaClient } = require('../services/sharedDatabase');

const STAFF_ROLES = new Set([
  'super_admin',
  'project manager',
  'team lead',
  'developer',
  'tester',
]);

const isPlatformStaffRole = (role) => {
  const normalized = String(role || '').trim().toLowerCase();
  if (!normalized || normalized === 'theme_developer') return false;
  return STAFF_ROLES.has(normalized);
};

const hasMarketplaceHub = async (companyId) => {
  if (!companyId) return false;
  const prisma = getSharedPrismaClient();
  if (typeof prisma?.companyApp?.findFirst !== 'function') return false;
  try {
    const installation = await prisma.companyApp.findFirst({
      where: {
        companyId,
        status: { in: ['ACTIVE', 'TRIAL'] },
        app: { slug: 'marketplace-hub' },
      },
      select: { id: true },
    });
    return Boolean(installation);
  } catch (error) {
    if (error?.code === 'P2021') return false;
    throw error;
  }
};

const hasSpecialCharacter = (password) => /[^A-Za-z0-9]/.test(password);

/**
 * Returns an Arabic message when the password is rejected, or null when accepted.
 * Platform staff and companies with an active/trial marketplace-hub app need
 * a strong password (12+ characters and at least one special character).
 */
const passwordProblem = async (password, options = {}) => {
  const { role, companyId, minLength = 6 } = options;
  const value = typeof password === 'string' ? password : '';

  let strongRequired = isPlatformStaffRole(role);
  if (!strongRequired && companyId) {
    strongRequired = await hasMarketplaceHub(companyId);
  }

  if (strongRequired) {
    const strongMessage =
      'كلمة المرور يجب أن تكون 12 حرفاً على الأقل وتحتوي على رمز خاص';
    if (value.length < 12 || !hasSpecialCharacter(value)) {
      return strongMessage;
    }
    return null;
  }

  const minimum = Number.isFinite(Number(minLength)) ? Number(minLength) : 6;
  if (value.length < minimum) {
    return `كلمة المرور يجب أن تكون ${minimum} أحرف على الأقل`;
  }
  return null;
};

module.exports = {
  passwordProblem,
  isPlatformStaffRole,
};
