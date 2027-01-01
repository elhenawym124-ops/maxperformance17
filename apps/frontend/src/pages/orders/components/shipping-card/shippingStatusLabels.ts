const SHIPMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: "قيد الانتظار",
  NEW: "جديدة",
  CREATED: "تم إنشاء البوليصة",
  CONFIRMED: "مؤكد",
  PICKUP: "جاري الاستلام",
  PICKED_UP: "تم استلام الشحنة",
  PENDING_PICKUP: "بانتظار الاستلام",
  IN_TRANSIT: "جاري النقل",
  OUT_FOR_DELIVERY: "خارج للتوصيل",
  DELIVERED: "تم التسليم",
  RETURNED: "مرتجع",
  RETURNED_AT_COMPANY: "مرتجع",
  POSTPONED: "مؤجل",
  RETURNED_TO_ORIGIN: "مرتجع للمصدر",
  RETURNED_TO_SENDER: "مرتجع للمرسل",
  CANCELLED: "ملغاة",
  CANCELED: "ملغاة",
  FAILED: "فشل الإنشاء",
  ON_HOLD: "معلقة",
  SCHEDULED: "مجدولة",
  RESCHEDULED: "أعيدت الجدولة",
  READY_FOR_PICKUP: "جاهزة للاستلام",
};

/** "out_for_delivery" and "خرج للتسليم" name the delivery too, but nothing was delivered yet. */
export function isDeliveredShipmentStatus(status: unknown): boolean {
  const raw = String(status ?? "").trim();
  if (/[\u0600-\u06FF]/.test(raw)) {
    return raw.includes("تسليم") && !/خرج|خارج|جاري|قيد|فشل|تعذر|محاولة|لم |للمندوب|للكابتن/.test(raw);
  }
  return /^(partially[\s_-]*)?delivered/i.test(raw);
}

export function localizeShipmentStatus(status: unknown): string {
  const raw = String(status ?? "").trim();
  if (!raw) return "قيد الانتظار";
  if (/[\u0600-\u06FF]/.test(raw)) return raw;
  return SHIPMENT_STATUS_LABELS[raw.toUpperCase().replace(/[\s-]+/g, "_")] ?? raw;
}
