import { campPrices, type CampAgePrice } from "../../../utils/campPrice";
import type { DemoDayEvent, DemoDayEventType } from "./types";

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function toAsciiDigits(value: string): string {
  return String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)));
}

/** Staff note without the attribution tag stored next to it. */
export function cleanNotes(notes?: string | null): string {
  return String(notes ?? "").replace(/\[ATTR:\s*{.*?}\]/g, "").trim();
}

export function countPhoneDigits(value: string): number {
  return toAsciiDigits(value).replace(/\D/g, "").length;
}

export function resolveEventType(
  eventType?: DemoDayEventType | string | null,
): DemoDayEventType {
  const normalized = String(eventType ?? "").toUpperCase();
  if (normalized === "WEBINAR") return "WEBINAR";
  if (normalized === "CAMP") return "CAMP";
  return "DEMO";
}

export function formatEventTypeLabel(
  eventType?: DemoDayEventType | string | null,
  price?: number | null,
  isEn = false,
  agePrices?: CampAgePrice[] | null,
): string {
  const type = resolveEventType(eventType);
  if (type === "WEBINAR") return isEn ? "Webinar" : "ويبنار";
  if (type === "CAMP") {
    const prices = campPrices({ price, agePrices });
    const lowest = prices[0];
    const highest = prices[prices.length - 1];
    if (lowest) {
      const amount = lowest === highest ? lowest : `${lowest} ${isEn ? "to" : "إلى"} ${highest}`;
      return isEn ? `Paid camp · ${amount} EGP` : `كامب مدفوع · ${amount} ج.م`;
    }
    return isEn ? "Paid camp" : "كامب مدفوع";
  }
  return isEn ? "Free demo" : "ديمو مجاني";
}

export function normalizeAttendanceStatus(
  status?: string | null,
): "REGISTERED" | "CONFIRMED" | "ATTENDED" | "ABSENT" | "CANCELLED" {
  const normalized = String(status ?? "").toUpperCase();
  if (normalized === "NO_SHOW" || normalized === "ABSENT") return "ABSENT";
  if (normalized === "ATTENDED") return "ATTENDED";
  if (normalized === "CONFIRMED") return "CONFIRMED";
  if (normalized === "CANCELLED") return "CANCELLED";
  return "REGISTERED";
}

export function getUnmarkedCount(event: DemoDayEvent): number {
  if (
    typeof event.unmarkedCount === "number" &&
    Number.isFinite(event.unmarkedCount)
  ) {
    return Math.max(0, event.unmarkedCount);
  }
  return Math.max(
    0,
    (Number(event.totalAttendees) || 0) - (Number(event.attendedCount) || 0),
  );
}
