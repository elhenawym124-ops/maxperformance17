import type { PeriodPreset } from "./preparationExitsApi";

export function toLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isLocalDateString(value: string | null): value is string {
  return value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function addLocalDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

export function getPresetRange(
  preset: Exclude<PeriodPreset, "custom">,
  now: Date = new Date(),
): { from: string; to: string } {
  const today = toLocalDateString(now);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = toLocalDateString(addLocalDays(now, -1));
      return { from: y, to: y };
    }
    case "last7":
      return { from: toLocalDateString(addLocalDays(now, -6)), to: today };
    case "last30":
      return { from: toLocalDateString(addLocalDays(now, -29)), to: today };
  }
}

export function detectPreset(
  from: string,
  to: string,
  now: Date = new Date(),
): PeriodPreset {
  const presets: readonly Exclude<PeriodPreset, "custom">[] = [
    "today",
    "yesterday",
    "last7",
    "last30",
  ];
  for (const preset of presets) {
    const range = getPresetRange(preset, now);
    if (range.from === from && range.to === to) return preset;
  }
  return "custom";
}

export function formatExitDateTime(iso: string | null, lang?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const locale = lang?.startsWith("en") ? "en-US" : "ar-EG-u-nu-latn";
  const includeYear = date.getFullYear() !== new Date().getFullYear();
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    ...(includeYear ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function getOrderDetailsPath(orderNumber: string): string {
  return `/orders/${encodeURIComponent(orderNumber)}`;
}

export function getPrepQueueSearchPath(orderNumber: string): string {
  return `/orders/preparation?search=${encodeURIComponent(orderNumber)}`;
}
