'use strict';

const THEME_DEVELOPER_CLI_TOKEN_TYPE = 'THEME_DEVELOPER_CLI';

const DISALLOWED_CLI_SUBPATHS = [
  '/theme-developer/payout-settings',
  '/theme-developer/payout-requests',
  '/theme-developer/cli-tokens',
];

const parseJsonObject = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
};

const normalizeThemeDeveloperCliPath = (rawPath) => {
  let clean = String(rawPath || '').split('?')[0].split('#')[0].trim();
  if (!clean) return '/';
  clean = clean.replace(/\/+/g, '/');
  if (!clean.startsWith('/')) clean = `/${clean}`;
  if (clean.startsWith('/api/v1/')) {
    clean = clean.slice('/api/v1'.length);
  } else if (clean.startsWith('/api/')) {
    clean = clean.slice('/api'.length);
  } else if (clean.startsWith('/v1/')) {
    clean = clean.slice('/v1'.length);
  }
  return clean;
};

/**
 * Restricts THEME_DEVELOPER_CLI tokens strictly to theme-release / upload / profile
 * endpoints and blocks financial payout or token-management endpoints.
 */
const isAllowedThemeDeveloperCliPath = (rawPath) => {
  const normalized = normalizeThemeDeveloperCliPath(rawPath);
  if (normalized !== '/theme-developer' && !normalized.startsWith('/theme-developer/')) {
    return false;
  }
  return !DISALLOWED_CLI_SUBPATHS.some(
    (blocked) => normalized === blocked || normalized.startsWith(`${blocked}/`),
  );
};

const isThemeDeveloperCliTokenActive = (decoded, rawUserSettings, nowMs = Date.now()) => {
  const jti = typeof decoded?.jti === 'string' ? decoded.jti.trim() : '';
  if (!jti) return false;
  const settingsObj = parseJsonObject(rawUserSettings);
  const tokens = Array.isArray(settingsObj.themeDeveloperCliTokens)
    ? settingsObj.themeDeveloperCliTokens
    : [];
  const matched = tokens.find((entry) => entry && entry.id === jti);
  if (!matched || matched.revokedAt) {
    return false;
  }
  if (matched.expiresAt) {
    const expMs = new Date(matched.expiresAt).getTime();
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      return false;
    }
  }
  return true;
};

module.exports = {
  THEME_DEVELOPER_CLI_TOKEN_TYPE,
  normalizeThemeDeveloperCliPath,
  isAllowedThemeDeveloperCliPath,
  isThemeDeveloperCliTokenActive,
};
