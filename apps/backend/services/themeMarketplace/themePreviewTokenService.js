'use strict';

const crypto = require('crypto');
const { getJwtSecret } = require('../../utils/jwtSecret');

// لا مفتاح احتياطي ثابت (CWE-798): سر صريح أو JWT_SECRET الإلزامي.
const getSecret = () => {
  const explicit = String(process.env.THEME_PREVIEW_SECRET || '').trim();
  return explicit || getJwtSecret();
};
const DEFAULT_TTL_MS = 30 * 60 * 1000;

const base64url = (value) => Buffer.from(value).toString('base64url');

const sign = (payload) =>
  crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');

const createPreviewToken = ({
  releaseId,
  userId = '',
  ttlMs = DEFAULT_TTL_MS,
} = {}) => {
  if (!releaseId) {
    throw new Error('releaseId is required');
  }
  const payload = base64url(
    JSON.stringify({
      releaseId: String(releaseId),
      userId: String(userId || ''),
      exp: Date.now() + Math.max(60 * 1000, Number(ttlMs) || DEFAULT_TTL_MS),
    }),
  );
  return `${payload}.${sign(payload)}`;
};

const verifyPreviewToken = (token) => {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.releaseId || !parsed?.exp || Number(parsed.exp) < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

module.exports = { createPreviewToken, verifyPreviewToken };
