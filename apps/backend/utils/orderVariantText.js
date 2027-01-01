'use strict';

const { resolveVariantAttributes } = require('./productNormalizationUtils');

/** One spelling for comparing: Arabic letters that are typed either way, digits, case and spaces. */
const plain = (value) => String(value ?? '')
  .toLowerCase()
  .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
  .replace(/[إأآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
  .replace(/\s+/g, ' ')
  .trim();

const variantColorSize = (variant) => {
  const attributes = resolveVariantAttributes(variant) || {};
  return { color: attributes.Color || null, size: attributes.Size || null };
};

const nameParts = (variant) => String(variant.name || '').split(/[-–—|/,،]/).map(plain).filter(Boolean);

const says = (variant, { color, size }) => {
  const own = variantColorSize(variant);
  const same = (text, value) => !plain(text) || plain(value) === plain(text) || nameParts(variant).includes(plain(text));
  return same(color, own.color) && same(size, own.size);
};

/**
 * The variant an order line means. The color and size written on the line decide, because they are what the
 * warehouse reads: a stored variant that says something else is replaced, or dropped when none fits.
 */
const pickVariant = (variants, { variantId = null, color = null, size = null }) => {
  const stored = variants.find((variant) => variant.id === variantId) || null;
  if (!plain(color) && !plain(size)) return stored;
  if (stored && says(stored, { color, size })) return stored;
  const fits = variants.filter((variant) => variant.isActive !== false && says(variant, { color, size }));
  return fits.length === 1 ? fits[0] : null;
};

/**
 * The color and size of a line. The store writes the size in the color as well when a product only has
 * sizes, and the order page then sends it as the color alone.
 */
const realWords = (variants, { color, size }) => {
  const known = (variants || []).map(variantColorSize);
  const isSize = plain(color) && !known.some((variant) => variant.color)
    && known.some((variant) => plain(variant.size) === plain(color));
  return isSize ? { color: null, size: size || color } : { color, size };
};

module.exports = { plain, variantColorSize, pickVariant, realWords };
