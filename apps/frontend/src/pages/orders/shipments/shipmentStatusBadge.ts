import type { ShipmentRowItem } from "./ShipmentStatementTable";

export interface ShipmentStatusBadgeResult {
  label: string;
  className: string;
}

/**
 * Badge tones. Ink colours are the darker variant of each hue so every badge
 * clears 4.5:1 on its own tint (the old set reused text-primary on
 * bg-primary/10 → 3.94:1, and painted four unrelated phases the same blue).
 */
const TONE = {
  neutral: "bg-muted/70 text-foreground border-border/70",
  info: "bg-primary/10 text-primary-700 border-primary/25",
  warn: "bg-warning/15 text-warning-foreground dark:text-warning border-warning/30",
  danger: "bg-destructive/10 text-red-700 border-destructive/25",
  done: "bg-success/10 text-green-800 border-success/25",
} as const;

type Tone = keyof typeof TONE;

const badge = (label: string, tone: Tone): ShipmentStatusBadgeResult => ({
  label,
  className: TONE[tone],
});

/**
 * Maps shipment status strings to human-readable Arabic labels and tone.
 */
export function getShipmentStatusBadge(status: string, shipment?: ShipmentRowItem): ShipmentStatusBadgeResult {
  const s = String(shipment?.order?.turboShipmentStatus || status || "").toLowerCase().trim();

  if (["incomplete", "status_18", "status_99", "18", "99"].includes(s) || s.includes("غير مكتمل")) {
    return badge("غير مكتملة", "warn");
  }
  if (
    ["turbo_sent", "sent", "waiting", "pending", "status_1", "status_2", "1", "2", "booked"].includes(s) ||
    s.includes("انتظار") || s.includes("بانتظار")
  ) {
    return badge("قيد الإنتظار", "neutral");
  }
  if (["turbo_saved", "created", "draft"].includes(s)) {
    return badge("مسودة محلية", "neutral");
  }
  if (["processing", "underway", "accepted", "status_3", "3"].includes(s) || s.includes("تنفيذ")) {
    return badge("قيد التنفيذ", "info");
  }
  if (["out_for_delivery", "under delivery", "with captain", "in transit", "shipped", "status_4", "4"].includes(s) || s.includes("مسلمة للمندوب")) {
    return badge("مسلمة للمندوب", "info");
  }
  if (["delayed", "on hold", "status_13", "13"].includes(s) || s.includes("مؤجل")) {
    return badge("مؤجلة مع المندوب", "warn");
  }
  if (["delivered", "completed", "status_7", "7"].includes(s) || s.includes("تسليم")) {
    return badge("تم التسليم", "done");
  }
  if (["returned_to_company", "returned with company", "returned", "status_5", "status_14", "5", "14"].includes(s)) {
    return badge("مرتجعات في الشركة", "danger");
  }
  if (["returned_destroyed", "status_12", "status_17", "12", "17"].includes(s) || s.includes("معدوم")) {
    return badge("مرتجعات معدومة", "danger");
  }
  if (["returned_missing", "lost", "status_11", "status_16", "11", "16"].includes(s) || s.includes("مفقود")) {
    return badge("مرتجعات مفقودة", "warn");
  }
  if (["returned_resent", "status_10", "status_15", "10", "15"].includes(s) || s.includes("ارسال")) {
    return badge("معاد ارسالها", "info");
  }
  if (["remitted", "supplied", "status_8", "status_19", "8", "19"].includes(s) || s.includes("توريد")) {
    return badge("تم التوريد", "done");
  }
  if (["returned_received", "status_20", "20"].includes(s) || s.includes("وصلتني")) {
    return badge("مرتجعات وصلتني", "danger");
  }
  if (["cancelled", "status_6", "6"].includes(s) || s.includes("ملغي")) {
    return badge("ملغي", "neutral");
  }

  return { label: status || "غير محدد", className: TONE.neutral };
}
