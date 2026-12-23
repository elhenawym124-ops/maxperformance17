const RELATIVE = new Intl.RelativeTimeFormat("ar", { numeric: "auto" });

/** "الآن" / "قبل ٥ دقائق" style timestamps for session lists. */
export function relativeAr(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  if (diff < 60_000) return "الآن";
  if (diff < 3_600_000) return RELATIVE.format(-Math.round(diff / 60_000), "minute");
  if (diff < 86_400_000) return RELATIVE.format(-Math.round(diff / 3_600_000), "hour");
  return RELATIVE.format(-Math.round(diff / 86_400_000), "day");
}

/** Buckets sessions for a sidebar: اليوم → الأمس → هذا الأسبوع → أقدم. */
export type SessionBucket = "today" | "yesterday" | "week" | "older";

export function sessionBucket(iso: string, now = Date.now()): SessionBucket {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  const time = new Date(iso).getTime();
  if (time >= today) return "today";
  if (time >= today - 86_400_000) return "yesterday";
  if (time >= today - 6 * 86_400_000) return "week";
  return "older";
}

export const SESSION_BUCKET_LABELS: Record<SessionBucket, string> = {
  today: "اليوم",
  yesterday: "أمس",
  week: "هذا الأسبوع",
  older: "أقدم",
};
