/**
 * Finds a listed word or phrase in a comment.
 *
 * Whole words only: "غالي" must not match "شغالين", and "نصب" must not match "منصب".
 * Arabic spelling variants, stretched letters ("نصااااب") and the attached particles
 * (و ف ب ل ك ال يا) are treated as the same word.
 */
function normalizeArabic(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/(.)\1{2,}/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param {string} text
 * @param {string|string[]} keywords comma or line separated string, or a list
 * @returns {string|null} the keyword as the merchant wrote it
 */
function findKeyword(text, keywords) {
  const list = (Array.isArray(keywords) ? keywords : String(keywords || '').split(/[,،\n]/))
    .map((word) => String(word).trim())
    .filter(Boolean);
  const haystack = normalizeArabic(text);
  if (!haystack) return null;

  return list.find((word) => {
    const needle = escapeRegex(normalizeArabic(word));
    return needle && new RegExp(`(?<![\\p{L}\\p{N}])(?:يا)?[وفبلك]?(?:ال|ل)?${needle}(?![\\p{L}\\p{N}])`, 'u').test(haystack);
  }) || null;
}

module.exports = { findKeyword, normalizeArabic };
