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

/** Resolve the display name of the order's (or active shipment's) shipping company. */
export function getOrderCarrierLabel(order: any): string | null {
  if (!order || typeof order !== "object") return null;
  const shipments: any[] = Array.isArray(order.shipments) ? order.shipments : [];
  const activeShipment = shipments.find(
    (shipment) => String(shipment?.status || "").toUpperCase() !== "CANCELLED" && (shipment?.shippingCompany || shipment?.carrierType),
  );
  const providerKey =
    order.shippingCompany?.providerKey ||
    activeShipment?.shippingCompany?.providerKey ||
    activeShipment?.carrierType ||
    order.carrierType ||
    order.providerKey ||
    order.metadata?.shippingCarrier ||
    order.shipment?.carrierType ||
    null;
  const explicitName =
    order.shippingCompany?.name ||
    activeShipment?.shippingCompany?.name ||
    order.carrierName ||
    order.shipment?.shippingCompany?.name ||
    null;
  return getCarrierLabel(providerKey, explicitName);
}

/** Read-only carrier proposed by distribution rules for an order not assigned yet. */
export function getSuggestedCarrierLabel(order: any): string | null {
  if (!order || typeof order !== "object") return null;
  if (!order.suggestedCarrierName && !order.suggestedCarrierProviderKey) return null;
  return getCarrierLabel(order.suggestedCarrierProviderKey, order.suggestedCarrierName);
}
