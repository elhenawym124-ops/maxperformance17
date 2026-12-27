/**
 * TikTok Direct Post / Draft per-target options.
 * Stored shape is the five booleans + mode ('DRAFT' | 'DIRECT').
 * `brandedContent` is request-only and is used to reject an advertising
 * toggle without a chosen type.
 */

const OPTION_KEYS = ['allowComment', 'allowDuet', 'allowStitch', 'brandOrganic', 'brandContent'];

function sanitizePublishOptions(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const key of OPTION_KEYS) out[key] = raw[key] === true;
  out.mode = raw.mode === 'DRAFT' ? 'DRAFT' : 'DIRECT';
  return out;
}

function isDraftPublishOptions(raw) {
  return Boolean(
    raw &&
      typeof raw === 'object' &&
      !Array.isArray(raw) &&
      raw.mode === 'DRAFT'
  );
}

function isBrandedContentRequested(rawTarget) {
  return rawTarget?.brandedContent === true || rawTarget?.publishOptions?.brandedContent === true;
}

function hasEnabledInteraction(options) {
  return Boolean(
    options && (options.allowComment || options.allowDuet || options.allowStitch)
  );
}

module.exports = {
  OPTION_KEYS,
  sanitizePublishOptions,
  isDraftPublishOptions,
  isBrandedContentRequested,
  hasEnabledInteraction,
};
