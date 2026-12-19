export const CARRIER_LABELS: Record<string, string> = {
  TURBO: "Turbo",
  BOSTA: "Bosta",
  BOSTA_DEMO: "Bosta Demo",
  QP_EXPRESS: "QP Express",
  HASHTAG: "Hashtag Express",
  MEGA: "Mega",
  LG_EXPRESS: "LG Express",
  MAXP_NETWORK: "MaxP Network",
  MYLERZ_DEMO: "Mylerz Demo",
  ARAMEX_DEMO: "Aramex Demo",
  MANUAL: "يدوي",
  INTERNAL_COURIER: "مندوب داخلي",
};

export function getCarrierLabel(providerKey?: string | null, fallbackName?: string | null): string | null {
  const name = typeof fallbackName === "string" && fallbackName.trim() ? fallbackName.trim() : null;
  if (name) return name;
  const key = String(providerKey || "").trim().toUpperCase();
  if (!key) return null;
  if (CARRIER_LABELS[key]) return CARRIER_LABELS[key];
  const demoBase = key.replace(/_DEMO$/, "");
  if (CARRIER_LABELS[demoBase]) return `${CARRIER_LABELS[demoBase]} (تجريبي)`;
  return key;
}
