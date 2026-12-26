'use strict';

const crypto = require('crypto');
const { getJwtSecret } = require('./jwtSecret');

const DAY_MS = 24 * 60 * 60 * 1000;
const VALID_DAYS = 7;
const REPORT_EVERY_MS = 10 * 60 * 1000;

const sign = (payload) =>
  crypto.createHmac('sha256', getJwtSecret()).update(`media-link:${payload}`).digest('base64url');

/** Opens chat media of these companies only. The expiry moves once a day, so links stay cacheable. */
const createMediaToken = (companyIds) => {
  const payload = Buffer.from(JSON.stringify({
    companies: [...new Set(companyIds.filter(Boolean))].sort(),
    exp: (Math.floor(Date.now() / DAY_MS) + VALID_DAYS) * DAY_MS,
  })).toString('base64url');
  return `${payload}.${sign(payload)}`;
};

/** Why the token cannot open this company's media, or null when it can. */
const mediaTokenProblem = (token, companyId) => {
  if (typeof token !== 'string' || !token) return 'missing';
  const [payload, signature = ''] = token.split('.');
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(payload));
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return 'invalid';
  const { companies, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (exp <= Date.now()) return 'expired';
  return companies.includes(companyId) ? null : 'other company';
};

let counts = {};
let lastReport = Date.now();

/** Links without a valid token still open. This counts them, to know when they can be closed. */
const noteMediaAccess = (req, companyId) => {
  const problem = mediaTokenProblem(req.query?.mt, companyId);
  if (!problem) return;
  counts[problem] = (counts[problem] || 0) + 1;
  if (Date.now() - lastReport < REPORT_EVERY_MS) return;
  let page = 'unknown';
  try { page = new URL(req.headers.referer).pathname; } catch { /* no referer */ }
  console.warn('[MEDIA-LINK] opened without a valid token:', JSON.stringify(counts), 'last page:', page);
  counts = {};
  lastReport = Date.now();
};

module.exports = { createMediaToken, mediaTokenProblem, noteMediaAccess };
