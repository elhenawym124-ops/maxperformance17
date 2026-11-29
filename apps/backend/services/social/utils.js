/**
 * Shared helpers for the unified social publishing layer.
 * Nothing here talks to a platform — adapters do.
 */

const PUBLIC_BASE = String(
  process.env.PUBLIC_APP_URL || process.env.BASE_URL || 'https://maxp.online'
).replace(/\/+$/, '');

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)(\?.*)?$/i;

/** Relative upload paths must become absolute before hitting Meta / TikTok / Telegram. */
function toPublicUrl(value) {
  if (!value || typeof value !== 'string') return null;
  const url = value.trim();
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${PUBLIC_BASE}/${url.replace(/^\/+/, '')}`;
}

/** YouTube uploads read from disk, so a public URL must go back to a local uploads path. */
function toLocalMediaPath(value) {
  if (!value || typeof value !== 'string') return null;
  const url = value.trim();
  if (!/^https?:\/\//i.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (PUBLIC_BASE && !url.startsWith(PUBLIC_BASE)) return url;
    return parsed.pathname || null;
  } catch (_) {
    return url;
  }
}

function isVideoUrl(value) {
  return Boolean(value) && VIDEO_EXT.test(String(value));
}

function firstLine(text, max = 100) {
  const line = String(text || '').split('\n').find((l) => l.trim()) || '';
  return line.trim().slice(0, max);
}

function extractError(error, fallback = 'تعذر إتمام النشر') {
  const graphError = error?.response?.data?.error;
  if (graphError) {
    return graphError.error_user_msg || graphError.error_user_title || graphError.message || fallback;
  }
  const telegramError = error?.response?.data;
  if (telegramError && telegramError.description) return telegramError.description;

  const message = error?.message || (typeof error === 'string' ? error : '');
  return message || fallback;
}

function normalizeMediaList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((item) => (typeof item === 'string' ? item : item?.url)).filter(Boolean);
}

module.exports = {
  PUBLIC_BASE,
  toPublicUrl,
  toLocalMediaPath,
  isVideoUrl,
  firstLine,
  extractError,
  normalizeMediaList,
};
