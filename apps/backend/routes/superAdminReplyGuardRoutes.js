/**
 * 👑 Super Admin — AI Reply Guard phrase lists.
 *
 * The `ai` schema is owned by apps/ai-service (Alembic migrations), so this route
 * uses raw SQL only — deliberately NO Prisma model. The Python pipeline owns the
 * default phrase lists; here an empty array means "use the code default for that key".
 */

const express = require('express');
const verifyToken = require('../utils/verifyToken');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

const router = express.Router();

const ARRAY_KEYS = ['proactiveFollowup', 'scheduling', 'toolCreation', 'dataAudit', 'hallucinationPhrases'];
const ALLOWED_KEYS = new Set([...ARRAY_KEYS, 'fallbacks']);
const ALLOWED_FALLBACK_KEYS = new Set(['proactiveFollowup']);

function invalid(errorCode, extra = {}) {
  return { errorCode, ...extra };
}

function validatePatterns(patterns) {
  if (!patterns || typeof patterns !== 'object' || Array.isArray(patterns)) {
    return invalid('INVALID_SHAPE', { error: 'patterns must be an object or null' });
  }

  const unknownKey = Object.keys(patterns).find((key) => !ALLOWED_KEYS.has(key));
  if (unknownKey) {
    return invalid('INVALID_SHAPE', {
      key: unknownKey,
      error: `unknown key "${unknownKey}" (allowed: ${[...ALLOWED_KEYS].join(', ')})`,
    });
  }

  for (const key of ARRAY_KEYS) {
    const list = patterns[key];
    if (list === undefined) continue; // missing key → code default
    if (!Array.isArray(list) || list.some((item) => typeof item !== 'string')) {
      return invalid('INVALID_SHAPE', { key, error: `${key} must be an array of strings` });
    }
    for (const pattern of list) {
      try {
        new RegExp(pattern);
      } catch (error) {
        return invalid('INVALID_REGEX', { key, pattern, error: error.message });
      }
    }
  }

  const { fallbacks } = patterns;
  if (fallbacks !== undefined) {
    if (!fallbacks || typeof fallbacks !== 'object' || Array.isArray(fallbacks)) {
      return invalid('INVALID_SHAPE', { key: 'fallbacks', error: 'fallbacks must be an object' });
    }
    for (const [key, value] of Object.entries(fallbacks)) {
      if (!ALLOWED_FALLBACK_KEYS.has(key)) {
        return invalid('INVALID_SHAPE', {
          key: `fallbacks.${key}`,
          error: `unknown fallbacks key "${key}" (allowed: ${[...ALLOWED_FALLBACK_KEYS].join(', ')})`,
        });
      }
      if (typeof value !== 'string') {
        return invalid('INVALID_SHAPE', { key: `fallbacks.${key}`, error: 'fallback messages must be strings' });
      }
    }
  }

  return null;
}

function parsePatterns(value) {
  if (value == null) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function toResponse(row) {
  if (!row) return { patterns: null, updatedAt: null, isDefault: true };
  return {
    patterns: parsePatterns(row.patterns),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    isDefault: false,
  };
}

router.get('/', verifyToken.authenticateToken, verifyToken.requireSuperAdmin, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const rows = await prisma.$queryRaw`SELECT id, patterns, "updatedAt" FROM ai.reply_guard_patterns WHERE id = 'default' LIMIT 1`;
    return res.json(toResponse(Array.isArray(rows) ? rows[0] : null));
  } catch (error) {
    console.error('❌ [REPLY-GUARD] GET failed:', error.message);
    return res.status(500).json({ detail: invalid('INTERNAL_ERROR', { error: error.message }) });
  }
});

router.put('/', verifyToken.authenticateToken, verifyToken.requireSuperAdmin, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { patterns } = req.body || {};

    // null = reset to the Python-owned system defaults.
    if (patterns === null) {
      await prisma.$executeRaw`DELETE FROM ai.reply_guard_patterns WHERE id = 'default'`;
      return res.json({ patterns: null, updatedAt: null, isDefault: true });
    }

    const validation = validatePatterns(patterns);
    if (validation) {
      return res.status(400).json({ detail: validation });
    }

    const rows = await prisma.$queryRaw`
      INSERT INTO ai.reply_guard_patterns (id, patterns, "updatedAt")
      VALUES ('default', ${JSON.stringify(patterns)}::jsonb, now())
      ON CONFLICT (id) DO UPDATE SET patterns = EXCLUDED.patterns, "updatedAt" = now()
      RETURNING id, patterns, "updatedAt"
    `;
    return res.json(toResponse(Array.isArray(rows) ? rows[0] : null));
  } catch (error) {
    console.error('❌ [REPLY-GUARD] PUT failed:', error.message);
    return res.status(500).json({ detail: invalid('INTERNAL_ERROR', { error: error.message }) });
  }
});

module.exports = router;
