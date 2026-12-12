'use strict';

/**
 * حراسة مشتركة لمسارات الـ webhook العامة (CWE-306 / CWE-345).
 *
 * الفكرة: سر مشترك في env + هيدر/كويري، مقارنة زمنية ثابتة. بدون ضبط السر
 * السلوك الحالي يفضل زي ما هو (ما نكسرش تكامل قائم)، بس بنسجّل CRITICAL في الإنتاج
 * عشان المالك يضبطه. بمجرد ضبط env، الرفض بيشتغل تلقائياً.
 */

const crypto = require('crypto');

const readEnv = (name) => String(process.env[name] || '').trim();

const isProduction = () => String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

const timingSafeEqualText = (a, b) => {
  const left = Buffer.from(String(a ?? ''), 'utf8');
  const right = Buffer.from(String(b ?? ''), 'utf8');
  if (left.length !== right.length) return false;
  try {
    return crypto.timingSafeEqual(left, right);
  } catch {
    return false;
  }
};

const pickFirst = (values) => {
  for (const value of values) {
    if (Array.isArray(value)) {
      const first = value.find((item) => typeof item === 'string' && item.trim());
      if (first) return first.trim();
      continue;
    }
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

const extractPresentedSecret = (req, { headerNames = [], queryNames = [] } = {}) => {
  const headers = req?.headers || {};
  const headerValues = headerNames.map((name) => headers[name] || headers[name.toLowerCase()]);
  const queryValues = queryNames.map((name) => req?.query?.[name]);
  const auth = typeof headers.authorization === 'string'
    ? headers.authorization.replace(/^Bearer\s+/i, '')
    : '';
  return pickFirst([...headerValues, ...queryValues, auth]);
};

/**
 * @param {object} req
 * @param {string|string[]} envName اسم متغير أو أكثر (أول واحد مضبوط يُستخدم)
 * @param {{headerNames?: string[], queryNames?: string[]}} options
 * @returns {{ok: boolean, configured: boolean, reason: string|null}}
 */
const verifyWebhookSecret = (req, envName, options = {}) => {
  const names = Array.isArray(envName) ? envName : [envName];
  const configuredName = names.find((name) => readEnv(name));
  const expected = configuredName ? readEnv(configuredName) : '';

  if (!expected) {
    return { ok: false, configured: false, reason: 'secret_not_configured' };
  }

  const provided = extractPresentedSecret(req, options);
  if (!provided) {
    return { ok: false, configured: true, reason: 'missing_secret' };
  }

  const ok = timingSafeEqualText(provided, expected);
  return {
    ok,
    configured: true,
    reason: ok ? null : 'invalid_secret',
  };
};

/**
 * يسجّل تحذيراً واضحاً مرة واحدة لكل اسم env في الإنتاج عند غياب السر.
 */
const warnedMissing = new Set();
const warnIfUnconfiguredInProduction = (envName, label) => {
  if (!isProduction()) return;
  const names = Array.isArray(envName) ? envName : [envName];
  const key = `${label}:${names.join(',')}`;
  if (warnedMissing.has(key)) return;
  warnedMissing.add(key);
  console.error(
    `🔴 [WEBHOOK-SECURITY] ${label}: no shared secret configured (${names.join(' / ')}) — ` +
    'public webhook currently accepts unsigned requests. Set this env to enforce rejection.'
  );
};

module.exports = {
  isProduction,
  timingSafeEqualText,
  verifyWebhookSecret,
  warnIfUnconfiguredInProduction,
};
