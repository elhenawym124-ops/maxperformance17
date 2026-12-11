// Registration-day helpers. Days are resolved in the business timezone
// (Africa/Cairo), not the browser's, so a lead registered 11:30 PM Cairo
// is counted on that same day instead of rolling into the next one.
export const BUSINESS_TIMEZONE = "Africa/Cairo";
const BUSINESS_TZ = BUSINESS_TIMEZONE;

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const weekdayFormatter = {
  ar: new Intl.DateTimeFormat("ar-EG", { timeZone: BUSINESS_TZ, weekday: "long" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: BUSINESS_TZ, weekday: "long" }),
};

/** `YYYY-MM-DD` of the registration instant, or "" when unparsable. */
export const registrationDayKey = (iso?: string | null): string => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return dayFormatter.format(date);
};

/** Weekday name for a `YYYY-MM-DD` key (noon anchor keeps DST edges safe). */
export const registrationWeekday = (dayKey: string, isEn = false): string => {
  const date = new Date(`${dayKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return (isEn ? weekdayFormatter.en : weekdayFormatter.ar).format(date);
};

/** Shift a `YYYY-MM-DD` key by whole days. */
export const shiftDayKey = (dayKey: string, days: number): string => {
  const date = new Date(`${dayKey}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dayKey;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
