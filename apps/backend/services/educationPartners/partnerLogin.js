/**
 * Username and password sign-in for education partners, next to their private
 * link. A username is unique inside a company; a marketer who works with two
 * centers may use the same one in both and then picks the center.
 */
const bcrypt = require('bcryptjs');
const { PartnerLedgerError } = require('./partnerLedger');

const MAX_FAILED = 8;
const LOCK_MINUTES = 10;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72; // bcrypt reads no further

// Compared when nobody has the username, so the answer takes as long either way.
const DUMMY_HASH = bcrypt.hashSync('no-such-partner', 10);

/** Lower case, Arabic digits as Latin ones, and Egyptian phone numbers in one form (010...). */
function normalizeUsername(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (/^\+?[\d\s()-]+$/.test(text)) {
    const digits = text.replace(/\D/g, '');
    return digits.replace(/^(?:00)?20(?=1\d{9}$)/, '0');
  }
  return text;
}

const usernameProblem = (username) => {
  if (username.length < 3 || username.length > 60) return 'اسم المستخدم من 3 إلى 60 حرف';
  if (!/^[a-z0-9._@+-]+$/.test(username)) return 'اسم المستخدم بالحروف الإنجليزية والأرقام من غير مسافات';
  return null;
};

const passwordProblem = (password) => {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return `كلمة المرور ${MIN_PASSWORD} حروف على الأقل`;
  if (Buffer.byteLength(password) > MAX_PASSWORD) return 'كلمة المرور طويلة جدًا';
  return null;
};

const publicLogin = (login) =>
  login ? { username: login.username, isActive: login.isActive, lastLoginAt: login.lastLoginAt } : null;

/** Staff: create the partner's sign-in, or change its name, password or state. */
async function savePartnerLogin(prisma, { companyId, partnerId, username, password, isActive, actorId }) {
  const partner = await prisma.educationPartner.findFirst({ where: { id: partnerId, companyId }, select: { id: true } });
  if (!partner) throw new PartnerLedgerError('الشريك غير موجود', 404);
  const existing = await prisma.educationPartnerLogin.findUnique({ where: { partnerId } });

  const data = {};
  if (username !== undefined || !existing) {
    data.username = normalizeUsername(username);
    const problem = usernameProblem(data.username);
    if (problem) throw new PartnerLedgerError(problem);
  }
  if (password !== undefined || !existing) {
    const problem = passwordProblem(password);
    if (problem) throw new PartnerLedgerError(problem);
    data.passwordHash = await bcrypt.hash(password, 10);
    data.failedAttempts = 0;
    data.lockedUntil = null;
  }
  if (typeof isActive === 'boolean') data.isActive = isActive;

  try {
    if (!existing) {
      const created = await prisma.educationPartnerLogin.create({
        data: { ...data, companyId, partnerId, createdById: actorId || null },
      });
      return { login: publicLogin(created), created: true };
    }
    // A new password or a stopped sign-in ends every open session.
    if (data.passwordHash || data.isActive === false) data.sessionVersion = { increment: 1 };
    const updated = await prisma.educationPartnerLogin.update({ where: { partnerId }, data });
    return { login: publicLogin(updated), created: false };
  } catch (error) {
    if (error?.code === 'P2002') throw new PartnerLedgerError('اسم المستخدم ده مستخدم لشريك تاني', 409);
    throw error;
  }
}

async function recordFailure(prisma, ids, now) {
  if (!ids.length) return;
  await prisma.educationPartnerLogin.updateMany({ where: { id: { in: ids } }, data: { failedAttempts: { increment: 1 } } });
  await prisma.educationPartnerLogin.updateMany({
    where: { id: { in: ids }, failedAttempts: { gte: MAX_FAILED } },
    data: { failedAttempts: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60000) },
  });
}

/**
 * Check a username and password. Companies are only named once the password is
 * right, and a locked sign-in is refused without looking at the password.
 */
async function checkPartnerLogin(prisma, { username, password, companyId = null, now = new Date() }) {
  const name = normalizeUsername(username);
  const found = name
    ? await prisma.educationPartnerLogin.findMany({
        where: { username: name, isActive: true, ...(companyId ? { companyId } : {}) },
        take: 20,
      })
    : [];
  const open = found.filter((l) => !l.lockedUntil || new Date(l.lockedUntil) <= now);
  if (found.length && !open.length) return { status: 'locked' };
  if (!open.length) {
    await bcrypt.compare(String(password), DUMMY_HASH);
    return { status: 'invalid' };
  }

  const matches = [];
  for (const login of open) {
    if (await bcrypt.compare(String(password), login.passwordHash)) matches.push(login);
  }
  if (!matches.length) {
    await recordFailure(prisma, open.map((l) => l.id), now);
    return { status: 'invalid' };
  }

  const companies = await prisma.company.findMany({
    where: { id: { in: matches.map((l) => l.companyId) }, isActive: true },
    select: { id: true, name: true, slug: true, logo: true },
  });
  const companyById = new Map(companies.map((c) => [c.id, c]));
  const usable = matches.filter((l) => companyById.has(l.companyId));
  if (!usable.length) return { status: 'inactive_company' };
  if (usable.length > 1) return { status: 'select_company', companies: usable.map((l) => companyById.get(l.companyId)) };

  const login = await prisma.educationPartnerLogin.update({
    where: { id: usable[0].id },
    data: { lastLoginAt: now, failedAttempts: 0, lockedUntil: null },
  });
  return { status: 'ok', login, company: companyById.get(login.companyId) };
}

/** The partner changes their own password; every other device is signed out. */
async function changePartnerPassword(prisma, login, { currentPassword, newPassword }, now = new Date()) {
  if (login.lockedUntil && new Date(login.lockedUntil) > now) {
    throw new PartnerLedgerError(`محاولات كتير غلط، جرّب بعد ${LOCK_MINUTES} دقايق`, 429);
  }
  if (!(await bcrypt.compare(String(currentPassword || ''), login.passwordHash))) {
    await recordFailure(prisma, [login.id], now);
    throw new PartnerLedgerError('كلمة المرور الحالية غير صحيحة');
  }
  const problem = passwordProblem(newPassword);
  if (problem) throw new PartnerLedgerError(problem);
  return prisma.educationPartnerLogin.update({
    where: { id: login.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 10), sessionVersion: { increment: 1 }, failedAttempts: 0 },
  });
}

module.exports = {
  LOCK_MINUTES,
  normalizeUsername,
  publicLogin,
  savePartnerLogin,
  checkPartnerLogin,
  changePartnerPassword,
};
