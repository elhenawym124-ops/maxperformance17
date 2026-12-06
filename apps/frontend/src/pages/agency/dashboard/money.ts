/**
 * أرقام الوكالة بنظام واحد (لاتيني + tabular-nums) عشان مايتلخبطش
 * عربي-هندي مع لاتيني في نفس الشاشة.
 */
const NUM_LOCALE = "en-US";

export const AR_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

export function formatNumber(value: number | null | undefined): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString(NUM_LOCALE, { maximumFractionDigits: 0 });
}

/** "4 ديسمبر" — يوم لاتيني + شهر عربي، بدون toLocaleString عشان الأرقام تفضل لاتينية. */
export function formatDayMonth(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getDate()} ${AR_MONTHS[d.getMonth()]}`;
}

/** آخر سحب بأقرب وحدة مفهومة بدل تاريخ كامل. */
export function formatSyncAge(value?: string | null): string {
  if (!value) return "لم يُسحب";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "لم يُسحب";
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "اليوم";
  if (days === 1) return "أمس";
  if (days < 8) return `${days} أيام`;
  return formatDayMonth(value);
}
