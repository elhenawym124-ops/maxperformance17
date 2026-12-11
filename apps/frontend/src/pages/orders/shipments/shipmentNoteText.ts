/**
 * Carriers (Turbo, Bosta, …) push their raw payload into delay/return reasons,
 * so a merchant ends up reading `{"city":"Giza","addressLine1":…}` in the
 * statement. Strip JSON objects and leftover `key:` fragments before display.
 */
export function cleanCarrierNote(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/\{[^{}]*\}/g, " ")
    .replace(
      /(?:"|')?(addressLine\d|address|street|city|governorate|district|area)(?:"|')?\s*:\s*(?:"|')?/gi,
      " "
    )
    .replace(/[{}\[\]"'\\|]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
