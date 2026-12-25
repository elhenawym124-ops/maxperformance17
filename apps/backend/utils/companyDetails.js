/**
 * Finds the lines of an agent's instructions that speak for one company: its name, site and phone,
 * and any price. In another company they would be told to its customers as if they were its own.
 */
const PRICE = /\d[\d.,]*\s*(?:جنيه|ج\.?\s?م(?![\u0621-\u064A])|ريال|درهم|دينار|EGP|SAR|AED|USD|LE\b|\$)|(?:EGP|SAR|AED|USD|\$)\s*\d/i;
const LINK = /https?:\/\/|www\.|wa\.me\//i;
const PHONE = /(?:\+?\d[\s-]?){9,}\d/;

const toLatinDigits = (text) => text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

const linesOf = (texts) => texts.flatMap((text) => String(text || '').split('\n')).map((line) => line.trim()).filter(Boolean);

/** @param {string[]} texts @param {{name?: string, slug?: string, customDomain?: string, website?: string}} company */
const findCompanyDetails = (texts, company = {}) => {
  const names = [company.name, company.slug, company.customDomain, company.website]
    .map((value) => String(value || '').trim().toLowerCase())
    .filter((value) => value.length >= 3);
  const speaksForIt = (line) => {
    const text = toLatinDigits(line);
    const lower = text.toLowerCase();
    return names.some((name) => lower.includes(name)) || PRICE.test(text) || LINK.test(text) || PHONE.test(text);
  };
  return [...new Set(linesOf(texts).filter(speaksForIt))];
};

/** Puts the new wording in place of each line, wherever it stands; an empty one takes the line out. */
const replaceLines = (text, edits) =>
  String(text || '')
    .split('\n')
    .flatMap((line) => {
      const wording = edits.get(line.trim());
      if (wording === undefined) return [line];
      return wording ? [line.replace(line.trim(), () => wording)] : [];
    })
    .join('\n');

module.exports = { findCompanyDetails, linesOf, replaceLines };
