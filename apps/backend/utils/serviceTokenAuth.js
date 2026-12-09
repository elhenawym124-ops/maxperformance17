/**
 * Shared service-token auth for `/api/v1/internal/*` routes.
 *
 * Mirrors the guard used by internalCapabilitiesRoutes (timing-safe compare
 * against AI_SERVICE_TOKEN || MAXP_SERVICE_TOKEN) so a new internal route does
 * not have to re-implement (and silently drift from) the same check.
 */
const crypto = require('crypto');

function getServiceToken() {
  return process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN || '';
}

function tokenMatchesServiceToken(provided, expected) {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(String(provided)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

function requireServiceToken(req, res, next) {
  const header = req.headers?.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!tokenMatchesServiceToken(token, getServiceToken())) {
    return res.status(401).json({ success: false, error: 'Service token required' });
  }
  return next();
}

module.exports = { requireServiceToken, getServiceToken, tokenMatchesServiceToken };
