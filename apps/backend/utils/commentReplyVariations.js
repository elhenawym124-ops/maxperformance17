'use strict';

/**
 * Fixed-reply variations are stored as a JSON string (`["a","b"]`), an array,
 * or a plain string. Normalise all three into a clean list of messages.
 */
function parseVariations(value) {
  if (!value) return [];
  const clean = (list) =>
    list
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);

  if (Array.isArray(value)) return clean(value);

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return clean(parsed);
      } catch {
        // not JSON — fall through and treat it as a single message
      }
    }
    return [trimmed];
  }

  return [];
}

/**
 * Rotate through the variations so consecutive automatic replies do not repeat
 * the same wording. Always returns a value or null.
 */
function pickVariation(variations, index) {
  if (!Array.isArray(variations) || variations.length === 0) return null;
  const offset = Number.isInteger(index) && index >= 0 ? index : 0;
  return variations[offset % variations.length] || null;
}

module.exports = { parseVariations, pickVariation };
