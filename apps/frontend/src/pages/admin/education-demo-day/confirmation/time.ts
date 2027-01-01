// Africa/Cairo wall-clock helpers. The confirmation queue runs on Cairo time
// regardless of the browser's own time zone.
export const BUSINESS_TZ = "Africa/Cairo";

export interface CairoParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export interface CallbackChoice {
  key: "hour" | "today18" | "tomorrow12";
  label: string;
  date: Date;
}

const partsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUSINESS_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const pad2 = (value: number): string => String(value).padStart(2, "0");

export function cairoParts(date: Date): CairoParts {
  const map: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  return {
    year: Number(map["year"]),
    month: Number(map["month"]),
    day: Number(map["day"]),
    hour: Number(map["hour"]),
    minute: Number(map["minute"]),
    second: Number(map["second"]),
  };
}

/**
 * Convert a Cairo wall-clock value ("YYYY-MM-DDTHH:mm") to the matching UTC
 * instant. Returns null for malformed values or times skipped by DST.
 */
export function cairoLocalToUtc(localValue: string): Date | null {
  const match = String(localValue || "").match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return null;
  }

  const target = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = target;
  for (let i = 0; i < 4; i += 1) {
    const parts = cairoParts(new Date(guess));
    const wallAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const diff = target - wallAsUtc;
    if (diff === 0) break;
    guess += diff;
  }

  const result = new Date(guess);
  const finalParts = cairoParts(result);
  if (
    finalParts.year !== year ||
    finalParts.month !== month ||
    finalParts.day !== day ||
    finalParts.hour !== hour ||
    finalParts.minute !== minute
  ) {
    return null;
  }
  return result;
}

/** Instant -> "YYYY-MM-DDTHH:mm" in Cairo, for datetime-local inputs. */
export function utcToCairoLocalInput(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (!date || Number.isNaN(date.getTime())) return "";
  const p = cairoParts(date);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** Calendar day key in Cairo (`YYYY-MM-DD`). */
export function cairoDateKey(date: Date = new Date()): string {
  const p = cairoParts(date);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Shift a `YYYY-MM-DD` key by whole calendar days. */
export function addCairoDays(dayKey: string, days: number): string {
  const [y = 0, m = 1, d = 1] = dayKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return shifted.toISOString().slice(0, 10);
}

const dateTimeFormatter = {
  ar: new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    timeZone: BUSINESS_TZ,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }),
  en: new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TZ,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }),
};

export function formatCairoDateTime(iso: string | null | undefined, isEn = false): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return (isEn ? dateTimeFormatter.en : dateTimeFormatter.ar).format(date);
}

const timeFormatter = {
  ar: new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    timeZone: BUSINESS_TZ,
    hour: "2-digit",
    minute: "2-digit",
  }),
  en: new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TZ,
    hour: "2-digit",
    minute: "2-digit",
  }),
};

export function formatCairoTime(iso: string | null | undefined, isEn = false): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return (isEn ? timeFormatter.en : timeFormatter.ar).format(date);
}

/** Numeric `YYYY-MM-DD HH:mm` in Cairo for compact code-like display. */
export function formatCairoNumeric(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const p = cairoParts(date);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function formatWaitDuration(ms: number, isEn = false): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  if (totalMinutes < 60) return `${totalMinutes}${isEn ? "m" : " د"}`;
  const hours = Math.floor(totalMinutes / 60);
  if (hours < 24) return `${hours}${isEn ? "h" : " س"}`;
  const days = Math.floor(hours / 24);
  return `${days}${isEn ? "d" : " ي"}`;
}

const agoFormatter = {
  ar: new Intl.RelativeTimeFormat("ar-EG-u-nu-latn", { numeric: "always" }),
  en: new Intl.RelativeTimeFormat("en", { numeric: "always" }),
};

/** Elapsed time in words, such as "قبل ساعتين". */
export function formatAgo(iso: string | null | undefined, now: number, isEn = false): string {
  const at = iso ? new Date(iso).getTime() : Number.NaN;
  if (!Number.isFinite(at)) return "—";
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return isEn ? "just now" : "الآن";
  const formatter = isEn ? agoFormatter.en : agoFormatter.ar;
  if (minutes < 60) return formatter.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatter.format(-hours, "hour");
  return formatter.format(-Math.floor(hours / 24), "day");
}

/** Quick callback choices, Cairo time. Past choices are never returned. */
export function buildCallbackChoices(now: Date = new Date(), isEn = false): CallbackChoice[] {
  const choices: CallbackChoice[] = [];
  choices.push({
    key: "hour",
    label: isEn ? "In 1 hour" : "بعد ساعة",
    date: new Date(now.getTime() + 60 * 60 * 1000),
  });

  const todayKey = cairoDateKey(now);
  const today18 = cairoLocalToUtc(`${todayKey}T18:00`);
  if (today18 && today18.getTime() > now.getTime()) {
    choices.push({
      key: "today18",
      label: isEn ? "Today 6 PM" : "النهارده 6 مساءً",
      date: today18,
    });
  }

  const tomorrowNoon = cairoLocalToUtc(`${addCairoDays(todayKey, 1)}T12:00`);
  if (tomorrowNoon && tomorrowNoon.getTime() > now.getTime()) {
    choices.push({
      key: "tomorrow12",
      label: isEn ? "Tomorrow 12 PM" : "بكرة 12 ظهرًا",
      date: tomorrowNoon,
    });
  }
  return choices;
}
