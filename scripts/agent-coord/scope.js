'use strict';

/**
 * Scope matching for the cross-agent push gate.
 *
 * A coordination lock declares a scope (comma separated paths / globs). Only
 * pushes that touch that scope should be blocked; a lock on
 * apps/frontend/... must not stop an ai-service push from another agent.
 */

function escapeRe(text) {
  return text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function scopeEntryMatches(entry, file) {
  const clean = String(entry || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '')
    .trim();
  if (!clean) return false;

  const normalizedFile = String(file || '').replace(/\\/g, '/');

  if (clean.includes('*')) {
    const pattern = clean
      .replace(/\*\*/g, '\u0000')
      .split('*')
      .map(escapeRe)
      .join('[^/]*')
      .replace(/\u0000/g, '.*');
    return new RegExp(`^${pattern}(?:/.*)?$`).test(normalizedFile);
  }

  return normalizedFile === clean || normalizedFile.startsWith(`${clean}/`);
}

function filesIntersectScope(files, scope) {
  const entries = String(scope || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (entries.length === 0) return true; // unknown scope → stay conservative
  return (files || []).some((file) => entries.some((entry) => scopeEntryMatches(entry, file)));
}

module.exports = { filesIntersectScope, scopeEntryMatches };
