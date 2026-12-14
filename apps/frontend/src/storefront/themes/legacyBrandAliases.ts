// The single place where legacy competitor brand identifiers are allowed to survive.
// Read by theme-id resolution and by variant normalisation so merchant data saved
// before the rename keeps working. Delete an entry only after a data audit.
export const LEGACY_THEME_ID_ALIASES: Record<string, string> = {
  "fastly-eg": "saree-eg",
};

export const LEGACY_VARIANT_ALIASES: Record<string, string> = {
  "fastly-offer-wall": "saree-offer-wall",
  "fastly-offer": "saree-offer",
};

export function resolveLegacyThemeId(id: string): string {
  if (typeof id !== "string") {
    return "";
  }
  const trimmed = id.trim();
  if (!trimmed) {
    return "";
  }
  const normalized = trimmed.toLowerCase();
  return Object.prototype.hasOwnProperty.call(LEGACY_THEME_ID_ALIASES, normalized)
    ? LEGACY_THEME_ID_ALIASES[normalized]
    : trimmed;
}

export function resolveLegacyVariant(v: string): string {
  if (typeof v !== "string") {
    return "";
  }
  const trimmed = v.trim();
  if (!trimmed) {
    return "";
  }
  const normalized = trimmed.toLowerCase();
  return Object.prototype.hasOwnProperty.call(LEGACY_VARIANT_ALIASES, normalized)
    ? LEGACY_VARIANT_ALIASES[normalized]
    : trimmed;
}
