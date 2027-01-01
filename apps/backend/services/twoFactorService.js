const crypto = require('crypto');
const QRCode = require('qrcode');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { getJwtSecret } = require('../utils/jwtSecret');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_DIGITS = 6;
const TOTP_PERIOD_SECONDS = 30;
const TOTP_WINDOW = 1;
const LOCK_THRESHOLD = 5;
const LOCK_MS = 15 * 60 * 1000;
const RECOVERY_CODE_COUNT = 8;
const RECOVERY_CODE_BYTES = 10; // 80 bits

const makeError = (code, message, statusCode = 400) => {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
};

const base32Encode = (buffer) => {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
};

const base32Decode = (input) => {
  const cleaned = String(input || '').toUpperCase().replace(/=+$/g, '').replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of cleaned) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

const encryptionKey = () =>
  crypto.createHmac('sha256', getJwtSecret()).update('maxp:2fa:v1').digest();

const encryptSecret = (secret) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(secret), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
};

const decryptSecret = (payload) => {
  const [ivB64, tagB64, dataB64] = String(payload || '').split(':');
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Invalid encrypted two-factor secret');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(ivB64, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
};

const generateTotpForCounter = (secretBuffer, counter) => {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuffer.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', secretBuffer).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
};

const generateTotp = (secretBase32, timeSeconds = Math.floor(Date.now() / 1000)) => {
  const secretBuffer = base32Decode(secretBase32);
  const counter = Math.floor(timeSeconds / TOTP_PERIOD_SECONDS);
  return generateTotpForCounter(secretBuffer, counter);
};

const safeEqual = (left, right) => {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

const findMatchingStep = (secretBase32, code, timeMs = Date.now()) => {
  const candidate = String(code || '').trim();
  if (!/^\d{6}$/.test(candidate)) return null;
  const secretBuffer = base32Decode(secretBase32);
  const currentStep = Math.floor(timeMs / 1000 / TOTP_PERIOD_SECONDS);
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta += 1) {
    const step = currentStep + delta;
    if (step < 0) continue;
    const expected = generateTotpForCounter(secretBuffer, step);
    if (safeEqual(expected, candidate)) return step;
  }
  return null;
};

const hashRecoveryCode = (code) =>
  crypto.createHash('sha256').update(String(code || '').trim().toLowerCase()).digest('hex');

const isMissingTableError = (error) =>
  error?.code === 'P2021' || error?.prismaCode === 'P2021';

const isEnabled = async (userId) => {
  try {
    const prisma = getSharedPrismaClient();
    if (typeof prisma?.userTwoFactor?.findUnique !== 'function') return false;
    const row = await prisma.userTwoFactor.findUnique({ where: { userId } });
    return Boolean(row && row.enabledAt);
  } catch (error) {
    if (isMissingTableError(error)) return false;
    throw error;
  }
};

const startSetup = async (user) => {
  const prisma = getSharedPrismaClient();
  const userId = user?.id;
  const email = user?.email || '';
  if (!userId) {
    throw makeError('TWO_FACTOR_USER_REQUIRED', 'المستخدم غير موجود');
  }

  const existing = await prisma.userTwoFactor.findUnique({ where: { userId } });
  if (existing && existing.enabledAt) {
    throw makeError('TWO_FACTOR_ALREADY_ENABLED', 'التحقق بخطوتين مفعّل بالفعل', 400);
  }

  const secretBuffer = crypto.randomBytes(20);
  const secret = base32Encode(secretBuffer);
  const secretEnc = encryptSecret(secret);

  await prisma.userTwoFactor.upsert({
    where: { userId },
    create: { userId, secretEnc, enabledAt: null },
    update: {
      secretEnc,
      enabledAt: null,
      lastUsedStep: null,
      failedAttempts: 0,
      lockedUntil: null,
      recoveryHashes: [],
    },
  });

  const otpauthUrl = `otpauth://totp/MaxP:${email}?secret=${secret}&issuer=MaxP`;
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 220,
  });
  return { secret, qrDataUrl };
};

const confirmSetup = async (userId, code) => {
  const prisma = getSharedPrismaClient();
  const row = await prisma.userTwoFactor.findUnique({ where: { userId } });
  if (!row) {
    throw makeError('TWO_FACTOR_NOT_SETUP', 'ابدأ إعداد التحقق بخطوتين أولاً', 400);
  }
  if (row.enabledAt) {
    throw makeError('TWO_FACTOR_ALREADY_ENABLED', 'التحقق بخطوتين مفعّل بالفعل', 400);
  }

  const secret = decryptSecret(row.secretEnc);
  const matchedStep = findMatchingStep(secret, code);
  if (matchedStep === null) {
    throw makeError('TWO_FACTOR_INVALID', 'كود التحقق غير صحيح', 400);
  }

  const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
    crypto.randomBytes(RECOVERY_CODE_BYTES).toString('hex'),
  );
  const recoveryHashes = recoveryCodes.map(hashRecoveryCode);

  const result = await prisma.userTwoFactor.updateMany({
    where: { userId, enabledAt: null },
    data: {
      enabledAt: new Date(),
      recoveryHashes,
      lastUsedStep: matchedStep,
      failedAttempts: 0,
      lockedUntil: null,
    },
  });
  if (!result || result.count !== 1) {
    throw makeError('TWO_FACTOR_ALREADY_ENABLED', 'التحقق بخطوتين مفعّل بالفعل', 400);
  }

  return recoveryCodes;
};

const recordFailure = async (prisma, userId) => {
  const now = new Date();
  await prisma.userTwoFactor.updateMany({
    where: { userId },
    data: { failedAttempts: { increment: 1 } },
  });
  const locked = await prisma.userTwoFactor.updateMany({
    where: {
      userId,
      failedAttempts: { gte: LOCK_THRESHOLD },
      OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
    },
    data: {
      lockedUntil: new Date(now.getTime() + LOCK_MS),
      failedAttempts: 0,
    },
  });
  return Boolean(locked && locked.count > 0);
};

const verify = async (userId, code) => {
  const prisma = getSharedPrismaClient();
  const now = new Date();
  const row = await prisma.userTwoFactor.findUnique({ where: { userId } });
  if (!row || !row.enabledAt) {
    return { ok: false, locked: false };
  }
  if (row.lockedUntil && new Date(row.lockedUntil).getTime() > now.getTime()) {
    return { ok: false, locked: true };
  }

  const rawCode = String(code || '').trim();
  if (!rawCode) {
    const locked = await recordFailure(prisma, userId);
    return { ok: false, locked };
  }

  let matchedStep = null;
  let secret = null;
  try {
    secret = decryptSecret(row.secretEnc);
  } catch (_) {
    secret = null;
  }
  if (secret && /^\d{6}$/.test(rawCode)) {
    matchedStep = findMatchingStep(secret, rawCode, now.getTime());
    if (matchedStep !== null) {
      const result = await prisma.userTwoFactor.updateMany({
        where: {
          userId,
          enabledAt: { not: null },
          OR: [
            { lastUsedStep: null },
            { lastUsedStep: { lt: matchedStep } },
          ],
        },
        data: {
          lastUsedStep: matchedStep,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      if (result && result.count === 1) {
        return { ok: true, locked: false };
      }
    }
  }

  if (rawCode.length > 0) {
    const hash = hashRecoveryCode(rawCode);
    const currentHashes = Array.isArray(row.recoveryHashes) ? row.recoveryHashes : [];
    if (currentHashes.includes(hash)) {
      const remaining = currentHashes.filter((item) => item !== hash);
      const result = await prisma.userTwoFactor.updateMany({
        where: {
          userId,
          enabledAt: { not: null },
          // equals, not has: two codes used at once must not put each other back.
          recoveryHashes: { equals: currentHashes },
        },
        data: {
          recoveryHashes: { set: remaining },
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      if (result && result.count === 1) {
        return { ok: true, locked: false };
      }
    }
  }

  const locked = await recordFailure(prisma, userId);
  return { ok: false, locked };
};

const disable = async (userId, code) => {
  const result = await verify(userId, code);
  if (!result.ok) {
    if (result.locked) {
      throw makeError('TWO_FACTOR_LOCKED', 'تم قفل المحاولات مؤقتاً، جرّب بعد 15 دقيقة', 429);
    }
    throw makeError('TWO_FACTOR_INVALID', 'كود التحقق غير صحيح', 400);
  }
  const prisma = getSharedPrismaClient();
  await prisma.userTwoFactor.delete({ where: { userId } });
  return true;
};

module.exports = {
  isEnabled,
  startSetup,
  confirmSetup,
  verify,
  disable,
  generateTotp,
  base32Encode,
  base32Decode,
  encryptSecret,
  decryptSecret,
};
