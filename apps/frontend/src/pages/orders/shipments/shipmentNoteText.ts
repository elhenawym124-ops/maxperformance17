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

const ADDRESS_KEYS = ["addressLine1", "addressLine2", "address", "street"] as const;

const pickAddress = (obj: Record<string, unknown>): string => {
  for (const key of ADDRESS_KEYS) {
    const candidate = obj[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "";
};

/** Last resort when the payload has no address line: show its string values. */
const flattenPayload = (obj: Record<string, unknown>): string =>
  Array.from(
    new Set(
      Object.values(obj)
        .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
        .map((value) => value.trim())
    )
  ).join(" ");

const trimSeparators = (value: string): string =>
  value.replace(/^[\s,\-–—ـ]+|[\s,\-–—ـ]+$/g, "").trim();

const joinParts = (...parts: Array<string | undefined>): string =>
  parts.map((part) => trimSeparators(part || "")).filter(Boolean).join(" - ");

/**
 * Destination fields arrive either as plain text or as a serialized carrier
 * address payload (`{"governorate":"…","city":"…","addressLine1":"…"}`). When a
 * payload is found, show the human address line only; otherwise strip the JSON
 * scaffolding so a stray object never reaches the grid.
 */
export function cleanCarrierAddress(raw?: string | null): string {
  if (!raw) return "";
  const text = String(raw).trim();
  if (!text) return "";

  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const address = pickAddress(parsed);
      if (address) return address;
      const flat = flattenPayload(parsed);
      if (flat) return flat;
    } catch {
      /* fall through to the string cleanup */
    }
  }

  const embedded = text.match(/\{[^{}]*\}/);
  if (embedded) {
    const outside = text.replace(embedded[0], " ");
    try {
      const parsed = JSON.parse(embedded[0]) as Record<string, unknown>;
      const inside = pickAddress(parsed) || flattenPayload(parsed);
      const merged = joinParts(outside, inside);
      if (merged) return merged;
    } catch {
      /* fall through to the string cleanup */
    }
  }

  return cleanCarrierNote(text);
}
