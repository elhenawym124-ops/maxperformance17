/**
 * Per-platform publishing rules used before a post reaches the Graph APIs.
 * Reimplemented from the platforms' documented limits (not copied from Postiz).
 */

const RULES = {
  FACEBOOK: {
    label: 'فيسبوك',
    maxText: 63206,
    maxMedia: 10,
    requiresMedia: false,
    requiresVideo: false,
  },
  INSTAGRAM: {
    label: 'إنستجرام',
    maxText: 2200,
    maxMedia: 10,
    requiresMedia: true,
    requiresVideo: false,
  },
  TIKTOK: {
    label: 'تيك توك',
    maxText: 2200,
    maxMedia: 1,
    requiresMedia: true,
    requiresVideo: true,
  },
  YOUTUBE: {
    label: 'يوتيوب',
    maxText: 5000,
    maxMedia: 1,
    requiresMedia: true,
    requiresVideo: true,
  },
  TELEGRAM: {
    label: 'تليجرام',
    maxText: 4096,
    maxMedia: 1,
    requiresMedia: false,
    requiresVideo: false,
  },
  WHATSAPP: {
    label: 'واتساب',
    maxText: 4096,
    maxMedia: 1,
    requiresMedia: false,
    requiresVideo: false,
  },
};

const VIDEO_PATTERN = /\.(mp4|mov|webm|m4v|avi|mkv)(\?|#|$)/i;

function isVideo(url) {
  return VIDEO_PATTERN.test(String(url || ''));
}

function platformRule(platform) {
  return RULES[String(platform || '').toUpperCase()] || null;
}

/**
 * Returns a list of Arabic error strings for one destination.
 */
function validateTarget(platform, { body = '', mediaUrls = [] } = {}) {
  const rule = platformRule(platform);
  if (!rule) return [`المنصة ${platform} غير مدعومة للنشر`];

  const errors = [];
  const text = String(body || '').trim();
  const media = Array.isArray(mediaUrls) ? mediaUrls.filter(Boolean) : [];

  if (!text && media.length === 0) {
    return [
      `${rule.label}: ${
        rule.requiresVideo ? 'لازم فيديو' : rule.requiresMedia ? 'لازم صورة أو فيديو' : 'أضف نصاً أو مرفقاً'
      }`,
    ];
  }
  if (text.length > rule.maxText) {
    errors.push(`${rule.label}: النص أطول من ${rule.maxText} حرف`);
  }
  if (media.length > rule.maxMedia) {
    errors.push(`${rule.label}: الحد الأقصى ${rule.maxMedia} مرفق`);
  }
  if (rule.requiresMedia && media.length === 0) {
    errors.push(`${rule.label}: لازم صورة أو فيديو`);
  }
  if (rule.requiresVideo && !media.some(isVideo)) {
    errors.push(`${rule.label}: لازم فيديو`);
  }

  return errors;
}

function validatePost({ body = '', mediaUrls = [], targets = [] } = {}) {
  const errors = [];
  const platforms = new Set(
    (Array.isArray(targets) ? targets : [])
      .map((target) => String(target?.platform || '').toUpperCase())
      .filter(Boolean),
  );
  for (const platform of platforms) {
    errors.push(...validateTarget(platform, { body, mediaUrls }));
  }
  return errors;
}

module.exports = {
  RULES,
  platformRule,
  isVideo,
  validateTarget,
  validatePost,
};
